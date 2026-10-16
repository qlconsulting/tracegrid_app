import 'server-only';
import { withApiCoordination } from './runtime/api-call';
import { RuntimeFailure } from './runtime/contracts';
import { createNocodebackendClient, nocodebackendConfiguration, type NocodebackendClient, type NocodebackendWrite } from './runtime/nocodebackend';
import { loadReportSigner, PdfProtectionError, protectPdf, sha256Hex, signerFromChain, timestampQuery, type ReportSigner, type Timestamp } from './pdf-protection';

/*
 * The one way TraceGrid issues a document (TraceGrid Report Standard, hard-locked; owner direction and approval,
 * 2026-10-14). The server prints the finished markup to PDF with Cloudflare Browser Run (CustomJS where Browser Run is
 * not configured, owner approval 2026-10-15), protects it (AES-256
 * permissions: printing and copying text allowed; editing, annotations, form filling and page assembly not), certifies
 * it with the TraceGrid signing certificate when one is configured (a remote signing service's, or one in the Worker's
 * secrets), time-stamps the signature when a time-stamping authority is configured, and records its fingerprint before
 * the file leaves the server. No report markup reaches the browser: the PDF is both the preview and the download.
 */

export const REPORT_SURFACES = ['mission-report', 'workspace-briefing', 'information-domain', 'entity-search', 'social-research', 'intelligence-information-report', 'grid-media-review', 'writing-studio'] as const;
export type ReportSurface = typeof REPORT_SURFACES[number];
/** Documents TraceGrid issues from content its user composed; TraceGrid generates the others. */
export const USER_WRITTEN_SURFACES: readonly ReportSurface[] = ['intelligence-information-report', 'grid-media-review', 'writing-studio'];
export const SURFACE_LABELS: Record<ReportSurface, string> = {
  'mission-report': 'Mission report', 'workspace-briefing': 'Workspace report', 'information-domain': 'Information Domain Analysis', 'entity-search': 'Entity Search', 'social-research': 'Social Research',
  'intelligence-information-report': 'Intelligence Information Report', 'grid-media-review': 'Grid media review', 'writing-studio': 'Writing Studio document',
};
/**
 * NoCodeBackend table of issued documents: fingerprint, document_id, surface, signed, byte_length, issued_at and
 * issued_by (a SHA-256 digest of the issuing account, never the account itself); never content.
 */
export const FINGERPRINT_TABLE = 'report_fingerprints';
/** A page in millimetres, for a printer that does not read a document's own CSS page size (CustomJS). */
export type PageSize = { widthMm: number; heightMm: number };
/**
 * The paper a document is printed on: US Letter, as TraceGrid lays its documents out, when Browser Run prints; A4 when
 * CustomJS prints (owner direction, 2026-10-15), with the layout set for A4. A slide deck keeps its own page on either.
 */
export type Paper = 'letter' | 'a4';
export const PAPER: Record<Paper, PageSize> = { letter: { widthMm: 215.9, heightMm: 279.4 }, a4: { widthMm: 210, heightMm: 297 } };
/**
 * A complete HTML document to print, with the identity TraceGrid records for it and the account it is issued to.
 * `page` is a page of its own (a slide deck); a document without one is printed on the printer's paper.
 */
export type ReportDocumentInput = { document: string; filename: string; documentId: string; title: string; subject?: string; issuedBy: string; page?: PageSize };
export type IssuedReport = { pdf: Uint8Array<ArrayBuffer>; filename: string; documentId: string; title: string; fingerprint: string; signed: boolean };

type BrowserBinding = { quickAction(action: 'pdf', options: Record<string, unknown>): Promise<Response> };
export type ReportPdfOptions = {
  signal?: AbortSignal;
  /** Prints a complete HTML document to PDF on `page`. Defaults to Cloudflare Browser Run, or CustomJS where Browser Run is not configured. */
  render?: (document: string, signal: AbortSignal, page: PageSize) => Promise<Uint8Array<ArrayBuffer>>;
  /** The paper `render` prints documents on; US Letter when left out. The default printer chooses its own. */
  paper?: Paper;
  signer?: () => Promise<ReportSigner | null>;
  /** The time-stamping authority; TRACEGRID_REPORT_TIMESTAMP_URL when left out, none when null. */
  timestamp?: Timestamp | null;
  registry?: () => Pick<NocodebackendClient, 'create' | 'rows'> | null;
  now?: () => Date;
};

/** The largest PDF Browser Run may return: protecting a larger one could exhaust the Worker's memory. */
export const MAX_PRINT_BYTES = 20 * 1024 * 1024;
/** The largest PDF TraceGrid issues or accepts for verification: a print of up to MAX_PRINT_BYTES with its protection. */
export const MAX_PDF_BYTES = 24 * 1024 * 1024;
/**
 * The print waits until at most two connections remain open (networkidle2). Three or more images that never finish can
 * still hold it until Browser Run gives up (HTTP 422); the page is then printed once more as soon as its content is in
 * place (FALLBACK), with the images that have arrived.
 */
const PRINT = { pdfOptions: { printBackground: true, preferCSSPageSize: true }, gotoOptions: { waitUntil: 'networkidle2', timeout: 30_000 } };
const FALLBACK = { ...PRINT, gotoOptions: { waitUntil: 'domcontentloaded', timeout: 30_000 } };
/** What a printed document may load: inline styles and images only; no scripts, frames, forms or remote fonts. */
const PRINT_POLICY = "default-src 'none'; img-src data: https: http:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'";

const abortReason = (signal: AbortSignal) => signal.reason instanceof Error ? signal.reason : new DOMException('The operation was aborted.', 'AbortError');
/** The Content-Length a message declares, when it declares a valid one. */
export const declaredLength = (headers: Headers) => { const value = headers.get('content-length'); return value !== null && /^\d{1,15}$/.test(value.trim()) ? Number(value) : undefined; };
/**
 * A body read up to `maxBytes`, or null when it is larger. Reads the stream itself, so a body sent without a length,
 * or with a false one, is never held in full. A declared `length` within the cap is read straight into one buffer;
 * `signal` ends the read (it then throws), so a stalled body cannot hold its caller.
 */
export async function readCapped(body: ReadableStream<Uint8Array> | null, maxBytes: number, options: { signal?: AbortSignal; length?: number } = {}): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!body) return new Uint8Array(0);
  const { signal } = options;
  if (signal?.aborted) { await body.cancel().catch(() => undefined); throw abortReason(signal); }
  const reader = body.getReader(), chunks: Uint8Array[] = [];
  const declared = Number.isSafeInteger(options.length) && options.length! >= 0 && options.length! <= maxBytes ? options.length! : -1;
  let direct: Uint8Array<ArrayBuffer> | null = declared >= 0 ? new Uint8Array(declared) : null, size = 0;
  const stop = () => { void reader.cancel().catch(() => undefined); };
  signal?.addEventListener('abort', stop, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (signal?.aborted) throw abortReason(signal);
      if (done) break;
      if (direct && size + value.length <= direct.length) { direct.set(value, size); size += value.length; continue; }
      // More than the declared length: kept as chunks from here on, still within the cap.
      if (direct) { chunks.push(direct.subarray(0, size)); direct = null; }
      if (size + value.length > maxBytes) { await reader.cancel().catch(() => undefined); return null; }
      chunks.push(value); size += value.length;
    }
  } finally { signal?.removeEventListener('abort', stop); reader.releaseLock(); }
  if (direct) return size === direct.length ? direct : direct.subarray(0, size);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  chunks.length = 0;
  return out;
}

/** The document as it is printed: a policy that allows no scripts or other active content, and every image loaded eagerly. */
export function printable(document: string): string {
  const policy = `<meta http-equiv="Content-Security-Policy" content="${PRINT_POLICY}">`;
  const eager = document.replace(/(<img\b[^>]*?)\s+loading=(["'])lazy\2/gi, '$1');
  return /<head\b[^>]*>/i.test(eager) ? eager.replace(/<head\b[^>]*>/i, head => `${head}${policy}`) : `${policy}${eager}`;
}

const escapeText = (value: string) => value.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const verifyUrl = () => `${(process.env.URL?.trim() || 'https://tracegrid.ai').replace(/\/+$/, '')}/verify`;
/**
 * The statement a document TraceGrid issues from its user's own content carries, so it cannot pass as a TraceGrid
 * assessment: who wrote it, that TraceGrid vouches only that the file is unchanged, and where to check it. Its own
 * colors keep it legible on any paper the user chose.
 */
export function userWrittenNotice(surface: ReportSurface, documentId: string, issuedAt: Date): string {
  const text = `TraceGrid document ${documentId}. ${SURFACE_LABELS[surface]} composed by a TraceGrid user and issued by TraceGrid on ${issuedAt.toISOString().slice(0, 10)} (UTC). TraceGrid certifies only that this file is unchanged since it was issued, not its content. Not an official DoW or IC product. Verify this file at ${verifyUrl()}.`;
  return `<footer data-tracegrid-issue style="display:block;margin:28px 0 0;padding:10px 12px;border:1px solid #8a8a8a;background:#fff;color:#222;font:10px/1.5 Arial,Helvetica,sans-serif;text-align:left;break-inside:avoid;page-break-inside:avoid">${escapeText(text)}</footer>`;
}
/** A CSS string: quotes, backslashes and anything that could end the style element are escaped. */
const cssString = (value: string) => `"${value.replace(/[\\"]/g, '\\$&').replace(/[\r\n\f]+/g, ' ').replace(/[<>&]/g, char => `\\${char.charCodeAt(0).toString(16)} `)}"`;
/** A report's running footer: its title line and the TraceGrid Report Standard mark, both printed on every page. */
export type RunningFooter = { title: string; mark: string };
const ATTRIBUTE_ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
const attributeText = (value: string) => value.replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => ATTRIBUTE_ENTITIES[name]);
/**
 * The running footer a report TraceGrid generates asks for (owner direction, 2026-10-15: "every page has the footer").
 * The Report Standard renderer puts it on the report's own article element (data-page-footer, data-page-mark); content
 * inside a document is escaped and cannot carry it, and a document its user composed is never given one.
 */
export function runningFooter(document: string): RunningFooter | null {
  const article = /<article\b[^<>]*\bdata-document="TG-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}"[^<>]*>/.exec(document)?.[0];
  const title = article && /\bdata-page-footer="([^"<>]{1,600})"/.exec(article)?.[1], mark = article && /\bdata-page-mark="([^"<>]{1,300})"/.exec(article)?.[1];
  return title && mark ? { title: attributeText(title), mark: attributeText(mark) } : null;
}
/**
 * At the foot of every page of every document: its document ID and where to check it, and for a document its user
 * composed, that it is theirs. A report TraceGrid generates carries its running footer there too: its title line, then
 * the document ID and where to check it with the TraceGrid Report Standard mark. A Writing Studio cover is printed full
 * bleed, with no margin to carry it, so the cover carries the note near the foot of its first page, wherever its own
 * content ends. On A4 the document's pages and its cover are set for A4; `paper` null leaves a document with a page of
 * its own (a slide deck) as it is.
 */
export function pageNote(surface: ReportSurface, documentId: string, paper: Paper | null = 'letter', footer: RunningFooter | null = null): string {
  const where = `Verify at ${verifyUrl().replace(/^https?:\/\//, '')}`;
  const userWritten = USER_WRITTEN_SURFACES.includes(surface), running = userWritten ? null : footer;
  const text = userWritten
    ? `TraceGrid document ${documentId} · Composed by a TraceGrid user; TraceGrid certifies only that this file is unchanged · ${where}`
    : `TraceGrid document ${documentId} · ${where}`;
  const note = running ? `${cssString(running.title)} "\\A " ${cssString(`${text} · ${running.mark}`)}` : cssString(text);
  const look = running
    ? 'font-family:"TraceGrid Inter",Arial,Helvetica,sans-serif;font-size:6.5pt;font-weight:normal;line-height:1.6;color:#5b5870;background:#fff;text-align:center;white-space:pre-wrap'
    : 'font-family:Arial,Helvetica,sans-serif;font-size:6.5pt;font-weight:normal;line-height:1.4;color:#333;background:#fff;text-align:center';
  const a4 = paper === 'a4' ? '@page{size:A4}@media print{.export-cover{width:210mm!important;min-height:297mm!important}}' : '';
  return `<style>${a4}@page{@bottom-center{content:${note};${look};vertical-align:middle}}.export-cover{position:relative}.export-cover::after{content:${note};position:absolute;left:12mm;right:12mm;top:${paper === 'a4' ? 284 : 266}mm;padding:3pt 8pt;${look}}</style>`;
}
function withNotice(document: string, notice: string, pageNote: string) {
  const head = document.search(/<\/head\s*>/i);
  const noted = head >= 0 ? `${document.slice(0, head)}${pageNote}${document.slice(head)}` : `${pageNote}${document}`;
  const end = noted.search(/<\/body\s*>/i);
  return end >= 0 ? `${noted.slice(0, end)}${notice}${noted.slice(end)}` : `${noted}${notice}`;
}

async function browserBinding(): Promise<BrowserBinding | null> {
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare');
    const binding = (getCloudflareContext().env as Record<string, unknown>).BROWSER as BrowserBinding | undefined;
    return binding && typeof binding.quickAction === 'function' ? binding : null;
  } catch { return null; }
}
function restCredentials() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim(), token = process.env.CLOUDFLARE_BROWSER_RUN_TOKEN?.trim();
  return account && token && !/\s/.test(token) ? { account, token } : null;
}
/** The granted CustomJS key. It is sent only as `x-api-key`, never in the URL. */
function customJsKey(env: Record<string, string | undefined> = process.env) {
  const key = (env.CUSTOM_JS_API_KEY || env.CUSTOMJS_API_KEY)?.trim();
  return key && !/[\s\r\n]/.test(key) ? key : null;
}
/** Settles when the signal aborts: a Worker binding call takes no signal, so the wait for it is bounded here. */
const aborted = (signal: AbortSignal) => new Promise<never>((_, reject) => {
  const stop = () => reject(signal.reason instanceof Error ? signal.reason : new DOMException('The operation was aborted.', 'AbortError'));
  if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
});

/** A failure a later attempt may not repeat: no answer, a rate limit or a server error. */
const passing = (failure: RuntimeFailure) => { failure.unanswered = true; return failure; };
/** A refusal from the printer, with its HTTP status (also in the message, where api_jobs records it). */
class PrintRefused extends RuntimeFailure {
  constructor(public httpStatus: number) { super('provider_error', `The document could not be printed to PDF (HTTP ${httpStatus}). No document was issued.`, 502); }
}
const isAbort = (error: unknown) => error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name);
/** `signal`, ended after `ms` at the latest. */
const withTimeout = (signal: AbortSignal | undefined, ms: number) => AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(ms)]);

/**
 * Cloudflare Browser Run prints the document: through the BROWSER binding in the deployed Worker, or the REST API with
 * CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_BROWSER_RUN_TOKEN elsewhere. Each print is recorded in api_jobs before it is
 * sent, and its outcome when it ends: a refusal with its HTTP status, a print stopped while it ran as uncertain (it may
 * still finish). A page that does not settle in time (HTTP 422) is printed once more without waiting for slow images.
 */
export async function renderWithBrowserRun(document: string, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const binding = await browserBinding(), rest = restCredentials();
  if (!binding && !rest) throw new RuntimeFailure('not_configured', 'TraceGrid documents are issued as PDFs printed by Cloudflare Browser Run, which is not configured here. No document was issued.', 503);
  const stopped = aborted(signal);
  stopped.catch(() => undefined);
  const print = (options: typeof PRINT) => withApiCoordination('cloudflare-browser-run', 'report-pdf', async () => {
    // A stop that came while the call was being recorded sends nothing.
    if (signal.aborted) throw new RuntimeFailure('unavailable', 'The document was not printed: the request stopped before the print was sent. No document was issued.', 503);
    const body = { html: document, ...options };
    try {
      const response = binding
        ? await Promise.race([binding.quickAction('pdf', body), stopped])
        : await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(rest!.account)}/browser-run/pdf`, {
          method: 'POST', cache: 'no-store', redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
          headers: { Authorization: `Bearer ${rest!.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        const refused = new PrintRefused(response.status);
        throw response.status === 429 || response.status >= 500 ? passing(refused) : refused;
      }
      const bytes = await readCapped(response.body, MAX_PRINT_BYTES, { signal, length: declaredLength(response.headers) });
      if (!bytes) throw new RuntimeFailure('provider_error', `The printed PDF is larger than the ${MAX_PRINT_BYTES / 1024 / 1024} MB TraceGrid issues; many or large images make a document this large. No document was issued.`, 502);
      if (bytes.length < 8 || String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') throw new RuntimeFailure('provider_error', 'The PDF printer returned something other than a PDF. No document was issued.', 502);
      return bytes;
    } catch (error) {
      if (error instanceof RuntimeFailure) throw error;
      if (signal.aborted || isAbort(error)) throw new RuntimeFailure('timeout', 'The PDF printer did not finish in time. No document was issued.', 504);
      // No answer at all (a network failure, or the binding failed): a later attempt may succeed.
      throw passing(new RuntimeFailure('provider_error', 'Cloudflare Browser Run did not answer. No document was issued.', 502));
    }
  }, { signal });
  try { return await print(PRINT); }
  catch (error) {
    if (!(error instanceof PrintRefused) || error.httpStatus !== 422 || signal.aborted) throw error;
    return print(FALLBACK);
  }
}

/**
 * Prints with CustomJS HTML-to-PDF when Cloudflare Browser Run is not configured (the Teable preview). The PDF is still
 * protected, certified and fingerprinted afterwards. The key stays in the `x-api-key` header. CustomJS prints on the
 * page it is given (A4 when it is given none), not the document's CSS page size, so each document's page is passed.
 */
async function renderWithCustomJs(document: string, signal: AbortSignal, page: PageSize): Promise<Uint8Array<ArrayBuffer>> {
  const key = customJsKey();
  if (!key) throw new RuntimeFailure('not_configured', 'CustomJS, which prints TraceGrid documents here, is not configured. No document was issued.', 503);
  return withApiCoordination('customjs-api', 'report-pdf', async () => {
    if (signal.aborted) throw new RuntimeFailure('unavailable', 'The document was not printed: the request stopped before the print was sent. No document was issued.', 503);
    try {
      const response = await fetch('https://e.customjs.io/html2pdf', {
        method: 'POST', cache: 'no-store', redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
        headers: { 'x-api-key': key, 'Content-Type': 'application/json', Accept: 'application/pdf' },
        body: JSON.stringify({ input: { html: document, config: { pdfWidthMm: page.widthMm, pdfHeightMm: page.heightMm } } }),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        const refused = new PrintRefused(response.status);
        throw response.status === 429 || response.status >= 500 ? passing(refused) : refused;
      }
      const bytes = await readCapped(response.body, MAX_PRINT_BYTES, { signal, length: declaredLength(response.headers) });
      if (!bytes) throw new RuntimeFailure('provider_error', `The printed PDF is larger than the ${MAX_PRINT_BYTES / 1024 / 1024} MB TraceGrid issues; many or large images make a document this large. No document was issued.`, 502);
      if (bytes.length < 8 || String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') throw new RuntimeFailure('provider_error', 'The PDF printer returned something other than a PDF. No document was issued.', 502);
      return bytes;
    } catch (error) {
      if (error instanceof RuntimeFailure) throw error;
      if (signal.aborted || isAbort(error)) throw new RuntimeFailure('timeout', 'The PDF printer did not finish in time. No document was issued.', 504);
      throw passing(new RuntimeFailure('provider_error', 'CustomJS did not answer. No document was issued.', 502));
    }
  }, { signal });
}

/**
 * Browser Run when this host has it, on US Letter; otherwise CustomJS, on A4. Protection and the fingerprint still
 * follow the print.
 */
async function defaultPrinter(): Promise<{ paper: Paper; render: NonNullable<ReportPdfOptions['render']> }> {
  if (await browserBinding() || restCredentials()) return { paper: 'letter', render: renderWithBrowserRun };
  if (customJsKey()) return { paper: 'a4', render: renderWithCustomJs };
  throw new RuntimeFailure('not_configured', 'TraceGrid documents are issued as PDFs printed by Cloudflare Browser Run, which is not configured here. No document was issued.', 503);
}

/* ---------- the signing key: a remote signing service, or the Worker's secrets ---------- */

const SIGNING_SERVICE = 'report-signing-service', TIMESTAMP_AUTHORITY = 'report-timestamp-authority';
/** The name of a remote signing setting. Messages name settings, never their values. */
const SIGNING = (name: string) => `TRACEGRID_REPORT_SIGNING_${name}`;
type Bytes = Uint8Array<ArrayBuffer>;
type RemoteSigning = { id: string; service: string; tokenUrl: string; clientId: string; clientSecret: string; credentialId: string; username?: string; password?: string; otpSecret?: Bytes; pin?: string; scope: string };
/** Algorithm identifiers of the Cloud Signature Consortium API: SHA-256, and SHA-256 with RSA or ECDSA. */
const CSC = { sha256: '2.16.840.1.101.3.4.2.1', rsa: '1.2.840.113549.1.1.1', rsaSha256: '1.2.840.113549.1.1.11', ec: '1.2.840.10045.2.1', ecdsaSha256: '1.2.840.10045.4.3.2' };

const httpsAddress = (value?: string) => { try { const url = new URL(value ?? ''); return url.protocol === 'https:' && !url.username && !url.password && !url.hash ? url.href.replace(/\/+$/, '') : null; } catch { return null; } };
const fromBase64 = (value: string): Bytes | null => { try { return Uint8Array.from(atob(value.replace(/\s+/g, '')), char => char.charCodeAt(0)); } catch { return null; } };
const fields = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});
/** A base32 secret (RFC 4648) as authenticator apps show it, or null. */
function base32(value: string): Bytes | null {
  const text = value.replace(/[\s=-]/g, '').toUpperCase();
  if (!/^[A-Z2-7]{16,}$/.test(text)) return null;
  const out: number[] = [];
  let buffer = 0, bits = 0;
  for (const char of text) {
    buffer = ((buffer << 5) | 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char)) & 0x1fff;
    bits += 5;
    if (bits >= 8) { bits -= 8; out.push((buffer >> bits) & 0xff); }
  }
  return Uint8Array.from(out);
}
/** The current one-time password (RFC 6238: HMAC-SHA-1, 30 seconds, 6 digits), as an authenticator app shows it. */
async function oneTimePassword(secret: Bytes, at = Date.now()) {
  const counter = new Uint8Array(8);
  for (let value = Math.floor(at / 30_000), index = 7; index >= 0; index--, value = Math.floor(value / 256)) counter[index] = value & 0xff;
  const key = await globalThis.crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const mac = new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', key, counter)), offset = mac[19] & 0x0f;
  const code = (((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3]) % 1_000_000;
  return String(code).padStart(6, '0');
}

/**
 * The remote signing service, when any of its settings is present: a Cloud Signature Consortium API v1 service (such
 * as SSL.com eSigner) that holds the key of a certificate from a CA on the Adobe Approved Trust List. TraceGrid signs in
 * with OAuth 2.0 (its client, and the account's username and password when they are set), reads the credential's
 * certificate chain, and has each signature authorized, with the credential's PIN or one-time password when it needs
 * one. A setting that is missing or malformed stops issuing, so a document is never silently left uncertified.
 */
function remoteSigningSettings(env: Record<string, string | undefined>): RemoteSigning | null {
  const value = (name: string) => env[SIGNING(name)]?.trim() || undefined;
  if (!['SERVICE_URL', 'TOKEN_URL', 'CLIENT_ID', 'CLIENT_SECRET', 'CREDENTIAL_ID', 'USERNAME', 'PASSWORD', 'OTP_SECRET', 'PIN', 'SCOPE'].some(name => value(name))) return null;
  const missing = ['SERVICE_URL', 'TOKEN_URL', 'CLIENT_ID', 'CLIENT_SECRET', 'CREDENTIAL_ID'].filter(name => !value(name));
  if (value('USERNAME') && !value('PASSWORD')) missing.push('PASSWORD');
  if (value('PASSWORD') && !value('USERNAME')) missing.push('USERNAME');
  if (missing.length) throw new RuntimeFailure('not_configured', `Remote signing is set up without ${missing.map(SIGNING).join(', ')}. No document was issued.`, 503);
  const service = httpsAddress(value('SERVICE_URL')), tokenUrl = httpsAddress(value('TOKEN_URL'));
  if (!service || !tokenUrl) throw new RuntimeFailure('not_configured', `${SIGNING('SERVICE_URL')} and ${SIGNING('TOKEN_URL')} must be https addresses. No document was issued.`, 503);
  const otp = value('OTP_SECRET'), otpSecret = otp ? base32(otp) : null;
  if (otp && !otpSecret) throw new RuntimeFailure('not_configured', `${SIGNING('OTP_SECRET')} must be the base32 secret of the credential's one-time passwords. No document was issued.`, 503);
  const clientId = value('CLIENT_ID')!, credentialId = value('CREDENTIAL_ID')!, username = value('USERNAME');
  return { id: [service, tokenUrl, clientId, credentialId, username ?? ''].join('\n'), service, tokenUrl, clientId, clientSecret: value('CLIENT_SECRET')!, credentialId, username, password: value('PASSWORD'), otpSecret: otpSecret ?? undefined, pin: value('PIN'), scope: value('SCOPE') ?? 'service' };
}

/** A refusal from the signing service: its HTTP status, and the error code it named. */
class SigningRefused extends RuntimeFailure {
  constructor(public httpStatus: number, public operation: string, code: string, hint: string) {
    super('not_configured', `The TraceGrid signing service refused ${operation} (HTTP ${httpStatus}${code ? `: ${code}` : ''}). ${hint} No document was issued.`, 503);
  }
}
const credentialUnusable = (reason: string) => new RuntimeFailure('not_configured', `The TraceGrid signing credential cannot be used: ${reason}. No document was issued.`, 503);
/**
 * One call to the signing service, recorded in api_jobs before it is sent. A call the service does not answer, or
 * answers with a rate limit or server error, may succeed later; any other answer but 200 is a refusal to correct.
 */
function signingCall(operation: string, url: string, request: { headers: Record<string, string>; body: string }, hint: string, signal?: AbortSignal) {
  return withApiCoordination(SIGNING_SERVICE, operation, async () => {
    const stop = withTimeout(signal, 20_000);
    const unanswered = (error: unknown) => passing(new RuntimeFailure(isAbort(error) ? 'timeout' : 'provider_error', `The TraceGrid signing service did not answer (${operation}). No document was issued.`, isAbort(error) ? 504 : 502));
    let response: Response;
    try { response = await fetch(url, { method: 'POST', cache: 'no-store', redirect: 'manual', signal: stop, headers: { Accept: 'application/json', ...request.headers }, body: request.body }); }
    catch (error) { throw unanswered(error); }
    let body: Record<string, unknown> | null = null;
    try { const bytes = await readCapped(response.body, 256 * 1024, { signal: stop, length: declaredLength(response.headers) }); body = bytes?.length ? fields(JSON.parse(new TextDecoder().decode(bytes))) : null; }
    catch (error) { if (isAbort(error)) throw unanswered(error); body = null; }
    if (response.status === 429 || response.status >= 500) throw passing(new RuntimeFailure('provider_error', `The TraceGrid signing service is not available (${operation}, HTTP ${response.status}). No document was issued.`, 502));
    if (response.status !== 200) throw new SigningRefused(response.status, operation, typeof body?.error === 'string' && /^[\w.-]{1,64}$/.test(body.error) ? body.error : '', hint);
    if (!body) throw new RuntimeFailure('provider_error', `The TraceGrid signing service returned an unreadable answer (${operation}). No document was issued.`, 502);
    return body;
  }, { signal });
}
const asJson = (token: string, body: Record<string, unknown>) => ({ headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

let signingToken: { id: string; value: string; until: number } | null = null;
/** An OAuth 2.0 access token for the signing service, kept until shortly before it expires. */
async function accessToken(settings: RemoteSigning, signal?: AbortSignal) {
  if (signingToken?.id === settings.id && signingToken.until > Date.now()) return signingToken.value;
  const form = new URLSearchParams(settings.username ? { grant_type: 'password', username: settings.username, password: settings.password ?? '' } : { grant_type: 'client_credentials' });
  form.set('client_id', settings.clientId); form.set('client_secret', settings.clientSecret); form.set('scope', settings.scope);
  const answer = await signingCall('sign-in', settings.tokenUrl, { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() }, `Check ${[SIGNING('TOKEN_URL'), SIGNING('CLIENT_ID'), SIGNING('CLIENT_SECRET'), ...(settings.username ? [SIGNING('USERNAME'), SIGNING('PASSWORD')] : [])].join(', ')}.`, signal);
  const value = answer.access_token, lifetime = Number(answer.expires_in);
  if (typeof value !== 'string' || !/^[\x21-\x7e]{1,8192}$/.test(value) || (answer.token_type !== undefined && String(answer.token_type).toLowerCase() !== 'bearer')) throw new RuntimeFailure('provider_error', 'The TraceGrid signing service returned an unusable sign-in. No document was issued.', 502);
  signingToken = { id: settings.id, value, until: Date.now() + (Number.isFinite(lifetime) && lifetime > 120 ? lifetime - 60 : 60) * 1000 };
  return value;
}
/** Runs calls with an access token; a token the service no longer accepts (HTTP 401) is replaced once. */
async function signedIn<T>(settings: RemoteSigning, signal: AbortSignal | undefined, run: (token: string) => Promise<T>): Promise<T> {
  try { return await run(await accessToken(settings, signal)); }
  catch (error) {
    if (!(error instanceof SigningRefused) || error.httpStatus !== 401 || error.operation === 'sign-in') throw error;
    signingToken = null;
    return run(await accessToken(settings, signal));
  }
}

type SigningPlan = { pin: boolean; otp: boolean; signAlgo: string; hashAlgo?: string };
/** One signature from the signing service: the SHA-256 of the signed attributes, authorized and then signed. */
async function remoteSignature(settings: RemoteSigning, plan: SigningPlan, data: Bytes, signal?: AbortSignal): Promise<Bytes> {
  const hash = pdfBase64(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data)));
  return signedIn(settings, signal, async token => {
    const secrets = { ...(plan.pin ? { PIN: settings.pin } : {}), ...(plan.otp && settings.otpSecret ? { OTP: await oneTimePassword(settings.otpSecret) } : {}) };
    const authorized = await signingCall('credentials/authorize', `${settings.service}/credentials/authorize`, asJson(token, { credentialID: settings.credentialId, numSignatures: 1, hash: [hash], ...secrets }), `Check ${[SIGNING('CREDENTIAL_ID'), ...(plan.pin ? [SIGNING('PIN')] : []), ...(plan.otp ? [SIGNING('OTP_SECRET')] : [])].join(', ')}.`, signal);
    if (typeof authorized.SAD !== 'string' || !authorized.SAD || authorized.SAD.length > 65_536) throw new RuntimeFailure('provider_error', 'The TraceGrid signing service did not authorize the signature. No document was issued.', 502);
    const signed = await signingCall('signatures/signHash', `${settings.service}/signatures/signHash`, asJson(token, { credentialID: settings.credentialId, SAD: authorized.SAD, hash: [hash], signAlgo: plan.signAlgo, ...(plan.hashAlgo ? { hashAlgo: plan.hashAlgo } : {}) }), `Check ${SIGNING('CREDENTIAL_ID')}.`, signal);
    const [value] = Array.isArray(signed.signatures) ? signed.signatures : [];
    const signature = typeof value === 'string' ? fromBase64(value) : null;
    if (!signature?.length) throw new RuntimeFailure('provider_error', 'The TraceGrid signing service returned no signature. No document was issued.', 502);
    return signature;
  });
}

let remote: { id: string; signer: ReportSigner; until: number } | null = null;
/**
 * The signer the remote signing service provides: the credential's certificate chain, read once every ten minutes,
 * and a signature authorized for each document. The credential must sign SHA-256 with RSA or ECDSA, without an
 * interactive sign-in for each signature.
 */
async function remoteReportSigner(settings: RemoteSigning, signal?: AbortSignal): Promise<ReportSigner> {
  if (remote?.id === settings.id && remote.until > Date.now()) return remote.signer;
  const info = await signedIn(settings, signal, token => signingCall('credentials/info', `${settings.service}/credentials/info`, asJson(token, { credentialID: settings.credentialId, certificates: 'chain', certInfo: true, authInfo: true }), `Check ${SIGNING('CREDENTIAL_ID')}.`, signal));
  const key = fields(info.key), cert = fields(info.cert), mode = String(info.authMode ?? 'explicit');
  if (key.status !== undefined && key.status !== 'enabled') throw credentialUnusable('its key is not enabled');
  if (cert.status !== undefined && cert.status !== 'valid') throw credentialUnusable('the service reports its certificate as not valid');
  if (mode === 'oauth2code') throw credentialUnusable('the service authorizes its signatures only through an interactive sign-in (oauth2code), which TraceGrid cannot complete on its own; use a credential authorized by PIN, one-time password or neither, such as an eSeal');
  const listed = Array.isArray(cert.certificates) ? cert.certificates : [];
  const chain = listed.flatMap(value => (typeof value === 'string' ? [fromBase64(value)].filter((item): item is Bytes => Boolean(item?.length)) : []));
  if (!chain.length || chain.length !== listed.length) throw credentialUnusable('the service returned no readable certificate chain');
  const required = (setting: unknown) => mode === 'explicit' && ['true', true].includes(fields(setting).presence as string | boolean);
  const plan: SigningPlan = { pin: required(info.PIN), otp: required(info.OTP), signAlgo: '' };
  if (plan.pin && !settings.pin) throw credentialUnusable(`it needs its PIN for each signature; set ${SIGNING('PIN')}`);
  if (plan.otp && !settings.otpSecret) throw credentialUnusable(`it needs a one-time password for each signature; set ${SIGNING('OTP_SECRET')}, or use a credential that needs none, such as an eSeal`);
  let signer: ReportSigner;
  try { signer = signerFromChain(chain, (data, callSignal) => remoteSignature(settings, plan, data, callSignal)); }
  catch (error) { throw error instanceof PdfProtectionError ? credentialUnusable(error.message.replace(/\.$/, '')) : error; }
  // The algorithms the credential offers, by the CSC identifiers; a service that lists none is asked for SHA-256 with its key's own.
  const offered = Array.isArray(key.algo) ? key.algo.filter((item): item is string => typeof item === 'string') : [];
  const [combined, plain] = signer.algorithm === 'rsa' ? [CSC.rsaSha256, CSC.rsa] : [CSC.ecdsaSha256, CSC.ec];
  if (!offered.length || offered.includes(combined)) plan.signAlgo = combined;
  else if (offered.includes(plain)) Object.assign(plan, { signAlgo: plain, hashAlgo: CSC.sha256 });
  else throw credentialUnusable(`it does not offer SHA-256 ${signer.algorithm === 'rsa' ? 'RSA' : 'ECDSA'} signatures`);
  remote = { id: settings.id, signer, until: Date.now() + 10 * 60_000 };
  return signer;
}

let loaded: { key: string; signer: ReportSigner } | null = null;
/**
 * The TraceGrid signing certificate. A remote signing service, when one is set up (remoteSigningSettings), signs every
 * document, and its key never leaves the service. Otherwise TRACEGRID_REPORT_SIGNING_CERTIFICATE (PEM: the
 * certificate, with its chain in any order) and TRACEGRID_REPORT_SIGNING_KEY (unencrypted PKCS#8 PEM) sign. Without
 * either, documents are issued locked and fingerprinted but not certified. When the settings are present but cannot be
 * used, nothing is issued until they are corrected, so a document is never silently left uncertified.
 */
export async function configuredReportSigner(env: Record<string, string | undefined> = process.env, signal?: AbortSignal): Promise<ReportSigner | null> {
  const service = remoteSigningSettings(env);
  if (service) return remoteReportSigner(service, signal);
  const pem = (value?: string) => value?.trim().replace(/\\n/g, '\n');
  const certificate = pem(env.TRACEGRID_REPORT_SIGNING_CERTIFICATE), key = pem(env.TRACEGRID_REPORT_SIGNING_KEY);
  if (!certificate && !key) return null;
  if (!certificate || !key) throw new RuntimeFailure('not_configured', 'Only one of the two TraceGrid signing secrets is set (TRACEGRID_REPORT_SIGNING_CERTIFICATE and TRACEGRID_REPORT_SIGNING_KEY). No document was issued.', 503);
  const id = `${certificate.length}:${key.length}:${certificate.slice(-64)}`;
  if (loaded?.key === id) return loaded.signer;
  try {
    const signer = await loadReportSigner(certificate, key);
    loaded = { key: id, signer };
    return signer;
  } catch (error) {
    // The reason names the problem, never the certificate or key.
    const reason = error instanceof PdfProtectionError ? error.message : 'The signing key must be an unencrypted PKCS#8 PEM ("BEGIN PRIVATE KEY").';
    console.error('[report-pdf] the TraceGrid signing certificate could not be used:', reason);
    throw new RuntimeFailure('not_configured', `The TraceGrid signing certificate is configured but could not be used. ${reason} No document was issued.`, 503);
  }
}

/**
 * The RFC 3161 time-stamping authority, when TRACEGRID_REPORT_TIMESTAMP_URL is set: every certification signature then
 * carries the authority's time-stamp, so a reader can show when it was made from a clock other than TraceGrid's.
 */
export function configuredTimestamp(env: Record<string, string | undefined> = process.env): Timestamp | null {
  const value = env.TRACEGRID_REPORT_TIMESTAMP_URL?.trim();
  if (!value) return null;
  let url: URL | null;
  try { url = new URL(value); } catch { url = null; }
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new RuntimeFailure('not_configured', 'TRACEGRID_REPORT_TIMESTAMP_URL must be the http or https address of an RFC 3161 time-stamping authority. No document was issued.', 503);
  const address = url.href;
  return (signature, signal) => requestTimestamp(address, signature, signal);
}
/** One time-stamp, recorded in api_jobs before it is asked for; the reply must be granted, for this signature and nonce. */
async function requestTimestamp(address: string, signature: Bytes, signal?: AbortSignal): Promise<Bytes> {
  const { query, token } = await timestampQuery(signature);
  return withApiCoordination(TIMESTAMP_AUTHORITY, 'timestamp', async () => {
    const stop = withTimeout(signal, 20_000);
    const unanswered = (error: unknown) => passing(new RuntimeFailure(isAbort(error) ? 'timeout' : 'provider_error', 'The time-stamping authority did not answer. No document was issued.', isAbort(error) ? 504 : 502));
    let response: Response;
    try { response = await fetch(address, { method: 'POST', cache: 'no-store', redirect: 'manual', signal: stop, headers: { 'Content-Type': 'application/timestamp-query', Accept: 'application/timestamp-reply' }, body: query }); }
    catch (error) { throw unanswered(error); }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 429 || response.status >= 500) throw passing(new RuntimeFailure('provider_error', `The time-stamping authority is not available (HTTP ${response.status}). No document was issued.`, 502));
      throw new RuntimeFailure('not_configured', `The time-stamping authority refused the request (HTTP ${response.status}). Check TRACEGRID_REPORT_TIMESTAMP_URL. No document was issued.`, 503);
    }
    let reply: Bytes | null;
    try { reply = await readCapped(response.body, 64 * 1024, { signal: stop, length: declaredLength(response.headers) }); }
    catch (error) { throw unanswered(error); }
    if (!reply) throw new RuntimeFailure('provider_error', 'The time-stamping authority returned more than a time-stamp reply. No document was issued.', 502);
    try { return token(reply); }
    catch (error) { throw new RuntimeFailure('provider_error', `${error instanceof PdfProtectionError ? error.message : 'The time-stamping authority returned an unreadable reply.'} No document was issued.`, 502); }
  }, { signal });
}

function defaultRegistry() {
  const config = nocodebackendConfiguration();
  return config ? createNocodebackendClient(config, { timeoutMs: 8_000 }) : null;
}
const sqlTime = (date: Date) => date.toISOString().slice(0, 19).replace('T', ' ');
const day = (date: Date) => date.toISOString().slice(0, 10);
/** Why the signing certificate cannot certify a document issued at `at`, or null when it can. */
const outsideValidity = (signer: ReportSigner, at: Date) => at < signer.notBefore || at > signer.notAfter
  ? `The TraceGrid signing certificate is not valid on ${day(at)} (valid from ${day(signer.notBefore)} to ${day(signer.notAfter)}).` : null;

/**
 * Why TraceGrid cannot issue documents here, or null when it can: the fingerprint registry, the printer and, when its
 * secrets are set, the signing certificate, which must be valid now and still at `until`. A long run checks this
 * before it starts, with `until` set to when it must end.
 */
export async function reportIssuingProblem(options: { now?: Date; until?: Date; signer?: () => Promise<ReportSigner | null> } = {}): Promise<string | null> {
  if (!nocodebackendConfiguration()) return 'NoCodeBackend is not configured, so document fingerprints cannot be recorded.';
  if (!restCredentials() && !(await browserBinding()) && !customJsKey()) return 'Cloudflare Browser Run, which prints TraceGrid documents, is not configured here.';
  let signer: ReportSigner | null;
  try { signer = await (options.signer ?? configuredReportSigner)(); } catch (error) { return error instanceof RuntimeFailure ? error.message.replace(/ No document was issued\.$/, '') : 'The TraceGrid signing certificate could not be loaded.'; }
  try { configuredTimestamp(); } catch (error) { return error instanceof RuntimeFailure ? error.message.replace(/ No document was issued\.$/, '') : 'The time-stamping authority setting could not be read.'; }
  const now = options.now ?? new Date();
  if (!signer) return null;
  const invalid = outsideValidity(signer, now);
  if (invalid) return invalid;
  return options.until && options.until > signer.notAfter ? `The TraceGrid signing certificate expires at ${signer.notAfter.toISOString().slice(0, 16).replace('T', ' ')} UTC, before a run starting now would issue its report. Renew it first.` : null;
}

/**
 * Issues one document: printed, protected, certified when the certificate is configured, and fingerprinted. A document
 * whose fingerprint cannot be recorded is not issued, so every genuine TraceGrid PDF can be verified. A document written
 * by the user carries a statement that says so.
 */
export async function issueReportPdf(input: ReportDocumentInput, surface: ReportSurface, options: ReportPdfOptions = {}): Promise<IssuedReport> {
  const registry = (options.registry ?? defaultRegistry)();
  if (!registry) throw new RuntimeFailure('unavailable', 'NoCodeBackend is not configured, so the document fingerprint cannot be recorded. No document was issued.', 503);
  const now = (options.now ?? (() => new Date()))();
  const signer = options.signer ? await options.signer() : await configuredReportSigner(process.env, withTimeout(options.signal, 30_000));
  const invalid = signer && outsideValidity(signer, now);
  if (invalid) throw new RuntimeFailure('not_configured', `${invalid} No document was issued.`, 503);
  const timestamp = signer ? (options.timestamp === undefined ? configuredTimestamp() : options.timestamp) : null;
  const userWritten = USER_WRITTEN_SURFACES.includes(surface);
  const printer = options.render ? { paper: options.paper ?? 'letter', render: options.render } : await defaultPrinter();
  let document = printable(withNotice(input.document, userWritten ? userWrittenNotice(surface, input.documentId, now) : '', pageNote(surface, input.documentId, input.page ? null : printer.paper, userWritten ? null : runningFooter(input.document))));
  const printed = await printer.render(document, withTimeout(options.signal, 90_000), input.page ?? PAPER[printer.paper]);
  // The markup is not needed once it is printed; a large document is not held while its PDF is protected.
  document = '';
  const subject = input.subject ?? (userWritten ? `${SURFACE_LABELS[surface]} composed by a TraceGrid user; TraceGrid certifies only that the file is unchanged` : undefined);
  const pdf = await protectPdf(printed, { info: { title: input.title, subject, keywords: input.documentId }, signer, timestamp, now, signal: withTimeout(options.signal, 60_000) })
    .catch(error => { throw error instanceof PdfProtectionError ? new RuntimeFailure('provider_error', `${error.message} No document was issued.`, 502) : error; });
  // Every issued document can be checked at /verify, which takes files up to MAX_PDF_BYTES.
  if (pdf.length > MAX_PDF_BYTES) throw new RuntimeFailure('provider_error', `The protected PDF is larger than the ${MAX_PDF_BYTES / 1024 / 1024} MB TraceGrid issues. No document was issued.`, 502);
  const fingerprint = await sha256Hex(pdf);
  const issuedBy = await accountDigest(input.issuedBy);
  const recorded = await registry.create(FINGERPRINT_TABLE, { fingerprint, document_id: input.documentId, surface, signed: signer ? 1 : 0, byte_length: pdf.length, issued_at: sqlTime(now), issued_by: issuedBy });
  if (!recorded.ok) throw unrecorded(recorded);
  return { pdf, filename: `${input.filename.replace(/\.pdf$/i, '')}.pdf`, documentId: input.documentId, title: input.title, fingerprint, signed: Boolean(signer) };
}

/** Why a fingerprint was not recorded, as the failure that stops its document from being issued. */
function unrecorded(recorded: NocodebackendWrite): RuntimeFailure {
  // A refused credential is a setting to correct, not an outage: it is named, and a run does not try again.
  if (recorded.status === 401 || recorded.status === 403) return new RuntimeFailure('not_configured', `NoCodeBackend refused TraceGrid's credential (HTTP ${recorded.status}), so this document's fingerprint could not be recorded and it was not issued. Check the NoCodeBackend secret in the Worker.`, 503);
  return recorded.reason === 'unavailable'
    ? passing(new RuntimeFailure('unavailable', 'TraceGrid could not record this document\'s fingerprint, so it was not issued. Try again shortly.', 503))
    : new RuntimeFailure('not_configured', `NoCodeBackend refused this document's fingerprint record; check that the ${FINGERPRINT_TABLE} table has the columns fingerprint, document_id, surface, signed, byte_length, issued_at and issued_by. The document was not issued.`, 503);
}

export type Verification = { genuine: true; fingerprint: string; documentId: string; surface: string; issuedAt: string; signed: boolean; userWritten: boolean } | { genuine: false; fingerprint: string };

const latin1 = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(Math.max(0, start), Math.min(bytes.length, end)));
/**
 * Whether a file has the structure every PDF TraceGrid issues has: the security handler protectPdf writes, found through
 * its own cross-reference table. A file without it cannot match a fingerprint, so it is answered without a registry read.
 */
export function issuedStructure(bytes: Uint8Array): boolean {
  if (latin1(bytes, 0, 9) !== '%PDF-1.7\n') return false;
  const tail = latin1(bytes, bytes.length - 1024, bytes.length);
  const encrypt = /\/Encrypt (\d+) 0 R/.exec(tail), start = /startxref\n(\d+)\n%%EOF\n$/.exec(tail);
  if (!encrypt || !start) return false;
  const xref = Number(start[1]), head = /^xref\n0 (\d+)\n/.exec(latin1(bytes, xref, xref + 32));
  const num = Number(encrypt[1]);
  if (!head || num >= Number(head[1])) return false;
  const entry = /^(\d{10}) 00000 n \n$/.exec(latin1(bytes, xref + head[0].length + num * 20, xref + head[0].length + num * 20 + 20));
  if (!entry) return false;
  const object = latin1(bytes, Number(entry[1]), Number(entry[1]) + 1024);
  return object.startsWith(`${num} 0 obj\n<</Filter /Standard\n/V 5\n/R 6\n/Length 256\n`) && object.includes('\n/P -1324\n');
}

/** Whether a file is a TraceGrid document exactly as issued: its SHA-256 must match a recorded fingerprint. */
/** The account a document is issued to, as its fingerprint record names it: a digest, never the account itself. */
const accountDigest = (account: string) => sha256Hex(new TextEncoder().encode(`tracegrid-account:${account}`));
/** A file's fingerprint and its record, or no record: not in the structure TraceGrid issues, or not on record. */
async function issuedRecord(bytes: Uint8Array<ArrayBuffer>, options: Pick<ReportPdfOptions, 'registry'>) {
  const fingerprint = await sha256Hex(bytes);
  if (!issuedStructure(bytes)) return { fingerprint, row: null };
  const registry = (options.registry ?? defaultRegistry)();
  if (!registry) throw new RuntimeFailure('unavailable', 'The fingerprint registry is not configured. Try again later.', 503);
  const rows = await registry.rows(FINGERPRINT_TABLE, { fingerprint }, { fresh: true, limit: 2 });
  if (rows === null) throw new RuntimeFailure('unavailable', 'The fingerprint registry could not be read. Try again shortly.', 503);
  return { fingerprint, row: rows.find(item => item.fingerprint === fingerprint) ?? null };
}
function genuine(fingerprint: string, row: Record<string, unknown>): Verification {
  const surface = String(row.surface ?? '');
  return { genuine: true, fingerprint, documentId: String(row.document_id ?? ''), surface, issuedAt: String(row.issued_at ?? ''), signed: Number(row.signed) === 1, userWritten: (USER_WRITTEN_SURFACES as readonly string[]).includes(surface) };
}
export async function verifyReportPdf(bytes: Uint8Array<ArrayBuffer>, options: Pick<ReportPdfOptions, 'registry'> = {}): Promise<Verification> {
  const { fingerprint, row } = await issuedRecord(bytes, options);
  return row ? genuine(fingerprint, row) : { genuine: false, fingerprint };
}
/**
 * Whether TraceGrid issued this exact file to this account (owner request, 2026-10-15: TraceGrid emails a report only
 * for the account it was issued to). The record's account digest is compared here and never returned.
 */
export async function verifyReportIssuedTo(bytes: Uint8Array<ArrayBuffer>, account: string, options: Pick<ReportPdfOptions, 'registry'> = {}): Promise<Verification & { issuedToAccount: boolean }> {
  const { fingerprint, row } = await issuedRecord(bytes, options);
  if (!row) return { genuine: false, fingerprint, issuedToAccount: false };
  return { ...genuine(fingerprint, row), issuedToAccount: String(row.issued_by ?? '') === await accountDigest(account) };
}

/** Response headers for an issued PDF: shown inline, never cached, with its identity for the viewer. */
export function pdfHeaders(report: IssuedReport): Record<string, string> {
  const ascii = report.filename.replace(/[^\w.-]+/g, '-');
  return {
    'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(report.filename)}`,
    'X-TraceGrid-Document': report.documentId, 'X-TraceGrid-Title': encodeURIComponent(report.title), 'X-TraceGrid-Signed': report.signed ? '1' : '0',
  };
}

/** A content-derived document ID in the standard's form (TG-XXXX-XXXX-XXXX), for documents the renderer does not draw. */
export async function documentIdFor(value: unknown) {
  const hex = (await sha256Hex(new TextEncoder().encode(JSON.stringify(value)))).toUpperCase();
  return `TG-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

/** The plain layout for text-first documents (IIR, Grid media review): a title, then labeled blocks shown exactly as written. */
export function plainDocument(title: string, blocks: readonly { label?: string; text: string; monospace?: boolean }[], filename: string): string {
  const style = '<style>@page{size:Letter;margin:.7in}body{margin:0;background:#fff;font:12px/1.6 Arial,Helvetica,sans-serif;color:#111}h1{font-size:18px;margin:0 0 14px}h2{font-size:12px;letter-spacing:.06em;text-transform:uppercase;margin:18px 0 6px}pre,.block{white-space:pre-wrap;overflow-wrap:anywhere;margin:0}pre{font:11.5px/1.55 "Courier New",Courier,monospace}</style>';
  const body = blocks.map(block => `${block.label ? `<h2>${escapeText(block.label)}</h2>` : ''}${block.monospace ? `<pre>${escapeText(block.text)}</pre>` : `<div class="block">${escapeText(block.text)}</div>`}`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeText(filename)}</title>${style}</head><body><h1>${escapeText(title)}</h1>${body}</body></html>`;
}

/** Base64 for an issued PDF that travels inside a JSON or streamed response (an analyst tool's run). */
export function pdfBase64(bytes: Uint8Array) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 8192) binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(binary);
}
