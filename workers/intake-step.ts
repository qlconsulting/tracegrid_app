import { INTAKE_JOB_LIMIT, decodeIntakeJob, verifiedIntakeRequest } from '../lib/tracegrid/intake/runner';

/**
 * Netlify background function (modern runtime) for up to 15 minutes.
 * ESM default export avoids Lambda compatibility mode so site secrets are not capped at 4KB.
 */
export default async function intakeStepBackground(request: Request) {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const body = await request.text();
  if (!body) return new Response(null, { status: 400 });
  if (Buffer.byteLength(body) > INTAKE_JOB_LIMIT) return new Response(null, { status: 413 });
  if (!verifiedIntakeRequest(body, request.headers, process.env.TEABLE_APP_TOKEN)) {
    return new Response(null, { status: 401 });
  }
  let job;
  try { job = decodeIntakeJob(body); } catch { return new Response(null, { status: 400 }); }
  const { continueIntake } = await import('../lib/tracegrid/intake/runner-runtime');
  await continueIntake(job);
  return new Response(null, { status: 204 });
}
