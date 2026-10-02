import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { OperationalContradiction } from './contradictions';

export type DeadLetterKind = 'contradiction' | 'telemetry';
type Parked<T> = { id: string; kind: DeadLetterKind; attempts: number; failedAt: string; payload: T };
export type DeadLetter = Parked<unknown>;

const LIMIT = 100;
const contradictions: Parked<OperationalContradiction>[] = [];
const telemetry: Parked<Record<string, unknown>>[] = [];
let hydrated = false;
let flushing = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let replay: ((record: Record<string, unknown>) => Promise<boolean>) | undefined;

export function deadLetterPath() {
  return join(tmpdir(), 'tracegrid-dead-letter.json');
}

export function resetDeadLettersForTests() {
  contradictions.splice(0, contradictions.length);
  telemetry.splice(0, telemetry.length);
  if (timer) clearTimeout(timer);
  timer = undefined;
  flushing = false;
  hydrated = true;
}

export function pendingDeadLetters(): readonly DeadLetter[] {
  return [...contradictions, ...telemetry];
}

/** Keeps a rejected contradiction until a later drain. The mission result is unchanged. */
export function retainFailedContradictionBatch(rows: readonly OperationalContradiction[]) {
  const now = new Date().toISOString();
  for (const row of rows) {
    const existing = contradictions.find(item => item.id === row.id);
    if (existing) {
      existing.payload = row;
      existing.attempts += 1;
      existing.failedAt = now;
    } else {
      if (contradictions.length >= LIMIT) contradictions.shift();
      contradictions.push({ id: row.id, kind: 'contradiction', attempts: 1, failedAt: now, payload: row });
    }
  }
  persist();
  return retryDelay(contradictions[0]?.attempts ?? 1);
}

export function claimContradictionRetries(limit: number) {
  hydrate();
  return contradictions.splice(0, Math.max(0, limit));
}

export function contradictionRetryCount() {
  return contradictions.length;
}

/** A journal insert that timed out waits here and is replayed with the same record key. */
export function stageTelemetryDeadLetter(input: { recordKey: string; tenantId: string; operation: string; record: object }) {
  hydrate();
  const id = `telemetry\0${input.tenantId}\0${input.recordKey}`;
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = { ...(input.record as Record<string, unknown>), tenant_id: input.tenantId, organization_id: input.tenantId };
  const existing = telemetry.find(item => item.id === id);
  if (existing) {
    existing.payload = payload;
    existing.attempts += 1;
    existing.failedAt = now;
  } else {
    if (telemetry.length >= LIMIT) telemetry.shift();
    telemetry.push({ id, kind: 'telemetry', attempts: 1, failedAt: now, payload });
  }
  persist();
  scheduleFlush();
}

/** The journal client registers the only replay path. A conflict means the row already landed. */
export function bindTelemetryReplay(fn: (record: Record<string, unknown>) => Promise<boolean>) {
  replay = fn;
}

function retryDelay(attempts: number) {
  return Math.min(60_000, 1000 * 2 ** Math.max(0, attempts - 1));
}

function scheduleFlush(delay = 1000) {
  if (process.env.NODE_TEST_CONTEXT || timer || flushing || !replay || !telemetry.length) return;
  timer = setTimeout(() => { timer = undefined; void flushTelemetry(); }, delay);
}

async function flushTelemetry() {
  if (process.env.NODE_TEST_CONTEXT || flushing || !replay) return;
  const batch = telemetry.splice(0, 10);
  if (!batch.length) return;
  flushing = true;
  let delay = 1000;
  try {
    for (const entry of batch) {
      const record = { ...entry.payload };
      delete record.tenant_id;
      delete record.organization_id;
      const ok = await replay(record).catch(() => false);
      if (!ok) {
        entry.attempts += 1;
        entry.failedAt = new Date().toISOString();
        telemetry.push(entry);
        delay = retryDelay(entry.attempts);
      }
    }
  } catch {
    telemetry.push(...batch);
    delay = 5000;
  } finally {
    flushing = false;
    if (telemetry.length > LIMIT) telemetry.splice(0, telemetry.length - LIMIT);
    persist();
    if (telemetry.length) scheduleFlush(delay);
  }
}

function hydrate() {
  if (hydrated || process.env.NODE_TEST_CONTEXT) return;
  hydrated = true;
  try {
    const parsed = JSON.parse(readFileSync(deadLetterPath(), 'utf8')) as { contradictions?: Parked<OperationalContradiction>[]; telemetry?: Parked<Record<string, unknown>>[] };
    if (Array.isArray(parsed.contradictions)) contradictions.push(...parsed.contradictions.slice(-LIMIT));
    if (Array.isArray(parsed.telemetry)) telemetry.push(...parsed.telemetry.slice(-LIMIT));
  } catch { /* The buffer starts empty. */ }
}

function persist() {
  if (process.env.NODE_TEST_CONTEXT) return;
  try {
    const path = deadLetterPath();
    const temporary = `${path}.tmp`;
    mkdirSync(tmpdir(), { recursive: true });
    writeFileSync(temporary, JSON.stringify({ contradictions, telemetry }));
    renameSync(temporary, path);
  } catch { /* The in-memory buffer still retries for this process. */ }
}
