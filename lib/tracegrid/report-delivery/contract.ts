import { z } from 'zod';

/*
 * Email delivery of TraceGrid reports (owner request, 2026-10-15). A report goes by email only as the protected PDF
 * TraceGrid issued, to at most three addresses the requester names. Shared by the pages and the server.
 */

/** At most three addresses per report. Each address gets its own message, so no recipient sees another's address. */
export const MAX_RECIPIENTS = 3;
/** Cloudflare Email Service carries a message of at most 5 MiB, attachments included. */
export const EMAIL_MESSAGE_BYTES = 5 * 1024 * 1024;
/**
 * The largest PDF one message can carry: base64 makes it a third larger, its lines add two bytes in 76, and the logo,
 * text and headers take the rest (EMAIL_OVERHEAD_BYTES). The server checks the exact size of every message.
 */
export const EMAIL_OVERHEAD_BYTES = 128 * 1024;
export const MAX_EMAILED_PDF_BYTES = Math.floor((EMAIL_MESSAGE_BYTES - EMAIL_OVERHEAD_BYTES) / (4 / 3) / (78 / 76));
/**
 * An emailed analysis runs in a scheduler slot of 15 minutes, so it gets 12 of them: the run may overrun its ceiling by
 * 30 seconds while it issues its report, and the email and the records after it need the rest. A run in the page has
 * RUN_CEILING_MS (18 minutes), since it streams over a connection of its own.
 */
export const EMAILED_RUN_CEILING_MS = 12 * 60_000;

/** A plain address: no display name, quotes, spaces or brackets, so nothing but the address reaches a header. */
const ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?=.{4,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
export const emailAddress = z.string().trim().max(254).transform(value => value.toLowerCase()).refine(value => ADDRESS.test(value) && !value.split('@')[0].startsWith('.') && !value.split('@')[0].endsWith('.') && !value.includes('..'), 'Enter a valid email address, such as name@example.org.');
export const recipientsSchema = z.array(emailAddress).min(1, 'Add at least one email address.').max(MAX_RECIPIENTS, `Add at most ${MAX_RECIPIENTS} email addresses.`)
  .transform(list => [...new Set(list)]);
/** How a run's report is delivered besides the page: by email to these recipients. */
export const deliverySchema = z.object({ email: recipientsSchema }).strict();
export type ReportDelivery = z.infer<typeof deliverySchema>;

/** Addresses typed into one field, separated by commas, semicolons, spaces or new lines. */
export function splitRecipients(value: string): string[] {
  return value.split(/[\s,;]+/).map(part => part.trim()).filter(Boolean);
}
/** The first problem with typed addresses, or '' when they can be used. */
export function recipientsProblem(value: string): string {
  const list = splitRecipients(value);
  const parsed = recipientsSchema.safeParse(list);
  if (parsed.success) return '';
  const issue = parsed.error.issues[0];
  if (issue?.path.length) return `${list[Number(issue.path[0])] ?? 'An address'} is not a valid email address.`;
  return issue?.message ?? 'Check the email addresses.';
}

/**
 * What happened to a report's email: sent (accepted for delivery), sent without the PDF because it was too large to
 * carry, failed, or uncertain (the email service did not answer in time, so it may have gone).
 */
export type EmailOutcome = {
  status: 'sent' | 'too-large' | 'failed' | 'uncertain';
  at: string;
  /** Addresses Cloudflare Email Service accepted, and those it did not (refused, or not answered in time). */
  sent: string[];
  notSent: string[];
  message?: string;
  /** The report was too large to attach: the messages, sent or not, told the recipients it was issued, without the PDF. */
  oversized?: true;
};

/** A report TraceGrid runs on its servers and emails when complete; what the page shows of it. */
export type DeliveryStatus = 'queued' | 'running' | 'sending' | 'sent' | 'failed' | 'cancelled';
export type DeliveryView = {
  id: string;
  kind: 'information-domain' | 'entity-search' | 'social-research';
  title: string;
  status: DeliveryStatus;
  recipients: string[];
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  ceilingMs: number;
  attempts: number;
  /** The owner asked to cancel; a running delivery stops at its next check and sends nothing. */
  cancelRequested?: boolean;
  document?: { documentId: string; title: string; signed: boolean; bytes: number };
  email?: EmailOutcome;
  /** The briefing deck a run issued beside its report, and what happened to its own message to each recipient. */
  deck?: { documentId: string; signed: boolean; bytes: number };
  deckEmail?: EmailOutcome;
  /**
   * A run that waits on an outside service between scheduler slots (Social Research): when its next slot is due. Its
   * status reads queued in between, with startedAt kept from its first slot.
   */
  resumeAt?: string;
  error?: string;
  /** What the run noted for its owner about how it went: shown on the page only, never in the report or the email. */
  notices?: string[];
};
export const TERMINAL: readonly DeliveryStatus[] = ['sent', 'failed', 'cancelled'];
