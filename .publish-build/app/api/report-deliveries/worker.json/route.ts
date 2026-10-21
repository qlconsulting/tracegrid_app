import { z } from 'zod';
import { missionRunnerOrigin } from '@/lib/tracegrid/conductor/runner-auth';
import { emailedAnalysis } from '@/lib/tracegrid/analyst/information-domain/delivery';
import { emailedAnalysis as emailedEntitySearch } from '@/lib/tracegrid/analyst/entity-search/delivery';
import { emailedResearch } from '@/lib/tracegrid/analyst/social-research/delivery';
import { REPORT_DELIVERY_PATH, deliverySignature, verifiedDeliveryRequest } from '@/lib/tracegrid/report-delivery/runner-auth';
import { driveDelivery, localDeliveries, planSweep, type DeliveryHandlers } from '@/lib/tracegrid/report-delivery/runner';
import { DELIVERY_ID } from '@/lib/tracegrid/report-delivery/store';

/*
 * Reports TraceGrid emails when complete (owner request, 2026-10-15), driven by the Worker's minute scheduler. A sweep
 * finds the deliveries due and drives each in a signed request of its own; the sweep answers when those drives finish,
 * so the scheduler stays connected to them and they run to the end whether or not anyone is signed in. A separate
 * signed machine endpoint: it accepts no browser session.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 900;
/** A drive answers within the scheduler's 15-minute slot: the run's 12 minutes (12:30 at most), then its email. */
const DRIVE_WAIT_MS = 880_000;
const HANDLERS: DeliveryHandlers = { 'information-domain': emailedAnalysis, 'entity-search': emailedEntitySearch, 'social-research': emailedResearch };
const command = z.discriminatedUnion('action', [
  z.object({ action: z.literal('sweep'), scope: z.literal('local').optional() }).strict(),
  z.object({ action: z.literal('drive'), id: z.string().regex(DELIVERY_ID) }).strict(),
]);

async function requestDrive(id: string) {
  const secret = process.env.TEABLE_APP_TOKEN;
  if (!secret) throw new Error('Report delivery credential is unavailable.');
  const body = JSON.stringify({ action: 'drive', id }), timestamp = String(Date.now());
  const response = await fetch(`${missionRunnerOrigin()}${REPORT_DELIVERY_PATH}`, {
    method: 'POST', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(DRIVE_WAIT_MS), body,
    headers: { 'content-type': 'application/json', 'x-tracegrid-time': timestamp, 'x-tracegrid-signature': deliverySignature(body, timestamp, secret) },
  });
  if (response.status !== 204) throw new Error('Report delivery drive was not completed.');
}

export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > 2048) return new Response(null, { status: 413 });
  const reader = request.body?.getReader(); let body = '', bytes = 0;
  if (!reader) return new Response(null, { status: 400 });
  const decoder = new TextDecoder();
  try {
    for (;;) { const chunk = await reader.read(); if (chunk.done) break; bytes += chunk.value.length; if (bytes > 2048) { await reader.cancel(); return new Response(null, { status: 413 }); } body += decoder.decode(chunk.value, { stream: true }); }
    body += decoder.decode();
  } finally { reader.releaseLock(); }
  if (!verifiedDeliveryRequest(body, request.headers, process.env.TEABLE_APP_TOKEN)) return new Response(null, { status: 401 });
  let job; try { job = command.parse(JSON.parse(body)); } catch { return new Response(null, { status: 400 }); }
  if (job.action === 'drive') {
    try { await driveDelivery(job.id, HANDLERS); } catch { console.error('[TraceGrid report delivery] A drive needs a status check.'); }
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  }
  // The `next dev` sweep (scope local) drives only deliveries this server queued; the Worker's sweep drives every one.
  // Drives start first, so settling the rest (notices included) never takes time from a run.
  try {
    const plan = await planSweep({ only: job.scope === 'local' ? localDeliveries() : undefined });
    await Promise.all([...plan.due.map(id => requestDrive(id).catch(() => console.error('[TraceGrid report delivery] A scheduled drive needs another check.'))), plan.settle()]);
  } catch { console.error('[TraceGrid report delivery] The scheduled sweep needs another check.'); }
  return new Response(null, { status: 202, headers: { 'Cache-Control': 'no-store' } });
}
