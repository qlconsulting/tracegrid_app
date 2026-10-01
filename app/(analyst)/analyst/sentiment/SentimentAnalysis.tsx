'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Activity, Loader2 } from 'lucide-react';
import { GridiconBadge } from '@/components/tracegrid/GridiconBadge';
import type { Polarity, SentimentSentence } from '@/lib/tracegrid/analyst/sentiment/contract';
import type { GridiconHandoffBlock } from '@/lib/tracegrid/vader/gridicon-handoff';

type SentimentResult = { language: string; overall: Polarity; sentences: SentimentSentence[]; truncated: boolean; gridicon: GridiconHandoffBlock | null; notice: string };

// VADER's published thresholds for the compound score.
const tone = (compound: number) => compound >= 0.05 ? 'Positive' : compound <= -0.05 ? 'Negative' : 'Neutral';
const toneClass = (compound: number) => compound >= 0.05 ? 'border-emerald-400/30 text-emerald-200' : compound <= -0.05 ? 'border-rose-400/30 text-rose-200' : 'border-slate-500/40 text-slate-300';
const signed = (value: number) => (value > 0 ? '+' : '') + value.toFixed(3);
function languageName(code: string) {
  try { const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(code); return name && name !== code ? `${name} (${code})` : code; }
  catch { return code; }
}

export function SentimentAnalysis() {
  const [text, setText] = useState('');
  const [language, setLanguage] = useState('eng');
  const [languages, setLanguages] = useState<string[]>(['eng']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SentimentResult | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/analyst/sentiment', { cache: 'no-store' }).then(response => response.ok ? response.json() : null).then(data => { if (alive && Array.isArray(data?.languages)) setLanguages(data.languages); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  async function analyze(event: FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/analyst/sentiment', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text.trim(), language }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error?.message ?? 'Sentiment Analysis could not complete this request.');
      setResult(data as SentimentResult);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Sentiment Analysis could not complete this request.');
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300/80">Analyst Workspace</p>
        <h1 className="mt-2 text-2xl font-bold text-white">Sentiment Analysis</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">Measure the tone of a text sentence by sentence with VADER, plus the GRIDICON cross-language measurement for the languages it covers.</p>
      </header>

      <form onSubmit={analyze} aria-label="Sentiment input" className="space-y-4 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5 sm:p-6">
        <label className="block text-xs font-semibold text-slate-300">Text to measure
          <textarea value={text} onChange={event => setText(event.target.value)} maxLength={20000} rows={8} placeholder="Paste a statement, article passage, post or transcript…" className="mt-2 w-full resize-y rounded-xl border border-slate-700/60 bg-white/[0.03] p-4 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50" />
        </label>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <label className="text-xs font-semibold text-slate-300">Language of the text
            <select value={language} onChange={event => setLanguage(event.target.value)} className="mt-2 block w-64 max-w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200">{languages.map(code => <option key={code} value={code}>{languageName(code)}</option>)}</select>
          </label>
          <div className="flex items-center gap-4">
            <p className="text-xs text-slate-500">{text.length.toLocaleString()} / 20,000</p>
            <button type="submit" disabled={busy || !text.trim()} className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}{busy ? 'Measuring…' : 'Measure sentiment'}</button>
          </div>
        </div>
      </form>

      {error && <p role="alert" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-200">{error}</p>}

      {result && (
        <section aria-label="Sentiment results" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-4 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-white">Overall (VADER)</h2>
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(result.overall.compound)}`}>{tone(result.overall.compound)} · {signed(result.overall.compound)}</span>
              </div>
              {(['pos', 'neu', 'neg'] as const).map(key => (
                <div key={key} className="space-y-1">
                  <div className="flex justify-between text-xs text-slate-400"><span>{key === 'pos' ? 'Positive' : key === 'neu' ? 'Neutral' : 'Negative'}</span><span className="font-mono">{result.overall[key].toFixed(3)}</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className={`h-full rounded-full ${key === 'pos' ? 'bg-emerald-400/70' : key === 'neu' ? 'bg-slate-400/60' : 'bg-rose-400/70'}`} style={{ width: `${Math.round(result.overall[key] * 100)}%` }} /></div>
                </div>
              ))}
            </div>
            <div className="space-y-3 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5">
              <h2 className="text-sm font-semibold text-white">GRIDICON</h2>
              {result.gridicon ? <GridiconBadge gridicon={result.gridicon} /> : <p className="text-xs leading-5 text-slate-400">GRIDICON returned no measurement for this text in {languageName(result.language)}. VADER scores are shown alone.</p>}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5">
            <h2 className="mb-3 text-sm font-semibold text-white">By sentence</h2>
            <ol className="space-y-2">
              {result.sentences.map((sentence, index) => (
                <li key={index} className="flex flex-wrap items-start gap-3 border-b border-slate-800/80 pb-2 last:border-0">
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[11px] ${toneClass(sentence.polarity.compound)}`}>{signed(sentence.polarity.compound)}</span>
                  <p className="min-w-0 flex-1 text-sm leading-6 text-slate-300">{sentence.text}</p>
                </li>
              ))}
            </ol>
            {result.truncated && <p className="mt-3 text-xs text-slate-500">Only the first 200 sentences are listed. The overall score covers the full text.</p>}
          </div>
          <p className="text-xs leading-5 text-slate-500">{result.notice}</p>
        </section>
      )}
    </div>
  );
}
