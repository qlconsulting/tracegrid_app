import { splitJournalCell } from '../runtime/nocodebackend-journal';
import { createNocodebackendClient, nocodebackendConfiguration } from '../runtime/nocodebackend';
import { TRACEGRID_TENANT_ID } from './tenant';

/**
 * Work that used to call Teable at the end of a mission waits here, and so do staged contradictions.
 * The minute drain is the only writer. A mission keeps the cached baseline
 * and does not wait on this queue.
 */
export const DEFERRED_JOURNAL_KIND = 'deferred';
const JOURNAL_TABLE = 'runtime_journal';
const DRAIN_LIMIT = 20;
const memory: DeferredJob[] = [];
let repositorySnapshot: { at: number; rows: Record<string, string>[] } | undefined;

/** stix: a batch of an Information Domain Analysis run's STIX observations (lib/tracegrid/intelligence/stix-learning.ts). */
export type DeferredKind = 'learning' | 'repository' | 'tool-map' | 'contradiction' | 'stix';
export type DeferredJob = { id: string; kind: DeferredKind; payload: string; tenantId: string };

export function resetDeferredTeableForTests() {
  memory.splice(0, memory.length);
  repositorySnapshot = undefined;
}

export function pendingDeferredTeable(): readonly DeferredJob[] {
  return memory;
}

export function cachedMissionRepository<T extends Record<string, string>>(): T[] {
  return (repositorySnapshot?.rows ?? []) as T[];
}

/** Remember a repository page the drain loaded. The mission path only reads this. */
export function rememberMissionRepository(rows: Record<string, string>[]) {
  repositorySnapshot = { at: Date.now(), rows };
}

export async function enqueueDeferredTeable(job: Omit<DeferredJob, 'tenantId'> & { tenantId?: string }): Promise<void> {
  const next: DeferredJob = { ...job, tenantId: job.tenantId || TRACEGRID_TENANT_ID, id: job.id.slice(0, 180) };
  if (memory.some(item => item.id === next.id)) return;
  if (memory.length >= 100) memory.shift();
  memory.push(next);
  if (process.env.NODE_TEST_CONTEXT) return;
  try { await persistDeferred(next); } catch { /* The in-memory copy retries on this process. The mission has already moved on. */ }
}

export async function scheduleToolMapSync() {
  await enqueueDeferredTeable({ id: 'tool-map:sync', kind: 'tool-map', payload: '{}' });
}

export async function scheduleRepositoryRefresh() {
  if (repositorySnapshot && Date.now() - repositorySnapshot.at < 60_000) return;
  await enqueueDeferredTeable({ id: 'repository:snapshot', kind: 'repository', payload: '{}' });
}

/** Applies a small batch. Each Teable call still takes a shared budget slot. */
export async function drainDeferredTeable() {
  const jobs = memory.splice(0, DRAIN_LIMIT);
  if (!process.env.NODE_TEST_CONTEXT) {
    try {
      for (const job of await loadDeferred()) {
        if (!jobs.some(item => item.id === job.id) && jobs.length < DRAIN_LIMIT) jobs.push(job);
      }
    } catch { /* NCB will be read again next minute. */ }
  }
  for (const job of jobs) {
    try {
      await applyDeferred(job);
      if (!process.env.NODE_TEST_CONTEXT) await removeDeferred(job).catch(() => undefined);
    } catch {
      memory.unshift(job);
      break;
    }
  }
}

async function applyDeferred(job: DeferredJob) {
  if (job.kind === 'contradiction') {
    const { writeStagedContradiction } = await import('./contradictions');
    await writeStagedContradiction(JSON.parse(job.payload));
    return;
  }
  if (job.kind === 'stix') {
    const { writeStixObservations } = await import('./stix-learning');
    await writeStixObservations(JSON.parse(job.payload));
    return;
  }
  if (job.kind === 'learning') {
    const body = JSON.parse(job.payload) as { tableId: string; fields: Record<string, unknown> };
    const { createLearningRecord } = await import('../runtime/native-data');
    try { await createLearningRecord(body.tableId, body.fields); } catch { /* A duplicate method key is already stored. */ }
    return;
  }
  if (job.kind === 'repository') {
    const { sqlQuery } = await import('@/lib/teable');
    const { TRACEGRID_BASE_ID } = await import('../access-policy');
    const { MISSION_REPOSITORY_TABLE } = await import('../mission-repository-table');
    const existing = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "Mission_ID", "Recorded_At", "Status", "Objective", "Sources", "Features", "Gathered_Data", "Gaps", "Outcome" FROM "${TRACEGRID_BASE_ID}"."${MISSION_REPOSITORY_TABLE}" ORDER BY "Recorded_At" DESC LIMIT 40`);
    rememberMissionRepository(existing.rows.slice(0, 40).map(row => ({
      missionId: String(row.Mission_ID ?? ''),
      recordedAt: String(row.Recorded_At ?? ''),
      status: String(row.Status ?? ''),
      objective: String(row.Objective ?? '').slice(0, 160),
      sources: String(row.Sources ?? '').slice(0, 80),
      features: String(row.Features ?? '').slice(0, 80),
      gathered: String(row.Gathered_Data ?? '').slice(0, 80),
      gaps: String(row.Gaps ?? '').slice(0, 80),
      outcome: String(row.Outcome ?? '').slice(0, 160),
    })).filter(row => row.missionId));
    return;
  }
  const { teableJournal } = await import('../runtime/teable-journal');
  const { syncMissionToolMap } = await import('../tool-map');
  await syncMissionToolMap((await teableJournal.head()).state);
}

function groupKey(job: DeferredJob) {
  return `deferred:${job.tenantId}:${job.kind}:${job.id}`.slice(0, 200);
}

async function client() {
  const config = nocodebackendConfiguration();
  if (!config) return null;
  return createNocodebackendClient(config);
}

async function persistDeferred(job: DeferredJob) {
  const api = await client();
  if (!api) return;
  const pieces = splitJournalCell(JSON.stringify(job));
  const group = groupKey(job);
  for (let index = 0; index < pieces.length; index += 1) {
    const written = await api.insert(JOURNAL_TABLE, {
      record_key: index === 0 ? group : `${group}#${index}`.slice(0, 220),
      group_key: group,
      revision: 0,
      operation: job.kind,
      entity_key: job.tenantId,
      part_index: index,
      part_count: pieces.length,
      state_part: pieces[index],
      record_kind: DEFERRED_JOURNAL_KIND,
    });
    if (!written.ok && written.reason !== 'conflict') throw new Error('deferred enqueue was not stored');
  }
}

async function loadDeferred(): Promise<DeferredJob[]> {
  const api = await client();
  if (!api) return [];
  const rows = await api.rows(JOURNAL_TABLE, { record_kind: DEFERRED_JOURNAL_KIND }, { fresh: true, limit: 100 });
  if (!rows) return [];
  const groups = new Map<string, { parts: Map<number, string>; count: number }>();
  for (const row of rows) {
    const group = String(row.group_key ?? '');
    if (!group.startsWith('deferred:')) continue;
    const entry = groups.get(group) ?? { parts: new Map<number, string>(), count: Number(row.part_count) || 1 };
    entry.parts.set(Number(row.part_index) || 0, String(row.state_part ?? ''));
    groups.set(group, entry);
  }
  const jobs: DeferredJob[] = [];
  for (const entry of groups.values()) {
    if (entry.parts.size !== entry.count) continue;
    let payload = '';
    for (let index = 0; index < entry.count; index += 1) payload += entry.parts.get(index) ?? '';
    try {
      const job = JSON.parse(payload) as DeferredJob;
      if (job.id && job.kind && job.payload) jobs.push(job);
    } catch { /* A partial group is left for the next minute. */ }
  }
  return jobs;
}

async function removeDeferred(job: DeferredJob) {
  const api = await client();
  if (!api) return;
  const group = groupKey(job);
  const rows = await api.rows(JOURNAL_TABLE, { group_key: group }, { fresh: true, limit: 20 });
  for (const row of rows ?? []) {
    if (Number.isInteger(row.id)) await api.remove(JOURNAL_TABLE, row.id);
  }
}
