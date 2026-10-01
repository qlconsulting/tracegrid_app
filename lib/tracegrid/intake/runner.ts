import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { missionDraftSchema } from '../intelligence-types';
import { missionRunnerOrigin } from '../conductor/runner-auth';
import { INTAKE_BODY_LIMIT } from './source-content';

export const INTAKE_RUNNER_PATH = '/.netlify/functions/intake-step-background';
export const INTAKE_JOB_LIMIT = INTAKE_BODY_LIMIT + 16384;
const context = 'tracegrid-intake-runner/v1:appbZgHbvZ5bQ0pmIeb';
export const intakeJobSchema = z.object({
  action: z.literal('intake'),
  actor: z.object({ subject: z.string().min(1).max(200), email: z.string().min(3).max(320), role: z.enum(['administrator', 'user']) }).strict(),
  requestId: z.string().uuid(),
  operation: z.enum(['review', 'prompt', 'source-review', 'cues', 'optimize']),
  mission: missionDraftSchema,
}).strict();
export type IntakeJob = z.infer<typeof intakeJobSchema>;
/** Raised when the background function did not confirm a job. `mayHaveStarted` is false only when it certainly never received it. */
export class IntakeDispatchError extends Error { constructor(message: string, public mayHaveStarted: boolean) { super(message); } }

export function intakeRunnerSignature(body: string, timestamp: string, secret: string) {
  const key = createHmac('sha256', secret).update(context).digest();
  return createHmac('sha256', key).update(`${timestamp}\nPOST\n${INTAKE_RUNNER_PATH}\n${body}`).digest('hex');
}
export function verifiedIntakeRequest(body: string, headers: Headers, secret: string | undefined, now = Date.now()) {
  const timestamp = headers.get('x-tracegrid-time') ?? '', signature = headers.get('x-tracegrid-signature') ?? '';
  if (!secret || !/^\d{13}$/.test(timestamp) || Math.abs(now - Number(timestamp)) > 60000 || !/^[a-f0-9]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(intakeRunnerSignature(body, timestamp, secret), 'hex'));
}
/** Hands a reserved preparation to the background function, which runs for up to 15 minutes. */
export async function queueIntakeGeneration(job: IntakeJob, secret = process.env.TEABLE_APP_TOKEN) {
  if (!secret) throw new IntakeDispatchError('Intake runner credential is unavailable.', false);
  const body = JSON.stringify(intakeJobSchema.parse(job)), timestamp = String(Date.now());
  if (Buffer.byteLength(body) > INTAKE_JOB_LIMIT) throw new IntakeDispatchError('The intake job is too large for background preparation.', false);
  let response: Response;
  try {
    response = await fetch(`${missionRunnerOrigin()}${INTAKE_RUNNER_PATH}`, {
      method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000), body,
      headers: { 'content-type': 'application/json', 'x-tracegrid-time': timestamp, 'x-tracegrid-signature': intakeRunnerSignature(body, timestamp, secret) },
    });
  } catch (error) {
    // A timeout may follow delivery; a refused connection never reached the function.
    throw new IntakeDispatchError('Background preparation was not acknowledged.', !(error instanceof TypeError));
  }
  if (response.status !== 202) throw new IntakeDispatchError('Background preparation was not accepted.', false);
}
