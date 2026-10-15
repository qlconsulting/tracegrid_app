import 'server-only';
import { withApiCoordination } from './runtime/api-call';
import { RuntimeFailure } from './runtime/contracts';
import { createNocodebackendClient, nocodebackendConfiguration, type NocodebackendClient } from './runtime/nocodebackend';
import { loadReportSigner, PdfProtectionError, protectPdf, sha256Hex, type ReportSigner } from './pdf-protection';

/*
 * The one way TraceGrid issues a document (TraceGrid Report Standard, hard-locked; owner direction and approval,
 * 2026-10-14). The server prints the finished markup to PDF with Cloudflare Browser Run, protects it (AES-256
 * permissions: printing and copying text allowed; editing, annotations, form filling and page assembly not), certifies
 * it with the TraceGrid signing certificate when one is configured, and records its fingerprint before the file leaves
 * the server. No report markup reaches the browser: the PDF is both the preview and the download.
 */

export const REPORT_SURFACES = ['mission-report', 'workspace-briefing', 'information-domain', 'intelligence-information-report', 'grid-media-review', 'writing-studio'] as const;
export type ReportSurface = typeof REPORT_SURFACES[number];
/** Documents TraceGrid issues from content its user composed; TraceGrid generates the others. */
export const USER_WRITTEN_SURFACES: readonly ReportSurface[] = ['intelligence-information-report', 'grid-media-review', 'writing-studio'];
export const SURFACE_LABELS: Record<ReportSurface, string> = {
  'mission-report': 'Mission report', 'workspace-briefing': 'Workspace report', 'information-domain': 'Information Domain Analysis',
  'intelligence-information-report': 'Intelligence Information Report', 'grid-media-review': 'Grid media review', 'writing-studio': 'Writing Studio document',
};
/**
 * NoCodeBackend table of issued documents: fingerprint, document_id, surface, signed, byte_length, issued_at and
 * issued_by (a SHA-256 digest of the issuing account, never the account itself); never content.
 */
export const FINGERPRINT_TABLE = 'report_fingerprints';
/** A complete HTML document to print, with the identity TraceGrid records for it and the account it is issued to. */
export type ReportDocumentInput = { document: string; filename: string; documentId: string; title: string; subject?: string; issuedBy: string };
export type IssuedReport = { pdf: Uint8Array<ArrayBuffer>; filename: string; documentId: string; title: string; fingerprint: string; signed: boolean };

type BrowserBinding = { quickAction(action: 'pdf', options: Record<string, unknown>): Promise<Response> };
export type ReportPdfOptions = {
  signal?: AbortSignal;
  /** Prints a complete HTML document to PDF. Defaults to Cloudflare Browser Run. */
  render?: (document: string, signal: AbortSignal) => Promise<Uint8Array<ArrayBuffer>>;
  signer?: () => Promise<ReportSigner | null>;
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
/**
 * The same statement, short, at the foot of every page. A Writing Studio cover is printed full bleed, with no margin to
 * carry it, so the cover carries it near the foot of its first page, wherever its own content ends.
 */
export function userWrittenPageNote(): string {
  const note = cssString(`Composed by a TraceGrid user. TraceGrid certifies only that this file is unchanged. Verify at ${verifyUrl().replace(/^https?:\/\//, '')}`);
  const look = 'font-family:Arial,Helvetica,sans-serif;font-size:6.5pt;font-weight:normal;line-height:1.4;color:#333;background:#fff;text-align:center';
  return `<style>@page{@bottom-center{content:${note};${look};vertical-align:middle}}.export-cover{position:relative}.export-cover::after{content:${note};position:absolute;left:12mm;right:12mm;top:266mm;padding:3pt 8pt;${look}}</style>`;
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
 * protected, certified and fingerprinted afterwards. The key stays in the `x-api-key` header.
 */
async function renderWithCustomJs(document: string, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const key = customJsKey();
  if (!key) throw new RuntimeFailure('not_configured', 'CustomJS, which prints TraceGrid documents here, is not configured. No document was issued.', 503);
  return withApiCoordination('customjs-api', 'report-pdf', async () => {
    if (signal.aborted) throw new RuntimeFailure('unavailable', 'The document was not printed: the request stopped before the print was sent. No document was issued.', 503);
    try {
      const response = await fetch('https://e.customjs.io/html2pdf', {
        method: 'POST', cache: 'no-store', redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
        headers: { 'x-api-key': key, 'Content-Type': 'application/json', Accept: 'application/pdf' },
        body: JSON.stringify({ input: { html: document } }),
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

/** Browser Run when this host has it; otherwise CustomJS. Protection and the fingerprint still follow the print. */
async function renderIssuedPdf(document: string, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  if (await browserBinding() || restCredentials()) return renderWithBrowserRun(document, signal);
  if (customJsKey()) return renderWithCustomJs(document, signal);
  throw new RuntimeFailure('not_configured', 'TraceGrid documents are issued as PDFs printed by Cloudflare Browser Run, which is not configured here. No document was issued.', 503);
}

let loaded: { key: string; signer: ReportSigner } | null = null;
/**
 * The TraceGrid signing certificate: TRACEGRID_REPORT_SIGNING_CERTIFICATE (PEM: the certificate, with its chain in any
 * order) and TRACEGRID_REPORT_SIGNING_KEY (unencrypted PKCS#8 PEM). Without both, documents are issued locked and
 * fingerprinted but not certified. When they are set but cannot be used, nothing is issued until they are corrected,
 * so a document is never silently left uncertified.
 */
export async function configuredReportSigner(env: Record<string, string | undefined> = process.env): Promise<ReportSigner | null> {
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
  const signer = await (options.signer ?? configuredReportSigner)();
  const invalid = signer && outsideValidity(signer, now);
  if (invalid) throw new RuntimeFailure('not_configured', `${invalid} No document was issued.`, 503);
  const userWritten = USER_WRITTEN_SURFACES.includes(surface);
  let document = printable(userWritten ? withNotice(input.document, userWrittenNotice(surface, input.documentId, now), userWrittenPageNote()) : input.document);
  const signal = AbortSignal.any([...(options.signal ? [options.signal] : []), AbortSignal.timeout(90_000)]);
  const printed = await (options.render ?? renderIssuedPdf)(document, signal);
  // The markup is not needed once it is printed; a large document is not held while its PDF is protected.
  document = '';
  const subject = input.subject ?? (userWritten ? `${SURFACE_LABELS[surface]} composed by a TraceGrid user; TraceGrid certifies only that the file is unchanged` : undefined);
  const pdf = await protectPdf(printed, { info: { title: input.title, subject, keywords: input.documentId }, signer, now });
  // Every issued document can be checked at /verify, which takes files up to MAX_PDF_BYTES.
  if (pdf.length > MAX_PDF_BYTES) throw new RuntimeFailure('provider_error', `The protected PDF is larger than the ${MAX_PDF_BYTES / 1024 / 1024} MB TraceGrid issues. No document was issued.`, 502);
  const fingerprint = await sha256Hex(pdf);
  const issuedBy = await sha256Hex(new TextEncoder().encode(`tracegrid-account:${input.issuedBy}`));
  const recorded = await registry.create(FINGERPRINT_TABLE, { fingerprint, document_id: input.documentId, surface, signed: signer ? 1 : 0, byte_length: pdf.length, issued_at: sqlTime(now), issued_by: issuedBy });
  if (!recorded.ok) throw recorded.reason === 'unavailable'
    ? passing(new RuntimeFailure('unavailable', 'TraceGrid could not record this document\'s fingerprint, so it was not issued. Try again shortly.', 503))
    : new RuntimeFailure('not_configured', `NoCodeBackend refused this document's fingerprint record; check that the ${FINGERPRINT_TABLE} table has the columns fingerprint, document_id, surface, signed, byte_length, issued_at and issued_by. The document was not issued.`, 503);
  return { pdf, filename: `${input.filename.replace(/\.pdf$/i, '')}.pdf`, documentId: input.documentId, title: input.title, fingerprint, signed: Boolean(signer) };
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
export async function verifyReportPdf(bytes: Uint8Array<ArrayBuffer>, options: Pick<ReportPdfOptions, 'registry'> = {}): Promise<Verification> {
  const fingerprint = await sha256Hex(bytes);
  if (!issuedStructure(bytes)) return { genuine: false, fingerprint };
  const registry = (options.registry ?? defaultRegistry)();
  if (!registry) throw new RuntimeFailure('unavailable', 'The fingerprint registry is not configured. Try again later.', 503);
  const rows = await registry.rows(FINGERPRINT_TABLE, { fingerprint }, { fresh: true, limit: 2 });
  if (rows === null) throw new RuntimeFailure('unavailable', 'The fingerprint registry could not be read. Try again shortly.', 503);
  const row = rows.find(item => item.fingerprint === fingerprint);
  if (!row) return { genuine: false, fingerprint };
  const surface = String(row.surface ?? '');
  return { genuine: true, fingerprint, documentId: String(row.document_id ?? ''), surface, issuedAt: String(row.issued_at ?? ''), signed: Number(row.signed) === 1, userWritten: (USER_WRITTEN_SURFACES as readonly string[]).includes(surface) };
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
