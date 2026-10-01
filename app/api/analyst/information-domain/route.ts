import { ZodError } from 'zod';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { informationDomainRequestSchema } from '@/lib/tracegrid/analyst/information-domain/contract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

// Template: validates the planned contract until its collection and analysis services are connected.
export const POST = withIdentityScope(async (request: Request) => {
  try {
    const actor = await verifiedIdentity();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to use Information Domain Analysis.', 401);
    requireAccount(actor);
    assertSameOriginBrowserRequest(request);
    const body = await request.text();
    if (body.length > 8_000) throw new RuntimeFailure('invalid_arguments', 'This request is too large.', 413);
    informationDomainRequestSchema.parse(JSON.parse(body));
    return Response.json({ error: { code: 'not_implemented', message: 'Information Domain Analysis is a template. Its collection and analysis services are not connected yet.' } }, { status: 501, headers });
  } catch (error) {
    if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    if (error instanceof ZodError || error instanceof SyntaxError) return Response.json({ error: { code: 'invalid_arguments', message: error instanceof ZodError ? error.issues[0]?.message ?? 'Check the request fields.' : 'Enter a valid request.' } }, { status: 400, headers });
    return Response.json({ error: { code: 'unavailable', message: 'Information Domain Analysis could not complete this request.' } }, { status: 503, headers });
  }
});
