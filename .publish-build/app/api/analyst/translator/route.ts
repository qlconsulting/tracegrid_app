import { ZodError } from 'zod';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { translateRequestSchema } from '@/lib/tracegrid/analyst/translator/contract';
import { translateText } from '@/lib/tracegrid/analyst/translator/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

// Authentication and origin checks precede parsing and provider access.
export const POST = withIdentityScope(async (request: Request) => {
  try {
    const actor = await verifiedIdentity();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to use the Translator.', 401);
    requireAccount(actor);
    assertSameOriginBrowserRequest(request);
    const body = await request.text();
    if (body.length > 90_000) throw new RuntimeFailure('invalid_arguments', 'This text is too large. Keep it under 20,000 characters.', 413);
    const input = translateRequestSchema.parse(JSON.parse(body));
    return Response.json(await translateText(input), { headers });
  } catch (error) {
    if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    if (error instanceof ZodError || error instanceof SyntaxError) return Response.json({ error: { code: 'invalid_arguments', message: error instanceof ZodError ? error.issues[0]?.message ?? 'Check the text and languages.' : 'Enter valid text.' } }, { status: 400, headers });
    return Response.json({ error: { code: 'unavailable', message: 'The Translator could not complete this request.' } }, { status: 503, headers });
  }
});
