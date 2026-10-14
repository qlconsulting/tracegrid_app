import { after } from 'next/server';
import { z } from 'zod';
import { verifiedRunnerRequest } from '@/lib/tracegrid/conductor/runner-auth';
import { continueMission, driveMission, localMissionRuns, missionRunner, requestMissionDrive } from '@/lib/tracegrid/conductor/runner-runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;
const command = z.discriminatedUnion('action', [
  z.object({ action: z.literal('step'), runId: z.string().regex(/^conductor_[a-f0-9-]{36}$/), commandId: z.string().uuid() }).strict(),
  z.object({ action: z.literal('drive'), runId: z.string().regex(/^conductor_[a-f0-9-]{36}$/) }).strict(),
  z.object({ action: z.literal('sweep'), scope: z.literal('local').optional() }).strict(),
]);
// A separate signed machine endpoint. It does not accept browser sessions or grant mission approval.
export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > 2048) return new Response(null, { status: 413 });
  const reader = request.body?.getReader(); let body = '', bytes = 0;
  if (!reader) return new Response(null, { status: 400 });
  const decoder = new TextDecoder();
  try {
    for (;;) { const chunk = await reader.read(); if (chunk.done) break; bytes += chunk.value.length; if (bytes > 2048) { await reader.cancel(); return new Response(null, { status: 413 }); } body += decoder.decode(chunk.value, { stream: true }); }
    body += decoder.decode();
  } finally { reader.releaseLock(); }
  if (!verifiedRunnerRequest(body, request.headers, process.env.TEABLE_APP_TOKEN)) return new Response(null, { status: 401 });
  let parsed; try { parsed = command.parse(JSON.parse(body)); } catch { return new Response(null, { status: 400 }); }
  const job = parsed;
  // Drives and the sweep answer only when their steps finish: the connected caller keeps them inside Cloudflare's request limits.
  if (job.action === 'drive') { await driveMission(job.runId); return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } }); }
  if (job.action === 'sweep') {
    // The `next dev` sweep (scope local) continues only missions this server has run; the Worker's sweep covers every mission.
    try { await Promise.all((await missionRunner.pending(job.scope === 'local' ? localMissionRuns() : undefined)).slice(0, 4).map(runId => requestMissionDrive(runId).catch(() => console.error('[TraceGrid mission runner] Scheduled drive needs another check.')))); }
    catch { console.error('[TraceGrid mission runner] Scheduled handoff needs another check.'); }
    return new Response(null, { status: 202, headers: { 'Cache-Control': 'no-store' } });
  }
  after(async () => { await continueMission(job.runId, job.commandId); });
  return new Response(null, { status: 202, headers: { 'Cache-Control': 'no-store' } });
}
