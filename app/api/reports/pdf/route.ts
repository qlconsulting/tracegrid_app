import { ZodError } from 'zod';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { documentIdFor, issueReportPdf, pdfHeaders, readCapped } from '@/lib/tracegrid/report-pdf';
import { COMPOSE_SURFACE, composeSchema, composedDocument } from '@/lib/tracegrid/report-compose';

/*
 * Protected PDFs for documents composed in the browser: the Intelligence Information Report, Grid media reviews and
 * Writing Studio reports (TraceGrid Report Standard, owner approval 2026-10-14). The browser sends only the content;
 * the layout is built on the server, printed, locked against editing, certified when the signing certificate is
 * configured and fingerprinted. The browser receives the PDF only.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const MAX_BODY_BYTES = 12_000_000;
const recent = new Map<string, number[]>();
/** At most 20 documents per account every five minutes on one server instance: each one is printed by a paid service. */
function withinRate(account: string, now = Date.now()) {
  const times = (recent.get(account) ?? []).filter(at => now - at < 300_000);
  if (times.length >= 20) { recent.set(account, times); return false; }
  times.push(now);
  recent.set(account, times);
  if (recent.size > 1_000) recent.delete(recent.keys().next().value!);
  return true;
}

export const POST = withIdentityScope(async (request: Request) => {
  try {
    const actor = await verifiedIdentity();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to export documents.', 401);
    requireAccount(actor);
    assertSameOriginBrowserRequest(request);
    // Read with a cap, so a body sent without a length (or with a false one) is never held in full.
    const raw = await readCapped(request.body, MAX_BODY_BYTES);
    if (!raw) throw new RuntimeFailure('invalid_arguments', 'This document is too large to export.', 413);
    const input = composeSchema.parse(JSON.parse(new TextDecoder().decode(raw)));
    if (!withinRate(actor.subject)) throw new RuntimeFailure('task_busy', 'You have exported many documents in the last few minutes. Try again shortly.', 429);
    const pdf = await issueReportPdf({ ...composedDocument(input), documentId: await documentIdFor(input), issuedBy: actor.subject }, COMPOSE_SURFACE[input.kind], { signal: request.signal });
    return new Response(pdf.pdf, { headers: pdfHeaders(pdf) });
  } catch (error) {
    const invalid = error instanceof ZodError || error instanceof SyntaxError;
    return Response.json({ error: invalid ? { code: 'invalid_arguments', message: 'The document could not be read for export.' } : safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : invalid ? 400 : 503, headers });
  }
});
