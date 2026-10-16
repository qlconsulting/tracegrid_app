import { ZodError } from 'zod';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { socialResearchRequestSchema, type RunError } from '@/lib/tracegrid/analyst/social-research/contract';
import { analyzeSocialResearch, assertSocialResearchConfigured, outcomeOf } from '@/lib/tracegrid/analyst/social-research/service';
import { assertEmailedResearchReady, parseDelivery, queueEmailedResearch } from '@/lib/tracegrid/analyst/social-research/delivery';
import { streamRun } from '@/lib/tracegrid/analyst/social-research/stream';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
/** The run streams newline-delimited JSON; no-transform keeps proxies from compressing or holding it back. */
const streamHeaders = { 'Cache-Control': 'private, no-store, no-transform', 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' };

function failureOf(error: unknown): RunError {
  if (error instanceof RuntimeFailure) return { code: error.code, message: error.message };
  return { code: 'unavailable', message: 'Social Research could not complete this request. No report was fabricated.' };
}

// Authentication and origin checks precede parsing and any research. Request errors answer as JSON; once the run starts,
// its progress, result or error stream on one connection for up to the run's ceiling (the research alone can take 30
// minutes). A request with email delivery is queued instead and runs on TraceGrid's servers: its answer is the queued
// delivery, and the run goes on whether or not this window stays open or its analyst stays signed in.
export const POST = withIdentityScope(async (request: Request) => {
  try {
    const actor = await verifiedIdentity();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to use Social Research.', 401);
    requireAccount(actor);
    assertSameOriginBrowserRequest(request);
    const body = await request.text();
    if (body.length > 8_000) throw new RuntimeFailure('invalid_arguments', 'This research request is too large.', 413);
    const parsed: unknown = JSON.parse(body);
    const { delivery, ...fields } = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    const input = socialResearchRequestSchema.parse(fields);
    if (delivery !== undefined) {
      const emailed = parseDelivery(delivery);
      await assertEmailedResearchReady();
      return Response.json({ delivery: await queueEmailedResearch(input, emailed, actor) }, { status: 202, headers });
    }
    await assertSocialResearchConfigured();
    // The page receives the issued, protected PDFs and how the run went; the report's content travels only inside them.
    return new Response(streamRun((emit, signal) => analyzeSocialResearch(input, { emit, signal, issuedBy: actor.subject }).then(outcomeOf), failureOf, { signal: request.signal }), { headers: streamHeaders });
  } catch (error) {
    if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    if (error instanceof ZodError || error instanceof SyntaxError) return Response.json({ error: { code: 'invalid_arguments', message: error instanceof ZodError ? error.issues[0]?.message ?? 'Check the research fields.' : 'Enter a valid research request.' } }, { status: 400, headers });
    return Response.json({ error: { code: 'unavailable', message: 'Social Research could not complete this request.' } }, { status: 503, headers });
  }
});
