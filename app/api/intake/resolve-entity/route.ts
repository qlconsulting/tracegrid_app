import { ZodError, z } from 'zod';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { resolveIntakeEntity } from '@/lib/tracegrid/intake/entity-resolution';
import { resolveCompany } from '@/lib/tracegrid/analyst/people-business/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const headers = { 'Cache-Control': 'private, no-store' };

/**
 * Confirm-entity resolution for intake. A browser intake (Entity Search, Information Domain, or a
 * Mission Intake primary entity) posts the entity fields and gets candidates to confirm before any
 * billed call. This is the cheap, search-only path: it never runs the billed enrich (that is the
 * heavy pull at start-of-execution, after the user commits). LeadOcean is encoded here as the
 * people/business base; a reference makes no call, and a failed or empty search hands the category
 * back to the agents. The route lives outside the analyst silo so an analyst tool can reach it only
 * across this boundary, never by importing the encoded client.
 */
const resolveEntitySchema = z
  .object({
    entityType: z.string().trim().min(1).max(40),
    subject: z.string().trim().min(1).max(500),
    disambiguators: z.string().trim().max(2000).optional(),
    // Entity Search sends a list of seeds; other surfaces may send free text. Both are accepted.
    knownIdentifiers: z.union([z.string().trim().max(2000), z.array(z.string().trim().min(1).max(300)).max(16)]).optional(),
    locationContext: z.string().trim().max(200).optional(),
  })
  .strict();

export const POST = withIdentityScope(async (request: Request) => {
  try {
    const actor = await verifiedIdentity();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to resolve an entity.', 401);
    requireAccount(actor);
    assertSameOriginBrowserRequest(request);
    const body = await request.text();
    if (body.length > 8_000) throw new RuntimeFailure('invalid_arguments', 'This request is too large.', 413);
    const input = resolveEntitySchema.parse(JSON.parse(body));
    // Only the company search is wired: a person resolves from a LinkedIn URL with no call, and
    // person search is not offered until a structured affiliation field exists (see the map).
    const resolution = await resolveIntakeEntity(input, { resolveCompany: (query) => resolveCompany(query) });
    return Response.json(resolution, { headers });
  } catch (error) {
    if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    if (error instanceof ZodError) return Response.json({ error: { code: 'invalid_arguments', message: error.issues[0]?.message ?? 'Check the request fields.' } }, { status: 400, headers });
    if (error instanceof SyntaxError) return Response.json({ error: { code: 'invalid_arguments', message: 'Enter a valid request.' } }, { status: 400, headers });
    return Response.json({ error: { code: 'unavailable', message: 'Entity resolution could not complete this request.' } }, { status: 503, headers });
  }
});
