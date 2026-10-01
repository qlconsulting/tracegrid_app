import { ZodError } from 'zod';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { factCheckSearchSchema } from '@/lib/tracegrid/analyst/fact-checker/contract';
import { searchFactChecks } from '@/lib/tracegrid/analyst/fact-checker/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export const POST = withIdentityScope(async (request: Request) => {
  try {
    const actor = await verifiedIdentity();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to use the Fact Checker.', 401);
    requireAccount(actor);
    assertSameOriginBrowserRequest(request);
    const body = await request.text();
    if (body.length > 8_000) throw new RuntimeFailure('invalid_arguments', 'This search is too large.', 413);
    return Response.json(await searchFactChecks(factCheckSearchSchema.parse(JSON.parse(body))), { headers });
  } catch (error) {
    if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    if (error instanceof ZodError || error instanceof SyntaxError) return Response.json({ error: { code: 'invalid_arguments', message: error instanceof ZodError ? error.issues[0]?.message ?? 'Check the search fields.' : 'Enter a valid search.' } }, { status: 400, headers });
    return Response.json({ error: { code: 'unavailable', message: 'The Fact Checker could not complete this search. Try again shortly.' } }, { status: 503, headers });
  }
});
