import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createAgentRuntime } from '../lib/tracegrid/runtime/engine';
import { RuntimeFailure, type Connection, type DispatchContext, type ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import { createJournalClient, setJournalDatabaseForTests, type JournalDatabase } from '../lib/tracegrid/runtime/journal-db';
import { coordinateAdapters, createDispatchCoordinator, dispatchCoordinationHealth, dispatchCoordinationStatus, dispatchOutcome } from '../lib/tracegrid/runtime/dispatch-coordination';
import { withApiCoordination } from '../lib/tracegrid/runtime/api-call';
import { administrator, controlledStore, taskContext } from './runtime-fixtures';
import { openJournalSqlite } from './journal-sqlite';

/** TEST ONLY. The coordination tables, with the same unique keys the live database enforces. */
function fakeDatabase() {
  const { db, adapter } = openJournalSqlite();
  const requests: string[] = [];
  let down = false;
  const guarded: JournalDatabase = {
    prepare(sql: string) {
      requests.push(sql);
      if (down) throw new Error('database unavailable');
      return adapter.prepare(sql);
    },
    batch: statements => adapter.batch!(statements),
  };
  const client = createJournalClient(guarded);
  const read = (name: string) => db.prepare(`SELECT * FROM ${name}`).all();
  return {
    client,
    requests,
    get tables() {
      return {
        api_jobs: read('api_jobs') as Record<string, unknown>[],
        api_attempts: read('api_attempts') as Record<string, unknown>[],
        provider_limits: read('provider_limits') as Record<string, unknown>[],
        dispatch_leases: read('dispatch_leases') as Record<string, unknown>[],
      };
    },
    setDown(value: boolean) { down = value; },
    close() { db.close(); },
  };
}
const owner = 'ab'.repeat(16);
const jobRow = (jobId: string, idempotency: string) => ({
  job_id: jobId, idempotency_key: idempotency, mission_id: 'mission-1', task_id: 'task-1', owner_id: owner,
  provider_id: 'exa-mcp', connection_id: 'connection-1', connection_revision: '1', tool_digest: 'digest',
  state: 'dispatched', priority: 0, enqueued_at: '2026-10-17 20:00:00', changed_at: '2026-10-17 20:00:00',
});

const sqlTime = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const connection = (id = 'connection-1'): Connection => ({ ...taskContext().connection, id, providerId: 'exa-mcp' });
const tool = taskContext().tool;
let invocation = 0;
const dispatch = (deadlineInMs = 60_000): DispatchContext => ({ invocationId: `invocation-${++invocation}`, missionId: 'mission-1', taskId: `task-${invocation}`, agentId: 'agent-1', ownerId: 'verified-admin', deadlineAt: Date.now() + deadlineInMs });
const permit = (context: DispatchContext, beforeDispatch = async () => {}) => ({ signal: new AbortController().signal, dispatch: context, beforeDispatch });
async function limit(database: ReturnType<typeof fakeDatabase>, connectionId: string, maxInFlight: number, cooldownSeconds = 0, enabled = 1) {
  const written = await database.client.insert('provider_limits', { connection_id: connectionId, provider_id: 'exa-mcp', max_in_flight: maxInFlight, cooldown_seconds: cooldownSeconds, enabled, config_revision: 1 });
  assert.equal(written.ok, true);
}

test('dispatch coordination follows the journal binding and ignores NoCodeBackend settings', () => {
  setJournalDatabaseForTests(null);
  process.env.NOCODEBACKEND_API_KEY = 'granted';
  process.env.NCB_SECRET_KEY = 'documented';
  process.env.NCB_DATA_API_URL = 'https://data.tracegrid.ai';
  assert.deepEqual(dispatchCoordinationStatus(), { store: 'Trace Grid DB', configured: false });
  const bound = openJournalSqlite();
  setJournalDatabaseForTests(bound.adapter);
  assert.deepEqual(dispatchCoordinationStatus(), { store: 'Trace Grid DB', configured: true });
  delete process.env.NOCODEBACKEND_API_KEY;
  delete process.env.NCB_SECRET_KEY;
  delete process.env.NCB_DATA_API_URL;
  setJournalDatabaseForTests(undefined);
  bound.db.close();
});

test('the journal client keeps unique keys and does not call NoCodeBackend', async () => {
  const database = fakeDatabase();
  const client = database.client;
  const job = await client.create('api_jobs', jobRow('job-1', 'invocation:job-1'));
  assert.equal(job.ok, true);
  assert.equal(job.id! > 0, true);
  assert.equal((await client.create('api_jobs', jobRow('job-1', 'invocation:other'))).constraint, 'uq_api_jobs_job_id');
  const second = await client.create('api_jobs', jobRow('job-2', 'invocation:job-2'));
  assert.equal(second.ok, true);
  assert.deepEqual(await client.insert('dispatch_leases', { lease_id: 'lease-a', connection_id: 'connection-1', slot: 0, job_id: job.id, worker_id: 'worker', expires_at: '2026-10-17 20:05:00' }), { ok: true });
  assert.equal((await client.insert('dispatch_leases', { lease_id: 'lease-b', connection_id: 'connection-1', slot: 1, job_id: job.id, worker_id: 'worker', expires_at: '2026-10-17 20:05:00' })).constraint, 'uq_dispatch_leases_job');
  assert.equal((await client.insert('dispatch_leases', { lease_id: 'lease-c', connection_id: 'connection-1', slot: 0, job_id: second.id, worker_id: 'worker', expires_at: '2026-10-17 20:05:00' })).constraint, 'uq_dispatch_leases_slot');
  assert.equal((await client.insert('dispatch_leases', { lease_id: 'lease-d', connection_id: 'connection-1', slot: 2, job_id: 42, worker_id: 'worker', expires_at: '2026-10-17 20:05:00' })).reason, 'missing_parent');
  assert.equal(await client.remove('dispatch_leases', 999), 'missing');
  assert.equal(database.requests.some(sql => sql.includes('data.tracegrid.ai')), false);
  const refused = await client.create('api_jobs', { ...jobRow('job-3', 'invocation:job-3'), owner_id: 'person@example.com', api_key: 'do-not-store' });
  assert.equal(refused.ok, false);
  assert.equal(JSON.stringify(refused).includes('person@example.com'), false);
  assert.equal(JSON.stringify(refused).includes('do-not-store'), false);
  database.close();
});

test('a connection without an enabled limit is recorded but never held back', async () => {
  const database = fakeDatabase();
  await limit(database, 'connection-1', 1, 0, 0);
  const coordinator = createDispatchCoordinator(database.client);
  const context = dispatch();
  const lease = await coordinator.acquire({ connection: connection(), tool, dispatch: context, signal: new AbortController().signal });
  assert(lease && !lease.slot);
  const [job] = database.tables.api_jobs;
  assert.equal(job.state, 'dispatched');
  assert.equal(job.idempotency_key, `invocation:${context.invocationId}`);
  assert.equal(job.connection_id, 'connection-1');
  assert.equal(job.provider_id, 'exa-mcp');
  assert.match(String(job.owner_id), /^[0-9a-f]{32}$/);
  assert.notEqual(job.owner_id, 'verified-admin');
  await coordinator.release(lease, { outcome: 'succeeded', providerRequestRef: 'req-1' });
  assert.equal(database.tables.api_jobs[0].state, 'succeeded');
  assert.deepEqual(database.tables.api_attempts.map(row => [row.outcome, row.provider_request_ref, row.job_id]), [['succeeded', 'req-1', job.id]]);
  assert.equal(database.tables.dispatch_leases.length, 0);
});

test('an enabled limit keeps concurrent calls within max_in_flight across workers, even with stale list reads', async () => {
  const database = fakeDatabase();
  await limit(database, 'connection-1', 2);
  const workers = [0, 1, 2].map(() => createDispatchCoordinator(database.client, { maxWaitMs: 10_000 }));
  let inFlight = 0, peak = 0, calls = 0;
  const provider: ToolAdapter = {
    async check(_connection, tools) { return { tools }; },
    async execute(_connection, _tool, _args, grant) {
      await grant.beforeDispatch();
      inFlight++; peak = Math.max(peak, inFlight); calls++;
      assert(database.tables.dispatch_leases.length <= 2);
      await new Promise(resolve => setTimeout(resolve, 25));
      inFlight--;
      return { data: { ok: true }, externalRequestReference: `req-${calls}` };
    },
  };
  const adapters = workers.map(worker => coordinateAdapters({ mcp: provider, api: provider, managed: provider }, worker));
  const results = await Promise.all(Array.from({ length: 9 }, (_, index) => adapters[index % 3].mcp.execute(connection(), tool, { query: 'public records' }, permit(dispatch()))));
  assert.equal(results.length, 9);
  assert.equal(calls, 9);
  assert.equal(peak, 2);
  assert.equal(database.tables.dispatch_leases.length, 0);
  assert.deepEqual([...new Set(database.tables.api_jobs.map(row => row.state))], ['succeeded']);
  assert.equal(database.tables.api_attempts.filter(row => row.outcome === 'succeeded').length, 9);
});

test('a full limit sends no request once the wait would eat into the call, and says so', async () => {
  const database = fakeDatabase();
  await limit(database, 'connection-1', 1);
  const client = database.client;
  const holder = createDispatchCoordinator(client, { workerId: 'holder' });
  await holder.acquire({ connection: connection(), tool, dispatch: dispatch(), signal: new AbortController().signal });
  const waiting = createDispatchCoordinator(client);
  let sent = false;
  const provider: ToolAdapter = { async check(_c, tools) { return { tools }; }, async execute(_c, _t, _a, grant) { await grant.beforeDispatch(); sent = true; return { data: {} }; } };
  const adapters = coordinateAdapters({ mcp: provider, api: provider, managed: provider }, waiting);
  await assert.rejects(adapters.mcp.execute(connection(), tool, {}, permit(dispatch(8_600))), (error: unknown) => error instanceof RuntimeFailure && error.code === 'task_busy' && /sent no request/.test(error.message));
  assert.equal(sent, false);
  assert.equal(database.tables.api_jobs.at(-1)?.state, 'cancelled');
  assert.equal(database.tables.dispatch_leases.length, 1);
});

test('an expired lease is reclaimed by its row ID, and a live lease is never removed', async () => {
  const database = fakeDatabase();
  await limit(database, 'connection-1', 1);
  const client = database.client;
  await client.rows('dispatch_leases', { connection_id: 'connection-1' });
  const crashed = await client.create('api_jobs', jobRow('crashed', 'crashed'));
  assert(crashed.ok);
  await client.insert('dispatch_leases', { lease_id: 'stale', connection_id: 'connection-1', slot: 0, job_id: crashed.id, worker_id: 'gone', expires_at: sqlTime(Date.now() - 5_000) });
  const coordinator = createDispatchCoordinator(client);
  const lease = await coordinator.acquire({ connection: connection(), tool, dispatch: dispatch(), signal: new AbortController().signal });
  assert.equal(lease?.slot?.slot, 0);
  assert.deepEqual(database.tables.dispatch_leases.map(row => row.lease_id), [lease?.slot?.leaseId]);
  const other = createDispatchCoordinator(client);
  await assert.rejects(other.acquire({ connection: connection(), tool, dispatch: dispatch(8_400), signal: new AbortController().signal }), { code: 'task_busy' });
  assert.deepEqual(database.tables.dispatch_leases.map(row => row.lease_id), [lease?.slot?.leaseId]);
});

test('a rate-limited call holds its slot through the configured cooldown and records when it ends', async () => {
  const database = fakeDatabase();
  await limit(database, 'connection-1', 1, 30);
  const client = database.client;
  const coordinator = createDispatchCoordinator(client);
  const provider: ToolAdapter = { async check(_c, tools) { return { tools }; }, async execute(_c, _t, _a, grant) { await grant.beforeDispatch(); throw new RuntimeFailure('provider_error', 'The API operation returned HTTP 429.', 502); } };
  const adapters = coordinateAdapters({ mcp: provider, api: provider, managed: provider }, coordinator);
  const before = Date.now();
  await assert.rejects(adapters.api.execute(connection(), tool, {}, permit(dispatch())), { code: 'provider_error' });
  const [attempt] = database.tables.api_attempts;
  assert.deepEqual([attempt.outcome, attempt.http_status, attempt.failure_code], ['rate_limited', 429, 'provider_error']);
  const [held] = database.tables.dispatch_leases;
  assert(String(held.expires_at) >= sqlTime(before + 29_000));
  assert.equal(attempt.retry_after_at, held.expires_at);
  await assert.rejects(createDispatchCoordinator(client).acquire({ connection: connection(), tool, dispatch: dispatch(8_400), signal: new AbortController().signal }), { code: 'task_busy' });
  assert.deepEqual(dispatchOutcome(new RuntimeFailure('timeout', 'x', 504)), { outcome: 'uncertain', failureCode: 'timeout' });
});

test('when the database is unreachable the provider call is not sent', async () => {
  const database = fakeDatabase();
  database.setDown(true);
  const coordinator = createDispatchCoordinator(database.client, { outageMs: 60_000 });
  let calls = 0;
  const provider: ToolAdapter = { async check(_c, tools) { return { tools }; }, async execute(_c, _t, _a, grant) { await grant.beforeDispatch(); calls++; return { data: { ok: true } }; } };
  const adapters = coordinateAdapters({ mcp: provider, api: provider, managed: provider }, coordinator);
  await assert.rejects(adapters.mcp.execute(connection(), tool, {}, permit(dispatch())), /was not recorded/);
  const attempted = database.requests.length;
  assert(attempted >= 1);
  await assert.rejects(adapters.mcp.execute(connection(), tool, {}, permit(dispatch())), /was not recorded/);
  assert.equal(calls, 0);
  assert.equal(database.requests.length, attempted);
});

test('a direct API call is not sent when the journal cannot record it', async () => {
  const database = fakeDatabase();
  database.setDown(true);
  const coordinator = createDispatchCoordinator(database.client);
  let sent = false;
  await assert.rejects(withApiCoordination('google-fact-check', 'claims-search', async () => { sent = true; return 'sent'; }, { coordinator }), /was not recorded/);
  assert.equal(sent, false);
  database.setDown(false);
  const restored = createDispatchCoordinator(database.client);
  assert.equal(await withApiCoordination('google-fact-check', 'claims-search', async () => {
    assert.equal(database.tables.api_jobs.length, 1, 'the job exists before the outbound callback starts');
    assert.equal(database.tables.api_jobs[0].state, 'dispatched');
    return 'sent';
  }, { coordinator: restored }), 'sent');
  await assert.rejects(withApiCoordination('google-fact-check', 'claims-search', async () => { sent = true; }, { coordinator: null }), /not configured.*nothing was sent/);
  assert.equal(sent, false);
  assert.equal(database.tables.api_jobs.length, 1);
  assert.equal(database.tables.api_attempts[0].outcome, 'succeeded');
});

test('shared HTTP transport refuses dispatch when its job cannot be recorded', async () => {
  const { createSafeTransport } = await import('../lib/tracegrid/runtime/network');
  const original = globalThis.fetch;
  const previous = process.env.NODE_TEST_CONTEXT;
  const database = fakeDatabase();
  database.setDown(true);
  setJournalDatabaseForTests(database.client ? undefined : undefined);
  const opened = openJournalSqlite();
  let down = true;
  const guarded: JournalDatabase = {
    prepare(sql: string) {
      database.requests.push(sql);
      if (down) throw new Error('database unavailable');
      return opened.adapter.prepare(sql);
    },
    batch: statements => opened.adapter.batch!(statements),
  };
  setJournalDatabaseForTests(guarded);
  let fetches = 0;
  globalThis.fetch = async () => { fetches += 1; throw new Error('provider fetch must not run'); };
  delete process.env.NODE_TEST_CONTEXT;
  const transport = createSafeTransport('https://example.org', ['https://example.org'], {});
  try {
    await assert.rejects(transport.fetch('https://example.org/public', { method: 'GET' }), /was not recorded/);
    assert(database.requests.length > 0, 'the transport attempted recording before any HTTP dispatch');
    assert.equal(fetches, 0);
    assert.equal(database.requests.some(sql => sql.includes('data.tracegrid.ai')), false);
  } finally {
    await transport.close();
    globalThis.fetch = original;
    setJournalDatabaseForTests(undefined);
    if (previous === undefined) delete process.env.NODE_TEST_CONTEXT;
    else process.env.NODE_TEST_CONTEXT = previous;
    opened.db.close();
    database.close();
  }
});

test('existing dispatch checks run first; a refusal reaches no database and no provider', async () => {
  const database = fakeDatabase();
  const coordinator = createDispatchCoordinator(database.client);
  let sent = false;
  const provider: ToolAdapter = { async check(_c, tools) { return { tools }; }, async execute(_c, _t, _a, grant) { await grant.beforeDispatch(); sent = true; return { data: {} }; } };
  const adapters = coordinateAdapters({ mcp: provider, api: provider, managed: provider }, coordinator);
  await assert.rejects(adapters.mcp.execute(connection(), tool, {}, permit(dispatch(), async () => { throw new RuntimeFailure('permission_denied', 'Grant revoked.', 403); })), { code: 'permission_denied' });
  assert.equal(sent, false);
  assert.equal(database.requests.length, 0);
  const unavailable = coordinateAdapters({ mcp: provider, api: provider, managed: provider }, null);
  await assert.rejects(unavailable.mcp.execute(connection(), tool, {}, permit(dispatch())), /not configured.*nothing was sent/);
  await assert.rejects(unavailable.mcp.check(connection(), []), /not configured.*nothing was sent/);
  assert.equal(sent, false);
});

test('the runtime records each invocation against its mission and task without storing the account identity', async () => {
  const database = fakeDatabase();
  const repository = controlledStore();
  const provider: ToolAdapter = { async check(_c, tools) { return { tools }; }, async execute(_c, _t, _a, grant) { await grant.beforeDispatch(); return { data: { records: ['public'] }, externalRequestReference: 'provider-req' }; } };
  const adapters = coordinateAdapters({ mcp: provider, api: provider, managed: provider }, createDispatchCoordinator(database.client));
  const runtime = createAgentRuntime({ identity: { authenticate: async () => administrator }, store: repository.store, adapters });
  const record = await runtime.execute('task-1');
  assert.equal(record.status, 'succeeded');
  const [job] = database.tables.api_jobs;
  assert.deepEqual([job.job_id, job.mission_id, job.task_id, job.connection_id, job.state], [record.id, 'mission-1', 'task-1', 'connection-1', 'succeeded']);
  assert.equal(job.tool_digest, taskContext().tool.schemaDigest);
  assert(!JSON.stringify(database.tables).includes(administrator.subject) && !JSON.stringify(database.tables).includes(administrator.email));
  assert.equal(database.tables.api_attempts[0].provider_request_ref, 'provider-req');
});

test('every runtime path shares the coordinated adapters', () => {
  const bootstrap = readFileSync('lib/tracegrid/runtime/bootstrap.ts', 'utf8');
  assert.match(bootstrap, /export const externalAdapters = coordinateAdapters\(createAdapters\(/);
  assert.match(bootstrap, /dispatchCoordination: dispatchCoordinationStatus\(\)/);
  assert.match(readFileSync('app/api/missions/route.ts', 'utf8'), /adapters:externalAdapters/);
});

test('the administrator readiness check reads Trace Grid DB and fails closed when it is missing', async () => {
  const opened = openJournalSqlite();
  setJournalDatabaseForTests(opened.adapter);
  const client = createJournalClient(opened.adapter);
  assert.equal((await client.insert('provider_limits', { connection_id: 'connection-1', provider_id: 'exa-mcp', max_in_flight: 2, cooldown_seconds: 0, enabled: 1, config_revision: 1 })).ok, true);
  assert.equal((await client.insert('provider_limits', { connection_id: 'connection-2', provider_id: 'exa-mcp', max_in_flight: 1, cooldown_seconds: 0, enabled: 0, config_revision: 1 })).ok, true);
  const healthy = await dispatchCoordinationHealth();
  assert.deepEqual(healthy, { store: 'Trace Grid DB', configured: true, reachable: true, enabledLimits: 1 });
  setJournalDatabaseForTests(null);
  assert.deepEqual(await dispatchCoordinationHealth(), { store: 'Trace Grid DB', configured: false });
  setJournalDatabaseForTests(undefined);
  opened.db.close();
  const bootstrap = readFileSync('lib/tracegrid/runtime/bootstrap.ts', 'utf8');
  assert.match(bootstrap, /administrativeView\(identity\)\?dispatchCoordinationHealth\(\)/);
  assert.match(bootstrap, /dispatchCoordination:await coordination/);
});
