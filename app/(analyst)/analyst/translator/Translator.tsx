'use client';

import { useState, type FormEvent } from 'react';
import { Globe, Info, Loader2 } from 'lucide-react';
import { TRANSLATOR_RULES, type TranslateResult } from '@/lib/tracegrid/analyst/translator/contract';

const LANGUAGES = [['en', 'English'], ['ar', 'Arabic'], ['zh-CN', 'Chinese (Simplified)'], ['zh-TW', 'Chinese (Traditional)'], ['fr', 'French'], ['de', 'German'], ['es', 'Spanish'], ['pt', 'Portuguese'], ['ru', 'Russian'], ['uk', 'Ukrainian'], ['fa', 'Persian'], ['ps', 'Pashto'], ['ur', 'Urdu'], ['hi', 'Hindi'], ['tr', 'Turkish'], ['he', 'Hebrew'], ['ko', 'Korean'], ['ja', 'Japanese'], ['vi', 'Vietnamese'], ['id', 'Indonesian'], ['sw', 'Swahili'], ['so', 'Somali'], ['am', 'Amharic'], ['ha', 'Hausa']] as const;

export function Translator() {
  const [text, setText] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState('auto');
  const [targetLanguage, setTargetLanguage] = useState('en');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<TranslateResult | null>(null);

  async function translate(event: FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true); setNotice(''); setResult(null);
    try {
      const response = await fetch('/api/analyst/translator', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text.trim(), sourceLanguage, targetLanguage }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error?.message ?? 'The translation could not be completed.');
      setResult(data as TranslateResult);
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : 'The translation could not be completed.');
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300/80">Analyst Workspace · Template</p>
        <h1 className="mt-2 text-2xl font-bold text-white">Translator</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">Translate source text while keeping the original beside the translation.</p>
      </header>
      <p className="flex items-start gap-3 rounded-xl border border-violet-400/20 bg-violet-500/5 p-4 text-xs leading-5 text-slate-300"><Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />This workspace is a template. The page and its request contract are ready; the translation service is not connected yet, so requests return a notice instead of a translation.</p>

      <form onSubmit={translate} aria-label="Translation input" className="space-y-4 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-300">From
            <select value={sourceLanguage} onChange={event => setSourceLanguage(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200"><option value="auto">Detect automatically</option>{LANGUAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </label>
          <label className="text-xs font-semibold text-slate-300">To
            <select value={targetLanguage} onChange={event => setTargetLanguage(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200">{LANGUAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </label>
        </div>
        <label className="block text-xs font-semibold text-slate-300">Source text
          <textarea value={text} onChange={event => setText(event.target.value)} maxLength={20000} rows={8} placeholder="Paste the text to translate…" className="mt-2 w-full resize-y rounded-xl border border-slate-700/60 bg-white/[0.03] p-4 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50" />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">{text.length.toLocaleString()} / 20,000</p>
          <button type="submit" disabled={busy || !text.trim()} className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}Translate</button>
        </div>
      </form>

      {notice && <p role="status" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-200">{notice}</p>}
      {result && (
        <section aria-label="Translation" className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Original · {result.detectedSourceLanguage ?? result.sourceLanguage}</h2>
            <p className="whitespace-pre-wrap text-sm leading-6 text-slate-200">{result.original}</p>
          </div>
          <div className="rounded-2xl border border-violet-400/20 bg-violet-500/5 p-5">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-violet-200">Translation · {result.targetLanguage}</h2>
            <p className="whitespace-pre-wrap text-sm leading-6 text-slate-100">{result.translatedText}</p>
          </div>
        </section>
      )}

      <ul className="space-y-1 text-xs leading-5 text-slate-500">{TRANSLATOR_RULES.map(rule => <li key={rule}>• {rule}</li>)}</ul>
    </div>
  );
}
