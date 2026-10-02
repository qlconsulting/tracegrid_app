import 'server-only';
import { createHash } from 'node:crypto';
import { requireAuth } from './auth';
import { studioJournal } from './journal';
import { NCB_JOURNAL_UNAVAILABLE } from '@/lib/tracegrid/runtime/nocodebackend-journal';
import { governedReportDocumentHtml as writingHtml, governedReportFilename, type GovernedReportInput } from '@/vendor/writing-studio/lib/writing-report';
import { governedReportDocumentHtml as researchHtml } from '@/vendor/writing-studio/lib/governed-report';

export type DocumentAssetResult = { success: true; status: 'saved' | 'existing' | 'deleted' | 'empty'; id?: string } | { success: false; message: string };
export type DocumentAsset = { filename: string; title: string; source: string; mimeType: string; bytes: number; base64: string };
export type SavedReport = { report: GovernedReportInput; assetKey: string };
const pending = new Map<string, Promise<DocumentAssetResult>>();
function failure(error: unknown): DocumentAssetResult {
  return { success: false, message: error instanceof Error && error.message === NCB_JOURNAL_UNAVAILABLE ? error.message : 'The document is available, but it could not be saved to Assets. Save or export it again to retry.' };
}
export async function archiveDocumentFile(input: { file: File; title: string; source: string }): Promise<DocumentAssetResult> {
  try {
    const user = await requireAuth();
    if (!(input.file instanceof File) || !input.file.size || input.file.size > 20 * 1024 * 1024 || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 300 || typeof input.source !== 'string' || input.source.length > 2000) throw new Error('Invalid document');
    const bytes = Buffer.from(await input.file.arrayBuffer());
    const mimeType = input.file.type.split(';')[0].trim().toLowerCase();
    if (!['text/html','application/pdf','application/vnd.openxmlformats-officedocument.presentationml.presentation'].includes(mimeType)) throw new Error('Invalid document format.');
    if (mimeType === 'application/pdf' && bytes.subarray(0,5).toString() !== '%PDF-') throw new Error('Invalid PDF');
    if (mimeType.includes('presentationml') && bytes.subarray(0,2).toString() !== 'PK') throw new Error('Invalid presentation');
    const key = createHash('sha256').update(`${user.id}\0${mimeType}\0`).update(bytes).digest('hex');
    if (pending.has(key)) return await pending.get(key)!;
    const save = async (): Promise<DocumentAssetResult> => {
      const journal = await studioJournal();
      if (await journal.read('tombstones', key)) return { success: true, status: 'deleted', id: key };
      if (await journal.read('assets', key)) return { success: true, status: 'existing', id: key };
      await journal.write<DocumentAsset>('assets', key, { filename: input.file.name, title: input.title.trim(), source: input.source.trim(), mimeType, bytes: bytes.length, base64: bytes.toString('base64') }, 0);
      return { success: true, status: 'saved', id: key };
    };
    const operation = save(); pending.set(key, operation);
    try { return await operation; } finally { pending.delete(key); }
  } catch (error) { return failure(error); }
}
export async function archiveReportDocument(report: GovernedReportInput, variant: 'writing' | 'research' = 'writing'): Promise<DocumentAssetResult> {
  if (!report.content?.trim()) return { success: true, status: 'empty' };
  try {
    if (report.content.length > 60000 || !report.title?.trim() || report.title.length > 300) throw new Error('Invalid report');
    const html = variant === 'research' ? researchHtml(report) : writingHtml(report);
    const archived = await archiveDocumentFile({ file: new File([html], governedReportFilename(report.title), { type: 'text/html;charset=utf-8' }), title: report.title, source: 'Intelligence Information Report / TraceGrid Assistant document' });
    if (archived.success && archived.id && archived.status !== 'deleted') {
      const journal = await studioJournal();
      if (!await journal.read('reports', archived.id)) await journal.write<SavedReport>('reports', archived.id, { report, assetKey: archived.id }, 0);
    }
    return archived;
  } catch (error) { return failure(error); }
}
export async function savedReports(limit = 12) {
  const journal = await studioJournal();
  const reports = await journal.list<SavedReport>('reports', limit);
  const visible = [];
  for (const entry of reports) if (!await journal.read('tombstones', entry.value.assetKey)) visible.push(entry);
  return visible;
}
export async function readArchivedDocument(key: string) {
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Document unavailable.');
  const journal = await studioJournal();
  if (await journal.read('tombstones', key)) return null;
  return (await journal.read<DocumentAsset>('assets', key))?.value || null;
}
