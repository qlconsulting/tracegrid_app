import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createAgentRuntime } from '../lib/tracegrid/runtime/engine';
import { RuntimeFailure, type Connection, type DispatchContext, type ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import { createNocodebackendClient, nocodebackendConfiguration, NOCODEBACKEND_DATA_URL, NOCODEBACKEND_INSTANCE, type NocodebackendRow } from '../lib/tracegrid/runtime/nocodebackend';
import { coordinateAdapters, createDispatchCoordinator, dispatchCoordinationHealth, dispatchCoordinationStatus, dispatchOutcome } from '../lib/tracegrid/runtime/dispatch-coordination';
import { withApiCoordination } from '../lib/tracegrid/runtime/api-call';
import { administrator, controlledStore, taskContext } from './runtime-fixtures';

const SECRET = 'controlled-database-secret';
const config = { instance: NOCODEBACKEND_INSTANCE, dataUrl: NOCODEBACKEND_DATA_URL, secret: SECRET };
const UNIQUE: Record<string, [string[], string][]> = {
  api_jobs: [[['job_id'], 'uq_api_jobs_job_id'], [['idempotency_key'], 'uq_api_jobs_idempotency']],
  api_attempts: [[['attempt_id'], 'uq_api_attempts_attempt_id']],
  provider_limits: [[['connection_id'], 'uq_provider_limits_connection']],
  dispatch_leases: [[['lease_id'], 'uq_dispatch_leases_lease_id'], [['job_id'], 'uq_dispatch_leases_job'], [['connection_id', 'slot'], 'uq_dispatch_leases_slot']],
};

/** TEST ONLY. Mirrors the live 777726_tracegrid_1 Data API: its keys, response shapes, and its uncleared list-read cache. */
function fakeDatabase(options: { staleMs?: number } = {}) {
  const tables: Record<string, NocodebackendRow[]> = { api_jobs: [], api_attempts: [], provider_limits: [], dispatch_leases: [] };
  const requests: { method: string; url: string; authorization: string | null; body: string }[] = [];
  const cache = new Map<string, { at: number; text: string }>();
  let nextId = 1, down = false;
  function insert(table: string, record: Record<string, unknown>): { id: number } | { error: string } {
    for (const [columns, key] of UNIQUE[table]) {
      if (tables[table].some(row => columns.every(column => row[column] === record[column]))) return { error: `Duplicate entry '${columns.map(column => record[column]).join('-')}' for key '${key}'` };
    }
    if (['dispatch_leases', 'api_attempts'].includes(table) && !tables.api_jobs.some(row => row.id === record.job_id)) return { error: 'Cannot add or update a child row: a foreign key constraint fails' };
    const row = { ...record, id: nextId++ } as NocodebackendRow;
    tables[table].push(row);
    return { id: row.id };
  }
  const matches = (row: NocodebackendRow, query: URLSearchParams) => [...query].every(([name, value]) => {
    if (['Instance', 'limit', 'page', 'sort', 'order'].includes(name)) return true;
    const [, column, operator] = /^([a-z_]+)(?:\[([a-z]+)\])?$/.exec(name)!;
    const cell = row[column];
    if (operator === 'lt') return String(cell) < value;
    if (operator === 'gt') return Number(cell) > Number(value);
    return String(cell) === value;
  });
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET', body = typeof init?.body === 'string' ? init.body : '';
    const authorization = new Headers(init?.headers).get('authorization');
    requests.push({ method, url: url.href, authorization, body });
    if (down) throw new TypeError('fetch failed');
    assert.equal(init?.redirect, 'manual');
    if (authorization !== `Bearer ${SECRET}`) return Response.json({ status: 'failed', error: 'Invalid secret_key.' }, { status: 403 });
    const parts = url.pathname.split('/').filter(Boolean);
    const payload = body ? JSON.parse(body) : undefined;
    if (parts[0] === 'create') {
      const created = insert(parts[1], payload);
      return 'id' in created ? Response.json({ status: 'success', message: 'Record created successfully', id: created.id }, { status: 201 }) : Response.json({ status: 'failed', error: 'Error creating record.' }, { status: 500 });
    }
    if (parts[0] === 'bulk' && parts[1] === 'create') {
      const created = insert(parts[2], payload.records[0]);
      return 'id' in created ? Response.json({ status: 'success', summary: { total: 1, succeeded: 1, failed: 0 } }, { status: 207 }) : Response.json({ status: 'failed', error: created.error }, { status: 500 });
    }
    if (parts[0] === 'read') {
      const cached = cache.get(url.href);
      if (options.staleMs && cached && Date.now() - cached.at < options.staleMs) return new Response(cached.text, { status: 200 });
      const text = JSON.stringify({ status: 'success', data: tables[parts[1]].filter(row => matches(row, url.searchParams)).map(row => ({ ...row })) });
      cache.set(url.href, { at: Date.now(), text });
      return new Response(text, { status: 200 });
    }
    const row = tables[parts[1]]?.find(item => item.id === Number(parts[2]));
    if (!row) return Response.json({ status: 'failed', message: 'Record not found or secret_key is incorrect' }, { status: 404 });
    if (parts[0] === 'update') { Object.assign(row, payload); return Response.json({ status: 'success', message: 'Record updated successfully' }); }
    tables[parts[1]] = tables[parts[1]].filter(item => item !== row);
    if (parts[1] === 'api_jobs') for (const child of ['dispatch_leases', 'api_attempts']) tables[child] = tables[child].filter(item => item.job_id !== row.id);
    return Response.json({ status: 'success' });
  };
  return { fetch, tables, requests, setDown(value: boolean) { down = value; } };
}

const sqlTime = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const connection = (id = 'connection-1'): Connection => ({ ...taskContext().connection, id, providerId: 'exa-mcp' });
const tool = taskContext().tool;
let invocation = 0;
const dispatch = (deadlineInMs = 60_000): DispatchContext => ({ invocationId: `invocation-${++invocation}`, missionId: 'mission-1', taskId: `task-${invocation}`, agentId: 'agent-1', ownerId: 'verified-admin', deadlineAt: Date.now() + deadlineInMs });
const permit = (context: DispatchContext, beforeDispatch = async () => {}) => ({ signal: new AbortController().signal, dispatch: context, beforeDispatch });
function limit(database: ReturnType<typeof fakeDatabase>, connectionId: string, maxInFlight: number, cooldownSeconds = 0, enabled = 1) {
  database.tables.provider_limits.push({ id: 900 + database.tables.provider_limits.length, connection_id: connectionId, provider_id: 'exa-mcp', max_in_flight: maxInFlight, cooldown_seconds: cooldownSeconds, enabled, config_revision: 1 });
}

test('configuration uses the Teable grant first and sends the secret only to the TraceGrid data hosts', () => {
  assert.equal(nocodebackendConfiguration({}), null);
  assert.deepEqual(nocodebackendConfiguration({ NOCODEBACKEND_API_KEY: 'granted', NCB_SECRET_KEY: 'documented' }), { instance: '777726_tracegrid_1', dataUrl: 'https://data.tracegrid.ai', secret: 'granted' });
  assert.equal(nocodebackendConfiguration({ TRACEGRID_NOCODEBACKEND_API_KEY: 'previous-database' }), null, 'the previous database key is not used');
  assert.equal(nocodebackendConfiguration({ NCB_SECRET_KEY: 'database-scoped' })?.secret, 'database-scoped');
  assert.equal(nocodebackendConfiguration({ NCB_SECRET_KEY: 'documented', NCB_DATA_API_URL: 'https://app.nocodebackend.com/api/data/' })?.dataUrl, 'https://app.nocodebackend.com/api/data');
  for (const dataUrl of ['https://evil.example.com', 'http://data.tracegrid.ai', 'https://data.tracegrid.ai:8443', 'https://data.tracegrid.ai?x=1', 'not a url']) assert.equal(nocodebackendConfiguration({ NCB_SECRET_KEY: 's', NCB_DATA_API_URL: dataUrl }), null, dataUrl);
  assert.equal(nocodebackendConfiguration({ NCB_SECRET_KEY: 's', NCB_INSTANCE: '../other' }), null);
  assert.equal(nocodebackendConfiguration({ NCB_SECRET_KEY: 's', NCB_INSTANCE: '777726_tracegrid' }), null);
  assert.equal(nocodebackendConfiguration({ NCB_SECRET_KEY: 's', NCB_INSTANCE: 'another_database' }), null);
  assert.equal(nocodebackendConfiguration({ NCB_SECRET_KEY: 'two words' }), null);
  assert.deepEqual(dispatchCoordinationStatus({ NOCODEBACKEND_API_KEY: 'granted' }), { store: 'NoCodeBackend', configured: true, instance: '777726_tracegrid_1', host: 'data.tracegrid.ai' });
  assert.deepEqual(dispatchCoordinationStatus({}), { store: 'NoCodeBackend', configured: false });
});

test('the client names the refusing key, and the secret travels only in the Authorization header', async () => {
  const database = fakeDatabase();
  const client = createNocodebackendClient(config, { fetch: database.fetch });
  const job = await client.create('api_jobs', { job_id: 'j', idempotency_key: 'k' });
  assert.deepEqual(job, { ok: true, id: 1 });
  assert.deepEqual(await client.create('api_jobs', { job_id: 'j', idempotency_key: 'k2' }), { ok: false, reason: 'rejected', status: 500 });
  assert.deepEqual(await client.insert('dispatch_leases', { lease_id: 'a', connection_id: 'c', slot: 0, job_id: 1 }), { ok: true });
  assert.deepEqual(await client.insert('dispatch_leases', { lease_id: 'b', connection_id: 'c', slot: 0, job_id: 1 }), { ok: false, reason: 'conflict', constraint: 'uq_dispatch_leases_job' });
  assert.deepEqual(await client.insert('dispatch_leases', { lease_id: 'c', connection_id: 'c', slot: 1, job_id: 42 }), { ok: false, reason: 'missing_parent' });
  assert.equal(await client.remove('dispatch_leases', 999), 'missing');
  for (const request of database.requests) {
    assert.equal(request.authorization, `Bearer ${SECRET}`);
    assert(!request.url.includes(SECRET) && !request.body.includes(SECRET));
    assert.equal(new URL(request.url).searchParams.get('Instance'), '777726_tracegrid_1');
  }
  const wrongKey = createNocodebackendClient({ ...config, secret: 'revoked' }, { fetch: database.fetch });
  // A refused key still reads as unavailable to the dispatcher; the status lets a caller name the refusal.
  assert.deepEqual(await wrongKey.create('api_jobs', { job_id: 'x' }), { ok: false, reason: 'unavailable', status: 403 });
});

test('a connection without an enabled limit is recorded but never held back', async () => {
  const database = fakeDatabase();
  limit(database, 'connection-1', 1, 0, 0);
  const coordinator = createDispatchCoordinator(createNocodebackendClient(config, { fetch: database.fetch }));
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
  const database = fakeDatabase({ staleMs: 60_000 });
  limit(database, 'connection-1', 2);
  const workers = [0, 1, 2].map(() => createDispatchCoordinator(createNocodebackendClient(config, { fetch: database.fetch }), { maxWaitMs: 10_000 }));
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
  limit(database, 'connection-1', 1);
  const client = createNocodebackendClient(config, { fetch: database.fetch });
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
  const database = fakeDatabase({ staleMs: 60_000 });
  limit(database, 'connection-1', 1);
  const client = createNocodebackendClient(config, { fetch: database.fetch });
  await client.rows('dispatch_leases', { connection_id: 'connection-1' });
  const crashed = await client.create('api_jobs', { job_id: 'crashed', idempotency_key: 'crashed' });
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
  limit(database, 'connection-1', 1, 30);
  const client = createNocodebackendClient(config, { fetch: database.fetch });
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
  const coordinator = createDispatchCoordinator(createNocodebackendClient(config, { fetch: database.fetch }), { outageMs: 60_000 });
  let calls = 0;
  const provider: ToolAdapter = { async check(_c, tools) { return { tools }; }, async execute(_c, _t, _a, grant) { await grant.beforeDispatch(); calls++; return { data: { ok: true } }; } };
  const adapters = coordinateAdapters({ mcp: provider, api: provider, managed: provider }, coordinator);
  await assert.rejects(adapters.mcp.execute(connection(), tool, {}, permit(dispatch())), /NoCodeBackend did not record this API call/);
  const attempted = database.requests.length;
  assert(attempted >= 1);
  await assert.rejects(adapters.mcp.execute(connection(), tool, {}, permit(dispatch())), /NoCodeBackend did not record this API call/);
  assert.equal(calls, 0);
  assert.equal(database.requests.length, attempted);
});

test('a direct API call is not sent when NoCodeBackend cannot record it', async () => {
  const database = fakeDatabase();
  database.setDown(true);
  const coordinator = createDispatchCoordinator(createNocodebackendClient(config, { fetch: database.fetch }));
  let sent = false;
  await assert.rejects(withApiCoordination('google-fact-check', 'claims-search', async () => { sent = true; return 'sent'; }, { coordinator }), /did not record this API call/);
  assert.equal(sent, false);
  database.setDown(false);
  const restored = createDispatchCoordinator(createNocodebackendClient(config, { fetch: database.fetch }));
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
  const previous = { NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT, NOCODEBACKEND_API_KEY: process.env.NOCODEBACKEND_API_KEY, NCB_DATA_API_URL: process.env.NCB_DATA_API_URL, NCB_INSTANCE: process.env.NCB_INSTANCE };
  const database = fakeDatabase(); database.setDown(true);
  globalThis.fetch = database.fetch;
  delete process.env.NODE_TEST_CONTEXT;
  process.env.NOCODEBACKEND_API_KEY = SECRET;
  process.env.NCB_DATA_API_URL = NOCODEBACKEND_DATA_URL;
  process.env.NCB_INSTANCE = NOCODEBACKEND_INSTANCE;
  const transport = createSafeTransport('https://example.org', ['https://example.org'], {});
  try {
    await assert.rejects(transport.fetch('https://example.org/public', { method: 'GET' }), /did not record this API call/);
    assert(database.requests.length > 0, 'the transport attempted recording before any HTTP dispatch');
    assert(database.requests.every(request => new URL(request.url).hostname === 'data.tracegrid.ai'));
  } finally {
    await transport.close(); globalThis.fetch = original;
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});

test('existing dispatch checks run first; a refusal reaches no database and no provider', async () => {
  const database = fakeDatabase();
  const coordinator = createDispatchCoordinator(createNocodebackendClient(config, { fetch: database.fetch }));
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
  const adapters = coordinateAdapters({ mcp: provider, api: provider, managed: provider }, createDispatchCoordinator(createNocodebackendClient(config, { fetch: database.fetch })));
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

test('the administrator readiness check proves the granted key opens the database without revealing it', async () => {
  const database = fakeDatabase();
  limit(database, 'connection-1', 2);
  limit(database, 'connection-2', 1, 0, 0);
  const healthy = await dispatchCoordinationHealth({ NOCODEBACKEND_API_KEY: SECRET }, database.fetch);
  assert.deepEqual(healthy, { store: 'NoCodeBackend', configured: true, instance: '777726_tracegrid_1', host: 'data.tracegrid.ai', reachable: true, enabledLimits: 1 });
  const refused = await dispatchCoordinationHealth({ NOCODEBACKEND_API_KEY: 'account-key-not-database-key' }, database.fetch);
  assert.equal(refused.configured && 'reachable' in refused && refused.reachable, false);
  assert(!JSON.stringify(refused).includes('account-key-not-database-key'));
  assert.deepEqual(await dispatchCoordinationHealth({}, database.fetch), { store: 'NoCodeBackend', configured: false });
  const bootstrap = readFileSync('lib/tracegrid/runtime/bootstrap.ts', 'utf8');
  assert.match(bootstrap, /administrativeView\(identity\)\?dispatchCoordinationHealth\(\)/);
  assert.match(bootstrap, /dispatchCoordination:await coordination/);
});
