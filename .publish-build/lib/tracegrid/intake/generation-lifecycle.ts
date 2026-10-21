import { RuntimeFailure } from '../runtime/contracts';
import type { CognitiveRun } from '../runtime/learning';
import type { StoredIntakeOperation } from './contracts';

// An intake generation is bounded independently of its HTTP request. Recovery
// releases only an expired reservation; its unknown outcome is never replayed.
export const INTAKE_GENERATION_MS = 180_000;
export const INTAKE_RECOVERY_GRACE_MS = 120_000;
export const INTAKE_RELEASE_GRACE_MS = 30_000;
export const INTAKE_RECOVERY_NOTICE = 'The earlier intake review needs administrator recovery. Your source and edits are retained.';
export const INTAKE_RELEASED_NOTICE = 'This intake generation passed its deadline without a confirmed result. It was released automatically so new preparation can start; it was not replayed.';
export function intakeLeaseExpiry(run: Pick<CognitiveRun, 'leaseExpiresAt' | 'startedAt'>) {
  return run.leaseExpiresAt ? Date.parse(run.leaseExpiresAt) : Date.parse(run.startedAt) + INTAKE_GENERATION_MS;
}
/** A generation that outlived its lease by the grace period has no live owner left to save its outcome. */
export function releasableIntakeRun(run: CognitiveRun, now = Date.now()) {
  if (run.status !== 'running' || !intakeGenerationId(run)) return false;
  const expires = intakeLeaseExpiry(run);
  return Number.isFinite(expires) && now >= expires + INTAKE_RELEASE_GRACE_MS;
}
/** A running preparation is stale once it is past its generation window and none of its generations is still live. */
export function staleIntakeOperation(record: StoredIntakeOperation, runs: CognitiveRun[] = [], now = Date.now()) {
  if (record.status !== 'running') return false;
  const created = Date.parse(record.createdAt);
  if (!Number.isFinite(created) || now < created + INTAKE_GENERATION_MS + INTAKE_RELEASE_GRACE_MS) return false;
  return !runs.some(run => run.subject === record.subject && intakeGenerationId(run) === record.id && run.status === 'running' && !releasableIntakeRun(run, now));
}
export function intakeGenerationId(run: Pick<CognitiveRun, 'missionId' | 'method'>): string | null {
  const id = /^intake:([a-f0-9-]{36})$/i.exec(run.missionId)?.[1];
  return id && ['intake:source-review', 'intake:cues', 'intake:review', 'intake:prompt'].includes(run.method.family) ? id : null;
}
export function intakeRecoveryCandidate(run: CognitiveRun, operations: StoredIntakeOperation[], now = Date.now()) {
  const id = intakeGenerationId(run);
  const operation = operations.find(item => item.id === id && item.subject === run.subject);
  if (!id || !operation || run.status !== 'running' || !Number.isFinite(Date.parse(run.startedAt))) return null;
  const phases: Record<string, string[]> = { 'source-review': ['source-review'], cues: ['cues'], review: ['review'], prompt: ['review', 'prompt'], optimize: ['review', 'prompt'] };
  if (!phases[operation.operation]?.includes(run.method.family.slice(7))) return null;
  const expires = run.leaseExpiresAt ? Date.parse(run.leaseExpiresAt) : Date.parse(run.startedAt) + INTAKE_GENERATION_MS;
  if (!Number.isFinite(expires) || now < expires + INTAKE_RECOVERY_GRACE_MS) return null;
  return { runId: run.id, requestId: operation.id, operation: operation.operation, startedAt: run.startedAt, expiredAt: new Date(expires).toISOString(), preparationStatus: operation.status };
}
export async function boundedIntakeGeneration<T>(execute: (signal: AbortSignal) => Promise<T>, milliseconds = INTAKE_GENERATION_MS): Promise<T> {
  const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined;
  const interrupted = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { const error = new RuntimeFailure('timeout', 'The intake generation deadline elapsed. Its result is unconfirmed; the original preparation will not be replayed.', 504); controller.abort(error); reject(error); }, milliseconds);
  });
  try { return await Promise.race([Promise.resolve().then(() => execute(controller.signal)), interrupted]); }
  finally { if (timer) clearTimeout(timer); }
}
