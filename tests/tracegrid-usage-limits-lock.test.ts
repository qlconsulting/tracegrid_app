import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import type { RuntimeState } from '../lib/tracegrid/runtime/persistence-types';
import { DAILY_USAGE_LIMITS, MISSION_NONCOUNTING_STATUSES, assertMissionExecutionWithinDailyLimit, createUsageLimitStore, evaluateEntitySearchReservation, evaluateInformationDomainReservation, entitySearchRunsUsedToday, informationDomainRunsUsedToday, isDailyUsageExempt, missionExecutionsUsedToday, prunedEntitySearchRuns, prunedInformationDomainRuns, type EntitySearchRunRecord, type InformationDomainRunRecord, type MissionRunUsage } from '../lib/tracegrid/governance/usage-limits';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Frozen SHA-256. See docs/governance/usage-limits-lock.md. Only repository owner Quintin can approve
// a change to the caps, the exemptions, what counts, the UTC reset, or the enforcement; the same
// commit updates the governed file, this value, and the approval ledger.
const GOVERNED_HASH = '901f59f59f4c8877c7a99e5962b8e7941019808583edd0060c7ee1c1cfcfe0f7';

function hashFile(relPath: string): string {
  return createHash('sha256').update(readFileSync(join(REPO_ROOT, relPath))).digest('hex');
}

function source(relPath: string): string {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8');
}

async function withProductionEnv<T>(fn: () => T | Promise<T>): Promise<T> {
  const original = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    return await fn();
  } finally {
    process.env.NODE_ENV = original;
  }
}

test('usage limits governance is hash-locked, wired, and documented with owner approval', () => {
  assert.equal(hashFile('lib/tracegrid/governance/usage-limits.ts'), GOVERNED_HASH, "lib/tracegrid/governance/usage-limits.ts changed without Quintin's recorded approval. See docs/governance/usage-limits-lock.md.");
  assert.match(source('app/api/missions/route.ts'), /assertMissionExecutionWithinDailyLimit/);
  assert.match(source('app/api/analyst/information-domain/route.ts'), /reserveInformationDomainRun/);
  assert.match(source('app/api/analyst/information-domain/route.ts'), /settleInformationDomainRun/);
  // An emailed Information Domain Analysis holds, renews and settles its slot through the same store.
  assert.match(source('app/api/analyst/information-domain/route.ts'), /queueEmailedAnalysis\(input, emailed, actor, reservation\)/);
  assert.match(source('lib/tracegrid/report-delivery/runner.ts'), /durableStore\.reserveInformationDomainRun\(actor\)/);
  assert.match(source('lib/tracegrid/report-delivery/runner.ts'), /durableStore\.settleInformationDomainRun\(reservation, outcome\)/);
  // Entity Search applies its own daily pool through the same store, in its route and the delivery runner.
  assert.match(source('app/api/analyst/entity-search/route.ts'), /reserveEntitySearchRun/);
  assert.match(source('app/api/analyst/entity-search/route.ts'), /settleEntitySearchRun/);
  assert.match(source('app/api/analyst/entity-search/route.ts'), /queueEmailedAnalysis\(input, emailed, actor, reservation\)/);
  assert.match(source('lib/tracegrid/report-delivery/runner.ts'), /durableStore\.reserveEntitySearchRun\(actor\)/);
  assert.match(source('lib/tracegrid/report-delivery/runner.ts'), /durableStore\.settleEntitySearchRun\(reservation, outcome\)/);
  assert.match(source('lib/tracegrid/runtime/durable-store.ts'), /createUsageLimitStore\(journal,atomic\)/);
  const doc = source('docs/governance/usage-limits-lock.md');
  assert.ok(doc.includes('lib/tracegrid/governance/usage-limits.ts'), 'the lock document must name the governed file');
  assert.match(doc, /strict written approval/);
  assert.match(doc, /circumvent/);
  assert.match(doc, /## Approval ledger\n\n- \d{4}-\d{2}-\d{2}\. Quintin: "/);
});

test('the daily caps and non-counting statuses are the owner-approved values', () => {
  assert.equal(DAILY_USAGE_LIMITS.informationDomain, 5);
  assert.equal(DAILY_USAGE_LIMITS.entitySearch, 5);
  assert.equal(DAILY_USAGE_LIMITS.missionExecution, 3);
  assert.deepEqual([...MISSION_NONCOUNTING_STATUSES].sort(), ['blocked', 'cancelled', 'escalated', 'failed', 'indeterminate']);
});

test('only administrators and non-production builds are exempt from the caps', () => {
  assert.equal(isDailyUsageExempt({ role: 'administrator', email: 'anyone@example.com' }, { NODE_ENV: 'production' }), true);
  assert.equal(isDailyUsageExempt({ role: 'user', email: 'quintin@tracegrid.ai' }, { NODE_ENV: 'production' }), true);
  assert.equal(isDailyUsageExempt({ role: 'user', email: 'user@example.com' }, { NODE_ENV: 'production' }), false);
  assert.equal(isDailyUsageExempt({ role: 'user', email: 'user@example.com' }, { NODE_ENV: 'development' }), true);
  assert.equal(isDailyUsageExempt({ role: 'user', email: 'user@example.com' }, { NODE_ENV: undefined }), true);
  assert.equal(isDailyUsageExempt({ role: 'worker', email: 'worker@example.com' }, { NODE_ENV: 'production' }), false);
});

test('mission executions count today only and exclude failed, blocked, cancelled, escalated and indeterminate runs', async () => {
  const now = Date.parse('2026-10-15T12:00:00.000Z');
  const today = '2026-10-15T01:00:00.000Z';
  const yesterday = '2026-10-14T23:00:00.000Z';
  const runs: MissionRunUsage[] = [
    { subject: 'u', createdAt: today, status: 'completed' },
    { subject: 'u', createdAt: today, status: 'conditional' },
    { subject: 'u', createdAt: today, status: 'collecting' },
    { subject: 'u', createdAt: today, status: 'failed' },
    { subject: 'u', createdAt: today, status: 'blocked' },
    { subject: 'u', createdAt: today, status: 'cancelled' },
    { subject: 'u', createdAt: today, status: 'indeterminate' },
    { subject: 'u', createdAt: today, status: 'escalated' },
    { subject: 'other', createdAt: today, status: 'completed' },
    { subject: 'u', createdAt: yesterday, status: 'completed' },
  ];
  assert.equal(missionExecutionsUsedToday(runs, 'u', now), 3);
  await withProductionEnv(() => {
    assert.doesNotThrow(() => assertMissionExecutionWithinDailyLimit(runs, { subject: 'u', email: 'q@tracegrid.ai', role: 'administrator' }, 'u', now));
    assert.throws(() => assertMissionExecutionWithinDailyLimit(runs, { subject: 'u', email: 'user@example.com', role: 'user' }, 'u', now), (error: unknown) => error instanceof RuntimeFailure && error.code === 'rate_limited' && error.status === 429);
    assert.doesNotThrow(() => assertMissionExecutionWithinDailyLimit(runs.slice(0, 2), { subject: 'u', email: 'user@example.com', role: 'user' }, 'u', now));
  });
});

test('information domain runs count succeeded and fresh running reservations, prune stale and old ones', () => {
  const now = Date.parse('2026-10-15T12:00:00.000Z');
  const records: InformationDomainRunRecord[] = [
    { id: 'a', subject: 's', at: '2026-10-15T11:50:00.000Z', status: 'succeeded' },
    { id: 'b', subject: 's', at: '2026-10-15T11:55:00.000Z', status: 'running' },
    { id: 'c', subject: 's', at: '2026-10-15T00:10:00.000Z', status: 'running' },
    { id: 'd', subject: 's', at: '2026-10-14T23:50:00.000Z', status: 'succeeded' },
    { id: 'e', subject: 'other', at: '2026-10-15T11:50:00.000Z', status: 'succeeded' },
  ];
  assert.equal(informationDomainRunsUsedToday(records, 's', now), 2);
  const pruned = prunedInformationDomainRuns(records, now);
  assert.equal(pruned.some(record => record.id === 'c'), false);
  assert.equal(pruned.some(record => record.id === 'd'), false);
  assert.equal(pruned.some(record => record.id === 'a' || record.id === 'b'), true);

  const allowed = evaluateInformationDomainReservation(pruned, 's', now, 'new');
  assert.equal(allowed.status, 'allow');

  const atCap: InformationDomainRunRecord[] = Array.from({ length: DAILY_USAGE_LIMITS.informationDomain }, (_value, index) => ({ id: `r${index}`, subject: 's', at: '2026-10-15T11:50:00.000Z', status: 'running' as const }));
  const blocked = evaluateInformationDomainReservation(atCap, 's', now, 'next');
  assert.equal(blocked.status, 'blocked');
});

test('the information domain store reserves, releases failures, keeps successes, and exempts admins', async () => {
  await withProductionEnv(async () => {
    const state = {} as RuntimeState;
    const atomic = (async (_operation: string, change: (next: RuntimeState) => { value: unknown }) => change(state).value) as unknown as Parameters<typeof createUsageLimitStore>[1];
    const journal = { head: async () => ({ state }) } as unknown as Parameters<typeof createUsageLimitStore>[0];
    const store = createUsageLimitStore(journal, atomic);
    const user = { subject: 'u1', email: 'user@example.com', role: 'user' as const };

    const reservations = [];
    for (let i = 0; i < DAILY_USAGE_LIMITS.informationDomain; i++) reservations.push(await store.reserveInformationDomainRun(user));
    assert.equal((state.informationDomainRuns ?? []).length, 5);
    assert.equal(reservations.every(reservation => reservation.id && !reservation.exempt), true);

    await assert.rejects(() => store.reserveInformationDomainRun(user), (error: unknown) => error instanceof RuntimeFailure && error.code === 'rate_limited' && error.status === 429);

    await store.settleInformationDomainRun(reservations[0], 'failed');
    assert.equal((state.informationDomainRuns ?? []).length, 4);
    const sixth = await store.reserveInformationDomainRun(user);
    assert.equal(sixth.exempt, false);
    assert.equal((state.informationDomainRuns ?? []).length, 5);

    await store.settleInformationDomainRun(reservations[1], 'succeeded');
    const committed = (state.informationDomainRuns ?? []).find(record => record.id === reservations[1].id);
    assert.equal(committed?.status, 'succeeded');
    await assert.rejects(() => store.reserveInformationDomainRun(user), (error: unknown) => error instanceof RuntimeFailure && error.code === 'rate_limited');

    const before = (state.informationDomainRuns ?? []).length;
    const adminReservation = await store.reserveInformationDomainRun({ subject: 'admin', email: 'quintin@tracegrid.ai', role: 'administrator' });
    assert.equal(adminReservation.exempt, true);
    assert.equal(adminReservation.id, null);
    assert.equal((state.informationDomainRuns ?? []).length, before);
    await store.settleInformationDomainRun(adminReservation, 'succeeded');
    assert.equal((state.informationDomainRuns ?? []).length, before);
  });
});

test('entity search runs count succeeded and fresh running reservations, prune stale and old ones', () => {
  const now = Date.parse('2026-10-15T12:00:00.000Z');
  const records: EntitySearchRunRecord[] = [
    { id: 'a', subject: 's', at: '2026-10-15T11:50:00.000Z', status: 'succeeded' },
    { id: 'b', subject: 's', at: '2026-10-15T11:55:00.000Z', status: 'running' },
    { id: 'c', subject: 's', at: '2026-10-15T00:10:00.000Z', status: 'running' },
    { id: 'd', subject: 's', at: '2026-10-14T23:50:00.000Z', status: 'succeeded' },
    { id: 'e', subject: 'other', at: '2026-10-15T11:50:00.000Z', status: 'succeeded' },
  ];
  assert.equal(entitySearchRunsUsedToday(records, 's', now), 2);
  const pruned = prunedEntitySearchRuns(records, now);
  assert.equal(pruned.some(record => record.id === 'c'), false);
  assert.equal(pruned.some(record => record.id === 'd'), false);
  assert.equal(pruned.some(record => record.id === 'a' || record.id === 'b'), true);

  const allowed = evaluateEntitySearchReservation(pruned, 's', now, 'new');
  assert.equal(allowed.status, 'allow');

  const atCap: EntitySearchRunRecord[] = Array.from({ length: DAILY_USAGE_LIMITS.entitySearch }, (_value, index) => ({ id: `r${index}`, subject: 's', at: '2026-10-15T11:50:00.000Z', status: 'running' as const }));
  const blocked = evaluateEntitySearchReservation(atCap, 's', now, 'next');
  assert.equal(blocked.status, 'blocked');
});

test('the entity search store is a separate pool: reserves, releases failures, keeps successes, and exempts admins', async () => {
  await withProductionEnv(async () => {
    const state = {} as RuntimeState;
    const atomic = (async (_operation: string, change: (next: RuntimeState) => { value: unknown }) => change(state).value) as unknown as Parameters<typeof createUsageLimitStore>[1];
    const journal = { head: async () => ({ state }) } as unknown as Parameters<typeof createUsageLimitStore>[0];
    const store = createUsageLimitStore(journal, atomic);
    const user = { subject: 'u1', email: 'user@example.com', role: 'user' as const };

    const reservations = [];
    for (let i = 0; i < DAILY_USAGE_LIMITS.entitySearch; i++) reservations.push(await store.reserveEntitySearchRun(user));
    assert.equal((state.entitySearchRuns ?? []).length, 5);
    assert.equal((state.informationDomainRuns ?? []).length, 0);

    await assert.rejects(() => store.reserveEntitySearchRun(user), (error: unknown) => error instanceof RuntimeFailure && error.code === 'rate_limited' && error.status === 429);

    // Separate pools: an Information Domain run is still allowed while Entity Search is at its cap.
    const domainWhileEntityCapped = await store.reserveInformationDomainRun(user);
    assert.equal(domainWhileEntityCapped.exempt, false);
    assert.ok(domainWhileEntityCapped.id);

    await store.settleEntitySearchRun(reservations[0], 'failed');
    assert.equal((state.entitySearchRuns ?? []).length, 4);
    const sixth = await store.reserveEntitySearchRun(user);
    assert.equal(sixth.exempt, false);
    assert.equal((state.entitySearchRuns ?? []).length, 5);

    await store.settleEntitySearchRun(reservations[1], 'succeeded');
    const committed = (state.entitySearchRuns ?? []).find(record => record.id === reservations[1].id);
    assert.equal(committed?.status, 'succeeded');

    const adminReservation = await store.reserveEntitySearchRun({ subject: 'admin', email: 'quintin@tracegrid.ai', role: 'administrator' });
    assert.equal(adminReservation.exempt, true);
    assert.equal(adminReservation.id, null);
  });
});
