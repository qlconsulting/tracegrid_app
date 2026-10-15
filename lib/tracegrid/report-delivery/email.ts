import 'server-only';
import { withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { pdfBase64, type ReportSurface } from '@/lib/tracegrid/report-pdf';
import { EMAIL_MESSAGE_BYTES, recipientsSchema, type EmailOutcome } from './contract';
import { EMAIL_HEADER_PNG_BASE64 } from './email-logo';
import { HEADER_IMAGE_ID, attachmentName, failedReportEmail, issuedReportEmail, oversizedReportEmail, type IssuedDetails, type RenderedEmail } from './email-template';

/*
 * Sends TraceGrid reports by email with Cloudflare Email Service (owner request, 2026-10-15): through the Worker's
 * EMAIL send binding where it is bound, otherwise the REST API with CLOUDFLARE_ACCOUNT_ID and
 * CLOUDFLARE_EMAIL_SENDING_TOKEN (a token with Email Sending: Edit). Messages come from support@tracegrid.ai, so
 * tracegrid.ai must be onboarded in Email Service. Every message is recorded in NoCodeBackend api_jobs before it is
 * sent; a message that cannot be recorded is not sent. Each recipient gets a message of their own, so no recipient sees
 * another's address.
 */

export const EMAIL_PROVIDER = 'cloudflare-email-sending';
export type EmailAttachment = { content: string; filename: string; type: string; disposition: 'attachment' | 'inline'; contentId?: string };
export type EmailMessage = { from: { email: string; name: string }; to: string; subject: string; html: string; text: string; attachments: EmailAttachment[] };
/** What one send did: accepted for delivery, or refused for good for this address (a suppressed or bouncing address). */
export type SendResult = { accepted: boolean; detail?: string };
export type EmailTransport = (message: EmailMessage, signal: AbortSignal) => Promise<SendResult>;
type SendBinding = { send(message: EmailMessage): Promise<{ messageId?: string }> };

const SEND_MS = 30_000;
/** A failure a later attempt may not repeat: no answer, a rate limit or a server error. */
const passing = (failure: RuntimeFailure) => { failure.unanswered = true; return failure; };
const isAbort = (error: unknown) => error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name);

/** The address every report email comes from, and where replies go (owner direction, 2026-10-15). */
export const REPORT_SENDER = { email: 'support@tracegrid.ai', name: 'TraceGrid' } as const;
export const reportSender = () => ({ ...REPORT_SENDER });
async function emailBinding(): Promise<SendBinding | null> {
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare');
    const binding = (getCloudflareContext().env as Record<string, unknown>).EMAIL as SendBinding | undefined;
    return binding && typeof binding.send === 'function' ? binding : null;
  } catch { return null; }
}
function restCredentials() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim(), token = process.env.CLOUDFLARE_EMAIL_SENDING_TOKEN?.trim();
  return account && token && !/\s/.test(token) && /^[a-f0-9]{32}$/i.test(account) ? { account, token } : null;
}
/** Why reports cannot be emailed here, or null when they can. */
export async function emailDeliveryProblem(): Promise<string | null> {
  if (await emailBinding() || restCredentials()) return null;
  return 'Email delivery is not configured for this deployment. Ask an administrator to set up Cloudflare Email Service for TraceGrid.';
}

/** Cloudflare Email Service, by binding or REST. Nothing here retries: a send is recorded once and sent once. */
async function cloudflareTransport(): Promise<EmailTransport> {
  const binding = await emailBinding(), rest = restCredentials();
  if (!binding && !rest) throw new RuntimeFailure('not_configured', 'Email delivery is not configured for this deployment, so nothing was sent.', 503);
  return async (message, signal) => {
    if (binding) {
      try {
        const stopped = new Promise<never>((_, reject) => { const stop = () => reject(new DOMException('The operation was aborted.', 'AbortError')); if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true }); });
        stopped.catch(() => undefined);
        await Promise.race([binding.send(message), stopped]);
        return { accepted: true };
      } catch (error) {
        const code = String((error as { code?: unknown })?.code ?? '');
        if (/SUPPRESSED|INVALID_RECIPIENT|RECIPIENT/i.test(code)) return { accepted: false, detail: 'The address refused delivery.' };
        if (/NOT_ENTITLED|SENDING_DISABLED|UNAUTHORIZED|FORBIDDEN|SENDER|DOMAIN/i.test(code)) throw new RuntimeFailure('not_configured', `Cloudflare Email Service refused to send for TraceGrid (${code}). Check that the sending domain is onboarded for Email Sending. Nothing was sent.`, 503);
        if (signal.aborted || isAbort(error)) throw new RuntimeFailure('timeout', 'Cloudflare Email Service did not answer in time; the message may or may not have been sent.', 504);
        throw passing(new RuntimeFailure('provider_error', 'Cloudflare Email Service did not accept the message. Nothing was sent.', 502));
      }
    }
    let response: Response;
    try {
      response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(rest!.account)}/email/sending/send`, {
        method: 'POST', cache: 'no-store', redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(SEND_MS)]),
        headers: { Authorization: `Bearer ${rest!.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(message),
      });
    } catch (error) {
      if (signal.aborted || isAbort(error)) throw new RuntimeFailure('timeout', 'Cloudflare Email Service did not answer in time; the message may or may not have been sent.', 504);
      throw passing(new RuntimeFailure('provider_error', 'Cloudflare Email Service did not answer. Nothing was sent.', 502));
    }
    const data = await response.json().catch(() => null) as { errors?: { code?: number }[]; result?: { delivered?: string[]; queued?: string[]; permanent_bounces?: string[] } } | null;
    const codes = (data?.errors ?? []).map(error => Number(error.code)).filter(Number.isFinite);
    if (response.ok) {
      const bounced = data?.result?.permanent_bounces ?? [];
      return bounced.map(address => address.toLowerCase()).includes(message.to) ? { accepted: false, detail: 'The address bounced.' } : { accepted: true };
    }
    if (response.status === 401 || response.status === 403) throw new RuntimeFailure('not_configured', `Cloudflare Email Service refused TraceGrid's credential or this account (HTTP ${response.status}${codes.length ? `, code ${codes.join(', ')}` : ''}). Check CLOUDFLARE_EMAIL_SENDING_TOKEN and that the sending domain is onboarded. Nothing was sent.`, 503);
    if (response.status === 429 || response.status >= 500) throw passing(new RuntimeFailure('provider_error', `Cloudflare Email Service could not send the message now (HTTP ${response.status}). Nothing was sent.`, 502));
    // 400: the request was refused as written, e.g. an address on the suppression list or a message too large.
    if (codes.includes(10200)) throw new RuntimeFailure('provider_error', 'Cloudflare Email Service refused the message as too large. Nothing was sent.', 502);
    return { accepted: false, detail: `Cloudflare Email Service refused delivery to this address (HTTP ${response.status}${codes.length ? `, code ${codes.join(', ')}` : ''}).` };
  };
}

/** The bytes a message takes once encoded for sending: base64 attachments in lines of 76, the text and HTML a little larger. */
export function messageBytes(message: Pick<EmailMessage, 'html' | 'text' | 'subject' | 'attachments'>) {
  const encoded = (base64: string) => base64.length + Math.ceil(base64.length / 76) * 2;
  return 4096 + Math.ceil((message.html.length + message.text.length + message.subject.length) * 1.15) + message.attachments.reduce((sum, attachment) => sum + encoded(attachment.content) + 512, 0);
}
const headerImage: EmailAttachment = { content: EMAIL_HEADER_PNG_BASE64, filename: 'tracegrid.png', type: 'image/png', disposition: 'inline', contentId: HEADER_IMAGE_ID };

type SendOptions = { signal?: AbortSignal; transport?: EmailTransport; now?: () => Date };

/** Sends one message to each recipient, each recorded before it is sent, and says what happened to each. */
async function sendEach(email: RenderedEmail, attachments: EmailAttachment[], recipients: readonly string[], options: SendOptions, status: 'sent' | 'too-large'): Promise<EmailOutcome> {
  const to = recipientsSchema.parse([...recipients]);
  const signal = options.signal ?? AbortSignal.timeout(120_000), now = options.now ?? (() => new Date());
  const from = reportSender(), sent: string[] = [], notSent: string[] = [], problems: string[] = [];
  let uncertain = false, transport: EmailTransport;
  const oversized = status === 'too-large' ? { oversized: true as const } : {};
  try { transport = options.transport ?? await cloudflareTransport(); }
  catch (error) { return { status: 'failed', at: now().toISOString(), sent, notSent: to, message: error instanceof Error ? error.message : 'Nothing was sent.', ...oversized }; }
  for (const address of to) {
    const message: EmailMessage = { from, to: address, subject: email.subject, html: email.html, text: email.text, attachments: [headerImage, ...attachments] };
    try {
      const result = await withApiCoordination(EMAIL_PROVIDER, 'report-email', () => transport(message, AbortSignal.any([signal, AbortSignal.timeout(SEND_MS + 5_000)])), { signal });
      if (result.accepted) sent.push(address);
      else { notSent.push(address); problems.push(`${address}: ${result.detail ?? 'The address refused delivery.'}`); }
    } catch (error) {
      notSent.push(address);
      // A refused credential or setting fails every address alike, so the rest are not tried.
      if (error instanceof RuntimeFailure && error.code === 'not_configured') {
        notSent.push(...to.filter(item => !sent.includes(item) && !notSent.includes(item)));
        problems.push(error.message);
        break;
      }
      if (error instanceof RuntimeFailure && error.code === 'timeout') uncertain = true;
      problems.push(`${address}: ${error instanceof RuntimeFailure ? error.message : 'The message was not sent.'}`);
    }
  }
  return { status: sent.length ? status : uncertain ? 'uncertain' : 'failed', at: now().toISOString(), sent, notSent, ...(problems.length ? { message: problems.join(' ').slice(0, 900) } : {}), ...oversized };
}

/** A report TraceGrid issued, to email. Its title and file name stay in TraceGrid: no message carries them. */
export type EmailedReport = IssuedDetails & { pdf: Uint8Array; title: string; filename: string };

/**
 * Emails an issued report to each recipient, the protected PDF attached exactly as issued and named by TraceGrid. A PDF
 * too large for one message is not attached, or even encoded: the recipients get a message saying it was issued.
 */
export async function emailReport(report: EmailedReport, recipients: readonly string[], options: SendOptions = {}): Promise<EmailOutcome> {
  const details: IssuedDetails = { surface: report.surface, documentId: report.documentId, issuedAt: report.issuedAt, signed: report.signed, bytes: report.pdf.length };
  const limit = attachableBytes(), contact = reportSender().email;
  if (report.pdf.length > limit) return sendEach(oversizedReportEmail(details, limit, contact), [], recipients, options, 'too-large');
  const email = issuedReportEmail(details, contact);
  const attachment: EmailAttachment = { content: pdfBase64(report.pdf), filename: attachmentName(report.surface, report.documentId), type: 'application/pdf', disposition: 'attachment' };
  if (messageBytes({ ...email, attachments: [headerImage, attachment] }) > EMAIL_MESSAGE_BYTES) return sendEach(oversizedReportEmail(details, limit, contact), [], recipients, options, 'too-large');
  return sendEach(email, [attachment], recipients, options, 'sent');
}
/** The largest PDF that fits one message with this template, for what the page and the message say. */
export function attachableBytes() {
  const email = issuedReportEmail({ surface: 'intelligence-information-report', documentId: 'TG-0000-0000-0000', issuedAt: new Date(0), signed: true, bytes: 999 * 1024 * 1024 }, reportSender().email);
  const room = EMAIL_MESSAGE_BYTES - messageBytes({ ...email, attachments: [headerImage, { content: '', filename: '', type: '', disposition: 'attachment' }] });
  return Math.floor(room / (4 / 3) / (78 / 76));
}

/** Tells the recipients a requested report could not be completed; nothing is attached. `reason` is TraceGrid's own wording. */
export async function emailFailure(input: { surface: ReportSurface; requestedAt: Date; reason: string }, recipients: readonly string[], options: SendOptions = {}): Promise<EmailOutcome> {
  return sendEach(failedReportEmail(input, reportSender().email), [], recipients, options, 'sent');
}
