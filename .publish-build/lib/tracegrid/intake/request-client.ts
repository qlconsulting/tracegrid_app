import { OFFLINE_INTAKE_METHOD } from './offline-intake';
import type { Mission } from '../intelligence-types';
import { qualificationSchema, promptArtifactSchema, type StoredIntakeOperation } from './contracts';
import { sourceReviewSchema } from './prefill-contracts';
import { ApiResponseError, readApiJson } from '../api-response';

export async function requestIntake(body: object | FormData) {
  const operation = body instanceof FormData ? 'file' : (body as { operation?: string }).operation;
  const timeout = operation === 'source-url' ? 65000 : operation === 'file' ? 90000 : 215000;
  const response = await fetch('/api/intake', { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(timeout), ...(body instanceof FormData ? { body } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  return readApiJson(response, 'Source preparation could not be confirmed.');
}
export async function readSavedIntake(requestId: string): Promise<StoredIntakeOperation> {
  const response = await fetch(`/api/intake?requestId=${encodeURIComponent(requestId)}`, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
  return readApiJson(response, 'The saved review is unavailable. Check again before requesting another generation.');
}
type Entry = { id: string; result?: StoredIntakeOperation; confirmedMissing?: boolean };
/** Reconcile a submitted request before retrying. A known failed attempt requires an explicit new attempt. */
export function createIntakePreparer(dependencies: {
  submit?: (body: object) => Promise<unknown>;
  read?: (id: string) => Promise<StoredIntakeOperation>;
  uuid?: () => string;
  wait?: () => Promise<void>;
  polls?: number;
} = {}) {
  const entries = new Map<string, Entry>();
  const submit = dependencies.submit ?? requestIntake, read = dependencies.read ?? readSavedIntake;
  const validate = (value: unknown, id: string, operation: StoredIntakeOperation['operation']): StoredIntakeOperation => {
    const record = value as StoredIntakeOperation | null;
    if (!record || record.id !== id || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) || record.operation !== operation || !['running', 'completed', 'blocked', 'indeterminate'].includes(record.status)) throw new Error('The intake response did not confirm this saved request. Check its original result before retrying.');
    if (record.status === 'completed') {
      const qualification = qualificationSchema.safeParse(record.qualification);
      const generatesPrompt = operation === 'prompt' || operation === 'optimize';
      const valid = operation === 'source-review' ? sourceReviewSchema.safeParse(record.sourceReview).success
        : qualification.success && (!generatesPrompt || (qualification.data.ready
          ? promptArtifactSchema.safeParse(record.prompt).success
          : record.prompt === undefined));
      if (!valid) throw new Error('The intake response did not confirm a complete saved result. Check its original result before retrying.');
    }
    return record;
  };
  return {
    /** `unconfirmed` means no saved result has been received yet, so the saved request should be checked before anything else. */
    outcome(key: string) { const entry = entries.get(key); return entry?.confirmedMissing ? 'missing' : entry?.result?.status ?? (entry ? 'unconfirmed' : undefined); },
    async prepare(key: string, operation: StoredIntakeOperation['operation'], mission: Mission, newAttempt = false): Promise<StoredIntakeOperation> {
      let entry = entries.get(key);
      let shouldSubmit = !entry;
      // A new attempt gets a new identity. The server still returns a live reservation for identical inputs instead of starting a second one.
      if (entry?.result && newAttempt && (entry.result.status !== 'completed' || entry.result.readinessMethod === OFFLINE_INTAKE_METHOD)) { entry = undefined; shouldSubmit = true; }
      if (!entry) { entry = { id: (dependencies.uuid ?? (() => crypto.randomUUID()))() }; entries.set(key, entry); }
      else if (entry.confirmedMissing && newAttempt) shouldSubmit = true;
      if (!shouldSubmit && ['completed', 'blocked'].includes(entry.result?.status ?? '')) return entry.result!;
      try {
        entry.confirmedMissing = false;
        const initial = shouldSubmit ? await submit({ operation, requestId: entry.id, mission }) : await read(entry.id);
        // The server may safely return a prior receipt for identical inputs. Keep its exact identity.
        const candidateId = shouldSubmit && initial && typeof initial === 'object' && typeof (initial as StoredIntakeOperation).id === 'string' ? (initial as StoredIntakeOperation).id : entry.id;
        entry.result = validate(initial, candidateId, operation);
        entry.id = entry.result.id;
        entry.confirmedMissing = false;
        // Preparation runs in the background, bounded per generation on the server; follow it for that long.
        const pollingDeadline = Date.now() + (operation === 'prompt' || operation === 'optimize' ? 400000 : 215000);
        for (let count = 0; entry.result.status === 'running' && count < (dependencies.polls ?? Infinity) && Date.now() < pollingDeadline; count++) {
          await (dependencies.wait ?? (() => new Promise(resolve => setTimeout(resolve, count < 15 ? 1000 : 2000))))();
          entry.result = validate(await read(entry.id), entry.id, operation);
        }
        return entry.result;
      } catch (error) {
        if (!shouldSubmit && error instanceof ApiResponseError && error.status === 404) {
          entry.confirmedMissing = true;
          throw new Error('No saved review was found for this request. Your text is retained; retry the request to submit it.');
        }
        throw error;
      }
    },
  };
}
