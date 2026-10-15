'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, FileText, Loader2, Plus, RotateCcw, Send, Trash2 } from 'lucide-react';
import { applyIirUpdates, emptyIirDraft, IIR_CAVEAT, IIR_CLASSIFICATION, IIR_FIELDS, IIR_TITLE, iirMarkdown, type IirDraft, type IirFieldKey, type IirUpdates } from '@/lib/tracegrid/analyst/intelligence-report/template';
import { composeReportPdf, saveReportPdf } from '@/lib/tracegrid/report-file';
import { EmailReport } from '@/components/tracegrid/EmailReport';

type Message = { role: 'user' | 'assistant'; content: string };
const INTRODUCTION = 'Tell me what you are reporting: the subject, the country, when it happened, and who or what the source is. You can paste source text. I fill only what you give me and leave the rest for you.';
const labels = Object.fromEntries(IIR_FIELDS.map(field => [field.key, field.label])) as Record<IirFieldKey, string>;

/** The conversation sent to the assistant: at most 40 turns, starting with the analyst. */
function conversation(messages: Message[]) {
  const recent = messages.slice(-40);
  while (recent.length && recent[0].role !== 'user') recent.shift();
  return recent;
}

export function IntelligenceReport() {
  const [draft, setDraft] = useState<IirDraft>(() => emptyIirDraft());
  const [owned, setOwned] = useState<Set<IirFieldKey>>(() => new Set());
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState<'form' | 'preview'>('form');
  const [copied, setCopied] = useState(false);
  const thread = useRef<HTMLDivElement>(null);
  const latest = useRef({ draft, owned });
  useEffect(() => { latest.current = { draft, owned }; }, [draft, owned]);
  const preview = useMemo(() => iirMarkdown(draft), [draft]);

  const edit = (key: IirFieldKey, value: string | string[]) => {
    setDraft(current => ({ ...current, [key]: value }));
    setOwned(current => new Set(current).add(key));
  };
  const release = (key: IirFieldKey) => setOwned(current => { const next = new Set(current); next.delete(key); return next; });

  async function send(event?: { preventDefault: () => void }) {
    event?.preventDefault();
    const content = input.trim();
    if (busy || !content) return;
    const next = [...messages, { role: 'user' as const, content }];
    setMessages(next); setInput(''); setBusy(true); setError('');
    try {
      const response = await fetch('/api/analyst/intelligence-report', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: conversation(next), draft }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error?.message ?? 'The report assistant could not answer. Your draft is kept.');
      // Apply to the draft as it is now, so edits made while waiting are kept.
      const { draft: updated, applied } = applyIirUpdates(latest.current.draft, (data.updates ?? {}) as IirUpdates, latest.current.owned);
      setDraft(updated);
      const filled = applied.length ? `\n\nFilled: ${applied.map(key => labels[key]).join(', ')}.` : '';
      const questions = Array.isArray(data.questions) && data.questions.length ? `\n\n${data.questions.map((question: string) => `• ${question}`).join('\n')}` : '';
      setMessages([...next, { role: 'assistant', content: `${data.reply}${filled}${questions}` }]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The report assistant could not answer. Your draft is kept.');
    } finally {
      setBusy(false);
      requestAnimationFrame(() => thread.current?.scrollTo({ top: thread.current.scrollHeight }));
    }
  }

  function reset() {
    setDraft(emptyIirDraft()); setOwned(new Set()); setMessages([]); setInput(''); setError(''); setView('form');
  }
  async function copy() {
    await navigator.clipboard.writeText(preview);
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  }
  // Generated reports leave TraceGrid as protected PDFs only: the server lays out the message exactly as previewed,
  // locks it against editing, certifies and fingerprints it; the browser saves that file, or TraceGrid emails it.
  const issue = () => composeReportPdf({ kind: 'intelligence-information-report', title: IIR_TITLE, text: preview, filename: `IIR-${(draft.reportNumber || draft.subject || 'draft').replace(/[^\w-]+/g, '-').slice(0, 60)}` });
  async function download() {
    try { saveReportPdf(await issue()); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'The PDF could not be prepared. Your draft is kept.'); }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300/80">Analyst Workspace</p>
          <h1 className="mt-2 text-2xl font-bold text-white">Intelligence Information Report</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-400">Create a TraceGrid Intelligence Information Report by describing what you are reporting. Unclassified, open-source information only; the report is marked as unevaluated information.</p>
        </div>
        <button type="button" onClick={reset} className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:text-white"><RotateCcw className="h-4 w-4" />New report</button>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-label="Report assistant" className="flex min-h-[560px] flex-col overflow-hidden rounded-2xl border border-violet-500/20 bg-slate-950/40">
          <div ref={thread} className="flex-1 space-y-3 overflow-y-auto p-5">
            <p className="rounded-xl border border-violet-400/20 bg-violet-500/5 p-3 text-sm leading-6 text-slate-300">{INTRODUCTION}</p>
            {messages.map((message, index) => (
              <p key={index} className={`whitespace-pre-wrap rounded-xl p-3 text-sm leading-6 ${message.role === 'user' ? 'ml-8 border border-slate-700/60 bg-white/[0.04] text-slate-100' : 'mr-8 border border-violet-400/20 bg-violet-500/5 text-slate-300'}`}>{message.content}</p>
            ))}
            {busy && <p role="status" className="flex items-center gap-2 text-xs text-violet-300"><Loader2 className="h-4 w-4 animate-spin" />Drafting from what you supplied…</p>}
          </div>
          {error && <p role="alert" className="border-t border-amber-500/20 bg-amber-500/5 px-5 py-3 text-xs text-amber-200">{error}</p>}
          <form onSubmit={send} className="border-t border-slate-700/50 p-4">
            <label className="sr-only" htmlFor="iir-message">Message the report assistant</label>
            <textarea id="iir-message" value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) send(event); }} maxLength={12000} rows={4} placeholder="Describe the report or paste source text…" className="w-full resize-y rounded-xl border border-slate-700/60 bg-white/[0.03] p-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50" />
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="text-[10px] text-slate-500">{input.length.toLocaleString()} / 12,000 · Ctrl/⌘ + Enter</span>
              <button type="submit" disabled={busy || !input.trim()} className="flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40"><Send className="h-4 w-4" />Send</button>
            </div>
          </form>
        </section>

        <section aria-label="Report draft" className="overflow-hidden rounded-2xl border border-slate-700/50 bg-slate-950/40">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/50 px-5 py-3">
            <div className="flex gap-1 rounded-lg border border-slate-700/60 p-1">
              {(['form', 'preview'] as const).map(item => <button key={item} type="button" aria-pressed={view === item} onClick={() => setView(item)} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${view === item ? 'bg-violet-500/20 text-violet-100' : 'text-slate-400 hover:text-white'}`}>{item === 'form' ? 'Fields' : 'Report preview'}</button>)}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={copy} className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:text-white">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? 'Copied' : 'Copy'}</button>
              <button type="button" onClick={() => { void download(); }} className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:text-white"><Download className="h-3.5 w-3.5" />Download PDF</button>
              <EmailReport prepare={issue} align="right" buttonClassName="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:text-white disabled:opacity-50" />
            </div>
          </div>

          {view === 'preview' ? (
            <div className="p-5">
              <pre aria-label="Report preview" className="max-h-[640px] overflow-auto whitespace-pre-wrap rounded-xl border border-slate-700/50 bg-black/30 p-5 font-mono text-xs leading-6 text-slate-200">{preview}</pre>
            </div>
          ) : (
            <div className="space-y-4 p-5">
              <div className="rounded-xl border border-slate-700/50 bg-black/20 p-3 text-center font-mono text-[11px] tracking-[0.2em] text-slate-300">
                <p>{IIR_CLASSIFICATION}</p><p className="mt-1 text-slate-100">{IIR_TITLE}</p><p className="mt-1 text-amber-200/80">{IIR_CAVEAT}</p>
              </div>
              {IIR_FIELDS.map(field => {
                const value = draft[field.key as keyof IirDraft];
                const mine = owned.has(field.key);
                const tag = mine ? <span className="ml-2 font-normal text-violet-300/80">· edited by you <button type="button" onClick={() => release(field.key)} className="underline underline-offset-2">let the assistant fill it</button></span> : null;
                if (field.kind === 'paragraphs') {
                  const paragraphs = value as string[];
                  return (
                    <fieldset key={field.key} className="space-y-2">
                      <legend className="text-xs font-semibold text-slate-300">{field.label}{tag}</legend>
                      <p className="text-[11px] text-slate-500">{field.guidance}</p>
                      {paragraphs.map((paragraph, index) => (
                        <div key={index} className="flex items-start gap-2">
                          <span className="mt-2 w-5 shrink-0 text-right font-mono text-xs text-slate-500">{index + 1}.</span>
                          <textarea aria-label={`Text paragraph ${index + 1}`} value={paragraph} onChange={event => edit('text', paragraphs.map((item, position) => position === index ? event.target.value : item))} maxLength={4000} rows={3} className="w-full resize-y rounded-lg border border-slate-700/60 bg-white/[0.03] p-2.5 text-sm text-white outline-none focus:border-violet-400/50" />
                          <button type="button" aria-label={`Remove paragraph ${index + 1}`} onClick={() => edit('text', paragraphs.filter((_, position) => position !== index))} className="mt-2 text-slate-500 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>
                        </div>
                      ))}
                      <button type="button" disabled={paragraphs.length >= 30} onClick={() => edit('text', [...paragraphs, ''])} className="flex items-center gap-1.5 text-xs text-violet-300 disabled:opacity-40"><Plus className="h-3.5 w-3.5" />Add paragraph</button>
                    </fieldset>
                  );
                }
                return (
                  <label key={field.key} className="block text-xs font-semibold text-slate-300">{field.label}{tag}
                    <span className="mt-0.5 block text-[11px] font-normal text-slate-500">{field.guidance}</span>
                    {field.kind === 'grade' ? (
                      <select value={value as string} onChange={event => edit(field.key, event.target.value)} className="mt-2 w-40 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200"><option value="">Not stated</option>{field.options!.map(option => <option key={option} value={option}>{option}</option>)}</select>
                    ) : field.kind === 'line' ? (
                      <input value={value as string} onChange={event => edit(field.key, event.target.value)} maxLength={300} className="mt-2 w-full rounded-lg border border-slate-700/60 bg-white/[0.03] px-3 py-2 text-sm text-white outline-none focus:border-violet-400/50" />
                    ) : (
                      <textarea value={value as string} onChange={event => edit(field.key, event.target.value)} maxLength={6000} rows={3} className="mt-2 w-full resize-y rounded-lg border border-slate-700/60 bg-white/[0.03] p-2.5 text-sm text-white outline-none focus:border-violet-400/50" />
                    )}
                  </label>
                );
              })}
            </div>
          )}
          <p className="flex items-center gap-2 border-t border-slate-700/50 px-5 py-3 text-[11px] text-slate-500"><FileText className="h-3.5 w-3.5" />The assistant drafts only from what you supply. Review every field before you distribute the report.</p>
        </section>
      </div>
    </div>
  );
}
