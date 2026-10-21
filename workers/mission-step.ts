import { z } from 'zod';
import { verifiedRunnerRequest } from '../lib/tracegrid/conductor/runner-auth';
const command = z.object({ action:z.literal('step'), runId:z.string().regex(/^conductor_[a-f0-9-]{36}$/), commandId:z.string().uuid() }).strict();

/**
 * Netlify background function (modern runtime). Accepts only signed machine requests.
 * ESM default export avoids Lambda compatibility mode so site secrets are not capped at 4KB.
 */
export default async function missionStepBackground(request: Request) {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const body = await request.text();
  if (!body || body.length > 4096) return new Response(null, { status: 400 });
  if (Buffer.byteLength(body) > 2048 || !verifiedRunnerRequest(body, request.headers, process.env.TEABLE_APP_TOKEN)) {
    return new Response(null, { status: 401 });
  }
  let job;
  try { job = command.parse(JSON.parse(body)); } catch { return new Response(null, { status: 400 }); }
  const { continueMission } = await import('../lib/tracegrid/conductor/runner-runtime');
  await continueMission(job.runId, job.commandId);
  return new Response(null, { status: 204 });
}
