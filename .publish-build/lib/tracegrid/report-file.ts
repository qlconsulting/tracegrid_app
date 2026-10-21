/*
 * The single export path for TraceGrid documents (TraceGrid Report Standard, hard-locked; owner approval 2026-10-14).
 * The server issues every document as a protected PDF: printed, locked against editing, certified when the TraceGrid
 * signing certificate is configured, and fingerprinted for verification. The browser previews and saves exactly that
 * file. No document markup, and no HTML, Word or text export, exists in the browser. Browser-only helpers.
 */

export type ReportPdf = { blob: Blob; filename: string; documentId: string; title: string; signed: boolean };
/** A PDF an analyst tool's run issued on the server and returned with its result. */
export type IssuedPdf = { base64: string; filename: string; documentId: string; title: string; signed: boolean };

async function failureMessage(response: Response) {
  try { const data = await response.json() as { error?: { message?: string } }; return data.error?.message; } catch { return undefined; }
}

/** One issued PDF from a TraceGrid route; anything other than a PDF is an error. */
export async function requestReportPdf(input: string, init: RequestInit = {}): Promise<ReportPdf> {
  const response = await fetch(input, { cache: 'no-store', ...init });
  if (!response.ok || !(response.headers.get('Content-Type') ?? '').startsWith('application/pdf')) throw new Error(await failureMessage(response) ?? 'The document could not be prepared.');
  const disposition = response.headers.get('Content-Disposition') ?? '';
  let filename = /filename="([^"]+)"/i.exec(disposition)?.[1] ?? 'tracegrid-document.pdf';
  try { const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1]; if (encoded) filename = decodeURIComponent(encoded); } catch { /* keep the plain name */ }
  let title = '';
  try { title = decodeURIComponent(response.headers.get('X-TraceGrid-Title') ?? ''); } catch { /* untitled */ }
  return { blob: await response.blob(), filename, documentId: response.headers.get('X-TraceGrid-Document') ?? '', title, signed: response.headers.get('X-TraceGrid-Signed') === '1' };
}

/** Composes a document from content the browser holds (IIR, Grid media review, Writing Studio); the layout is built on the server. */
export function composeReportPdf(body: unknown): Promise<ReportPdf> {
  return requestReportPdf('/api/reports/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

export function reportPdfFrom(issued: IssuedPdf): ReportPdf {
  const binary = atob(issued.base64), bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return { blob: new Blob([bytes], { type: 'application/pdf' }), filename: issued.filename, documentId: issued.documentId, title: issued.title, signed: issued.signed };
}

/** An address for showing the PDF in the page; revoke it when the preview goes away. */
export function previewUrl(report: ReportPdf) {
  const url = URL.createObjectURL(report.blob);
  return { url, revoke: () => URL.revokeObjectURL(url) };
}

/** Saves the issued PDF exactly as the server issued it. */
export function saveReportPdf(report: ReportPdf) {
  const { url, revoke } = previewUrl(report);
  const link = document.createElement('a');
  link.href = url;
  link.download = report.filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(revoke, 60_000);
}
