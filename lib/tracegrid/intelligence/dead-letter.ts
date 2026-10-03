import { keepAlive } from '../runtime/keep-alive';

export type DeadLetter = { id: string; kind: 'telemetry'; attempts: number; failedAt: string; payload: Record<string, unknown> };

const LIMIT = 100;
/** How long a rejected journal write is retried after its response. Cloudflare keeps after() work for 30 seconds. */
export const REPLAY_WINDOW_MS = 20_000;
const telemetry: DeadLetter[] = [];
let replaying: Promise<void> | undefined;
let replay: ((record: Record<string, unknown>) => Promise<boolean>) | undefined;

export function resetDeadLettersForTests() {
  telemetry.splice(0, telemetry.length);
  replaying = undefined;
}

export function pendingDeadLetters(): readonly DeadLetter[] {
  return [...telemetry];
}

/** A journal insert NoCodeBackend rejected as unavailable is replayed with the same record key for a short window, then dropped. */
export function stageTelemetryDeadLetter(input: { recordKey: string; tenantId: string; operation: string; record: object }) {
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
  if (!process.env.NODE_TEST_CONTEXT) keepAlive(replayParkedTelemetry());
}

/** The journal client registers the only replay path. A conflict means the row already landed. */
export function bindTelemetryReplay(fn: (record: Record<string, unknown>) => Promise<boolean>) {
  replay = fn;
}

/** One replay loop runs at a time. Writes still parked when the window closes are dropped. */
export function replayParkedTelemetry(deadline = Date.now() + REPLAY_WINDOW_MS): Promise<void> {
  replaying ??= replayUntil(deadline).catch(() => undefined).finally(() => { replaying = undefined; });
  return replaying;
}

async function replayUntil(deadline: number) {
  while (telemetry.length && replay && Date.now() < deadline) {
    const entry = telemetry[0];
    const record = { ...entry.payload };
    delete record.tenant_id;
    delete record.organization_id;
    if (await replay(record).catch(() => false)) {
      telemetry.splice(telemetry.indexOf(entry), 1);
      continue;
    }
    entry.attempts += 1;
    entry.failedAt = new Date().toISOString();
    const wait = Math.min(5_000, 1000 * 2 ** (entry.attempts - 2), Math.max(0, deadline - Date.now()));
    await new Promise(resolve => setTimeout(resolve, wait));
  }
  if (telemetry.length && Date.now() >= deadline) {
    console.error(`[TraceGrid journal] ${telemetry.length} rejected journal writes were dropped after the retry window.`);
    telemetry.splice(0, telemetry.length);
  }
}
