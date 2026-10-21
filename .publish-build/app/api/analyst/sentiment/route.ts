import { ZodError } from 'zod';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { sentimentRequestSchema } from '@/lib/tracegrid/analyst/sentiment/contract';
import { analyzeSentiment, sentimentLanguages } from '@/lib/tracegrid/analyst/sentiment/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

async function signedIn() {
  const actor = await verifiedIdentity();
  if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to use Sentiment Analysis.', 401);
  requireAccount(actor);
}
function failure(error: unknown) {
  if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
  if (error instanceof ZodError || error instanceof SyntaxError) return Response.json({ error: { code: 'invalid_arguments', message: error instanceof ZodError ? error.issues[0]?.message ?? 'Check the text and language.' : 'Enter valid text.' } }, { status: 400, headers });
  return Response.json({ error: { code: 'unavailable', message: 'Sentiment Analysis could not complete this request. Try again shortly.' } }, { status: 503, headers });
}

export const GET = withIdentityScope(async () => {
  try { await signedIn(); return Response.json({ languages: sentimentLanguages() }, { headers }); }
  catch (error) { return failure(error); }
});

export const POST = withIdentityScope(async (request: Request) => {
  try {
    await signedIn();
    assertSameOriginBrowserRequest(request);
    const body = await request.text();
    if (body.length > 90_000) throw new RuntimeFailure('invalid_arguments', 'This text is too large. Keep it under 20,000 characters.', 413);
    return Response.json(analyzeSentiment(sentimentRequestSchema.parse(JSON.parse(body))), { headers });
  } catch (error) { return failure(error); }
});
