import { ZodError } from 'zod';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { INTAKE_STOPPED, informationDomainRequestSchema, outcomeOf, type RunError } from '@/lib/tracegrid/analyst/information-domain/contract';
import { analyzeInformationDomain, assertInformationDomainConfigured, reviewInformationDomainIntake } from '@/lib/tracegrid/analyst/information-domain/service';
import { IntakeStopped, reviewNotices } from '@/lib/tracegrid/analyst/information-domain/conductor';
import { assertEmailedAnalysisReady, parseDelivery, queueEmailedAnalysis } from '@/lib/tracegrid/analyst/information-domain/delivery';
import { streamRun } from '@/lib/tracegrid/analyst/information-domain/stream';
import { durableStore } from '@/lib/tracegrid/runtime/bootstrap';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
/** The run streams newline-delimited JSON; no-transform keeps proxies from compressing or holding it back. */
const streamHeaders = { 'Cache-Control': 'private, no-store, no-transform', 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' };

function failureOf(error: unknown): RunError {
  // The Mission Conductor stopped the run on its intake: the page shows what did not hold up.
  if (error instanceof IntakeStopped) return { code: 'intake_stopped', message: error.message, review: error.review };
  if (error instanceof RuntimeFailure) return { code: error.code, message: error.message };
  return { code: 'unavailable', message: 'Information Domain Analysis could not complete this request. No analysis was fabricated.' };
}

// Authentication and origin checks precede public collection and analysis. Request errors answer as JSON; once the
// run starts, its progress, result or error stream on one connection for up to the run's ceiling. A request with email
// delivery (owner request, 2026-10-15) is queued instead and runs on TraceGrid's servers: its answer is the queued
// delivery, and the run goes on whether or not this page stays open or its analyst stays signed in.
export const POST = withIdentityScope(async (request: Request) => {
  try {
    const actor = await verifiedIdentity();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to use Information Domain Analysis.', 401);
    requireAccount(actor);
    assertSameOriginBrowserRequest(request);
    const body = await request.text();
    if (body.length > 16_000) throw new RuntimeFailure('invalid_arguments', 'This request is too large.', 413);
    const parsed: unknown = JSON.parse(body);
    const { delivery, ...fields } = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    const input = informationDomainRequestSchema.parse(fields);
    const emailed = delivery === undefined ? null : parseDelivery(delivery);
    if (emailed) await assertEmailedAnalysisReady(input); else await assertInformationDomainConfigured(input);
    // Owner-only daily cap: reserve a slot before the run starts. Over the cap this throws rate_limited (429),
    // answered as JSON below; a failed run is released so it never counts. Admins and non-production builds are exempt.
    const reservation = await durableStore.reserveInformationDomainRun(actor);
    // An emailed run holds the same slot while it waits and runs on TraceGrid's servers, which settle it when it ends.
    if (emailed) {
      try {
        // The Mission Conductor reviews the intake before it is queued (owner approval, 2026-10-15), so a premise public
        // sources contradict stops here, while the analyst can still edit it or run it as an analysis of the claim.
        const review = input.premise === 'claim' ? null : await reviewInformationDomainIntake(input, request.signal);
        if (review?.verdict === 'contradicted') {
          await durableStore.settleInformationDomainRun(reservation, 'failed').catch(() => console.error('[TraceGrid Information Domain] A daily slot was not given back; it lapses on its own.'));
          return Response.json({ error: { code: 'intake_stopped', message: INTAKE_STOPPED, review } }, { status: 409, headers });
        }
        return Response.json({ delivery: await queueEmailedAnalysis(input, emailed, actor, reservation), notices: review ? reviewNotices(review, null) : [] }, { status: 202, headers });
      }
      catch (error) { await durableStore.settleInformationDomainRun(reservation, 'failed').catch(() => console.error('[TraceGrid Information Domain] A daily slot was not given back; it lapses on its own.')); throw error; }
    }
    // The page receives the issued, protected PDF and how the run went; the report's content travels only inside that PDF.
    return new Response(streamRun(async (emit, signal) => {
      try {
        const outcome = await analyzeInformationDomain(input, { emit, signal, issuedBy: actor.subject }).then(outcomeOf);
        await durableStore.settleInformationDomainRun(reservation, 'succeeded');
        return outcome;
      } catch (error) {
        await durableStore.settleInformationDomainRun(reservation, 'failed');
        throw error;
      }
    }, failureOf, { signal: request.signal }), { headers: streamHeaders });
  } catch (error) {
    if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    if (error instanceof ZodError || error instanceof SyntaxError) return Response.json({ error: { code: 'invalid_arguments', message: error instanceof ZodError ? error.issues[0]?.message ?? 'Check the request fields.' : 'Enter a valid request.' } }, { status: 400, headers });
    return Response.json({ error: { code: 'unavailable', message: 'Information Domain Analysis could not complete this request.' } }, { status: 503, headers });
  }
});
