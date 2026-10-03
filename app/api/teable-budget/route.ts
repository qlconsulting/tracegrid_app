import { verifiedTeableBudgetRequest } from '@/lib/tracegrid/intelligence/teable-budget-auth';
import { drainDeferredTeable } from '@/lib/tracegrid/intelligence/deferred-teable';
import { promoteApprovedDoctrinalReferences } from '@/lib/tracegrid/intelligence/doctrinal-directory';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 26;

/** The minute scheduler drains queued Teable work, then promotes owner-approved official documents. Browser sessions are not accepted. */
export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > 512) return new Response(null, { status: 413 });
  const body = await request.text();
  if (body.length > 512) return new Response(null, { status: 413 });
  if (!verifiedTeableBudgetRequest(body, request.headers, process.env.TEABLE_APP_TOKEN)) return new Response(null, { status: 401 });
  if (body !== '{"action":"drain"}') return new Response(null, { status: 400 });
  await drainDeferredTeable();
  await promoteApprovedDoctrinalReferences().catch(() => console.error('[TraceGrid promotion] Approved documents were not promoted; the next minute retries.'));
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
