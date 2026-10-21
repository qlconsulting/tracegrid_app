import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { deliverableFormats } from '@/lib/tracegrid/deliverables';
import { deliverableDoctrineFor } from '@/lib/tracegrid/intelligence/deliverable-doctrine';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const headers = { 'Cache-Control': 'private, no-store' };

/**
 * The Contextual Intelligence Layer's answer to the intake's deliverable question: the doctrinal format standards and
 * references for the chosen format and the stated service or agency, read from the TraceGrid base through the Teable
 * API. A signed-in browser intake asks here; nothing is billed and nothing is written. Each reference carries its source
 * link, which the user and the agents verify rather than taking the table on trust.
 */
export const GET = withIdentityScope(async (request: Request) => {
  try {
    const actor = await verifiedIdentity();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to read deliverable doctrine.', 401);
    requireAccount(actor);
    assertSameOriginBrowserRequest(request);
    const url = new URL(request.url);
    const format = (url.searchParams.get('format') ?? '').trim();
    if (!(deliverableFormats as readonly string[]).includes(format)) throw new RuntimeFailure('invalid_arguments', 'Choose a listed deliverable format.', 400);
    const agency = (url.searchParams.get('agency') ?? '').trim().slice(0, 2000);
    const doctrine = await deliverableDoctrineFor(format, agency || undefined);
    return Response.json({ ...doctrine, references: doctrine.references.map(row => ({ refId: row.refId, agency: row.agency, publication: row.publication, title: row.title, edition: row.edition, status: row.status, sourceLink: row.pdfUrl, landingLink: row.landingUrl, accessNote: row.accessNote })) }, { headers });
  } catch (error) {
    if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    return Response.json({ error: { code: 'unavailable', message: 'Deliverable doctrine could not be read.' } }, { status: 503, headers });
  }
});
