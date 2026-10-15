import 'server-only';
import { createHash } from 'node:crypto';
import { requireAuth } from './auth';
import { studioJournal } from './journal';
import { NCB_JOURNAL_UNAVAILABLE } from '@/lib/tracegrid/runtime/nocodebackend-journal';
import { verifyReportPdf } from '@/lib/tracegrid/report-pdf';
import type { GovernedReportInput } from '@/vendor/writing-studio/lib/writing-report';

/*
 * Assets keep two things (TraceGrid Report Standard: documents leave TraceGrid only as protected PDFs): a document's
 * content, so it can be opened and edited again, and the PDFs TraceGrid issued, exactly as issued. No rendering of a
 * document (HTML, PowerPoint or anything else) is stored, so none can be edited and passed off as a TraceGrid document.
 */

export type DocumentAssetResult = { success: true; status: 'saved' | 'existing' | 'deleted' | 'empty'; id?: string } | { success: false; message: string };
export type DocumentAsset = { filename: string; title: string; source: string; mimeType: string; bytes: number; base64: string };
export type SavedReport = { report: GovernedReportInput; assetKey: string };
const pending = new Map<string, Promise<DocumentAssetResult>>();
function failure(error: unknown): DocumentAssetResult {
  return { success: false, message: error instanceof Error && error.message === NCB_JOURNAL_UNAVAILABLE ? error.message : 'The document is available, but it could not be saved to Assets. Save or export it again to retry.' };
}
/** One save per key at a time: a repeated save of the same content returns the save already running. */
async function once(key: string, save: () => Promise<DocumentAssetResult>) {
  if (pending.has(key)) return pending.get(key)!;
  const operation = save(); pending.set(key, operation);
  try { return await operation; } finally { pending.delete(key); }
}

/**
 * Keeps a PDF TraceGrid issued, exactly as issued: its fingerprint must be on record (verifyReportPdf), so a file that
 * TraceGrid did not issue, or one changed since, is never kept as a TraceGrid document.
 */
export async function archiveDocumentFile(input: { file: File; title: string; source: string }): Promise<DocumentAssetResult> {
  try {
    const user = await requireAuth();
    if (!(input.file instanceof File) || !input.file.size || input.file.size > 20 * 1024 * 1024 || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 300 || typeof input.source !== 'string' || input.source.length > 2000) throw new Error('Invalid document');
    const mimeType = input.file.type.split(';')[0].trim().toLowerCase();
    if (mimeType !== 'application/pdf') throw new Error('Invalid document format.');
    const bytes = new Uint8Array(await input.file.arrayBuffer());
    if (!(await verifyReportPdf(bytes)).genuine) throw new Error('Not a document TraceGrid issued.');
    const key = createHash('sha256').update(`${user.id}\0${mimeType}\0`).update(bytes).digest('hex');
    return await once(key, async () => {
      const journal = await studioJournal();
      if (await journal.read('tombstones', key)) return { success: true, status: 'deleted', id: key };
      if (await journal.read('assets', key)) return { success: true, status: 'existing', id: key };
      await journal.write<DocumentAsset>('assets', key, { filename: input.file.name, title: input.title.trim(), source: input.source.trim(), mimeType, bytes: bytes.length, base64: Buffer.from(bytes).toString('base64') }, 0);
      return { success: true, status: 'saved', id: key };
    });
  } catch (error) { return failure(error); }
}

/** Keeps a document's content in the saved documents list. Its PDF is kept when it is exported (archiveDocumentFile). */
export async function archiveReportDocument(report: GovernedReportInput): Promise<DocumentAssetResult> {
  if (!report.content?.trim()) return { success: true, status: 'empty' };
  try {
    if (report.content.length > 60000 || !report.title?.trim() || report.title.length > 300) throw new Error('Invalid report');
    const user = await requireAuth();
    const key = createHash('sha256').update(`${user.id}\0report\0${JSON.stringify(report)}`).digest('hex');
    return await once(key, async () => {
      const journal = await studioJournal();
      if (await journal.read('tombstones', key)) return { success: true, status: 'deleted', id: key };
      if (await journal.read('reports', key)) return { success: true, status: 'existing', id: key };
      await journal.write<SavedReport>('reports', key, { report, assetKey: key }, 0);
      return { success: true, status: 'saved', id: key };
    });
  } catch (error) { return failure(error); }
}

/** Saved documents, newest first; one saved before and after a change to how saves are keyed is listed once. */
export async function savedReports(limit = 12) {
  const journal = await studioJournal();
  const reports = await journal.list<SavedReport>('reports', limit);
  const visible: typeof reports = [], seen = new Set<string>();
  for (const entry of reports) {
    const content = JSON.stringify(entry.value.report);
    if (seen.has(content) || await journal.read('tombstones', entry.value.assetKey)) continue;
    seen.add(content); visible.push(entry);
  }
  return visible;
}
