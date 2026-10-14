'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronRight, Globe2, Newspaper, RefreshCw, Search, Radio } from 'lucide-react';
import { GRID_COMMANDS, type GridArticle } from '@/lib/tracegrid/grid/contracts';
import { readApiJson } from '@/lib/tracegrid/api-response';
import { PreviewImage } from '@/components/tracegrid/preview-image';
import { useGrid } from './GridProvider';
export const gridInput = 'w-full min-w-0 rounded-lg border border-[#30303a] bg-[#111118] px-3 py-2.5 text-sm text-[#e7e7ef] outline-none focus:border-violet-400 placeholder:text-[#626272]';
export const gridButton = 'inline-flex items-center justify-center gap-2 rounded-lg border border-[#30303a] bg-[#15151e] px-3 py-2.5 text-xs font-medium text-[#d2d2df] transition-colors hover:border-violet-400/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40';
export const gridPanel = 'rounded-xl border border-[#252530] bg-[#0c0c13]';
const date = (value: string | null) => value ? new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Publication time not supplied';
function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('aborted', 'AbortError')); return; }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('aborted', 'AbortError')); }, { once: true });
  });
}
function Story({ article, previewSrc, tubeSummary }: { article: GridArticle; previewSrc?: string | null; tubeSummary?: string }) {
  const summary = tubeSummary || article.summary;
  return <article className={`${gridPanel} flex min-w-0 flex-col p-4 transition-colors hover:border-violet-500/30`}>
    <PreviewImage previewSrc={previewSrc} />
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[10px]"><span className="max-w-full truncate text-violet-300">{article.outlet}</span><span className={`rounded border px-1.5 py-0.5 ${article.origin === 'live' ? 'border-slate-600/40 text-slate-400' : 'border-violet-400/30 text-violet-300'}`}>{article.origin === 'live' ? 'Live news' : article.origin === 'reference' ? 'Country reference' : 'Mission result'}</span></div>
    <a href={article.url} target="_blank" rel="noopener noreferrer" className="group flex items-start gap-2 text-sm font-medium leading-6 text-[#e7e7ef] hover:text-violet-200"><span>{article.title}</span><ArrowUpRight className="mt-1 size-3.5 shrink-0 text-[#626272] group-hover:text-violet-300" /><span className="sr-only"> (opens source in a new tab)</span></a>
    {summary && <p className="mt-3 line-clamp-3 text-xs leading-5 text-[#8d8d9b]">{summary}</p>}
    {tubeSummary && <p className="mt-1 text-[10px] text-[#626272]">Derived summary</p>}
    <div className="mt-auto pt-4 text-[10px] leading-5 text-[#777789]"><p>{date(article.publishedAt)}</p>{article.origin === 'reference' && <><p>{article.countries?.join(' · ')} · Collected {date(article.collectedAt)}</p><p>Source material · not independently validated</p></>}{article.missionName && <p className="truncate">Mission · {article.missionName}</p>}</div>
  </article>;
}
export function GridNewsFeed() {
  const library = useGrid();
  const [news, setNews] = useState<GridArticle[]>([]), [unavailable, setUnavailable] = useState<string[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [checkedAt, setCheckedAt] = useState('');
  const [referenceUnavailable, setReferenceUnavailable] = useState(false);
  const [command, setCommand] = useState('all'), [query, setQuery] = useState(''), [origin, setOrigin] = useState('all'), [limit, setLimit] = useState(18);
  const [previews, setPreviews] = useState<Record<string, string | null>>({});
  const [tubeSummaries, setTubeSummaries] = useState<Record<string, string>>({});
  const requested = useRef(new Set<string>());
  const summaryRequested = useRef(new Set<string>());
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try { const data = await readApiJson<{ articles: GridArticle[]; unavailable: string[]; referenceUnavailable?: boolean; checkedAt: string }>(await fetch('/api/grid/news', { cache: 'no-store', signal: AbortSignal.timeout(30000) }), 'News feeds are unavailable.'); setNews(data.articles); setUnavailable(data.unavailable); setReferenceUnavailable(Boolean(data.referenceUnavailable)); setCheckedAt(data.checkedAt); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'News feeds are unavailable.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const articles = useMemo(() => [...news, ...library.articles].filter(item => (origin === 'all' || item.origin === origin) && `${item.title} ${item.summary} ${tubeSummaries[item.url] ?? ''} ${item.outlet} ${item.countries?.join(' ') ?? ''} ${item.missionName ?? ''}`.toLowerCase().includes(query.toLowerCase().trim())), [news, library.articles, origin, query, tubeSummaries]);
  const groups = [...GRID_COMMANDS.map(item => ({ ...item, articles: articles.filter(article => article.commands.includes(item.id)) })), { id: 'unassigned', name: 'Unassigned region', articles: articles.filter(article => !article.commands.length) }];
  const shown = groups.filter(group => command === 'all' ? group.id !== 'unassigned' || group.articles.length : group.id === command);
  const select = (id: string) => { setCommand(id); setLimit(18); };
  const visibleKey = shown.flatMap(group => group.articles.slice(0, command === 'all' ? 3 : limit).map(article => article.url)).join('\n');
  useEffect(() => {
    const urls = [...new Set(visibleKey.split('\n').filter(Boolean))].filter(url => !requested.current.has(url)).slice(0, 12);
    if (!urls.length) return;
    urls.forEach(url => requested.current.add(url));
    const controller = new AbortController();
    let cancel = false;
    void (async () => {
      try {
        const data = await readApiJson<{ images: Record<string, string | null> }>(await fetch('/api/grid/news/preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: urls.map(url => ({ url })) }), cache: 'no-store', signal: controller.signal }), 'Previews are unavailable.');
        if (!cancel) setPreviews(current => ({ ...current, ...Object.fromEntries(urls.map(url => [url, data.images?.[url] ?? null])) }));
      } catch { if (!cancel) urls.forEach(url => requested.current.delete(url)); }
    })();
    return () => { cancel = true; controller.abort(); urls.forEach(url => requested.current.delete(url)); };
  }, [visibleKey]);
  useEffect(() => {
    const urls = [...new Set(visibleKey.split('\n').filter(Boolean))].filter(url => !summaryRequested.current.has(url)).slice(0, 8);
    if (!urls.length) return;
    urls.forEach(url => summaryRequested.current.add(url));
    const controller = new AbortController();
    let cancel = false;
    const waiting = new Set(urls);
    void (async () => {
      try {
        for (let attempt = 0; attempt < 3 && waiting.size && !cancel; attempt += 1) {
          const data = await readApiJson<{ summaries: Record<string, { text: string | null; pending: boolean }> }>(await fetch('/api/grid/summary', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: [...waiting].map(url => ({ url, kind: 'article' })) }), cache: 'no-store', signal: controller.signal }), 'Summaries are unavailable.');
          if (cancel) return;
          const next: Record<string, string> = {};
          for (const url of [...waiting]) {
            const item = data.summaries?.[url];
            if (item?.text) { next[url] = item.text; waiting.delete(url); }
            else if (!item?.pending) waiting.delete(url);
          }
          if (Object.keys(next).length) setTubeSummaries(current => ({ ...current, ...next }));
          if (waiting.size && attempt < 2) await pause(4000, controller.signal);
        }
      } catch { if (!cancel) waiting.forEach(url => summaryRequested.current.delete(url)); }
    })();
    return () => { cancel = true; controller.abort(); waiting.forEach(url => summaryRequested.current.delete(url)); };
  }, [visibleKey]);
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold">News Feed</h2><p className="mt-1 text-xs leading-5 text-[#8d8d9b]">Live reporting, collected country references and saved mission results, organized by combatant command.</p></div><button type="button" onClick={() => { void refresh(); void library.refresh(); }} disabled={loading || library.loading} className={gridButton}><RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh feed</button></div>
    <div className="grid gap-3 sm:grid-cols-[1fr_180px]"><label className="relative"><Search className="absolute left-3 top-3 size-4 text-[#626272]" /><input aria-label="Search news" value={query} onChange={event => { setQuery(event.target.value); setLimit(18); }} placeholder="Search headlines, countries, sources or missions…" className={`${gridInput} pl-9`} /></label><select aria-label="News source" value={origin} onChange={event => setOrigin(event.target.value)} className={gridInput}><option value="all">All sources</option><option value="live">Live news</option><option value="reference">Country references</option><option value="mission">Mission results</option></select></div>
    {(error || library.error || referenceUnavailable || unavailable.length > 0) && <div role="status" className="rounded-lg border border-amber-400/20 p-3 text-xs leading-5 text-amber-200">{error || (unavailable.length ? `Some live feeds are unavailable: ${unavailable.join(', ')}.` : '')}{referenceUnavailable && <p>Collected country references are temporarily unavailable.</p>}{library.error && <p>Mission results are unavailable. {library.error}</p>} Existing results retain their original timestamps.</div>}
    <div className="grid items-start gap-5 lg:grid-cols-[210px_1fr]">
      <aside className={`${gridPanel} p-3 lg:sticky lg:top-4`}><div className="flex items-center gap-2 px-2 pb-3 pt-1 font-mono text-[9px] uppercase tracking-[0.16em] text-[#777789]"><Globe2 className="size-3.5" />Command coverage</div><div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">{[{ id: 'all', name: 'All commands', count: articles.length }, ...groups.map(group => ({ id: group.id, name: group.id === 'unassigned' ? group.name : group.id, count: group.articles.length }))].map(item => <button key={item.id} type="button" onClick={() => select(item.id)} aria-pressed={command === item.id} className={`flex min-w-0 items-center justify-between gap-1 rounded-lg px-2.5 py-2.5 text-left text-[11px] transition-colors ${command === item.id ? 'bg-violet-500/12 text-violet-200' : 'text-[#8d8d9b] hover:bg-white/5 hover:text-white'}`}><span className="truncate">{item.name}</span><span className="font-mono text-[10px] opacity-70">{loading && !news.length && origin !== 'mission' ? '—' : item.count}</span></button>)}</div><p className="hidden border-t border-[#252530] px-2 pt-3 text-[10px] leading-5 text-[#626272] lg:mt-3 lg:block">Command feeds are topic groupings. Reporting remains attributed to its original source.</p></aside>
      <div className="min-w-0 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#777789]"><span className="flex items-center gap-2"><Radio className="size-3.5 text-violet-400" />{loading ? 'Checking live feeds…' : `${news.filter(item => item.origin === 'live').length} live headlines · ${news.filter(item => item.origin === 'reference').length} country references · ${library.articles.length} mission results`}</span><span>{checkedAt ? `Checked ${date(checkedAt)} · refreshed every 15 min on request` : 'Latest available reporting'}</span></div>
        {loading && !news.length && origin !== 'mission' ? <div role="status" className={`${gridPanel} flex min-h-60 items-center justify-center gap-3 text-sm text-[#8d8d9b]`}><RefreshCw className="size-4 animate-spin text-violet-300" />Loading command feeds…</div> : shown.map(group => <section key={group.id} aria-label={`${group.id} news`}><div className="mb-3 flex items-center justify-between gap-3"><div className="flex items-center gap-2"><span className="h-4 w-0.5 rounded-full bg-violet-500" /><h3 className="text-sm font-semibold">{group.id === 'unassigned' ? group.name : group.id}</h3><span className="hidden text-[10px] text-[#777789] sm:inline">{group.id === 'unassigned' ? '' : group.name}</span></div>{command === 'all' && group.articles.length > 3 && <button type="button" onClick={() => select(group.id)} className="flex items-center gap-1 text-[10px] text-violet-300">View {group.articles.length}<ChevronRight className="size-3" /></button>}</div>{group.articles.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{group.articles.slice(0, command === 'all' ? 3 : limit).map(article => <Story key={article.id} article={article} previewSrc={previews[article.url]} tubeSummary={tubeSummaries[article.url]} />)}</div> : <div className={`${gridPanel} flex items-center gap-3 p-5 text-xs text-[#777789]`}><Newspaper className="size-5 shrink-0 text-[#4e4e60]" />{query ? 'No headlines match this search.' : origin === 'mission' ? 'No saved mission results in this command.' : unavailable.includes(group.id) ? 'This live feed is temporarily unavailable.' : 'No headlines available in this command.'}</div>}{command !== 'all' && group.articles.length > limit && <button type="button" onClick={() => setLimit(value => value + 18)} className={`${gridButton} mt-3`}>Load more headlines</button>}</section>)}
      </div>
    </div>
  </div>;
}
