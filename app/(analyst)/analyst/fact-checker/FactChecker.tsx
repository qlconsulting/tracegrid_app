'use client';

import { useState, type FormEvent } from 'react';
import { ExternalLink, Loader2, Search, ShieldCheck } from 'lucide-react';
import type { FactCheckResult } from '@/lib/tracegrid/analyst/fact-checker/contract';

const LANGUAGES = [['', 'Any language'], ['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['ar', 'Arabic'], ['de', 'German'], ['pt', 'Portuguese'], ['ru', 'Russian'], ['uk', 'Ukrainian'], ['zh', 'Chinese'], ['hi', 'Hindi'], ['fa', 'Persian']] as const;
const AGES = [['', 'Any time'], ['30', 'Past 30 days'], ['365', 'Past year'], ['1825', 'Past 5 years']] as const;

export function FactChecker() {
  const [query, setQuery] = useState('');
  const [languageCode, setLanguageCode] = useState('');
  const [maxAgeDays, setMaxAgeDays] = useState('');
  const [reviewPublisher, setReviewPublisher] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<FactCheckResult | null>(null);
  const [searched, setSearched] = useState('');

  async function search(event: FormEvent) {
    event.preventDefault();
    if (busy || query.trim().length < 2) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/analyst/fact-checker', {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query.trim(), ...(languageCode ? { languageCode } : {}), ...(maxAgeDays ? { maxAgeDays: Number(maxAgeDays) } : {}), ...(reviewPublisher.trim() ? { reviewPublisher: reviewPublisher.trim() } : {}) }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error?.message ?? 'The fact-check search could not be completed.');
      setResult(data as FactCheckResult); setSearched(query.trim());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The fact-check search could not be completed.');
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300/80">Analyst Workspace</p>
        <h1 className="mt-2 text-2xl font-bold text-white">Fact Checker</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">Search published fact checks for a claim and see who reviewed it and how they rated it. Results come from the Google Fact Check Tools claim search.</p>
      </header>

      <form onSubmit={search} aria-label="Fact-check search" className="space-y-4 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5 sm:p-6">
        <label className="block text-xs font-semibold text-slate-300">Claim or topic
          <textarea value={query} onChange={event => setQuery(event.target.value)} maxLength={500} rows={3} placeholder="Paste a claim, quote or topic to check…" className="mt-2 w-full resize-y rounded-xl border border-slate-700/60 bg-white/[0.03] p-4 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50" />
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="text-xs font-semibold text-slate-300">Language
            <select value={languageCode} onChange={event => setLanguageCode(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200">{LANGUAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </label>
          <label className="text-xs font-semibold text-slate-300">Reviewed within
            <select value={maxAgeDays} onChange={event => setMaxAgeDays(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200">{AGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </label>
          <label className="text-xs font-semibold text-slate-300">Publisher site <span className="font-normal text-slate-500">(optional)</span>
            <input value={reviewPublisher} onChange={event => setReviewPublisher(event.target.value)} maxLength={253} placeholder="e.g. politifact.com" className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600" />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">{query.length} / 500 characters</p>
          <button type="submit" disabled={busy || query.trim().length < 2} className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}{busy ? 'Searching…' : 'Search fact checks'}</button>
        </div>
      </form>

      {error && <p role="alert" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-200">{error}</p>}

      {result && (
        <section aria-label="Fact-check results" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">{result.claims.length ? `${result.claims.length} reviewed claim${result.claims.length === 1 ? '' : 's'} for “${searched}”` : `No published fact checks found for “${searched}”`}</h2>
            <p className="text-xs text-slate-500">{result.notice}</p>
          </div>
          {result.claims.map((claim, index) => (
            <article key={`${claim.text}-${index}`} className="space-y-3 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5">
              <p className="text-sm leading-6 text-slate-100">“{claim.text}”</p>
              {(claim.claimant || claim.claimDate) && <p className="text-xs text-slate-500">{claim.claimant ? `Claimed by ${claim.claimant}` : 'Claimant not stated'}{claim.claimDate ? ` · ${new Date(claim.claimDate).toLocaleDateString()}` : ''}</p>}
              <ul className="space-y-2">
                {claim.reviews.map(review => (
                  <li key={review.url} className="flex flex-wrap items-start gap-3 rounded-xl border border-violet-400/15 bg-violet-500/5 p-3">
                    <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/30 px-2.5 py-1 text-xs font-semibold text-violet-200"><ShieldCheck className="h-3.5 w-3.5" />{review.rating}</span>
                    <div className="min-w-0 flex-1 text-xs leading-5 text-slate-400">
                      <a href={review.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-slate-200 underline-offset-4 hover:underline">{review.title || review.url}<ExternalLink className="h-3 w-3" /></a>
                      <p>{review.publisher}{review.site && review.site !== review.publisher ? ` (${review.site})` : ''}{review.reviewDate ? ` · reviewed ${new Date(review.reviewDate).toLocaleDateString()}` : ''}{review.languageCode ? ` · ${review.languageCode}` : ''}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
