import 'server-only';
import type { Commit, Journal } from '../runtime/persistence-types';
import { clickhouseSqlTarget } from './device-telemetry';

const TABLES = new Set(['evidence_points', 'task_events', 'performance_hours']);

function clock(value: string): string | null {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 19).replace('T', ' ');
}

function point(data: unknown): { lat: number; lng: number } | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const location = record.location && typeof record.location === 'object' ? record.location as Record<string, unknown> : record;
  const lat = Number(location.lat ?? location.latitude);
  const lng = Number(location.lng ?? location.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function rowsFor(commit: Commit): { evidence: unknown[]; tasks: unknown[]; hours: unknown[] } {
  const evidence = (commit.completion?.evidence ?? []).slice(0, 200).flatMap(item => {
    const located = point(item.data);
    const timestamp = clock(item.collectedAt);
    if (!located || !timestamp || !item.id || !item.missionId) return [];
    return [{
      id: item.id.slice(0, 200),
      mission_id: item.missionId.slice(0, 200),
      lat: located.lat,
      lng: located.lng,
      source_group: 'other',
      label: item.id.slice(0, 300),
      source: item.connectionId.slice(0, 200),
      source_url: '',
      timestamp,
      volume: 1,
    }];
  });
  const missionId = commit.completion?.invocation.missionId ?? '';
  const tasks = missionId ? (commit.state.tasks ?? []).filter(task => task.missionId === missionId).slice(0, 200).flatMap(task => {
    const timestamp = clock(new Date().toISOString());
    if (!timestamp) return [];
    return [{
      id: `task:${task.id}`.slice(0, 200),
      mission_id: missionId.slice(0, 200),
      kind: 'task',
      label: task.id.slice(0, 300),
      agent: task.agentId.slice(0, 200),
      source: task.connectionId.slice(0, 200),
      timestamp,
      status: task.status.slice(0, 80),
      agent_id: task.agentId.slice(0, 80),
    }];
  }) : [];
  const buckets = new Map<string, number>();
  for (const item of evidence) buckets.set(String(item.timestamp).slice(0, 13), (buckets.get(String(item.timestamp).slice(0, 13)) ?? 0) + 1);
  const hours = missionId ? [...buckets.entries()].map(([hour, value]) => ({ mission_id: missionId.slice(0, 200), hour: `${hour}:00:00`, value })) : [];
  return { evidence, tasks, hours };
}

function authorization(user: string, password: string): string {
  const bytes = new TextEncoder().encode(`${user}:${password}`);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `Basic ${btoa(binary)}`;
}

async function insert(table: string, records: unknown[], env: Record<string, string | undefined>, send: typeof fetch): Promise<void> {
  if (!TABLES.has(table) || !records.length) return;
  const target = clickhouseSqlTarget(env);
  if (!target) return;
  const response = await send(target.origin, {
    method: 'POST',
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(800),
    headers: {
      Authorization: authorization(target.user, target.password),
      'Content-Type': 'text/plain; charset=utf-8',
    },
    body: `INSERT INTO geo_streams.${table} FORMAT JSONEachRow\n${records.map(record => JSON.stringify(record)).join('\n')}`,
  });
  await response.arrayBuffer().catch(() => undefined);
}

/** Copies analytical rows after the journal commit has already succeeded. The copy is never awaited by the caller. */
export function withClickhouseCopy(journal: Journal, env: Record<string, string | undefined> = process.env, send: typeof fetch = fetch): Journal {
  return {
    head: () => journal.head(),
    completions: (invocationId, scope) => journal.completions(invocationId, scope),
    ...(journal.settle ? { settle: () => journal.settle!() } : {}),
    ...(journal.committed ? { committed: (version: number) => journal.committed!(version) } : {}),
    async append(commit, operation, entityKey) {
      await journal.append(commit, operation, entityKey);
      const copied = rowsFor(commit);
      queueMicrotask(() => {
        void insert('evidence_points', copied.evidence, env, send).catch(() => undefined);
        void insert('task_events', copied.tasks, env, send).catch(() => undefined);
        void insert('performance_hours', copied.hours, env, send).catch(() => undefined);
      });
    },
  };
}
