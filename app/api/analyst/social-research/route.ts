import { ZodError } from 'zod';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { socialSearchSchema } from '@/lib/tracegrid/analyst/social-research/contract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

// Template: validates the planned contract until public social providers are connected.
export const POST = withIdentityScope(async (request: Request) => {
  try {
    const actor = await verifiedIdentity();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to use Social Research.', 401);
    requireAccount(actor);
    assertSameOriginBrowserRequest(request);
    const body = await request.text();
    if (body.length > 8_000) throw new RuntimeFailure('invalid_arguments', 'This search is too large.', 413);
    socialSearchSchema.parse(JSON.parse(body));
    return Response.json({ error: { code: 'not_implemented', message: 'Social Research is a template. Its social media providers are not connected yet.' } }, { status: 501, headers });
  } catch (error) {
    if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    if (error instanceof ZodError || error instanceof SyntaxError) return Response.json({ error: { code: 'invalid_arguments', message: error instanceof ZodError ? error.issues[0]?.message ?? 'Check the search fields.' : 'Enter a valid search.' } }, { status: 400, headers });
    return Response.json({ error: { code: 'unavailable', message: 'Social Research could not complete this request.' } }, { status: 503, headers });
  }
});
