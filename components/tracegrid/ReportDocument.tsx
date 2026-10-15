'use client';
import { useEffect, useState } from 'react';
import { previewUrl, reportPdfFrom, requestReportPdf, saveReportPdf, type IssuedPdf, type ReportPdf } from '@/lib/tracegrid/report-file';
import { EmailReport } from './EmailReport';

/*
 * Viewer for a TraceGrid Report Standard document. The server renders the report with the locked renderer and issues it
 * as a protected PDF: printed by Cloudflare Browser Run, locked against editing (printing and copying text allowed),
 * certified when the TraceGrid signing certificate is configured, and fingerprinted so anyone can verify it. The browser
 * receives that PDF only, never the report's markup: the preview is the PDF itself and Download PDF saves the same file.
 * Mission reports and the workspace briefing come from /api/reports/document; an analyst tool's run (Information Domain
 * Analysis) hands over the PDF it issued with its result. Email a copy sends that same PDF (owner request, 2026-10-15).
 */

type ReportSource = { runId: string } | { workspace: true } | { pdf: IssuedPdf };

export function ReportDocument({ source, revisionKey }: { source: ReportSource; revisionKey: string }) {
  const [report, setReport] = useState<ReportPdf | null>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const issued = 'pdf' in source ? source.pdf : null;
  const query = 'runId' in source ? `runId=${encodeURIComponent(source.runId)}` : 'workspace' in source ? 'source=workspace' : '';

  useEffect(() => {
    setError('');
    setReport(null);
    if (issued) { setReport(reportPdfFrom(issued)); return; }
    const controller = new AbortController();
    requestReportPdf(`/api/reports/document?${query}`, { signal: controller.signal })
      .then(next => { if (!controller.signal.aborted) setReport(next); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'The report could not be prepared.'); });
    return () => controller.abort();
  }, [query, revisionKey, issued]);

  useEffect(() => {
    if (!report) { setUrl(''); return; }
    const preview = previewUrl(report);
    setUrl(preview.url);
    return preview.revoke;
  }, [report]);

  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center gap-3 font-sans">
      <button type="button" onClick={() => { if (report) saveReportPdf(report); }} disabled={!report} className="rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-1.5 text-xs text-violet-200 disabled:opacity-50">Download PDF</button>
      <EmailReport report={report} disabled={!report} />
      {report && <span className="text-xs text-slate-500">Document {report.documentId}{report.signed ? ' · Certified by TraceGrid' : ''} · Protected PDF · <a href="/verify" target="_blank" rel="noopener noreferrer" className="underline">Verify a TraceGrid document</a></span>}
    </div>
    {error ? <p role="alert" className="text-sm text-amber-200">{error}</p> : !report && <p role="status" className="text-sm text-slate-400">Preparing the report…</p>}
    {url && <iframe src={url} title={`${report?.title || 'TraceGrid'} report`} className="h-[85vh] min-h-[480px] w-full rounded-lg border border-slate-700 bg-white" />}
  </div>;
}
