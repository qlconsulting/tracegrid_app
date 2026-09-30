/**
 * Live verification of provider dispatch coordination on the TraceGrid NoCodeBackend database.
 * Uses only clearly named verification rows on throwaway connection IDs, sends no provider request, and deletes
 * everything it created. Exits non-zero when an invariant fails.
 *
 *   pnpm ncb:verify
 */
import { randomUUID } from 'node:crypto';
import { RuntimeFailure, type Connection, type DispatchContext, type ToolAdapter, type ToolDefinition } from '../lib/tracegrid/runtime/contracts';
import { createNocodebackendClient, nocodebackendConfiguration } from '../lib/tracegrid/runtime/nocodebackend';
import { coordinateAdapters, createDispatchCoordinator } from '../lib/tracegrid/runtime/dispatch-coordination';

async function main() {
  const configuration = nocodebackendConfiguration();
  if (!configuration) {
    console.error('NoCodeBackend is not configured: grant TRACEGRID_NOCODEBACKEND_API_KEY (or set NCB_SECRET_KEY).');
    process.exitCode = 2;
    return;
  }
  const client = createNocodebackendClient(configuration);
  const run = `verification-${Date.now()}`;
  const connections = { limited: `${run}-limited`, single: `${run}-single`, cooldown: `${run}-cooldown`, ungated: `${run}-ungated` };
  const sqlTime = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  const failures: string[] = [];
  const check = (condition: boolean, message: string) => { if (!condition) failures.push(message); };
  const report: Record<string, unknown> = { instance: configuration.instance, host: new URL(configuration.dataUrl).hostname };

  const connection = (id: string): Connection => ({ id, name: 'Coordination verification', kind: 'api', transport: 'https-json', endpoint: 'https://verification.invalid', enabled: true, credential: { kind: 'none' }, revision: 1, health: 'Connected', lastCheckedAt: new Date().toISOString(), error: null, providerId: 'verification' } as unknown as Connection);
  const tool = { id: 'verification-tool', schemaDigest: 'verification' } as ToolDefinition;
  let sequence = 0;
  const dispatch = (deadlineInMs = 60_000): DispatchContext => ({ invocationId: `${run}-${++sequence}`, missionId: 'tracegrid-coordination-verification', taskId: `${run}-task-${sequence}`, agentId: 'verification', ownerId: 'verification', deadlineAt: Date.now() + deadlineInMs });
  const limitIds: number[] = [];
  async function limit(connectionId: string, maxInFlight: number, cooldownSeconds = 0) {
    const created = await client.create('provider_limits', { connection_id: connectionId, provider_id: 'verification', max_in_flight: maxInFlight, cooldown_seconds: cooldownSeconds, enabled: 1, config_revision: 1, limit_source: 'pnpm ncb:verify (temporary)' });
    if (!created.ok || !created.id) throw new Error('Could not create a verification limit row.');
    limitIds.push(created.id);
  }

  try {
    await limit(connections.limited, 2);
    await limit(connections.single, 1);
    await limit(connections.cooldown, 1, 20);

    // Three coordinators stand in for three serverless instances sharing one provider connection limited to 2.
    let inFlight = 0, peak = 0, calls = 0;
    const provider: ToolAdapter = {
      async check(_connection, tools) { return { tools }; },
      async execute(_connection, _tool, _args, permit) {
        await permit.beforeDispatch();
        inFlight++; peak = Math.max(peak, inFlight); calls++;
        await new Promise(resolve => setTimeout(resolve, 300));
        inFlight--;
        return { data: { verified: true } };
      },
    };
    const workers = [0, 1, 2].map(() => coordinateAdapters({ mcp: provider, api: provider, managed: provider }, createDispatchCoordinator(client, { maxWaitMs: 20_000 })));
    const started = Date.now();
    const settled = await Promise.allSettled(Array.from({ length: 12 }, (_, index) => workers[index % 3].api.execute(connection(connections.limited), tool, {}, { signal: new AbortController().signal, dispatch: dispatch(), beforeDispatch: async () => {} })));
    report.concurrentWorkers = { calls, peakInFlight: peak, succeeded: settled.filter(item => item.status === 'fulfilled').length, elapsedMs: Date.now() - started };
    check(peak <= 2, `peak in-flight ${peak} exceeded the limit of 2`);
    check(peak === 2, 'the limit of 2 was never used in parallel');
    check(calls === 12 && settled.every(item => item.status === 'fulfilled'), 'not every coordinated call completed');

    // Thirty claims for one job: the unique job key admits exactly one.
    const job = await client.create('api_jobs', { job_id: `${run}-race`, idempotency_key: `${run}-race`, mission_id: 'tracegrid-coordination-verification', task_id: `${run}-race`, owner_id: 'verification', provider_id: 'verification', connection_id: connections.limited, tool_digest: 'verification', state: 'queued', enqueued_at: sqlTime(Date.now()), changed_at: sqlTime(Date.now()) });
    const race = await Promise.all(Array.from({ length: 30 }, (_, index) => client.insert('dispatch_leases', { lease_id: randomUUID(), connection_id: connections.limited, slot: 10 + (index % 5), job_id: job.id, worker_id: `racer-${index}`, expires_at: sqlTime(Date.now() + 60_000) })));
    report.sameJobRace = { attempts: 30, admitted: race.filter(item => item.ok).length, refusedByJobKey: race.filter(item => item.constraint === 'uq_dispatch_leases_job').length };
    check(race.filter(item => item.ok).length === 1, 'a job was claimed more than once or not at all');

    // Twelve waiting tasks against one slot that nobody releases: exactly one holds it, the rest send nothing.
    const holders = await Promise.allSettled(Array.from({ length: 12 }, () => createDispatchCoordinator(client).acquire({ connection: connection(connections.single), tool, dispatch: dispatch(9_500), signal: new AbortController().signal })));
    const held = holders.filter(item => item.status === 'fulfilled' && item.value?.slot).length;
    const busy = holders.filter(item => item.status === 'rejected' && item.reason instanceof RuntimeFailure && item.reason.code === 'task_busy').length;
    report.singleSlot = { tasks: 12, held, refusedWithoutSending: busy };
    check(held === 1 && busy === 11, `single slot admitted ${held} holders`);

    // A crashed worker's expired lease is reclaimed by row ID.
    for (const row of await client.rows('dispatch_leases', { connection_id: connections.single }, { fresh: true }) ?? []) await client.update('dispatch_leases', row.id, { expires_at: sqlTime(Date.now() - 1_000) });
    const reclaimed = await createDispatchCoordinator(client).acquire({ connection: connection(connections.single), tool, dispatch: dispatch(), signal: new AbortController().signal });
    report.expiredLease = { reclaimed: Boolean(reclaimed?.slot) };
    check(Boolean(reclaimed?.slot), 'an expired lease was not reclaimed');
    if (reclaimed) await createDispatchCoordinator(client).release(reclaimed, { outcome: 'succeeded' });

    // A rate-limited call holds its slot through the configured cooldown.
    const cooled = createDispatchCoordinator(client);
    const limited = await cooled.acquire({ connection: connection(connections.cooldown), tool, dispatch: dispatch(), signal: new AbortController().signal });
    if (limited) await cooled.release(limited, { outcome: 'rate_limited', httpStatus: 429, failureCode: 'provider_error' });
    const afterCooldown = await createDispatchCoordinator(client).acquire({ connection: connection(connections.cooldown), tool, dispatch: dispatch(9_000), signal: new AbortController().signal }).then(() => 'admitted', error => error instanceof RuntimeFailure ? error.code : 'error');
    report.rateLimitCooldown = { nextCallDuringCooldown: afterCooldown };
    check(afterCooldown === 'task_busy', 'a call was admitted during the rate-limit cooldown');

    // Without an enabled limit a call is only recorded. Measure what recording adds before and after each call.
    const timings: { before: number; after: number }[] = [];
    const recorder = createDispatchCoordinator(client);
    const timed: ToolAdapter = {
      async check(_connection, tools) { return { tools }; },
      async execute(_connection, _tool, _args, permit) {
        const start = performance.now(); await permit.beforeDispatch(); const before = performance.now() - start;
        await new Promise(resolve => setTimeout(resolve, 100));
        return { data: { before } };
      },
    };
    const recorded = coordinateAdapters({ mcp: timed, api: timed, managed: timed }, recorder);
    await Promise.all(Array.from({ length: 12 }, async () => {
      const start = performance.now();
      const output = await recorded.api.execute(connection(connections.ungated), tool, {}, { signal: new AbortController().signal, dispatch: dispatch(), beforeDispatch: async () => {} });
      const before = (output.data as { before: number }).before;
      timings.push({ before, after: performance.now() - start - before - 100 });
    }));
    const median = (values: number[]) => Math.round([...values].sort((x, y) => x - y)[Math.floor(values.length / 2)]);
    const ungatedAttempts = (await client.rows('api_jobs', { connection_id: connections.ungated }, { fresh: true }) ?? []).length;
    report.ungatedRecording = { calls: 12, jobsRecorded: ungatedAttempts, medianMsBeforeCall: median(timings.map(item => item.before)), medianMsAfterCall: median(timings.map(item => item.after)) };
    check(ungatedAttempts === 12, 'ungated calls were not all recorded');
  } finally {
    const removed: Record<string, number> = { jobs: 0, limits: 0 };
    for (const connectionId of Object.values(connections)) {
      for (let page = 0; page < 5; page++) {
        const jobs = await client.rows('api_jobs', { connection_id: connectionId }, { fresh: true }) ?? [];
        if (!jobs.length) break;
        for (const row of jobs) if (await client.remove('api_jobs', row.id) === 'deleted') removed.jobs++;
      }
    }
    for (const id of limitIds) if (await client.remove('provider_limits', id) === 'deleted') removed.limits++;
    const leftovers = (await Promise.all(Object.values(connections).map(async connectionId => [
      ...(await client.rows('api_jobs', { connection_id: connectionId }, { fresh: true }) ?? []),
      ...(await client.rows('dispatch_leases', { connection_id: connectionId }, { fresh: true }) ?? []),
      ...(await client.rows('provider_limits', { connection_id: connectionId }, { fresh: true }) ?? []),
    ]))).flat().length;
    report.cleanup = { ...removed, leftovers };
    check(leftovers === 0, `${leftovers} verification rows were left behind`);
    report.result = failures.length ? { failed: failures } : 'all invariants held';
    console.log(JSON.stringify(report, null, 1));
    process.exitCode = failures.length ? 1 : 0;
  }
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
