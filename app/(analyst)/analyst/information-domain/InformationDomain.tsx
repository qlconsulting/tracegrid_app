'use client';

import { useState, type FormEvent } from 'react';
import { ExternalLink, Loader2, Radio } from 'lucide-react';
import { INFORMATION_DOMAIN_RULES, INFORMATION_FACETS, type InformationDomainResult } from '@/lib/tracegrid/analyst/information-domain/contract';

type Facet = typeof INFORMATION_FACETS[number];
const FACET_LABELS: Record<Facet, string> = { narratives: 'Narratives', actors: 'Actors', channels: 'Channels', audiences: 'Audiences', sentiment: 'Sentiment', 'information-integrity': 'Information integrity' };
const TIMEFRAMES = [[7, 'Past week'], [30, 'Past 30 days'], [90, 'Past 90 days'], [365, 'Past year']] as const;
const Sources = ({ urls }: { urls: string[] }) => urls.length ? <span className="ml-1 inline-flex flex-wrap gap-1">{urls.map((url, index) => <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-violet-300 hover:underline">[{index + 1}]<ExternalLink className="h-3 w-3" /></a>)}</span> : null;

export function InformationDomain() {
  const [subject, setSubject] = useState('');
  const [country, setCountry] = useState('');
  const [facets, setFacets] = useState<Facet[]>(['narratives', 'actors', 'channels', 'audiences']);
  const [timeframeDays, setTimeframeDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<InformationDomainResult | null>(null);
  const toggle = (facet: Facet) => setFacets(current => current.includes(facet) ? current.filter(item => item !== facet) : [...current, facet]);

  async function analyze(event: FormEvent) {
    event.preventDefault();
    if (busy || subject.trim().length < 2 || !facets.length) return;
    setBusy(true); setNotice(''); setResult(null);
    try {
      const response = await fetch('/api/analyst/information-domain', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject: subject.trim(), country: country.trim() || undefined, facets, timeframeDays }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error?.message ?? 'The analysis could not be completed.');
      setResult(data as InformationDomainResult);
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : 'The analysis could not be completed.');
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300/80">Analyst Workspace</p>
        <h1 className="mt-2 text-2xl font-bold text-white">Information Domain Analysis</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">Map narratives, actors, channels and audiences in the information environment around a subject.</p>
      </header>

      <form onSubmit={analyze} aria-label="Information domain request" className="space-y-4 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5 sm:p-6">
        <label className="block text-xs font-semibold text-slate-300">Subject
          <input value={subject} onChange={event => setSubject(event.target.value)} maxLength={300} placeholder="A country, organization, event or topic" className="mt-2 w-full rounded-xl border border-slate-700/60 bg-white/[0.03] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50" />
        </label>
        <label className="block text-xs font-semibold text-slate-300">Country of reference (optional)
          <input value={country} onChange={event => setCountry(event.target.value)} maxLength={100} placeholder="e.g. Ukraine — uses its latest Country PMESII table" className="mt-2 w-full rounded-xl border border-slate-700/60 bg-white/[0.03] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50" />
          <span className="mt-2 block font-normal leading-5 text-slate-400">If left blank, covered country names in the subject are matched automatically. Saved PMESII context is read again for each analysis.</span>
        </label>
        <fieldset>
          <legend className="text-xs font-semibold text-slate-300">Facets</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {INFORMATION_FACETS.map(facet => <button key={facet} type="button" aria-pressed={facets.includes(facet)} onClick={() => toggle(facet)} className={`rounded-lg border px-3 py-1.5 text-xs ${facets.includes(facet) ? 'border-violet-400/50 bg-violet-500/15 text-violet-100' : 'border-slate-700 text-slate-400 hover:text-white'}`}>{FACET_LABELS[facet]}</button>)}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <label className="text-xs font-semibold text-slate-300">Time window
            <select value={timeframeDays} onChange={event => setTimeframeDays(Number(event.target.value))} className="mt-2 block rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200">{TIMEFRAMES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </label>
          <button type="submit" disabled={busy || subject.trim().length < 2 || !facets.length} className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />}Analyze</button>
        </div>
      </form>

      {notice && <p role="status" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-200">{notice}</p>}
      {result && (
        <section aria-label="Information domain analysis" className="space-y-4 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5">
          <h2 className="text-sm font-semibold text-white">{result.subject}</h2>
          <p className="text-sm leading-6 text-slate-300">{result.summary}</p>
          {result.narratives.length > 0 && <div><h3 className="text-xs font-semibold uppercase tracking-wider text-violet-200">Narratives</h3><ul className="mt-2 space-y-2">{result.narratives.map(item => <li key={item.title} className="text-sm leading-6 text-slate-300"><span className="font-semibold text-slate-100">{item.title}.</span> {item.description}<Sources urls={item.sourceUrls} /></li>)}</ul></div>}
          {result.actors.length > 0 && <div><h3 className="text-xs font-semibold uppercase tracking-wider text-violet-200">Actors</h3><ul className="mt-2 space-y-1">{result.actors.map(item => <li key={item.name} className="text-sm text-slate-300"><span className="font-semibold text-slate-100">{item.name}</span> · {item.role}<Sources urls={item.sourceUrls} /></li>)}</ul></div>}
          {result.channels.length > 0 && <div><h3 className="text-xs font-semibold uppercase tracking-wider text-violet-200">Channels</h3><ul className="mt-2 space-y-1">{result.channels.map(item => <li key={`${item.platform}-${item.name}`} className="text-sm text-slate-300">{item.name} · {item.platform}{item.reach ? ` · ${item.reach}` : ''}<Sources urls={item.sourceUrls} /></li>)}</ul></div>}
          {result.audiences.length > 0 && <div><h3 className="text-xs font-semibold uppercase tracking-wider text-violet-200">Audiences</h3><ul className="mt-2 space-y-1">{result.audiences.map(item => <li key={item.name} className="text-sm text-slate-300"><span className="font-semibold text-slate-100">{item.name}</span> · {item.description}<Sources urls={item.sourceUrls} /></li>)}</ul></div>}
          {result.indicators.length > 0 && <div><h3 className="text-xs font-semibold uppercase tracking-wider text-violet-200">Indicators</h3><ul className="mt-2 space-y-1">{result.indicators.map(item => <li key={item.label} className="text-sm text-slate-300"><span className="font-semibold text-slate-100">{item.label}</span> · {item.detail}<Sources urls={item.sourceUrls} /></li>)}</ul></div>}
          <div className="rounded-xl border border-violet-400/20 bg-violet-500/5 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-200">Country PMESII running reference</h3>
            <p className="mt-2 text-xs leading-5 text-slate-300">{result.pmesii.notice}</p>
            <p className="mt-1 text-xs text-slate-500">Read {new Date(result.pmesii.readAt).toLocaleString()}</p>
            {result.pmesii.cells.length > 0 && <details className="mt-3"><summary className="cursor-pointer text-sm text-violet-200">Review country cells and source dates</summary><ul className="mt-3 max-h-96 space-y-3 overflow-auto">{result.pmesii.cells.map(cell => <li key={`${cell.country}-${cell.variable}-${cell.factor}`} className="rounded-lg border border-slate-700/50 p-3 text-xs leading-5 text-slate-300"><strong className="text-slate-100">{cell.country} · {cell.variable} / {cell.factor}</strong><span className="ml-2 text-amber-200">{cell.status}</span><p>{cell.assessment || 'No assessment recorded.'}</p><p className="text-slate-500">Guideline: {cell.guideline}</p><p className="text-slate-400">Source date: {cell.asOf || 'Not recorded'} · Reviewed: {cell.reviewed || 'Not recorded'}</p>{cell.sourceUrl && <a href={cell.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-violet-300 hover:underline">{cell.assessment ? 'Recorded source' : 'Starting reference (unassessed)'}</a>}</li>)}</ul></details>}
          </div>
          <div><h3 className="text-xs font-semibold uppercase tracking-wider text-violet-200">Collected public sources</h3><p className="mt-1 text-xs text-slate-500">Headlines only · collected {new Date(result.collectedAt).toLocaleString()}</p><ol className="mt-2 space-y-2">{result.sources.map(source => <li key={source.url} className="text-xs leading-5"><a href={source.url} target="_blank" rel="noopener noreferrer" className="text-violet-300 hover:underline">{source.title}</a><p className="text-slate-500">{source.publisher} · {new Date(source.publishedAt).toLocaleString()}</p></li>)}</ol></div>
          {result.limitations.length > 0 && <div><h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200">Limitations</h3><ul className="mt-2 space-y-1">{result.limitations.map(item => <li key={item} className="text-sm text-slate-400">• {item}</li>)}</ul></div>}
        </section>
      )}

      <ul className="space-y-1 text-xs leading-5 text-slate-500">{INFORMATION_DOMAIN_RULES.map(rule => <li key={rule}>• {rule}</li>)}</ul>
    </div>
  );
}
