import { ZodError } from 'zod';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { signInKey, withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { REPORT_SURFACES, readCapped, verifyReportIssuedTo, type ReportSurface } from '@/lib/tracegrid/report-pdf';
import { recipientsSchema, splitRecipients } from '@/lib/tracegrid/report-delivery/contract';
import { attachableBytes, emailDeliveryProblem, emailReport } from '@/lib/tracegrid/report-delivery/email';
import { emailSize } from '@/lib/tracegrid/report-delivery/email-template';
import { cancelDelivery, MESSAGES_PER_HOUR, openDeliveries, readDelivery } from '@/lib/tracegrid/report-delivery/runner';
import { DELIVERY_ID, deliveryStore } from '@/lib/tracegrid/report-delivery/store';

/*
 * Email delivery of TraceGrid reports (owner request, 2026-10-15), for the signed-in account.
 * POST emails a copy of a report TraceGrid issued to this account, exactly as issued, to up to three addresses.
 * GET shows a report TraceGrid is running for email delivery, the account's reports still running (open=1), or, with
 * neither, the account's own address and whether email is set up; DELETE cancels a delivery that has not been sent.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 120;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const FORM_BYTES = 64 * 1024;
const recent = new Map<string, number[]>();
/** At most ten messages per account every ten minutes on one server instance. */
function withinRate(account: string, messages: number, now = Date.now()) {
  const times = (recent.get(account) ?? []).filter(at => now - at < 600_000);
  if (times.length + messages > 10) { recent.set(account, times); return false; }
  for (let index = 0; index < messages; index++) times.push(now);
  recent.set(account, times);
  if (recent.size > 1_000) recent.delete(recent.keys().next().value!);
  return true;
}
/** The record's issue time (UTC, as stored) as a date. */
const issuedAt = (value: string) => { const at = new Date(`${value.replace(' ', 'T')}Z`); return Number.isNaN(at.getTime()) ? new Date() : at; };

async function signedIn(request: Request, change: boolean) {
  const actor = await verifiedIdentity();
  if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to email reports.', 401);
  requireAccount(actor);
  if (change) assertSameOriginBrowserRequest(request);
  return actor;
}
function failure(error: unknown) {
  if (error instanceof ZodError) return Response.json({ error: { code: 'invalid_arguments', message: error.issues[0]?.message ?? 'Check the email addresses.' } }, { status: 400, headers });
  if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
  return Response.json({ error: { code: 'unavailable', message: 'The report could not be emailed. Nothing was sent.' } }, { status: 503, headers });
}
const deliveryId = (request: Request) => {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!DELIVERY_ID.test(id)) throw new RuntimeFailure('invalid_arguments', 'Choose a report delivery.', 400);
  return id;
};

export const POST = withIdentityScope(async (request: Request) => {
  try {
    const actor = await signedIn(request, true);
    const type = request.headers.get('content-type') ?? '';
    if (!/^multipart\/form-data;/i.test(type)) throw new RuntimeFailure('invalid_arguments', 'Send the report as a file.', 415);
    // Read with a cap, so a body sent without a length (or with a false one) is never held in full.
    const limit = attachableBytes();
    const raw = await readCapped(request.body, limit + FORM_BYTES);
    if (!raw) throw new RuntimeFailure('invalid_arguments', `This report is larger than the ${emailSize(limit)} an email can carry. Download it instead.`, 413);
    const form = await new Response(raw, { headers: { 'content-type': type } }).formData();
    const file = form.get('file');
    if (!(file instanceof File) || !file.size) throw new RuntimeFailure('invalid_arguments', 'Choose the report to email.', 400);
    const recipients = recipientsSchema.parse(splitRecipients(String(form.get('recipients') ?? '')));
    if (file.size > limit) throw new RuntimeFailure('invalid_arguments', `This report is ${emailSize(file.size)}; an email can carry ${emailSize(limit)}. Download it instead.`, 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Only a document TraceGrid issued to this account, unchanged, is emailed: never another file under TraceGrid's name.
    const check = await verifyReportIssuedTo(bytes, actor.subject);
    if (!check.genuine) throw new RuntimeFailure('permission_denied', 'This file is not a document TraceGrid issued, or it has been changed since. Only TraceGrid documents can be emailed.', 422);
    if (!check.issuedToAccount) throw new RuntimeFailure('permission_denied', 'TraceGrid emails a document only for the account it was issued to.', 403);
    const surface = (REPORT_SURFACES as readonly string[]).includes(check.surface) ? check.surface as ReportSurface : null;
    if (!surface) throw new RuntimeFailure('permission_denied', 'This document cannot be emailed.', 403);
    const problem = await emailDeliveryProblem();
    if (problem) throw new RuntimeFailure('not_configured', `${problem} Nothing was sent.`, 503);
    if (!withinRate(actor.subject, recipients.length)) throw new RuntimeFailure('task_busy', 'You have emailed many reports in the last few minutes. Try again shortly.', 429);
    // The hourly allowance is kept in storage, so every server instance counts against the same one.
    if (!await deliveryStore().reserveMessages(actor.subject, recipients.length, MESSAGES_PER_HOUR, Date.now())) throw new RuntimeFailure('task_busy', 'You have sent many report emails in the last hour. Try again later.', 429);
    // The message is built from TraceGrid's record of the document alone: nothing the browser sends but the file and the addresses.
    const email = await emailReport({ surface, title: '', documentId: check.documentId, issuedAt: issuedAt(check.issuedAt), signed: check.signed, filename: '', bytes: bytes.length, pdf: bytes }, recipients);
    return Response.json({ email }, { status: email.status === 'failed' ? 502 : 200, headers });
  } catch (error) { return failure(error); }
});

export const GET = withIdentityScope(async (request: Request) => {
  try {
    const actor = await signedIn(request, false);
    const query = new URL(request.url).searchParams;
    // The account's reports still running for email: a page reloaded, or opened after a new sign-in, follows them again.
    if (query.get('open') === '1') return Response.json({ deliveries: await openDeliveries(actor.subject) }, { headers });
    // Without a delivery: the address the form suggests (the account's own), whether email is set up here, and the
    // sign-in this is, so a page can tell its sign-in has ended or changed.
    if (!query.has('id')) return Response.json({ account: { email: actor.email, configured: !(await emailDeliveryProblem()), session: signInKey(actor) } }, { headers });
    const delivery = await readDelivery(deliveryId(request), actor.subject);
    if (!delivery) throw new RuntimeFailure('unavailable', 'This report delivery was not found.', 404);
    return Response.json({ delivery }, { headers });
  } catch (error) { return failure(error); }
});

export const DELETE = withIdentityScope(async (request: Request) => {
  try {
    const actor = await signedIn(request, true);
    const delivery = await cancelDelivery(deliveryId(request), actor.subject);
    if (!delivery) throw new RuntimeFailure('unavailable', 'This report delivery was not found.', 404);
    return Response.json({ delivery }, { headers });
  } catch (error) { return failure(error); }
});
