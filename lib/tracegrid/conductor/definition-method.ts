import type { LearningEntry, MethodRevision } from '../runtime/learning';

export const DEFINITION_TIMEOUT_MS = 100_000;
export const DEFINITION_MAX_TOKENS = 3200;
export const REVIEWED_PLANNER_TIMEOUT = 'e188f6bab9b86696236e4be21f1b15d9d497a4cda27940843a80ebc34ff74833';
const historicalTimeout = 'The external operation timed out. Its outcome may be unknown; it will not be automatically retried.';
const unavailable = ['AxiomForge agent generation failed (HTTP 404); no retry was made.', 'AxiomForge’s agent API is not available. Restore its standalone app and authenticated agent route before generating specifications.'];

/** A revision for reviewed historical failures, never permission to replay an uncertain run. */
export function reviewedDefinitionRevision(failures: LearningEntry[]): MethodRevision | undefined {
  if (!failures.length || failures.some(entry => entry.method.family !== 'conductor:specify' || !(unavailable.includes(entry.result) || entry.agentId === 'a2' && entry.key === REVIEWED_PLANNER_TIMEOUT && entry.result === historicalTimeout))) return;
  return {
    approach: 'Generate bounded in-process agent definitions in their own saved execution step',
    steps: ['Review scoped Success and Failure records and retain the original uncertain operation', 'Verify the in-process generator configuration; never call the retired standalone agent endpoint', 'Pass the mission abort signal through model selection and generation, with a 100-second total deadline and 3200 output tokens', 'Validate complete system, doctrine and specification artifacts before applying them to this mission'],
    validation: ['Never replay a prior uncertain generation or reuse its request', 'Bound model discovery to ten seconds and reject cancellation before generation dispatch', 'Reject incomplete JSON and token-limited responses without automatic retry', 'Preserve the saved foundation and planning context; require human plan acceptance before collection'],
    revisionReason: 'The reviewed historical planner definition timed out, and earlier definitions encountered an unavailable standalone endpoint. The current in-process generator now observes the mission signal, bounds model discovery and total generation, and uses a concise output budget within a separate checkpoint. This is a new authorized definition after a proven pre-dispatch learning stop, or for a new mission; the historical timeout remains unresolved and is not replayed. Other failure keys still require their own substantive revision.',
    addressesFailures: [...new Set(failures.map(entry => entry.key))],
  };
}
