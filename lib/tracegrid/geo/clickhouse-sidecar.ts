import 'server-only';
import { activeConductorRun } from '../conductor-surface';
import { coverageRows, freshnessRows, reliabilityRows, routeConductor } from '../conductor-routing';
import type { ConductorRun } from '../conductor/contracts';
import { clusterGlobePoints } from '../dashboard/globe-plot';
import type { DashboardSnapshot } from '../dashboard/projection';
import { gridUrl } from '../grid/contracts';
import type { Evidence } from '../runtime/contracts';
import type { Completion } from '../runtime/persistence-types';
import { readableResult } from '../runtime/customer-view';
import { initialEvidenceGovernance } from '../source-governance';
import { clickhouseSqlTarget, latestDevicePositions, type ClickhouseSqlTarget } from './device-telemetry';

const GROUPS = new Set(['social', 'media', 'official', 'research', 'other']);
const MISSION = /^[A-Za-z0-9:_-]{1,200}$/;
const EVIDENCE = `SELECT id, lat, lng, source_group, label, source, source_url, toString(timestamp) AS timestamp, volume FROM geo_streams.evidence_points WHERE mission_id = {mission:String} ORDER BY timestamp DESC LIMIT 500 FORMAT JSONEachRow`;
const FEED = `SELECT id, kind, label, agent, source, toString(timestamp) AS timestamp, status, agent_id FROM geo_streams.task_events WHERE mission_id = {mission:String} ORDER BY timestamp DESC LIMIT 200 FORMAT JSONEachRow`;
const HOURS = `SELECT formatDateTime(hour, '%H:%i') AS time, value FROM geo_streams.performance_hours WHERE mission_id = {mission:String} AND hour >= now() - INTERVAL 24 HOUR ORDER BY hour LIMIT 24 FORMAT JSONEachRow`;
const COMPLETIONS = `SELECT payload FROM geo_streams.completions ORDER BY collected_at DESC LIMIT 501 FORMAT JSONEachRow`;
const COMPLETIONS_ONE = `SELECT payload FROM geo_streams.completions WHERE invocation_id = {invocation:String} ORDER BY collected_at DESC LIMIT 2 FORMAT JSONEachRow`;
const COMPLETIONS_MISSION = `SELECT payload FROM geo_streams.completions WHERE mission_id = {mission:String} ORDER BY collected_at DESC LIMIT 501 FORMAT JSONEachRow`;
const IDENTIFIER = /^[A-Za-z0-9:_-]{1,200}$/;

type Signal = DashboardSnapshot['mapSignals'][number];
type Feed = DashboardSnapshot['feedEvents'][number];

export type ClickhouseFetch = (sql: string, params: Record<string, string>) => Promise<unknown[]>;

function text(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function finite(value: unknown, limit: number): number | null {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

function signal(row: unknown): Signal | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  const id = text(record.id, 200);
  const lat = finite(record.lat, 90);
  const lng = finite(record.lng, 180);
  const group = text(record.source_group, 32);
  if (!id || lat === null || lng === null || !GROUPS.has(group)) return null;
  const volume = finite(record.volume, 1_000_000);
  return {
    id,
    lat,
    lng,
    type: 'web',
    sourceGroup: group,
    label: text(record.label, 300),
    source: text(record.source, 200),
    sourceUrl: gridUrl(record.source_url) ?? '',
    timestamp: text(record.timestamp, 40),
    volume: volume && volume > 0 ? volume : 1,
  };
}

function feed(row: unknown): Feed | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  const id = text(record.id, 200);
  const kind = text(record.kind, 16);
  const timestamp = text(record.timestamp, 40) || null;
  if (!id || (kind !== 'task' && kind !== 'evidence' && kind !== 'agent')) return null;
  const at = timestamp && !Number.isNaN(Date.parse(timestamp)) ? timestamp : null;
  return {
    id,
    kind,
    label: text(record.label, 300),
    agent: text(record.agent, 200),
    source: text(record.source, 200),
    timestamp: at,
    time: at ? new Date(at).toISOString().slice(11, 16) : '—',
    date: at ? at.slice(0, 10) : '—',
    status: text(record.status, 80),
    action: kind === 'evidence' ? 'View evidence' : 'View mission',
    href: kind === 'evidence' ? '/evidence' : '/mission',
    agentId: text(record.agent_id, 80),
  };
}

function authorization(user: string, password: string): string {
  const bytes = new TextEncoder().encode(`${user}:${password}`);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `Basic ${btoa(binary)}`;
}

async function rows(target: ClickhouseSqlTarget, sql: string, params: Record<string, string>, options: { fetch?: typeof fetch; timeoutMs?: number }): Promise<unknown[]> {
  const send = options.fetch ?? fetch;
  const url = new URL(target.origin);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(`param_${key}`, value);
  const response = await send(url, {
    method: 'POST',
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(options.timeoutMs ?? 800),
    headers: {
      Authorization: authorization(target.user, target.password),
      'Content-Type': 'text/plain; charset=utf-8',
    },
    body: sql,
  });
  if (response.status !== 200) return [];
  const body = await response.text();
  if (body.length > 1_000_000) return [];
  const parsed: unknown[] = [];
  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try { parsed.push(JSON.parse(trimmed) as unknown); } catch { continue; }
    if (parsed.length >= 500) break;
  }
  return parsed;
}

function deviceSignal(position: { id: string; lat: number; lng: number; timestamp: string; label: string; speed: number }): Signal {
  return {
    id: position.id,
    lat: position.lat,
    lng: position.lng,
    type: 'web',
    sourceGroup: 'other',
    label: position.label,
    source: 'device',
    sourceUrl: '',
    timestamp: position.timestamp,
    volume: 1,
  };
}

function completionRecord(row: unknown): Completion | null {
  if (!row || typeof row !== 'object') return null;
  const payload = (row as { payload?: unknown }).payload;
  let parsed: unknown = payload;
  if (typeof payload === 'string') {
    if (payload.length > 200_000) return null;
    try { parsed = JSON.parse(payload); } catch { return null; }
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as { invocation?: { id?: unknown; missionId?: unknown }; evidence?: unknown; handoff?: unknown };
  if (!record.invocation || typeof record.invocation !== 'object' || typeof record.invocation.id !== 'string' || typeof record.invocation.missionId !== 'string') return null;
  if (!Array.isArray(record.evidence) || !record.handoff || typeof record.handoff !== 'object') return null;
  return parsed as Completion;
}

/**
 * The completion objects the journal already returns. Null means ClickHouse is unset, empty, partial, or unreadable.
 */
export async function readCompletionBatch(query: { invocationId?: string; missionId?: string } = {}, options: { fetch?: typeof fetch; timeoutMs?: number; env?: Record<string, string | undefined> } = {}): Promise<Completion[] | null> {
  const target = clickhouseSqlTarget(options.env);
  if (!target) return null;
  const invocationId = query.invocationId ?? '';
  const missionId = query.missionId ?? '';
  if (invocationId && !IDENTIFIER.test(invocationId)) return null;
  if (!invocationId && missionId && !IDENTIFIER.test(missionId)) return null;
  const sql = invocationId ? COMPLETIONS_ONE : missionId ? COMPLETIONS_MISSION : COMPLETIONS;
  const params = invocationId ? { invocation: invocationId } : missionId ? { mission: missionId } : {};
  try {
    const send = options.fetch ?? fetch;
    const url = new URL(target.origin);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(`param_${key}`, value);
    const response = await send(url, {
      method: 'POST',
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(options.timeoutMs ?? 800),
      headers: {
        Authorization: authorization(target.user, target.password),
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body: sql,
    });
    if (response.status !== 200) return null;
    const body = await response.text();
    if (!body.trim() || body.length > 1_000_000) return null;
    const found: Completion[] = [];
    for (const line of body.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const record = completionRecord(JSON.parse(trimmed) as unknown);
      if (!record) return null;
      found.push(record);
      if (found.length > 500) return null;
    }
    return found.length ? found : null;
  } catch {
    return null;
  }
}

/**
 * Fills the snapshot arrays the globe, performance chart, and live feed already read.
 * A ClickHouse failure returns the snapshot unchanged. No new response fields are added.
 */
export async function accelerateDashboard(snapshot: DashboardSnapshot, options: { administrator?: boolean; fetch?: typeof fetch; timeoutMs?: number; env?: Record<string, string | undefined> } = {}): Promise<DashboardSnapshot> {
  const target = clickhouseSqlTarget(options.env);
  if (!target) return snapshot;
  const missionId = snapshot.mission?.id ?? '';
  const mission = MISSION.test(missionId);
  let evidence: Signal[] = [];
  let events: Feed[] = [];
  let hours: { time: string; value: number }[] = [];
  let devices: Signal[] = [];
  try {
    const [evidenceRows, feedRows, hourRows, positions] = await Promise.all([
      mission ? rows(target, EVIDENCE, { mission: missionId }, options) : Promise.resolve([]),
      mission ? rows(target, FEED, { mission: missionId }, options) : Promise.resolve([]),
      mission ? rows(target, HOURS, { mission: missionId }, options) : Promise.resolve([]),
      options.administrator ? latestDevicePositions(options.env, options) : Promise.resolve([]),
    ]);
    evidence = evidenceRows.flatMap(row => { try { const point = signal(row); return point ? [point] : []; } catch { return []; } });
    events = feedRows.flatMap(row => { try { const item = feed(row); return item ? [item] : []; } catch { return []; } });
    hours = hourRows.flatMap(row => {
      if (!row || typeof row !== 'object') return [];
      const record = row as Record<string, unknown>;
      const time = text(record.time, 5);
      const value = finite(record.value, 1_000_000_000);
      return time && value !== null ? [{ time, value }] : [];
    });
    devices = positions.map(deviceSignal);
  } catch {
    return snapshot;
  }
  if (!evidence.length && !events.length && !hours.length && !devices.length) return snapshot;
  const seenSignals = new Set(snapshot.mapSignals.map(item => item.id));
  const mapSignals = snapshot.mapSignals.concat([...evidence, ...devices].filter(item => !seenSignals.has(item.id) && seenSignals.add(item.id)));
  const seenFeed = new Set(snapshot.feedEvents.map(item => item.id));
  const feedEvents = snapshot.feedEvents.concat(events.filter(item => !seenFeed.has(item.id))).sort((a, b) => (b.timestamp ?? '').localeCompare(a.timestamp ?? ''));
  const additions = new Map(hours.map(item => [item.time, item.value]));
  const performanceSeries = snapshot.performanceSeries.map(item => ({ time: item.time, value: Math.max(item.value, additions.get(item.time) ?? 0) }));
  const collected24h = Math.max(snapshot.collected24h, performanceSeries.reduce((sum, item) => sum + item.value, 0));
  return {
    ...snapshot,
    mapSignals,
    mapZones: mapSignals === snapshot.mapSignals ? snapshot.mapZones : clusterGlobePoints(mapSignals),
    feedEvents,
    performanceSeries,
    collected24h,
  };
}

const PROFILE = `SELECT source_group AS category, count() AS signals, uniqExact(source) AS sources, toString(max(timestamp)) AS latest FROM geo_streams.evidence_points WHERE mission_id = {mission:String} GROUP BY source_group ORDER BY category LIMIT 20 FORMAT JSONEachRow`;

function collectedAt(timestamp: string): string | null {
  const parsed = Date.parse(timestamp.includes('T') ? timestamp : `${timestamp.replace(' ', 'T')}Z`);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

/** Same-source repeats, in the record shape the validation queue already renders. The earliest copy is kept. */
export function validationDedupQueue(points: readonly Signal[]): { id: string; kind: 'duplicate'; destinations: readonly ['validation.dedup']; at: string; sourceId: string; agentId: string; title: string; summary: string; status: string; fields: Record<string, string | number> }[] {
  const seen = new Map<string, string>();
  const duplicates: { id: string; kind: 'duplicate'; destinations: readonly ['validation.dedup']; at: string; sourceId: string; agentId: string; title: string; summary: string; status: string; fields: Record<string, string | number> }[] = [];
  for (const point of [...points].sort((a, b) => a.timestamp.localeCompare(b.timestamp) || a.id.localeCompare(b.id))) {
    if (!point.sourceUrl) { seen.set(point.id, point.id); continue; }
    const first = seen.get(point.sourceUrl);
    const at = collectedAt(point.timestamp) ?? point.timestamp;
    if (!first) seen.set(point.sourceUrl, point.id);
    else duplicates.push({ id: `duplicate:${point.id}`, kind: 'duplicate', destinations: ['validation.dedup'], at, sourceId: point.id, agentId: '', title: point.label || point.id, summary: `Same source already recorded on ${first}.`, status: 'Omitted', fields: {} });
  }
  return duplicates;
}

function keptPoints(points: readonly Signal[]): CopiedPoint[] {
  const omitted = new Set(validationDedupQueue(points).map(item => item.sourceId));
  return points.filter(point => !omitted.has(point.id)).map(point => ({ ...point, kept: true }));
}

/** Evidence records the explorer already filters by agent and by its own text search. */
export function historicalEvidence(points: readonly Signal[], options: { agentId?: string; query?: string; customer?: boolean } = {}): Evidence[] {
  const query = options.query?.trim().toLowerCase() ?? '';
  return keptPoints(points).flatMap(point => {
    const at = collectedAt(point.timestamp);
    if (!at) return [];
    const data = { title: point.label, ...(point.sourceUrl ? { url: point.sourceUrl } : {}), location: { lat: point.lat, lng: point.lng } };
    const evidence: Evidence = {
      id: point.id,
      invocationId: '',
      missionId: '',
      taskId: '',
      agentId: '',
      connectionId: point.source.slice(0, 200),
      toolId: '',
      collectedAt: at,
      digest: point.id,
      data: options.customer ? { mediaType: 'text/plain', text: readableResult(data) } : data,
      validation: 'pending',
      governance: initialEvidenceGovernance(),
    };
    if (options.agentId && evidence.agentId !== options.agentId) return [];
    if (query && !JSON.stringify(evidence).toLowerCase().includes(query)) return [];
    return [evidence];
  });
}

/** Freshness, coverage, and reliability in the objects the collection page already derives. */
export function collectionProfiles(evidence: readonly Evidence[], run: ConductorRun | undefined) {
  const routed = routeConductor({ run, evidence: [...evidence] });
  return { freshness: freshnessRows(routed), coverage: coverageRows(routed), reliability: reliabilityRows(routed) };
}

async function copiedPoints(missionId: string, options: { fetch?: typeof fetch; timeoutMs?: number; env?: Record<string, string | undefined> }): Promise<Signal[] | null> {
  const target = clickhouseSqlTarget(options.env);
  if (!target || !MISSION.test(missionId)) return null;
  try {
    const [evidenceRows, profileRows] = await Promise.all([
      rows(target, EVIDENCE, { mission: missionId }, options),
      rows(target, PROFILE, { mission: missionId }, options),
    ]);
    if (!evidenceRows.length && !profileRows.length) return [];
    return evidenceRows.flatMap(row => { const point = signal(row); return point ? [point] : []; });
  } catch {
    return null;
  }
}

/**
 * Adds copied evidence the registry does not already have. A ClickHouse failure returns the registry unchanged.
 * Same-source repeats stay out, which is the deduplication queue's existing result.
 */
export async function accelerateRegistry<T extends { activeMissionId?: string | null; conductorRuns?: { id: string }[]; evidence?: Evidence[] }>(registry: T, options: { customer?: boolean; fetch?: typeof fetch; timeoutMs?: number; env?: Record<string, string | undefined> } = {}): Promise<T> {
  if (!registry.evidence) return registry;
  const missionId = activeConductorRun(registry as Parameters<typeof activeConductorRun>[0])?.id ?? (registry.activeMissionId ?? '');
  if (!missionId) return registry;
  const points = await copiedPoints(missionId, options);
  if (!points?.length) return registry;
  const present = new Set(registry.evidence.map(item => item.id));
  const added = historicalEvidence(points, { customer: options.customer }).filter(item => !present.has(item.id)).map(item => ({ ...item, missionId }));
  if (!added.length) return registry;
  return { ...registry, evidence: [...registry.evidence, ...added] };
}
