import 'server-only';
import { grantedBearer, runPublicPageInitial, search1ApiEnvAliases, SEARCH1_NEWS_OUTLETS, type InitialCall } from '@/lib/tracegrid/agents/public-page-initial';
import { runSignalMonitorBase, socialCrawlFeed, type SocialCrawlCall } from '@/lib/tracegrid/agents/signal-monitor-base';
import { providerSecretAliases } from '@/lib/tracegrid/provider-catalog';
import { withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { expertScope, publicHttps, type Conduit, type ConduitCall, type InformationDomainRequest, type InformationSource } from './contract';
import { matchesSource } from './sources';

/** Mission base reads may run this long; the same budget bounds them here. */
export const COLLECTOR_BUDGET_MS = 60_000;
/** SocialCrawl comes first in the Signal Monitor's order, but keeps room in the window for the keyword searches after it. */
export const SOCIAL_CRAWL_BUDGET_MS = 30_000;
const PER_CONDUIT = 15, PER_SEARCH = 4, SNIPPET = 600, BODY_LIMIT = 4_000_000;
/** Facets that read what audiences and actors say on social platforms. Sentiment is not assessed, so it does not call them. */
const SOCIAL_FACETS = new Set(['narratives', 'actors', 'audiences', 'information-integrity']);
const SCRAPE_CREATORS = 'https://api.scrapecreators.com';
type SearchPlatform = 'reddit' | 'youtube' | 'tiktok' | 'instagram' | 'linkedin';
/** Scrape Creators base searches, in the order the Signal Monitor's base catalog lists them. */
const SCRAPE_SEARCHES: readonly { platform: SearchPlatform; path: string; list: string }[] = [
  { platform: 'reddit', path: '/v1/reddit/search', list: 'posts' },
  { platform: 'youtube', path: '/v1/youtube/search', list: 'videos' },
  { platform: 'tiktok', path: '/v1/tiktok/search/keyword', list: 'search_item_list' },
  { platform: 'instagram', path: '/v2/instagram/reels/search', list: 'reels' },
  { platform: 'linkedin', path: '/v1/linkedin/search/posts', list: 'posts' },
];

type Draft = Omit<InformationSource, 'id'>;
type Item = Pick<Draft, 'url' | 'title' | 'publisher' | 'publishedAt' | 'snippet'>;
type Collected = { sources: Draft[]; calls: ConduitCall[]; notes: string[] };
type CallResult = { call: ConduitCall; items: Draft[] };
type Account = { handle: string; platform: string };

/**
 * Named actors written as @handle with their platform, e.g. "@presstv (X)", "YouTube @al-jazeera-english" or
 * "Truth Social @someone". At most three are crawled; the rest, and Pinterest (which needs a board URL), are listed.
 */
export function socialAccounts(request: InformationDomainRequest): { accounts: Account[]; skipped: string[] } {
  if (request.actors.mode !== 'named') return { accounts: [], skipped: [] };
  const accounts: Account[] = [], skipped: string[] = [];
  for (const name of request.actors.names) {
    const handle = /@([A-Za-z0-9._-]{1,100})/.exec(name)?.[1]?.replace(/[.-]+$/, '');
    if (!handle) continue;
    const words = name.toLowerCase().replace(/@[A-Za-z0-9._-]+/g, ' ').split(/[^a-z]+/).filter(Boolean);
    const platform = socialCrawlFeed([...words.slice(0, -1).map((word, index) => `${word} ${words[index + 1]}`), ...words]);
    if (platform && platform !== 'none' && platform !== 'pinterest' && accounts.length < 3) accounts.push({ handle, platform });
    else skipped.push(name.trim());
  }
  return { accounts, skipped };
}

/** Which collection conduits this analysis needs. Web and news reporting always; social when a selected facet reads it or accounts are named. */
export function conduitsFor(request: InformationDomainRequest) {
  const { accounts, skipped } = socialAccounts(request);
  return { browser: true, social: accounts.length > 0 || request.facets.some(facet => SOCIAL_FACETS.has(facet)), accounts, skipped };
}

const queryOf = (request: InformationDomainRequest) => {
  const scope = expertScope(request), subject = request.subject.trim();
  return scope && !subject.toLowerCase().includes(scope.focus.toLowerCase()) ? `${subject} ${scope.focus}` : subject;
};
const domainOf = (entry: string) => {
  const value = entry.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(value) ? value : null;
};

const URL_KEYS = ['url', 'link', 'href', 'permalink', 'share_url', 'post_url', 'video_url', 'webpage_url'];
const TITLE_KEYS = ['title', 'headline', 'name', 'text', 'caption', 'description', 'content', 'snippet', 'desc'];
const SNIPPET_KEYS = ['snippet', 'description', 'content', 'text', 'summary', 'caption', 'desc'];
const DATE_KEYS = ['date', 'published', 'publishedAt', 'published_at', 'publishedDate', 'publishedTime', 'datePublished', 'pubDate', 'created_at', 'createdAt', 'created_at_iso', 'create_time', 'createTime', 'created_utc', 'taken_at', 'timestamp', 'uploadDate', 'publish_time'];
/** The publication itself; a search outlet such as "Google News" is recorded as the provider instead. */
const PUBLISHER_KEYS = ['source', 'publisher', 'siteName', 'site', 'domain', 'channel', 'author', 'username'];
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown): string => {
  if (typeof value === 'string') return value.trim();
  const record = object(value);
  for (const key of ['name', 'title', 'text', 'username', 'handle', 'unique_id']) if (typeof record[key] === 'string' && String(record[key]).trim()) return String(record[key]).trim();
  return '';
};
const first = (record: Record<string, unknown>, keys: string[]) => keys.map(key => text(record[key])).find(Boolean) ?? '';

/** Epoch seconds or milliseconds, or a date string that names its year. Relative or yearless text ("Week 12", "2 days ago") is not a date. */
export function dateOf(value: unknown): string | null {
  const time = typeof value === 'number' ? (Number.isFinite(value) && value > 0 ? (value < 1e12 ? value * 1000 : value) : NaN)
    : typeof value === 'string' && /^\d{9,13}$/.test(value.trim()) ? Number(value.trim()) * (value.trim().length <= 10 ? 1000 : 1)
    : typeof value === 'string' && /\b(19|20)\d{2}\b/.test(value) ? Date.parse(value) : NaN;
  return Number.isFinite(time) && time > 0 && time <= 8.64e15 ? new Date(time).toISOString() : null;
}

/** Items with a public link anywhere in a provider answer, whatever its shape. The walk is bounded. */
export function itemsFrom(value: unknown, fallbackPublisher = ''): Item[] {
  const found: Item[] = [];
  let visited = 0;
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 6 || visited++ > 2_000 || found.length >= 60) return;
    if (Array.isArray(node)) { for (const entry of node) walk(entry, depth + 1); return; }
    const record = node as Record<string, unknown>;
    const url = URL_KEYS.map(key => text(record[key])).find(candidate => publicHttps(candidate));
    const title = first(record, TITLE_KEYS);
    if (url && title) {
      let host = '';
      try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* checked by publicHttps */ }
      const snippet = first(record, SNIPPET_KEYS);
      const publishedAt = DATE_KEYS.map(key => dateOf(record[key])).find(Boolean) ?? null;
      found.push({ url, title: title.slice(0, 500), publisher: (first(record, PUBLISHER_KEYS) || fallbackPublisher || host).slice(0, 200), publishedAt, ...(snippet && snippet !== title ? { snippet: snippet.slice(0, SNIPPET) } : {}) });
      return;
    }
    for (const child of Object.values(record)) walk(child, depth + 1);
  };
  walk(value, 0);
  return found;
}

/** Post links Scrape Creators returns for each platform, as the Social Research tool accepts them. */
function postUrl(value: unknown, platform: SearchPlatform) {
  try {
    const raw = text(value), url = new URL(raw), host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return undefined;
    const valid = platform === 'reddit' ? host === 'reddit.com' && /^\/r\/[^/]+\/comments\/[^/]+/.test(url.pathname)
      : platform === 'youtube' ? (host === 'youtube.com' && (url.pathname === '/watch' && !!url.searchParams.get('v') || /^\/shorts\/[^/]+/.test(url.pathname))) || host === 'youtu.be' && url.pathname.length > 1
      : platform === 'tiktok' ? host === 'tiktok.com' && /^\/@[^/]+\/video\/\d+/.test(url.pathname)
      : platform === 'instagram' ? host === 'instagram.com' && /^\/(reel|p)\/[^/]+/.test(url.pathname)
      : host === 'linkedin.com' && /^\/(posts\/[^/]+|feed\/update\/[^/]+)/.test(url.pathname);
    return valid ? raw : undefined;
  } catch { return undefined; }
}

/**
 * One Scrape Creators search row as a source: the post's own link, its author as the publisher and its date. A Reddit
 * link post is the Reddit post, never the article it links to. Private, unlinked or undated posts are left out.
 */
export function scrapeItem(platform: SearchPlatform, raw: unknown): Item | undefined {
  const item = object(platform === 'tiktok' ? object(raw).aweme_info : raw);
  let author = '', title = '', body = '', url: string | undefined, published: unknown;
  if (platform === 'reddit') {
    if (item.subreddit_type && item.subreddit_type !== 'public') return;
    const permalink = text(item.permalink), subreddit = text(item.subreddit);
    author = `${subreddit ? `r/${subreddit} · ` : ''}u/${text(item.author)}`; title = text(item.title); body = text(item.selftext);
    url = postUrl(item.url, platform) || (/^\/r\/[^/]+\/comments\//.test(permalink) ? `https://www.reddit.com${permalink}` : undefined);
    published = item.created_at_iso || item.created_utc;
    if (!text(item.author)) author = '';
  } else if (platform === 'youtube') {
    author = text(object(item.channel).title) || text(object(item.channel).handle); title = text(item.title); body = text(item.description); url = postUrl(item.url, platform); published = item.publishedTime;
  } else if (platform === 'tiktok') {
    const owner = object(item.author);
    if (owner.secret === 1 || object(item.status).is_private === true) return;
    author = text(owner.unique_id) ? `@${text(owner.unique_id)}` : text(owner.nickname); title = text(item.desc); url = postUrl(item.share_url || object(item.share_info).share_url, platform); published = item.create_time;
  } else if (platform === 'instagram') {
    const owner = object(item.owner);
    if (owner.is_private === true) return;
    author = text(owner.username) ? `@${text(owner.username)}` : text(owner.full_name); title = text(item.caption); url = postUrl(item.url, platform); published = item.taken_at;
  } else {
    author = text(object(item.author).name); title = text(item.description); url = postUrl(item.url, platform); published = item.datePublished;
  }
  const publishedAt = dateOf(published);
  if (!url || !author || !title || !publishedAt) return;
  const headline = title.split('\n')[0].slice(0, 300);
  const snippet = [title.length > headline.length ? title : '', body].filter(Boolean).join(' ').slice(0, SNIPPET);
  return { url, title: headline, publisher: `${author.slice(0, 160)} (${platform})`, publishedAt, ...(snippet ? { snippet } : {}) };
}

/** Keeps items inside the window (undated web results are kept and shown as undated) and applies the named and excluded sources. */
function admitted(request: InformationDomainRequest, item: Item) {
  const at = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
  if (Number.isFinite(at) && (at < Date.now() - request.timeframeDays * 86_400_000 || at > Date.now() + 86_400_000)) return false;
  const { include, exclude, mode } = request.sources;
  if (exclude.some(entry => matchesSource(entry, item.publisher, item.url))) return false;
  return mode !== 'restricted' || include.some(entry => matchesSource(entry, item.publisher, item.url));
}

/** Round-robin across calls, in their priority order, so no single provider fills a collector's share. Counts what each call kept. */
export function merge(results: CallResult[], cap: number): Draft[] {
  const seen = new Set<string>(), kept: Draft[] = [], cursor = results.map(() => 0);
  // Each round, every call adds its next item not already kept; a duplicate does not cost a call its turn.
  while (kept.length < cap && results.some((result, index) => cursor[index] < result.items.length)) {
    results.forEach((result, index) => {
      while (cursor[index] < result.items.length && seen.has(result.items[cursor[index]].url)) cursor[index]++;
      const item = result.items[cursor[index]];
      if (!item || kept.length >= cap) return;
      cursor[index]++; seen.add(item.url); kept.push(item); result.call.kept++;
    });
  }
  return kept;
}

const pathOf = (url: string) => { try { return new URL(url).pathname; } catch { return url.slice(0, 80); } };
function initialOutcome(call: InitialCall, returned: number): ConduitCall['outcome'] {
  if (call.reason === 'no-credential') return 'not-configured';
  if (call.reason === 'not-started') return 'not-sent';
  if (call.reason === 'timeout' || call.reason === 'dropped') return 'timed-out';
  if (call.status < 200 || call.status >= 300) return 'failed';
  return returned ? 'collected' : 'empty';
}

/**
 * Browser Collector (a3) base reads for a news analysis, the same calls in the same order as a mission's news task:
 * Notte search, then Search1API news across its outlets. Every request is recorded in api_jobs before it is sent.
 */
async function browserCollector(request: InformationDomainRequest, signal: AbortSignal): Promise<Collected> {
  const include = request.sources.mode === 'restricted' ? request.sources.include.map(domainOf) : [];
  const exclude = request.sources.exclude.map(domainOf).filter((value): value is string => Boolean(value));
  const result = await runPublicPageInitial({
    agentId: 'a3', role: 'worker', mcpToolIds: [], signal,
    job: { kind: 'news', query: queryOf(request).slice(0, 500), maxResults: 10, ...(include.length && include.length <= 10 && include.every(Boolean) ? { includeSites: include as string[] } : {}), ...(exclude.length ? { excludeSites: exclude.slice(0, 10) } : {}) },
    authorization: { rtrvr: grantedBearer(providerSecretAliases('rtrvr-api')), notte: grantedBearer(providerSecretAliases('notte-mcp')), search1: grantedBearer(search1ApiEnvAliases()) },
  });
  let news = 0;
  const results: CallResult[] = result.calls.map(call => {
    // News calls run in the outlet order, so a call that failed still carries its outlet's name.
    const outlet = call.provider === 'search1api' && pathOf(call.url) === '/news' ? SEARCH1_NEWS_OUTLETS[news++]?.outlet ?? '' : '';
    const provider = outlet ? `search1api · ${outlet}` : call.provider;
    const items = call.collected ? itemsFrom(call.kept).filter(item => admitted(request, item)).map(item => ({ ...item, conduit: 'browser-collector' as const, provider })) : [];
    return { call: { conduit: 'browser-collector', provider, operation: pathOf(call.url), outcome: initialOutcome(call, items.length), returned: items.length, kept: 0 }, items };
  });
  return { sources: merge(results, PER_CONDUIT), calls: results.map(item => item.call), notes: [] };
}

function socialCrawlItems(call: SocialCrawlCall): Item[] {
  return call.posts.flatMap(page => {
    const author = object(page.author);
    const name = first(author, ['username', 'handle', 'unique_id', 'name', 'display_name']);
    return itemsFrom(page.post, name ? `@${name.replace(/^@/, '')} (${call.platform})` : call.platform);
  });
}

async function boundedJson(response: Response): Promise<Record<string, unknown> | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const next = await reader.read(); if (next.done) break;
      size += next.value.byteLength;
      if (size > BODY_LIMIT) return null;
      chunks.push(next.value);
    }
  } finally { await reader.cancel().catch(() => undefined); }
  try { return object(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { return null; }
}

async function scrapeSearch(search: typeof SCRAPE_SEARCHES[number], query: string, days: number, key: string, signal: AbortSignal): Promise<{ outcome: ConduitCall['outcome']; items: Item[] }> {
  const url = new URL(search.path, SCRAPE_CREATORS);
  url.searchParams.set('query', query);
  if (search.platform === 'reddit') { url.searchParams.set('filter', 'posts'); url.searchParams.set('sort', 'new'); url.searchParams.set('timeframe', days <= 1 ? 'day' : days <= 7 ? 'week' : days <= 30 ? 'month' : 'year'); }
  else if (search.platform === 'youtube') { url.searchParams.set('type', 'videos'); url.searchParams.set('uploadDate', days <= 1 ? 'today' : days <= 7 ? 'this_week' : days <= 30 ? 'this_month' : 'this_year'); }
  else if (search.platform === 'tiktok') { url.searchParams.set('sort_by', 'date-posted'); url.searchParams.set('date_posted', days <= 1 ? 'yesterday' : days <= 7 ? 'this-week' : days <= 30 ? 'this-month' : days <= 90 ? 'last-3-months' : days <= 180 ? 'last-6-months' : 'all-time'); }
  else url.searchParams.set('date_posted', search.platform === 'linkedin' && days <= 1 ? 'last-day' : days <= 7 ? 'last-week' : days <= 30 ? 'last-month' : 'last-year');
  if (signal.aborted) return { outcome: 'not-sent', items: [] };
  try {
    const response = await withApiCoordination('scrapecreators', `information-domain-${search.platform}`, () => fetch(url, { headers: { 'x-api-key': key, Accept: 'application/json' }, cache: 'no-store', redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) }), { signal });
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); return { outcome: 'failed', items: [] }; }
    const body = await boundedJson(response);
    const rows = body && body.success !== false && Array.isArray(body[search.list]) ? (body[search.list] as unknown[]).slice(0, 500) : null;
    if (!rows) return { outcome: 'failed', items: [] };
    const items = rows.flatMap(row => scrapeItem(search.platform, row) ?? []);
    return { outcome: items.length ? 'collected' : 'empty', items };
  } catch (error) {
    // An answer that did not come in time may still have been sent: it is reported as unconfirmed, never as not sent.
    return { outcome: error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name) ? 'timed-out' : 'failed', items: [] };
  }
}

function crawlOutcome(call: SocialCrawlCall, returned: number): ConduitCall['outcome'] {
  if (returned) return 'collected';
  if (call.failure) return call.failure === 'timeout' || call.failure === 'dropped' ? 'timed-out' : 'failed';
  return call.status >= 200 && call.status < 300 && call.success !== false ? 'empty' : 'failed';
}

/**
 * Signal Monitor (a4) base reads in the mission's order: Creator Insights has no base call, then SocialCrawl for each
 * named account, then the Scrape Creators keyword searches. Every request is recorded in api_jobs before it is sent.
 */
async function signalMonitor(request: InformationDomainRequest, accounts: Account[], skipped: string[], window: AbortSignal): Promise<Collected> {
  const notes = ['Creator Insights has no direct base call, so the Signal Monitor starts with SocialCrawl.'];
  if (!accounts.length) notes.push('No named account (@handle with its platform) was given, so SocialCrawl was not called.');
  if (skipped.length) notes.push(`Not crawled: ${skipped.join(', ')}. SocialCrawl reads up to three accounts with a supported platform; Pinterest needs a board URL.`);
  const crawlKey = process.env.SOCIALCRAWL_API_KEY?.trim() ?? '';
  const crawlWindow = AbortSignal.any([window, AbortSignal.timeout(SOCIAL_CRAWL_BUDGET_MS)]);
  const crawls = await Promise.all(accounts.map(async (account): Promise<CallResult[]> => {
    const row = (outcome: ConduitCall['outcome']): CallResult => ({ call: { conduit: 'signal-monitor', provider: 'socialcrawl', operation: `${account.platform} @${account.handle}`, outcome, returned: 0, kept: 0 }, items: [] });
    if (!crawlKey || /[\r\n]/.test(crawlKey)) return [row('not-configured')];
    try {
      const result = await runSignalMonitorBase({ handle: account.handle, platforms: [account.platform], apiKey: crawlKey, signal: crawlWindow });
      if (!result.calls.length) return [row('not-sent')];
      return result.calls.map(call => {
        const items = socialCrawlItems(call).filter(item => admitted(request, item)).map(item => ({ ...item, conduit: 'signal-monitor' as const, provider: 'socialcrawl' }));
        return { call: { conduit: 'signal-monitor', provider: 'socialcrawl', operation: `${call.path} @${account.handle}`, outcome: crawlOutcome(call, items.length), returned: items.length, kept: 0 }, items };
      });
    } catch { return [row('failed')]; }
  }));
  const scrapeKey = process.env.SCRAPE_CREATORS_API_KEY?.trim() ?? '';
  const query = queryOf(request).slice(0, 200);
  const searches = await Promise.all(SCRAPE_SEARCHES.map(async (search): Promise<CallResult> => {
    const found = scrapeKey && !/[\r\n]/.test(scrapeKey) ? await scrapeSearch(search, query, request.timeframeDays, scrapeKey, window) : { outcome: 'not-configured' as const, items: [] };
    const items = found.items.filter(item => admitted(request, item)).slice(0, PER_SEARCH).map(item => ({ ...item, conduit: 'signal-monitor' as const, provider: `scrapecreators · ${search.platform}` }));
    return { call: { conduit: 'signal-monitor', provider: 'scrapecreators', operation: search.path, outcome: found.outcome === 'collected' && !items.length ? 'empty' : found.outcome, returned: items.length, kept: 0 }, items };
  }));
  const results = [...crawls.flat(), ...searches];
  return { sources: merge(results, PER_CONDUIT), calls: results.map(item => item.call), notes };
}

/** The collectors this analysis needs, run as a mission runs their base reads. A collector that fails is reported, never fatal. */
export async function collectFromConduits(request: InformationDomainRequest, signal: AbortSignal): Promise<Collected & { conduits: Exclude<Conduit, 'news-index'>[] }> {
  const need = conduitsFor(request), window = AbortSignal.any([signal, AbortSignal.timeout(COLLECTOR_BUDGET_MS)]);
  const settle = async (run: () => Promise<Collected>, conduit: Exclude<Conduit, 'news-index'>, label: string): Promise<Collected> => {
    try { return await run(); } catch { return { sources: [], calls: [{ conduit, provider: label, operation: 'base reads', outcome: 'failed', returned: 0, kept: 0 }], notes: [`The ${label} did not complete; its results are not included.`] }; }
  };
  const [browser, social] = await Promise.all([
    settle(() => browserCollector(request, window), 'browser-collector', 'Browser Collector'),
    need.social ? settle(() => signalMonitor(request, need.accounts, need.skipped, window), 'signal-monitor', 'Signal Monitor') : Promise.resolve<Collected>({ sources: [], calls: [], notes: ['Social platforms were not searched: no selected facet or named account needed them.'] }),
  ]);
  return { sources: [...browser.sources, ...social.sources], calls: [...browser.calls, ...social.calls], notes: [...browser.notes, ...social.notes], conduits: need.social ? ['browser-collector', 'signal-monitor'] : ['browser-collector'] };
}
