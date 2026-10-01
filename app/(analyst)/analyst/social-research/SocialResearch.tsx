'use client';

import { useState, type FormEvent } from 'react';
import { ExternalLink, Info, Loader2, Users } from 'lucide-react';
import { SOCIAL_PLATFORMS, SOCIAL_RULES, type SocialSearchResult } from '@/lib/tracegrid/analyst/social-research/contract';

const PLATFORM_LABELS: Record<typeof SOCIAL_PLATFORMS[number], string> = { x: 'X', tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', reddit: 'Reddit', telegram: 'Telegram', facebook: 'Facebook', linkedin: 'LinkedIn' };
const TIMEFRAMES = [[1, 'Past day'], [7, 'Past week'], [30, 'Past 30 days'], [90, 'Past 90 days'], [365, 'Past year']] as const;

export function SocialResearch() {
  const [query, setQuery] = useState('');
  const [platforms, setPlatforms] = useState<typeof SOCIAL_PLATFORMS[number][]>(['x', 'reddit', 'youtube']);
  const [timeframeDays, setTimeframeDays] = useState(7);
  const [limit, setLimit] = useState(25);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<SocialSearchResult | null>(null);
  const toggle = (platform: typeof SOCIAL_PLATFORMS[number]) => setPlatforms(current => current.includes(platform) ? current.filter(item => item !== platform) : [...current, platform]);

  async function search(event: FormEvent) {
    event.preventDefault();
    if (busy || query.trim().length < 2 || !platforms.length) return;
    setBusy(true); setNotice(''); setResult(null);
    try {
      const response = await fetch('/api/analyst/social-research', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query.trim(), platforms, timeframeDays, limit }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error?.message ?? 'The social search could not be completed.');
      setResult(data as SocialSearchResult);
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : 'The social search could not be completed.');
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300/80">Analyst Workspace · Template</p>
        <h1 className="mt-2 text-2xl font-bold text-white">Social Research</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">Search public social media posts by topic, platform and time window.</p>
      </header>
      <p className="flex items-start gap-3 rounded-xl border border-violet-400/20 bg-violet-500/5 p-4 text-xs leading-5 text-slate-300"><Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />This workspace is a template. The page and its request contract are ready; the social media providers are not connected yet, so searches return a notice instead of posts.</p>

      <form onSubmit={search} aria-label="Social search" className="space-y-4 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5 sm:p-6">
        <label className="block text-xs font-semibold text-slate-300">Topic, account or keyword
          <input value={query} onChange={event => setQuery(event.target.value)} maxLength={300} placeholder="e.g. port strike Rotterdam" className="mt-2 w-full rounded-xl border border-slate-700/60 bg-white/[0.03] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50" />
        </label>
        <fieldset>
          <legend className="text-xs font-semibold text-slate-300">Platforms</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {SOCIAL_PLATFORMS.map(platform => <button key={platform} type="button" aria-pressed={platforms.includes(platform)} onClick={() => toggle(platform)} className={`rounded-lg border px-3 py-1.5 text-xs ${platforms.includes(platform) ? 'border-violet-400/50 bg-violet-500/15 text-violet-100' : 'border-slate-700 text-slate-400 hover:text-white'}`}>{PLATFORM_LABELS[platform]}</button>)}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap gap-4">
            <label className="text-xs font-semibold text-slate-300">Time window
              <select value={timeframeDays} onChange={event => setTimeframeDays(Number(event.target.value))} className="mt-2 block rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200">{TIMEFRAMES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            </label>
            <label className="text-xs font-semibold text-slate-300">Posts
              <select value={limit} onChange={event => setLimit(Number(event.target.value))} className="mt-2 block rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200">{[10, 25, 50, 100].map(value => <option key={value} value={value}>{value}</option>)}</select>
            </label>
          </div>
          <button type="submit" disabled={busy || query.trim().length < 2 || !platforms.length} className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}Search posts</button>
        </div>
      </form>

      {notice && <p role="status" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-200">{notice}</p>}
      {result && (
        <section aria-label="Social posts" className="space-y-3">
          {result.unavailablePlatforms.length > 0 && <p className="text-xs text-amber-200">Not searched: {result.unavailablePlatforms.join(', ')}.</p>}
          {result.posts.map(post => (
            <article key={post.url} className="rounded-2xl border border-slate-700/50 bg-slate-950/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span><span className="font-semibold text-violet-200">{PLATFORM_LABELS[post.platform]}</span> · {post.author}{post.publishedAt ? ` · ${new Date(post.publishedAt).toLocaleString()}` : ''}</span>
                <a href={post.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-violet-300 hover:underline">Open post<ExternalLink className="h-3 w-3" /></a>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-200">{post.text}</p>
              {post.metrics && <p className="mt-2 font-mono text-[11px] text-slate-500">{Object.entries(post.metrics).filter(([, value]) => value !== undefined).map(([key, value]) => `${key} ${value}`).join(' · ')}</p>}
            </article>
          ))}
          <p className="text-xs text-slate-500">{result.notice}</p>
        </section>
      )}

      <ul className="space-y-1 text-xs leading-5 text-slate-500">{SOCIAL_RULES.map(rule => <li key={rule}>• {rule}</li>)}</ul>
    </div>
  );
}
