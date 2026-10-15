'use client';
import { useEffect, useRef, useState } from 'react';
import { pdfDocument, printPdf } from '@/lib/tracegrid/print-pdf';

/*
 * Viewer for a server-rendered TraceGrid Report Standard document. The markup arrives finished from
 * /api/reports/document and is shown in a closed shadow root, so page scripts and extensions cannot reach the
 * document tree through the host element, and app styles never mix with it. Copying a selection yields plain text.
 * Reports export in one format only: PDF, printed from the same markup. No HTML, Word or text file is handed out.
 */

type ReportSource = { runId: string } | { workspace: true };
type RenderedDocument = { html: string; filename: string; documentId: string; title: string };

const roots = new WeakMap<Element, ShadowRoot>();

function documentRoot(element: Element) {
  const existing = roots.get(element);
  if (existing) return existing;
  const shadow = element.attachShadow({ mode: 'closed' });
  const plainText = (event: Event) => {
    const clipboard = (event as ClipboardEvent).clipboardData;
    const selection = (shadow as ShadowRoot & { getSelection?: () => Selection | null }).getSelection?.() ?? document.getSelection();
    event.preventDefault();
    clipboard?.setData('text/plain', selection?.toString() ?? '');
  };
  shadow.addEventListener('copy', plainText);
  shadow.addEventListener('cut', plainText);
  shadow.addEventListener('dragstart', event => event.preventDefault());
  shadow.addEventListener('click', event => {
    const link = (event.target as Element | null)?.closest?.('a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    shadow.getElementById(link.getAttribute('href')?.slice(1) ?? '')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  roots.set(element, shadow);
  return shadow;
}

export function ReportDocument({ source, revisionKey }: { source: ReportSource; revisionKey: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [report, setReport] = useState<RenderedDocument | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const query = 'runId' in source ? `runId=${encodeURIComponent(source.runId)}` : 'source=workspace';

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    fetch(`/api/reports/document?${query}`, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message ?? 'The report could not be prepared.');
        if (!controller.signal.aborted) setReport(data as RenderedDocument);
      })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'The report could not be prepared.'); });
    return () => controller.abort();
  }, [query, revisionKey]);

  useEffect(() => {
    if (host.current && report) documentRoot(host.current).innerHTML = report.html;
  }, [report]);

  function downloadPdf() {
    if (!report) return;
    printPdf(pdfDocument(report.html, report.filename), report.filename);
    setStatus('Choose “Save as PDF” as the destination to download the report.');
  }

  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center gap-3 font-sans">
      <button type="button" onClick={downloadPdf} disabled={!report} className="rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-1.5 text-xs text-violet-200 disabled:opacity-50">Download PDF</button>
      {report && <span className="text-xs text-slate-500">Document {report.documentId}</span>}
      {status && <span role="status" className="text-xs text-slate-500">{status}</span>}
    </div>
    {error ? <p role="alert" className="text-sm text-amber-200">{error}</p> : !report && <p role="status" className="text-sm text-slate-400">Preparing the report…</p>}
    <div ref={host} role="region" aria-label={report ? `${report.title} report` : 'Report'} className={report && !error ? 'min-w-0' : 'hidden'} />
  </div>;
}
