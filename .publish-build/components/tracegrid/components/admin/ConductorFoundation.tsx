'use client';

import { useEffect, useState } from 'react';
import { LockKeyhole, FileText, Download } from 'lucide-react';

type Document = { id: string; title: string; sourceFile: string; classification: string; sha256: string; bytes: number; text: string };
type Release = { version: string; importedAt: string; administrator: { email: string }; reason: string; active: boolean };
type Foundation = Release & { sha256: string; documents: Document[]; history: Release[] };

export default function ConductorFoundation() {
  const [foundation, setFoundation] = useState<Foundation | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/conductor-foundation', { cache: 'no-store', signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw Error(data.error?.message ?? 'The Conductor foundation is unavailable.');
      setFoundation(data);
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, []);
  const document = foundation?.documents.find(item => item.id === selected);
  function download(item: Document) {
    const url = URL.createObjectURL(new Blob([item.text], { type: 'text/markdown;charset=utf-8' }));
    const anchor = window.document.createElement('a');
    anchor.href = url; anchor.download = `${item.id}-v${foundation!.version}.md`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section aria-labelledby="conductor-foundation-title" className="min-w-0 space-y-4 rounded-xl border border-cyan-500/20 bg-slate-900/60 p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="conductor-foundation-title" className="flex items-center gap-2 text-lg font-semibold text-white"><LockKeyhole className="h-5 w-5 text-cyan-300" />Mission Conductor foundation</h2><p className="mt-2 max-w-3xl text-sm text-slate-400">Four stable governing documents, applied automatically to Conductor execution. Sub-agent configurations remain mission-specific.</p></div>
      <span className="rounded border border-cyan-500/30 px-2 py-1 text-xs text-cyan-300">Locked · Administrator controlled</span>
    </div>
    {error && <p role="alert" className="rounded border border-red-500/30 p-3 text-sm text-red-300">{error}</p>}
    {!foundation && !error && <p role="status" className="text-sm text-slate-400">Checking foundation integrity…</p>}
    {foundation && <>
      <p className="text-xs text-slate-400">Version {foundation.version} · Integrity verified · Imported {new Date(foundation.importedAt).toLocaleString()} · {foundation.administrator.email}</p>
      <div className="grid gap-3 md:grid-cols-2">{foundation.documents.map(item => <button key={item.id} onClick={() => setSelected(selected === item.id ? '' : item.id)} aria-expanded={selected === item.id} className={`min-w-0 rounded-lg border p-4 text-left ${selected === item.id ? 'border-cyan-500/50 bg-cyan-500/10' : 'border-slate-700 hover:bg-slate-800/60'}`}>
        <span className="flex items-start gap-2 text-sm font-medium text-slate-200"><FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />{item.title}</span>
        <span className="mt-2 block text-xs text-slate-400">{item.classification === 'governing' ? 'Active governing integration' : 'Implementation reference · not loaded as agent instructions'}</span>
        <span className="mt-1 block text-xs text-slate-500">Original text preserved · {(item.bytes / 1024).toFixed(1)} KB</span>
      </button>)}</div>
      {document && <div className="min-w-0 space-y-3 rounded-lg border border-slate-700 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold text-white">{document.title}</h3><button onClick={() => download(document)} className="flex items-center gap-2 rounded border border-slate-600 px-3 py-2 text-xs text-slate-200"><Download className="h-4 w-4" />Download original</button></div>
        <p className="break-all font-mono text-xs text-slate-500">SHA-256: {document.sha256}</p>
        <pre tabIndex={0} aria-label={`${document.title} original text`} className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-300">{document.text}</pre>
      </div>}
      <p className="text-xs leading-relaxed text-slate-400">Changes require an authorized application release with a new version, administrator, timestamp and reason. Mission inputs, tools and agent outputs cannot edit this package. The implementation reference records requirements; its presence does not mean every requirement is implemented.</p>
      <details className="text-xs text-slate-400"><summary className="cursor-pointer text-slate-300">Version history and audit record</summary><div className="mt-3 space-y-3">{foundation.history.map(release => <div key={release.version} className="rounded border border-slate-800 p-3"><p className="text-slate-200">Version {release.version}{release.active ? ' · Active' : ''}</p><p className="mt-1">{new Date(release.importedAt).toLocaleString()} · {release.administrator.email}</p><p className="mt-2">{release.reason}</p></div>)}</div></details>
    </>}
  </section>;
}
