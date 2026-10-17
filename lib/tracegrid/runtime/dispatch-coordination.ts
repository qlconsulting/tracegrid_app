import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { RuntimeFailure, type Connection, type DispatchContext, type ToolAdapter, type ToolDefinition } from './contracts';
import { journalClient, onJournalDatabaseChange, type JournalClient } from './journal-db';

/**
 * Provider dispatch coordination on Trace Grid DB.
 *
 * TraceGrid's durable store stays authoritative for task reservation, approval and results. This layer records each
 * dispatch and, for a connection whose `provider_limits` row is enabled, holds one of its `max_in_flight` slots for the
 * call. A slot is claimed by a single insert that the unique keys (connection, slot) and (job) arbitrate, so a stale
 * read can never admit two holders. Connections without an enabled limit are recorded but never held back. When the
 * database cannot record the call, the provider request is not sent.
 */
export type DispatchOutcome = 'succeeded' | 'failed' | 'uncertain' | 'rate_limited';
export type DispatchLease = { job: number; connectionId: string; startedAt: string; slot?: { leaseId: string; slot: number; cooldownSeconds: number } };
type Limit = { maxInFlight: number; cooldownSeconds: number } | null;
type Acquire = { connection: Connection; tool: ToolDefinition; dispatch: DispatchContext; signal: AbortSignal };

export const DISPATCH_SLOT_KEY = 'uq_dispatch_leases_slot';
export const DISPATCH_JOB_KEY = 'uq_dispatch_leases_job';
/** Time kept for the provider call itself when a task waits for a slot. */
const CALL_RESERVE_MS = 8000;

const sqlTime = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
/** Owner and session identifiers are stored as digests; coordination only needs them to match, never to read them. */
const opaque = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 32);
const JOB_STATE: Record<DispatchOutcome, string> = { succeeded: 'succeeded', failed: 'failed', uncertain: 'uncertain', rate_limited: 'failed' };

export type DispatchCoordinator = ReturnType<typeof createDispatchCoordinator>;

export function createDispatchCoordinator(client: JournalClient, options: {
  now?: () => number; sleep?: (ms: number, signal: AbortSignal) => Promise<void>; workerId?: string;
  leaseSeconds?: number; maxWaitMs?: number; limitTtlMs?: number; outageMs?: number;
} = {}) {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number, signal: AbortSignal) => new Promise<void>(resolve => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  }));
  const workerId = options.workerId ?? `tracegrid-${randomUUID()}`;
  const leaseSeconds = options.leaseSeconds ?? 120;
  const maxWaitMs = options.maxWaitMs ?? 15000;
  const limitTtlMs = options.limitTtlMs ?? 60000;
  const outageMs = options.outageMs ?? 60000;
  const limits = new Map<string, { value: Limit; at: number }>();
  let unavailableUntil = 0;

  function offline(): null { unavailableUntil = now() + outageMs; return null; }

  async function limitFor(connectionId: string): Promise<Limit | undefined> {
    const cached = limits.get(connectionId);
    if (cached && now() - cached.at < limitTtlMs) return cached.value;
    const rows = await client.rows('provider_limits', { connection_id: connectionId }, { limit: 5 });
    if (rows === null) return undefined;
    const row = rows.find(item => item.connection_id === connectionId);
    const maxInFlight = Math.floor(Number(row?.max_in_flight));
    const value: Limit = row && Number(row.enabled) === 1 && maxInFlight >= 1
      ? { maxInFlight: Math.min(maxInFlight, 64), cooldownSeconds: Math.max(0, Math.min(3600, Math.floor(Number(row.cooldown_seconds) || 0))) }
      : null;
    limits.set(connectionId, { value, at: now() });
    return value;
  }

  async function reclaimExpired(connectionId: string): Promise<boolean> {
    const expired = await client.rows('dispatch_leases', { connection_id: connectionId, 'expires_at[lt]': sqlTime(now()) }, { fresh: true });
    if (!expired?.length) return false;
    // Deleting by row ID removes only the expired lease; a newer lease on the same slot has a different ID.
    const removed = await Promise.all(expired.map(row => client.remove('dispatch_leases', row.id)));
    return removed.includes('deleted');
  }

  async function leaseRow(leaseId: string, connectionId: string) {
    const rows = await client.rows('dispatch_leases', { connection_id: connectionId, lease_id: leaseId }, { fresh: true, limit: 2 });
    return rows?.find(row => row.lease_id === leaseId);
  }

  async function acquire(input: Acquire): Promise<DispatchLease | null> {
    if (now() < unavailableUntil) return null;
    const started = now();
    const connectionId = input.connection.id.slice(0, 128);
    const limit = await limitFor(connectionId);
    if (limit === undefined) return offline();
    const job = await client.create('api_jobs', {
      job_id: input.dispatch.invocationId.slice(0, 64), idempotency_key: `invocation:${input.dispatch.invocationId}`.slice(0, 191),
      mission_id: input.dispatch.missionId.slice(0, 128), task_id: input.dispatch.taskId.slice(0, 128), owner_id: opaque(input.dispatch.ownerId),
      workspace_session_id: input.dispatch.workspaceSessionId ? opaque(input.dispatch.workspaceSessionId) : null,
      provider_id: (input.connection.providerId ?? input.connection.kind).slice(0, 64), connection_id: connectionId,
      connection_revision: String(input.connection.revision).slice(0, 64), tool_digest: input.tool.schemaDigest.slice(0, 128),
      approval_ref: input.dispatch.approvalRef?.slice(0, 128) ?? null, state: limit ? 'queued' : 'dispatched', priority: 0,
      enqueued_at: sqlTime(started), changed_at: sqlTime(started),
    });
    if (!job.ok) {
      if (job.reason === 'conflict') throw new RuntimeFailure('task_busy', 'This invocation was already recorded. No duplicate request was sent.', 409);
      if (job.reason === 'rejected') throw new RuntimeFailure('invalid_arguments', 'This API call was not recorded, so nothing was sent.', 400);
      return offline();
    }
    if (!job.id) return offline();
    const lease: DispatchLease = { job: job.id, connectionId, startedAt: sqlTime(started) };
    if (!limit) return lease;
    const waitUntil = Math.min(started + maxWaitMs, input.dispatch.deadlineAt - CALL_RESERVE_MS);
    const offset = Math.floor(Math.random() * limit.maxInFlight);
    for (let round = 0; ; round++) {
      for (let step = 0; step < limit.maxInFlight; step++) {
        const slot = (offset + step) % limit.maxInFlight;
        const leaseId = randomUUID();
        const expiresAt = sqlTime(now() + leaseSeconds * 1000);
        const claim = await client.insert('dispatch_leases', { lease_id: leaseId, connection_id: connectionId, slot, job_id: job.id, worker_id: workerId, expires_at: expiresAt });
        if (claim.ok) {
          await client.update('api_jobs', job.id, { state: 'dispatched', lease_owner: workerId, lease_expires_at: expiresAt, changed_at: sqlTime(now()) });
          return { ...lease, slot: { leaseId, slot, cooldownSeconds: limit.cooldownSeconds } };
        }
        if (claim.reason === 'conflict' && claim.constraint === DISPATCH_JOB_KEY) throw new RuntimeFailure('task_busy', 'This invocation already holds a provider slot. No duplicate request was sent.', 409);
        if (claim.reason !== 'conflict' || claim.constraint !== DISPATCH_SLOT_KEY) {
          await client.update('api_jobs', job.id, { state: 'dispatched', changed_at: sqlTime(now()) });
          offline();
          return lease;
        }
      }
      // Leases only expire after a worker crash, so the expiry sweep runs on every fourth round rather than every retry.
      if (round % 4 === 0 && await reclaimExpired(connectionId)) continue;
      if (input.signal.aborted || now() + 150 >= waitUntil) {
        await client.update('api_jobs', job.id, { state: 'cancelled', changed_at: sqlTime(now()) });
        throw new RuntimeFailure('task_busy', `Every ${limit.maxInFlight === 1 ? 'slot' : `one of the ${limit.maxInFlight} slots`} configured for this provider connection stayed in use, so TraceGrid sent no request. Try the task again shortly.`, 429);
      }
      await sleep(Math.min(150 * 2 ** Math.min(round, 2) + Math.floor(Math.random() * 150), Math.max(0, waitUntil - now())), input.signal);
    }
  }

  async function release(lease: DispatchLease, result: { outcome: DispatchOutcome; failureCode?: string; httpStatus?: number; providerRequestRef?: string }): Promise<void> {
    const ended = now();
    const cooldown = result.outcome === 'rate_limited' ? lease.slot?.cooldownSeconds ?? 0 : 0;
    const writes: Promise<unknown>[] = [
      client.create('api_attempts', {
        attempt_id: randomUUID(), job_id: lease.job, started_at: lease.startedAt, ended_at: sqlTime(ended), outcome: result.outcome,
        http_status: result.httpStatus ?? null, provider_request_ref: result.providerRequestRef?.slice(0, 255) ?? null,
        failure_code: result.failureCode?.slice(0, 64) ?? null, retry_after_at: cooldown ? sqlTime(ended + cooldown * 1000) : null,
      }),
      client.update('api_jobs', lease.job, { state: JOB_STATE[result.outcome], changed_at: sqlTime(ended), lease_owner: null, lease_expires_at: null }),
    ];
    const held = lease.slot;
    if (held) writes.push((async () => {
      const row = await leaseRow(held.leaseId, lease.connectionId);
      if (!row) return;
      // After a rate limit the slot stays occupied until the configured cooldown ends, so no worker sends the next call early.
      if (cooldown) await client.update('dispatch_leases', row.id, { expires_at: sqlTime(ended + cooldown * 1000) });
      else await client.remove('dispatch_leases', row.id);
    })());
    await Promise.allSettled(writes);
  }

  return { acquire, release, workerId };
}

export function dispatchOutcome(error: unknown): { outcome: DispatchOutcome; failureCode: string; httpStatus?: number } {
  const failure = error instanceof RuntimeFailure ? error : undefined;
  const httpStatus = Number(/HTTP (\d{3})\b/.exec(failure?.message ?? '')?.[1]) || undefined;
  const outcome: DispatchOutcome = failure?.code === 'timeout' ? 'uncertain' : httpStatus === 429 ? 'rate_limited' : 'failed';
  return { outcome, failureCode: failure?.code ?? 'unknown', ...(httpStatus ? { httpStatus } : {}) };
}

/** Wraps every adapter so a provider call is coordinated at the moment it dispatches, after all existing checks pass. */
export function coordinateAdapters<T extends Record<string, ToolAdapter>>(adapters: T, source: DispatchCoordinator | null | (() => DispatchCoordinator | null)): T {
  const current = () => typeof source === 'function' ? source() : source;
  const unavailable = () => { throw new RuntimeFailure('unavailable', 'The journal database is not configured for API calls, so nothing was sent.', 503); };
  return Object.fromEntries(Object.entries(adapters).map(([kind, adapter]) => [kind, {
    async check(connection, tools) {
      if (!current()) return unavailable();
      return adapter.check(connection, tools);
    },
    async execute(connection, tool, args, permit) {
      const coordinator = current();
      const dispatch = permit.dispatch ?? { invocationId: randomUUID(), missionId: 'direct-call', taskId: 'direct-call', agentId: 'direct-call', ownerId: 'direct-call', deadlineAt: Date.now() + 60_000 };
      let lease = null as DispatchLease | null;
      const beforeDispatch = async () => {
        await permit.beforeDispatch();
        if (!coordinator) return unavailable();
        lease = await coordinator.acquire({ connection, tool, dispatch, signal: permit.signal });
        if (!lease) throw new RuntimeFailure('unavailable', 'This API call was not recorded, so nothing was sent.', 503);
      };
      try {
        const output = await adapter.execute(connection, tool, args, { ...permit, beforeDispatch });
        if (lease && coordinator) await coordinator.release(lease, { outcome: 'succeeded', providerRequestRef: output.externalRequestReference });
        return output;
      } catch (error) {
        if (lease && coordinator) await coordinator.release(lease, dispatchOutcome(error));
        throw error;
      }
    },
  } satisfies ToolAdapter])) as T;
}

let cachedCoordinator: DispatchCoordinator | null | undefined;
onJournalDatabaseChange(() => { cachedCoordinator = undefined; });

/** A missing binding is not cached, so a later request can see the Worker binding. A live client is cached so its outage pause stays. */
export function configuredDispatchCoordinator(): DispatchCoordinator | null {
  if (cachedCoordinator) return cachedCoordinator;
  const client = journalClient();
  if (!client) return null;
  return cachedCoordinator = createDispatchCoordinator(client);
}

export function dispatchCoordinationStatus() {
  return journalClient()
    ? { store: 'Trace Grid DB', configured: true }
    : { store: 'Trace Grid DB', configured: false };
}

/** One live read for the administrator readiness view. A missing binding fails closed. */
export async function dispatchCoordinationHealth() {
  const status = dispatchCoordinationStatus();
  const client = journalClient();
  if (!client) return status;
  const limits = await client.rows('provider_limits', {}, { fresh: true, limit: 100 });
  return limits === null
    ? { ...status, reachable: false, message: 'The journal database could not be read. Provider calls are not sent until the call is recorded.' }
    : { ...status, reachable: true, enabledLimits: limits.filter(row => Number(row.enabled) === 1).length };
}
