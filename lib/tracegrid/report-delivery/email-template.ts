import 'server-only';
import { SURFACE_LABELS, USER_WRITTEN_SURFACES, type ReportSurface } from '@/lib/tracegrid/report-pdf';

/*
 * The messages TraceGrid sends with a report (owner direction, 2026-10-15): professional, in the TraceGrid colors with
 * the TraceGrid logo, and generic. They name no one, neither the person who asked for the report nor a recipient, since
 * one report can go to several people. They carry no text anyone typed, not even a report's title or file name, so a
 * message from TraceGrid can never carry someone else's words: only what TraceGrid recorded about the document (its
 * type, document ID, issue time and certification) and how to verify it. The report travels only as the attached PDF.
 */

export const HEADER_IMAGE_ID = 'tracegrid-header';
export type RenderedEmail = { subject: string; preheader: string; html: string; text: string };
export type IssuedDetails = { surface: ReportSurface; documentId: string; issuedAt: Date; signed: boolean; bytes: number };

/*
 * The TraceGrid email design (emails/tracegrid-auth, owner request, 2026-09-26): the app's near-black and violet, the
 * TraceGrid logo on black, Arial, a 560-pixel card with a violet rule, and the TraceGrid footer. Every color below is
 * that design's own; the button is the app's primary violet, dark enough for white text.
 */
const PAGE = '#050507', PANEL = '#0b0c11', EDGE = '#282334', VIOLET = '#8b5cf6', PALE = '#c4b5fd', HEAD = '#f8fafc', BODY = '#cbd5e1', QUIET = '#a6adbd', FOOT = '#9299ab', BOX = '#151021', BOX_EDGE = '#514070', ROW_EDGE = '#2e2645', STRONG = '#ede9fe', BUTTON = '#7c3aed';
const SANS = 'Arial,Helvetica,sans-serif';
const MONO = "'Courier New',Courier,monospace";
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const escape = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
/** Text for one line: no control or invisible formatting characters, runs of space collapsed, at most `max` characters. */
const line = (value: string, max = 300) => {
  const clean = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};
/** 15 October 2026, 13:42 UTC */
export function emailTime(at: Date) {
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}, ${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')} UTC`;
}
/** 1.2 MB, the number and unit kept together on one line. */
export function emailSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
/** The site the links point to: the deployment's own https address, or tracegrid.ai. */
export function siteOrigin() {
  try {
    const url = new URL(process.env.URL?.trim() || 'https://tracegrid.ai');
    if (url.protocol === 'https:' && !url.username && !url.password) return url.origin;
  } catch { /* the default below */ }
  return 'https://tracegrid.ai';
}
const typeOf = (surface: ReportSurface) => SURFACE_LABELS[surface] ?? 'TraceGrid document';
/** The attachment's name: TraceGrid's own, from the document's type and ID, never a name a person chose. */
export function attachmentName(surface: ReportSurface, documentId: string) {
  return `TraceGrid-${typeOf(surface).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${documentId.replace(/[^A-Z0-9-]/g, '')}.pdf`;
}
const status = (details: IssuedDetails) => details.signed ? 'Certified by TraceGrid (digitally signed)' : 'Protected PDF (not digitally signed)';

type Row = [label: string, value: string, mono?: boolean];
type Layout = { preheader: string; heading: string; lead: string; rows: Row[]; year: number; action?: { label: string; href: string; note: string }; notice?: { title: string; text: string }; closing?: string };
/** Every report email's category line, above its heading. */
const EYEBROW = 'Report delivery';
/** Why the recipient has this message, and where to write about it: the address it came from. */
const why = (contact: string) => `TraceGrid sent this message because delivery of this report to this address was requested from a TraceGrid account. For questions, reply to this message or write to ${contact}.`;
const CONFIDENTIAL = 'This message and any attachment are intended only for the addressee. If it reached you in error, please delete it.';

function htmlOf(layout: Layout, subject: string, contact: string) {
  const rows = layout.rows.map(([label, value, mono], index) => `<tr>
<td class="tg-label" valign="top" style="padding:14px 18px;${index ? `border-top:1px solid ${ROW_EDGE};` : ''}width:132px;font-family:${SANS};font-size:10px;line-height:20px;font-weight:700;letter-spacing:1.8px;color:${PALE};">${escape(label.toUpperCase())}</td>
<td valign="top" style="padding:14px 18px 14px 0;${index ? `border-top:1px solid ${ROW_EDGE};` : ''}font-family:${mono ? MONO : SANS};font-size:${mono ? 15 : 14}px;line-height:20px;font-weight:${mono ? 700 : 400};${mono ? 'letter-spacing:1px;' : ''}color:${mono ? '#ffffff' : HEAD};word-break:break-word;">${escape(value)}</td>
</tr>`).join('');
  const action = layout.action ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 12px;"><tr><td bgcolor="${BUTTON}" style="background-color:${BUTTON};border:1px solid ${VIOLET};border-radius:6px;">
<a href="${escape(layout.action.href)}" target="_blank" rel="noopener" style="display:inline-block;padding:13px 26px;font-family:${SANS};font-size:15px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:6px;">${escape(layout.action.label)}</a>
</td></tr></table>
<p style="margin:0;font-family:${SANS};font-size:13px;line-height:22px;color:${QUIET};">${escape(layout.action.note)}</p>` : '';
  const notice = layout.notice ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin-top:26px;"><tr>
<td bgcolor="${BOX}" style="background-color:${BOX};border-left:3px solid ${VIOLET};padding:16px 18px;font-family:${SANS};">
<p style="margin:0 0 5px;font-size:13px;line-height:20px;font-weight:700;color:${STRONG};">${escape(layout.notice.title)}</p>
<p style="margin:0;font-size:13px;line-height:21px;color:${BODY};">${escape(layout.notice.text)}</p>
</td></tr></table>` : '';
  const closing = layout.closing ? `<p style="margin:24px 0 0;font-family:${SANS};font-size:14px;line-height:23px;color:${BODY};">${escape(layout.closing)}</p>` : '';
  const origin = siteOrigin(), host = origin.replace(/^https:\/\//, '');
  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${escape(subject)}</title>
<style>
:root { color-scheme: dark; supported-color-schemes: dark; }
body, table, td, p, h1 { margin: 0; padding: 0; }
table { border-collapse: collapse; }
img { border: 0; outline: none; text-decoration: none; }
a { color: ${PALE}; }
@media screen and (max-width: 480px) {
  .tg-outer { padding: 20px 12px !important; }
  .tg-card { padding: 28px 22px 30px !important; }
  .tg-h1 { font-size: 24px !important; line-height: 32px !important; }
  .tg-label { width: 96px !important; }
}
</style>
</head>
<body style="width:100%;margin:0;padding:0;background-color:${PAGE};color:${HEAD};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
<div style="display:none;font-size:1px;line-height:1px;color:${PAGE};max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escape(layout.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAGE}" style="width:100%;background-color:${PAGE};">
<tr><td align="center" class="tg-outer" style="padding:40px 20px;">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PANEL}" style="width:100%;max-width:560px;background-color:${PANEL};border:1px solid ${EDGE};">
<tr><td height="4" bgcolor="${VIOLET}" style="height:4px;font-size:0;line-height:0;background-color:${VIOLET};">&nbsp;</td></tr>
<tr><td align="center" bgcolor="#000000" style="padding:20px 20px 16px;background-color:#000000;border-bottom:1px solid ${EDGE};">
<img src="cid:${HEADER_IMAGE_ID}" width="520" height="111" alt="TraceGrid" style="display:block;width:100%;max-width:520px;height:auto;margin:0 auto;border:0;outline:none;text-decoration:none;color:#ffffff;font-family:${SANS};font-size:24px;font-weight:700;">
</td></tr>
<tr><td class="tg-card" style="padding:34px 38px 36px;font-family:${SANS};">
<p style="margin:0 0 12px;font-size:11px;line-height:16px;font-weight:700;letter-spacing:2px;color:${PALE};">${escape(EYEBROW.toUpperCase())}</p>
<h1 class="tg-h1" style="margin:0 0 15px;font-family:${SANS};font-size:28px;line-height:36px;font-weight:700;color:${HEAD};word-break:break-word;">${escape(layout.heading)}</h1>
<p style="margin:0 0 26px;font-size:15px;line-height:25px;color:${BODY};">${escape(layout.lead)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BOX}" style="width:100%;background-color:${BOX};border:1px solid ${BOX_EDGE};">${rows}</table>
${action}${notice}${closing}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin-top:28px;">
<tr><td style="padding-top:24px;border-top:1px solid ${EDGE};font-family:${SANS};font-size:12px;line-height:21px;color:${QUIET};">${escape(why(contact))}<br><br>${escape(CONFIDENTIAL)}</td></tr>
</table>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;">
<tr><td align="center" style="padding:22px 12px 0;font-family:${SANS};"><p style="margin:0;font-size:12px;line-height:20px;font-weight:700;letter-spacing:0.5px;color:${PALE};">TraceGrid</p><p style="margin:5px 0 0;font-size:11px;line-height:18px;color:${FOOT};">Observe. Analyze. Understand.</p><p style="margin:8px 0 0;font-size:11px;line-height:18px;"><a href="${escape(origin)}" target="_blank" rel="noopener" style="color:${PALE};text-decoration:none;">${escape(host)}</a></p><p style="margin:10px 0 0;font-size:10px;line-height:17px;color:${FOOT};">&copy; ${layout.year} TraceGrid</p></td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function textOf(layout: Layout, contact: string) {
  const width = Math.max(...layout.rows.map(([label]) => label.length)) + 2;
  return [
    'TraceGrid', 'Observe. Analyze. Understand.', '',
    EYEBROW.toUpperCase(),
    layout.heading, '',
    layout.lead, '',
    ...layout.rows.map(([label, value]) => `${`${label}:`.padEnd(width)}${value}`), '',
    ...(layout.action ? [`${layout.action.label}: ${layout.action.href}`, layout.action.note, ''] : []),
    ...(layout.notice ? [`${layout.notice.title}: ${layout.notice.text}`, ''] : []),
    ...(layout.closing ? [layout.closing, ''] : []),
    why(contact),
    CONFIDENTIAL, '',
    `© ${layout.year} TraceGrid · ${siteOrigin()}`,
  ].join('\n');
}

function rendered(subject: string, layout: Layout, contact: string): RenderedEmail {
  return { subject, preheader: layout.preheader, html: htmlOf(layout, subject, contact), text: textOf(layout, contact) };
}

const identity = (details: IssuedDetails): Row[] => [
  ['Document ID', details.documentId, true],
  ['Type', typeOf(details.surface)],
  ['Issued', emailTime(details.issuedAt)],
];
const authorship = (surface: ReportSurface): Row[] => USER_WRITTEN_SURFACES.includes(surface)
  ? [['Authorship', 'Composed by a TraceGrid user. TraceGrid certifies only that the file is unchanged since it was issued, not its content.']]
  : [];

/** A report TraceGrid issued, attached as its protected PDF. */
export function issuedReportEmail(details: IssuedDetails, contact: string): RenderedEmail {
  const type = typeOf(details.surface);
  return rendered(`TraceGrid report delivered · ${type} · ${details.documentId}`, {
    preheader: `${type} ${details.documentId} is attached as a protected TraceGrid PDF.`, year: details.issuedAt.getUTCFullYear(),
    heading: type,
    lead: 'A TraceGrid report was requested for delivery to this address. It is attached to this message as a protected PDF.',
    rows: [...identity(details), ['Status', status(details)], ...authorship(details.surface), ['Attachment', `${attachmentName(details.surface, details.documentId)} · ${emailSize(details.bytes)}`]],
    action: { label: 'Verify this document', href: `${siteOrigin()}/verify`, note: `Open ${siteOrigin().replace(/^https:\/\//, '')}/verify and choose the attached PDF to confirm that TraceGrid issued it and that it has not been changed.` },
    notice: { title: 'About this file', text: 'The PDF is locked against editing; it can be printed and its text copied. TraceGrid keeps a record of its fingerprint, so any change to the file shows when it is verified.' },
  }, contact);
}

/** A report TraceGrid issued that is too large for an email to carry; the message says so and attaches nothing. */
export function oversizedReportEmail(details: IssuedDetails, limitBytes: number, contact: string): RenderedEmail {
  const type = typeOf(details.surface);
  return rendered(`TraceGrid report issued, too large to attach · ${type} · ${details.documentId}`, {
    preheader: `${type} ${details.documentId} was issued but is too large to attach.`, year: details.issuedAt.getUTCFullYear(),
    heading: type,
    lead: `A TraceGrid report was issued for delivery to this address, but at ${emailSize(details.bytes)} it is larger than the ${emailSize(limitBytes)} an email can carry, so it is not attached.`,
    rows: [...identity(details), ['Status', status(details)], ['Size', emailSize(details.bytes)]],
    closing: 'To receive this report, request it again in TraceGrid without email delivery and download it there. A report without images is much smaller.',
  }, contact);
}

/** A report that could not be completed: nothing was issued, and nothing is attached. `reason` is TraceGrid's own wording. */
export function failedReportEmail(input: { surface: ReportSurface; requestedAt: Date; reason: string }, contact: string): RenderedEmail {
  const type = typeOf(input.surface);
  return rendered(`TraceGrid report not completed · ${type}`, {
    preheader: `The ${type} requested for this address could not be completed. No report was issued.`, year: input.requestedAt.getUTCFullYear(),
    heading: `${type}: not completed`,
    lead: 'A TraceGrid report requested for delivery to this address could not be completed, so no report was issued and nothing is attached.',
    rows: [['Type', type], ['Requested', emailTime(input.requestedAt)], ['Reason', line(input.reason, 300) || 'The run did not finish.']],
    closing: 'The report can be requested again in TraceGrid.',
  }, contact);
}
