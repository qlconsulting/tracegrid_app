import { ZodError } from 'zod';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { iirChatRequestSchema } from '@/lib/tracegrid/analyst/intelligence-report/contract';
import { draftIntelligenceReport } from '@/lib/tracegrid/analyst/intelligence-report/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const headers = { 'Cache-Control': 'private, no-store' };

export const POST = withIdentityScope(async (request: Request) => {
  try {
    const actor = await verifiedIdentity();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to draft an Intelligence Information Report.', 401);
    requireAccount(actor);
    assertSameOriginBrowserRequest(request);
    const body = await request.text();
    if (body.length > 400_000) throw new RuntimeFailure('invalid_arguments', 'This conversation is too long. Start a new report or shorten the pasted source.', 413);
    return Response.json(await draftIntelligenceReport(iirChatRequestSchema.parse(JSON.parse(body))), { headers });
  } catch (error) {
    if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    if (error instanceof ZodError || error instanceof SyntaxError) return Response.json({ error: { code: 'invalid_arguments', message: error instanceof ZodError ? error.issues[0]?.message ?? 'Check the message and draft.' : 'Enter a valid message.' } }, { status: 400, headers });
    return Response.json({ error: { code: 'unavailable', message: 'The report assistant could not answer. Your draft is kept; try again shortly.' } }, { status: 503, headers });
  }
});
