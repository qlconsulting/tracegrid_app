import 'server-only';
import { runEntityResearchBase, type ResearchKeys } from '@/lib/tracegrid/agents/entity-research-base';
import { callMiroMiro, type MiroMiroTransport } from '@/lib/tracegrid/agents/miromiro-extraction';
import { grantedBearer, runPublicPageInitial, search1ApiEnvAliases, type InitialCall, type PublicPageJob } from '@/lib/tracegrid/agents/public-page-initial';
import { runScrapeCreatorsOperation, type ScrapeCreatorsRequest } from '@/lib/tracegrid/agents/scrape-creators-operations';
import { SCRAPE_SEARCH_PLATFORMS, searchScrapeCreatorsPosts, type ScrapeSearchPlatform, type ScrapedPost } from '@/lib/tracegrid/agents/scrape-creators-search';
import { SOCIAL_CRAWL_POST_LISTS, runSignalMonitorBase, type SocialCrawlCall, type SocialCrawlPlatform } from '@/lib/tracegrid/agents/signal-monitor-base';
import { providerSecretAliases } from '@/lib/tracegrid/provider-catalog';
import { withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { ORIGIN_PREFIX, httpLink, isSocialUrl, sameAddress, stripLinks, type BriefEvidence, type EvidenceOrigin } from './brief';
import { PLATFORM_LABELS, platformName, publicUrl, type ResearchPlatform, type SocialResearchRequest } from './contract';

/*
 * The agents a Social Research inquiry dispatches beside the research (owner direction, 2026-10-16: "ensure that the
 * Browser Collector and Signals agent are also dispatched with Social Research inquiries given the more information we are
 * able to find for the user, the better"), through the same base reads a mission and the other analyst tools use:
 *
 * - Research agent (a7, entity and record research): its research bench's direct searches, Tavily and Brave Search
 *   (general and news), and Exa when its key is granted (`runEntityResearchBase`). Its MCP tools, Tracetify among them,
 *   stay on the mission runtime; its write tools need exact-task approval under the GRIDLOCK rule.
 * - Browser Collector (a3): a public web search for a discovery, or a read of the collected page, through rtrvr, Notte
 *   and Search1API in the mission's order (`runPublicPageInitial`).
 * - Signal Monitor (a4): SocialCrawl post lists for accounts the inquiry names, and its five Scrape Creators keyword
 *   searches (owner direction: "this is likely where the social creator API/MCP will be reintroduced as the signals agent
 *   has it as one of its base API calls").
 * - Artifact Extraction (a8): MiroMiro, its REST extraction base, pulls images, video and audio from kept sources, only
 *   when the analyst asked for media.
 *
 * Each agent's results are handed back as a batch the moment that agent finishes, so the Mission Conductor audits them
 * while the others, and the research, are still running. Every request is recorded in api_jobs before it is sent. A
 * missing key or a failed read is never fatal: the batch says what happened and the run goes on with what it has.
 */

export const AGENT_WINDOW_MS = 90_000;
export const MEDIA_WINDOW_MS = 45_000;
const PER_AGENT = 20, PER_SEARCH = 6, PAGE_CHARS = 1_500, MEDIA_SOURCES = 6, MEDIA_LINKS = 4;

export type AgentId = 'a3' | 'a4' | 'a7' | 'a8';
export const AGENT_NAMES: Record<AgentId, string> = { a3: 'Browser Collector', a4: 'Signal Monitor', a7: 'Research agent', a8: 'Artifact Extraction' };
/** The lane each collecting agent's evidence is filed under. */
export const AGENT_ORIGIN: Record<'a3' | 'a4' | 'a7', EvidenceOrigin> = { a3: 'browser-collector', a4: 'signal-monitor', a7: 'entity-research' };
export type AgentCall = { agent: AgentId; provider: string; operation: string; outcome: 'collected' | 'empty' | 'failed' | 'timed-out' | 'not-configured' | 'not-sent'; returned: number };
/** What one agent brought back, as the Conductor receives it: evidence without ids yet (the run numbers what it keeps). */
export type AgentBatch = { agent: AgentId; evidence: Omit<BriefEvidence, 'id'>[]; calls: AgentCall[]; notes: string[]; ms: number };

type ObjectValue = Record<string, unknown>;
const object = (value: unknown): ObjectValue => value && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : {};
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const first = (record: ObjectValue, keys: readonly string[]) => { for (const key of keys) { const value = text(record[key]); if (value) return value; } return ''; };
const clip = (value: string, max: number) => { const clean = value.replace(/\s+/g, ' ').trim(); return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`; };
const firstLine = (value: string) => clip(value.split(/\n/).find(line => line.trim()) ?? value, 200);
const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const reason = (error: unknown) => error instanceof RuntimeFailure ? error.message.replace(/\.$/, '') : 'no usable answer';

/* ---------- normalising provider answers into evidence ---------- */

const URL_KEYS = ['url', 'link', 'href', 'permalink', 'canonical', 'source_url', 'sourceUrl', 'webUrl', 'share_url', 'shareUrl'];
const TITLE_KEYS = ['title', 'headline', 'name', 'text', 'caption', 'desc', 'description', 'full_text', 'content'];
const SNIPPET_KEYS = ['snippet', 'description', 'summary', 'excerpt', 'content', 'text', 'caption', 'desc', 'full_text', 'selftext'];
const PUBLISHER_KEYS = ['publisher', 'source', 'siteName', 'site_name', 'site', 'domain', 'author', 'channel', 'username', 'unique_id', 'screen_name', 'handle'];
const DATE_KEYS = ['publishedAt', 'published_at', 'publishedTime', 'published', 'datePublished', 'date', 'pubDate', 'created_at', 'createdAt', 'create_time', 'taken_at', 'timestamp'];
const IMAGE_KEYS = ['image', 'imageUrl', 'image_url', 'thumbnail', 'thumbnailUrl', 'thumbnail_url', 'ogImage', 'og_image', 'media_url', 'photo', 'picture', 'cover', 'cover_url', 'display_url'];
const MEDIA_FILE = /\.(?:jpe?g|png|webp|avif|gif|svg|ico|mp4|webm|mov|m3u8|mp3|m4a|wav|ogg|pdf)$/i;
const UNSTABLE = /^(?:key|auth|credential|sig|signature|session|jwt|code|oe|oh|exp|expires|x-expires|x-amz-.*|x-goog-.*|se|sp|sv|token|secret|password|api.?key|authorization)$/i;

export function dateOf(value: unknown): string | undefined {
  const time = typeof value === 'number' ? (Number.isFinite(value) && value > 0 ? (value < 1e12 ? value * 1000 : value) : NaN)
    : typeof value === 'string' && /^\d{9,13}$/.test(value.trim()) ? Number(value.trim()) * (value.trim().length <= 10 ? 1000 : 1)
    : typeof value === 'string' && /\b(19|20)\d{2}\b/.test(value) ? Date.parse(value) : NaN;
  return Number.isFinite(time) && time > 0 && time <= 8.64e15 ? new Date(time).toISOString() : undefined;
}
/** A public, stable https image link; logos, icons, avatars, pixels and signed or expiring links are not kept. */
export function imageLink(value: unknown): string | undefined {
  const raw = typeof value === 'string' ? value.trim().replace(/&amp;/g, '&') : text(object(value).url) || text(object(value).src);
  const link = raw.length <= 2_048 ? httpLink(raw) : '';
  if (!link || !link.startsWith('https:')) return undefined;
  try {
    const url = new URL(link);
    if (url.hash || [...url.searchParams.keys()].some(key => UNSTABLE.test(key))) return undefined;
    if (/(?:^|[/_.-])(?:logo|icon|favicon|sprite|avatar|pixel|tracking|spacer|blank|badge|emoji|placeholder|default)(?:[/_.-]|$)/i.test(url.pathname)) return undefined;
    return url.toString();
  } catch { return undefined; }
}
function imageOf(record: ObjectValue): string | undefined {
  for (const key of IMAGE_KEYS) {
    const value = record[key];
    const link = Array.isArray(value) ? value.map(imageLink).find(Boolean) : imageLink(value);
    if (link) return link;
  }
  return undefined;
}

/** Items with a public link anywhere in a provider answer, whatever its shape; the walk is bounded. */
export function itemsFrom(value: unknown, origin: EvidenceOrigin, fallbackPublisher = ''): Omit<BriefEvidence, 'id'>[] {
  const found: Omit<BriefEvidence, 'id'>[] = [];
  let visited = 0;
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 6 || visited++ > 2_000 || found.length >= 60) return;
    if (Array.isArray(node)) { for (const entry of node) walk(entry, depth + 1); return; }
    const record = node as ObjectValue;
    const url = URL_KEYS.map(key => text(record[key])).map(candidate => publicUrl(candidate)?.href ?? '').find(Boolean);
    const title = first(record, TITLE_KEYS);
    // A link to a media file is not a page to cite; its page, if any, is the source.
    if (url && title && !MEDIA_FILE.test(new URL(url).pathname)) {
      const snippet = first(record, SNIPPET_KEYS);
      const image = imageOf(record);
      found.push({
        url, title: firstLine(stripLinks(title)), publisher: clip(first(record, PUBLISHER_KEYS) || fallbackPublisher || hostOf(url), 160),
        ...(DATE_KEYS.map(key => dateOf(record[key])).find(Boolean) ? { date: DATE_KEYS.map(key => dateOf(record[key])).find(Boolean) } : {}),
        excerpt: clip(stripLinks(snippet && snippet !== title ? `${title}\n${snippet}` : title), PAGE_CHARS), social: isSocialUrl(url), origin, ...(image ? { imageUrl: image } : {}),
      });
      return;
    }
    for (const child of Object.values(record)) walk(child, depth + 1);
  };
  walk(value, 0);
  return found;
}

/** The text of a page a reader returned: an rtrvr tab, Notte markdown, or the longest text field of a Search1 crawl. */
function pageText(call: InitialCall): string {
  const record = object(call.kept);
  if (call.provider === 'rtrvr') { const tab = (Array.isArray(record.tabs) ? record.tabs.map(object) : []).find(item => typeof item.content === 'string'); return tab ? String(tab.content) : ''; }
  if (call.provider === 'notte') return typeof record.markdown === 'string' ? record.markdown : '';
  let longest = '', visited = 0;
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 6 || visited++ > 2_000) return;
    for (const [key, value] of Object.entries(node)) { if (typeof value === 'string' && /^(content|markdown|text|body|article)$/i.test(key) && value.length > longest.length) longest = value; else walk(value, depth + 1); }
  };
  walk(call.kept, 0);
  return longest;
}
const plainText = (raw: string) => raw.replace(/!\[[^\]\n]{0,300}\]\([^)\n]*\)/g, ' ').replace(/\[([^\]\n]{0,300})\]\([^)\n]*\)/g, '$1').replace(/<[^>\n]{1,400}>/g, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim();
/** The first photograph a page's raw answer carries, before it is reduced to text. */
function leadImage(raw: string): string | undefined {
  const pattern = /<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*content=["']([^"']+)["']|!\[[^\]\n]{0,300}\]\(\s*([^)\s]+)|<img\b[^>]*\bsrc=["']([^"']+)["']/gi;
  for (const match of raw.slice(0, 400_000).matchAll(pattern)) { const link = imageLink(match[1] ?? match[2] ?? match[3]); if (link && /\.(?:jpe?g|png|webp|avif)$/i.test(new URL(link).pathname)) return link; }
  return undefined;
}
function outcomeOf(call: InitialCall, returned: number): AgentCall['outcome'] {
  if (call.reason === 'no-credential') return 'not-configured';
  if (call.reason === 'not-started') return 'not-sent';
  if (call.reason === 'timeout' || call.reason === 'dropped') return 'timed-out';
  if (call.status < 200 || call.status >= 300) return 'failed';
  return returned ? 'collected' : 'empty';
}
const pathOf = (url: string) => { try { return new URL(url).pathname; } catch { return url.slice(0, 80); } };

/* ---------- the inquiry's subject: handles and platforms the Signal Monitor can follow ---------- */

const CRAWL_PLATFORM: Partial<Record<ResearchPlatform, SocialCrawlPlatform>> = { x: 'twitter', instagram: 'instagram', facebook: 'facebook', tiktok: 'tiktok', youtube: 'youtube', reddit: 'reddit', linkedin: 'linkedin', bluesky: 'bluesky', pinterest: 'pinterest' };
/** Accounts the inquiry names: @handles in a discovery query, or the profile a collected address belongs to. */
export function accountsOf(request: SocialResearchRequest): { handle: string; platform: SocialCrawlPlatform }[] {
  const crawl = CRAWL_PLATFORM[request.platform];
  if (request.mode === 'discover') {
    if (!crawl || request.platform === 'web') return [];
    return [...new Set([...(request.query ?? '').matchAll(/(?:^|[\s(,;])@([A-Za-z0-9_.-]{2,40})/g)].map(match => match[1]))].slice(0, 3).map(handle => ({ handle, platform: crawl }));
  }
  const url = publicUrl(request.url ?? '');
  if (!url || !crawl) return [];
  const segment = url.pathname.split('/').filter(Boolean);
  const handle = request.platform === 'x' || request.platform === 'tiktok' || request.platform === 'instagram' || request.platform === 'facebook' || request.platform === 'linkedin' ? segment[0]?.replace(/^@/, '') : request.platform === 'youtube' ? segment[0]?.replace(/^@/, '') : request.platform === 'reddit' ? (segment[0] === 'user' || segment[0] === 'u' ? segment[1] : '') : request.platform === 'bluesky' ? (segment[0] === 'profile' ? segment[1] : '') : '';
  const skip = ['p', 'reel', 'reels', 'watch', 'shorts', 'video', 'status', 'posts', 'i', 'search', 'hashtag', 'home', 'r', 'in', 'company', 'feed', 'pin'];
  return handle && !skip.includes(handle.toLowerCase()) && /^[A-Za-z0-9_.-]{2,40}$/.test(handle) ? [{ handle, platform: crawl }] : [];
}

/* ---------- Browser Collector (a3) ---------- */

const browserAuthorization = () => ({ rtrvr: grantedBearer(providerSecretAliases('rtrvr-api')), notte: grantedBearer(providerSecretAliases('notte-mcp')), search1: grantedBearer(search1ApiEnvAliases()) });

async function browserCollector(request: SocialResearchRequest, signal: AbortSignal, deps: Dependencies): Promise<AgentBatch> {
  const started = Date.now();
  const job: PublicPageJob = request.mode === 'collect-url'
    ? { kind: 'page', urls: [request.url ?? ''], extraction: { onlyTextContent: false } }
    : { kind: 'search', query: (request.query ?? '').slice(0, 500), maxResults: 10 };
  const result = await (deps.publicPage ?? runPublicPageInitial)({ agentId: 'a3', role: 'worker', mcpToolIds: [], signal, job, authorization: browserAuthorization() });
  const evidence: Omit<BriefEvidence, 'id'>[] = [], calls: AgentCall[] = [], notes: string[] = [];
  for (const call of result.calls) {
    let items: Omit<BriefEvidence, 'id'>[] = [];
    if (call.collected && job.kind === 'page') {
      const raw = pageText(call), clean = plainText(raw), image = leadImage(raw);
      if (clean.length >= 200) items = [{ url: request.url ?? '', title: firstLine(clean), publisher: hostOf(request.url ?? ''), excerpt: clip(clean, PAGE_CHARS), social: isSocialUrl(request.url ?? ''), origin: 'browser-collector', ...(image ? { imageUrl: image } : {}) }];
    } else if (call.collected) items = itemsFrom(call.kept, 'browser-collector');
    calls.push({ agent: 'a3', provider: call.provider, operation: pathOf(call.url), outcome: outcomeOf(call, items.length), returned: items.length });
    evidence.push(...items);
  }
  if (calls.every(call => call.outcome === 'not-configured')) notes.push('The Browser Collector has no provider key granted (rtrvr, Notte or Search1API), so it collected nothing.');
  return { agent: 'a3', evidence: dedupe(evidence).slice(0, PER_AGENT), calls, notes, ms: Date.now() - started };
}

/* ---------- Research agent (a7) ---------- */

const researchKeys = (deps: Dependencies): ResearchKeys => ({ tavily: deps.tavilyKey ?? grantedBearer(['TAVILY_API_KEY']), brave: deps.braveKey ?? grantedBearer(providerSecretAliases('brave-search-api')), exa: deps.exaKey ?? grantedBearer(['EXA_API_KEY']) });

async function researchAgent(request: SocialResearchRequest, signal: AbortSignal, deps: Dependencies): Promise<AgentBatch> {
  const started = Date.now();
  const query = request.mode === 'discover' ? (request.query ?? '') : (request.url ?? '');
  const result = await (deps.entityResearch ?? runEntityResearchBase)({ query, days: 30, keys: researchKeys(deps), signal });
  const evidence: Omit<BriefEvidence, 'id'>[] = [], calls: AgentCall[] = [], notes: string[] = [];
  for (const call of result.calls) {
    calls.push({ agent: 'a7', provider: call.provider, operation: call.operation, outcome: call.outcome, returned: call.items.length });
    evidence.push(...call.items.map(item => ({ url: item.url, title: clip(stripLinks(item.title), 200), publisher: clip(item.publisher, 160), ...(item.publishedAt ? { date: item.publishedAt } : {}), excerpt: clip(stripLinks(item.snippet && item.snippet !== item.title ? `${item.title}\n${item.snippet}` : item.title), PAGE_CHARS), social: isSocialUrl(item.url), origin: 'entity-research' as const })));
  }
  const configured = result.calls.filter(call => call.outcome !== 'not-configured');
  if (!configured.length) notes.push('The Research agent has no research key granted (TAVILY_API_KEY, BRAVE_SEARCH_API_KEY or EXA_API_KEY), so it collected nothing.');
  else if (configured.every(call => call.outcome === 'failed' || call.outcome === 'timed-out')) notes.push('The Research agent\'s searches did not complete; its results are not included.');
  return { agent: 'a7', evidence: dedupe(evidence).slice(0, PER_AGENT), calls, notes, ms: Date.now() - started };
}

/* ---------- Signal Monitor (a4) ---------- */

function crawlItems(call: SocialCrawlCall): Omit<BriefEvidence, 'id'>[] {
  return call.posts.flatMap(page => {
    const author = object(page.author), name = first(author, ['username', 'handle', 'unique_id', 'screen_name', 'name', 'display_name']);
    return itemsFrom(page.post, 'signal-monitor', name ? `@${name.replace(/^@/, '')} (${call.platform})` : call.platform);
  });
}
const postEvidence = (post: ScrapedPost): Omit<BriefEvidence, 'id'> => {
  const metrics = Object.entries(post.metrics ?? {}).map(([name, value]) => `${name} ${value}`).join(' · ');
  return { url: post.url, title: firstLine(stripLinks(post.text)), publisher: `${post.author} (${PLATFORM_LABELS[post.platform]})`, date: post.publishedAt, excerpt: clip(`${stripLinks(post.text)}${metrics ? ` (source-reported engagement: ${metrics})` : ''}`, PAGE_CHARS), social: true, origin: 'signal-monitor' };
};

async function signalMonitor(request: SocialResearchRequest, signal: AbortSignal, deps: Dependencies): Promise<AgentBatch> {
  const started = Date.now();
  const evidence: Omit<BriefEvidence, 'id'>[] = [], calls: AgentCall[] = [], notes: string[] = [];
  const crawlKey = (deps.socialCrawlKey ?? process.env.SOCIALCRAWL_API_KEY ?? '').trim();
  const scrapeKey = (deps.scrapeKey ?? process.env.SCRAPE_CREATORS_API_KEY ?? '').trim();
  // Accounts the inquiry names: their recent posts, through SocialCrawl's post lists.
  const accounts = accountsOf(request);
  if (accounts.length && !crawlKey) notes.push('The Signal Monitor could not read the named accounts: SOCIALCRAWL_API_KEY is not configured.');
  for (const account of crawlKey ? accounts : []) {
    try {
      const result = await (deps.signalBase ?? runSignalMonitorBase)({ handle: account.handle, platforms: [account.platform], apiKey: crawlKey, signal });
      for (const call of result.calls) {
        const items = crawlItems(call).slice(0, PER_SEARCH);
        calls.push({ agent: 'a4', provider: 'socialcrawl', operation: call.path, outcome: call.failure ? 'failed' : call.success === false ? 'failed' : items.length ? 'collected' : 'empty', returned: items.length });
        evidence.push(...items);
      }
    } catch (error) {
      if (signal.aborted) throw error;
      calls.push({ agent: 'a4', provider: 'socialcrawl', operation: SOCIAL_CRAWL_POST_LISTS[account.platform], outcome: 'failed', returned: 0 });
      notes.push(`The Signal Monitor could not read @${account.handle} on ${account.platform} (${reason(error)}).`);
    }
  }
  // Its five Scrape Creators keyword searches: the chosen platform where it has one, every one for the public web.
  const query = request.mode === 'discover' ? (request.query ?? '').slice(0, 300) : '';
  const platforms: ScrapeSearchPlatform[] = !query ? [] : request.platform === 'web' ? [...SCRAPE_SEARCH_PLATFORMS] : (SCRAPE_SEARCH_PLATFORMS as readonly string[]).includes(request.platform) ? [request.platform as ScrapeSearchPlatform] : [];
  if (platforms.length && !scrapeKey) notes.push('The Signal Monitor could not run its keyword searches: SCRAPE_CREATORS_API_KEY is not configured.');
  const searches = await Promise.allSettled(platforms.map(platform => scrapeKey ? (deps.search ?? searchScrapeCreatorsPosts)(platform, { query, timeframeDays: 30 }, scrapeKey, signal, `social-research-${platform}`) : Promise.reject(new RuntimeFailure('not_configured', 'not configured', 503))));
  if (signal.aborted) throw signal.reason ?? new DOMException('The operation was aborted.', 'AbortError');
  searches.forEach((result, index) => {
    const platform = platforms[index];
    if (result.status === 'rejected') { calls.push({ agent: 'a4', provider: 'scrapecreators', operation: platform, outcome: scrapeKey ? 'failed' : 'not-configured', returned: 0 }); if (scrapeKey) notes.push(`The Signal Monitor's ${PLATFORM_LABELS[platform]} search did not complete (${reason(result.reason)}).`); return; }
    const fresh = [...result.value.posts].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, PER_SEARCH).map(postEvidence);
    calls.push({ agent: 'a4', provider: 'scrapecreators', operation: platform, outcome: fresh.length ? 'collected' : 'empty', returned: fresh.length });
    evidence.push(...fresh);
  });
  return { agent: 'a4', evidence: dedupe(evidence).slice(0, PER_AGENT), calls, notes, ms: Date.now() - started };
}

function dedupe(items: Omit<BriefEvidence, 'id'>[]): Omit<BriefEvidence, 'id'>[] {
  const seen = new Set<string>();
  return items.filter(item => { const key = sameAddress(item.url); if (!key || seen.has(key)) return false; seen.add(key); return true; });
}

/* ---------- the collection: both agents at once, each batch handed back as it lands ---------- */

export type Dependencies = {
  publicPage?: typeof runPublicPageInitial;
  signalBase?: typeof runSignalMonitorBase;
  search?: typeof searchScrapeCreatorsPosts;
  operation?: (request: ScrapeCreatorsRequest, key: string) => Promise<{ calls: { status: number; data: unknown }[] }>;
  miroMiro?: typeof callMiroMiro;
  entityResearch?: typeof runEntityResearchBase;
  socialCrawlKey?: string; scrapeKey?: string; miroMiroKey?: string; tavilyKey?: string; braveKey?: string; exaKey?: string;
};

/**
 * Dispatches the Research agent, the Browser Collector and the Signal Monitor together inside one window and calls
 * `onBatch` for each as it finishes, so the Conductor's audit of the first never waits for the others. Resolves when all
 * three have been handed back. An agent that fails hands back an empty batch that says so; only the run's own stop
 * propagates.
 */
export async function collectAgents(request: SocialResearchRequest, options: { signal: AbortSignal; onBatch: (batch: AgentBatch) => Promise<void>; windowMs?: number; deps?: Dependencies }): Promise<void> {
  const deps = options.deps ?? {};
  const window = AbortSignal.any([options.signal, AbortSignal.timeout(options.windowMs ?? AGENT_WINDOW_MS)]);
  const settle = async (agent: AgentId, run: () => Promise<AgentBatch>) => {
    const started = Date.now();
    let batch: AgentBatch;
    try { batch = await run(); }
    catch (error) {
      if (options.signal.aborted) throw error;
      batch = { agent, evidence: [], calls: [{ agent, provider: AGENT_NAMES[agent], operation: 'base reads', outcome: window.aborted ? 'timed-out' : 'failed', returned: 0 }], notes: [`The ${AGENT_NAMES[agent]} did not complete${window.aborted ? ' within its window' : ''}; its results are not included.`], ms: Date.now() - started };
    }
    await options.onBatch(batch);
  };
  await Promise.all([
    settle('a7', () => researchAgent(request, window, deps)),
    settle('a3', () => browserCollector(request, window, deps)),
    settle('a4', () => signalMonitor(request, window, deps)),
  ]);
}

/* ---------- Artifact Extraction (a8): media from kept sources, when asked for ---------- */

/** Public media links in a MiroMiro answer, by kind; the walk is bounded and keeps only links of the kind asked for. */
export function mediaLinks(body: unknown, kind: 'images' | 'videos' | 'audio'): string[] {
  const found = new Set<string>();
  const pattern = kind === 'images' ? /\.(?:jpe?g|png|webp|avif|gif)(?:\?|$)/i : kind === 'videos' ? /\.(?:mp4|webm|mov|m3u8)(?:\?|$)/i : /\.(?:mp3|m4a|wav|ogg)(?:\?|$)/i;
  let visited = 0;
  const walk = (node: unknown, depth: number) => {
    if (found.size >= MEDIA_LINKS || depth > 6 || visited++ > 3_000) return;
    if (typeof node === 'string') {
      const link = httpLink(node);
      if (!link) return;
      let path = '';
      try { const url = new URL(link); path = `${url.pathname}${url.search}`; } catch { return; }
      if (!pattern.test(path)) return;
      // An image is kept only when it is a stable public photograph, never a logo, icon, avatar or signed link.
      if (kind === 'images' && imageLink(link) === undefined) return;
      found.add(link);
      return;
    }
    if (Array.isArray(node)) { for (const entry of node) walk(entry, depth + 1); return; }
    if (node && typeof node === 'object') for (const [key, value] of Object.entries(node)) { if (/thumb|avatar|logo|icon|profile_pic/i.test(key)) continue; walk(value, depth + 1); }
  };
  walk(body, 0);
  return [...found];
}

const VIDEO_PLATFORM = /(?:^|\.)(?:youtube\.com|youtu\.be|tiktok\.com|vimeo\.com|rumble\.com|twitch\.tv|kick\.com)$/i;
const AUDIO_PLATFORM = /(?:^|\.)(?:soundcloud\.com|spotify\.com|music\.apple\.com|podcasts\.apple\.com|anchor\.fm)$/i;
/** The MiroMiro shapes worth a credit for a source: images for any public page, video for video platforms, audio for audio ones. */
export function mediaShapes(url: string): ('images' | 'videos' | 'audio')[] {
  const host = hostOf(url);
  return AUDIO_PLATFORM.test(host) ? ['audio'] : VIDEO_PLATFORM.test(host) ? ['videos', 'images'] : ['images'];
}

const miroMiroTransport: MiroMiroTransport = async (url, init) => {
  const response = await withApiCoordination('miromiro-api', 'extract', () => fetch(url, { method: init.method, headers: init.headers, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(20_000) }));
  const headers: Record<string, string> = {}; response.headers.forEach((value, key) => { headers[key] = value; });
  const body = await response.json().catch(() => null);
  return { status: response.status, headers, body };
};

export type MediaOutcome = { evidence: BriefEvidence[]; calls: AgentCall[]; notes: string[]; pulled: number };
/**
 * Pulls media from the kept sources most worth it (the audited social posts and pages, newest first), at most
 * MEDIA_SOURCES of them, one or two cheap MiroMiro GETs each. Returns the same evidence with `media` filled where it found
 * any. Never fatal.
 */
export async function extractMedia(evidence: readonly BriefEvidence[], options: { signal: AbortSignal; deps?: Dependencies }): Promise<MediaOutcome> {
  const deps = options.deps ?? {};
  const key = (deps.miroMiroKey ?? grantedBearer(providerSecretAliases('miromiro-api'))).trim();
  const calls: AgentCall[] = [], notes: string[] = [];
  if (!key) return { evidence: [...evidence], calls, notes: ['Artifact Extraction could not run: the MiroMiro key (MIRO_MIRO_API_KEY) is not configured, so no media was pulled.'], pulled: 0 };
  const window = AbortSignal.any([options.signal, AbortSignal.timeout(MEDIA_WINDOW_MS)]);
  const candidates = [...evidence].filter(item => item.social || item.imageUrl || VIDEO_PLATFORM.test(hostOf(item.url))).sort((a, b) => Date.parse(b.date ?? '') - Date.parse(a.date ?? '')).slice(0, MEDIA_SOURCES);
  const media = new Map<string, NonNullable<BriefEvidence['media']>>();
  for (const item of candidates) {
    if (window.aborted) break;
    const found: NonNullable<BriefEvidence['media']> = { images: [], videos: [], audio: [] };
    for (const shape of mediaShapes(item.url)) {
      if (window.aborted) break;
      try {
        const result = await (deps.miroMiro ?? callMiroMiro)({ agentId: 'a8', shape, url: item.url, apiKey: key, transport: miroMiroTransport });
        const links = result.status < 400 ? mediaLinks(result.body, shape) : [];
        calls.push({ agent: 'a8', provider: 'miromiro', operation: shape, outcome: result.status >= 400 ? 'failed' : links.length ? 'collected' : 'empty', returned: links.length });
        found[shape].push(...links);
      } catch (error) {
        if (options.signal.aborted) throw error;
        calls.push({ agent: 'a8', provider: 'miromiro', operation: shape, outcome: 'failed', returned: 0 });
        if (error instanceof RuntimeFailure && (error.status === 402 || error.status === 401)) { notes.push(`Artifact Extraction stopped: ${reason(error)}.`); break; }
      }
    }
    if (found.images.length || found.videos.length || found.audio.length) media.set(item.id, found);
  }
  const pulled = media.size;
  if (pulled) notes.push(`Artifact Extraction pulled media from ${pulled} ${pulled === 1 ? 'source' : 'sources'}; images are shown as unverified, video and audio are listed by link.`);
  else if (candidates.length && !notes.length) notes.push('Artifact Extraction found no public media to pull from the kept sources.');
  return { evidence: evidence.map(item => media.has(item.id) ? { ...item, media: media.get(item.id), ...(item.imageUrl || !media.get(item.id)!.images[0] ? {} : { imageUrl: media.get(item.id)!.images[0] }) } : item), calls, notes, pulled };
}

/* ---------- Collect URL: the page itself, when neither the research nor the Browser Collector returned it ---------- */

/** The Scrape Creators read for an address, or null when it has none (LinkedIn posts and ordinary web pages). */
export function urlRead(platform: ResearchPlatform, address: string): ScrapeCreatorsRequest | null {
  let url: URL;
  try { url = new URL(address); } catch { return null; }
  const path = url.pathname, segment = path.split('/').filter(Boolean);
  const handle = (value: string | undefined) => (value ?? '').replace(/^@/, '').trim();
  switch (platform) {
    case 'instagram': return /^\/(?:p|reel|reels|tv)\//.test(path) ? { shape: 'instagram-post', params: { url: url.href } } : segment[0] ? { shape: 'instagram-profile', params: { handle: handle(segment[0]) } } : null;
    case 'tiktok': return /\/video\/\d+/.test(path) ? { shape: 'tiktok-video', params: { url: url.href } } : segment[0]?.startsWith('@') ? { shape: 'tiktok-profile', params: { handle: handle(segment[0]) } } : null;
    case 'youtube': return url.hostname.endsWith('youtu.be') || path === '/watch' || /^\/shorts\//.test(path) ? { shape: 'youtube-video', params: { url: url.href } } : { shape: 'youtube-channel', params: { url: url.href } };
    case 'reddit': return /\/comments\//.test(path) ? { shape: 'reddit-post', params: { url: url.href } } : /^\/r\/[^/]+/.test(path) ? { shape: 'reddit-subreddit-details', params: { url: url.href } } : null;
    case 'facebook': return /\/(?:posts|videos|reel|watch|permalink|story)/.test(`${path}${url.search}`) ? { shape: 'facebook-post', params: { url: url.href } } : { shape: 'facebook-profile', params: { url: url.href } };
    case 'x': return /\/status\/\d+/.test(path) ? { shape: 'twitter-tweet', params: { url: url.href } } : segment[0] && !['i', 'search', 'hashtag', 'home'].includes(segment[0]) ? { shape: 'twitter-profile', params: { handle: handle(segment[0]) } } : null;
    case 'bluesky': return /\/post\//.test(path) ? { shape: 'bluesky-post', params: { url: url.href } } : segment[0] === 'profile' && segment[1] ? { shape: 'bluesky-profile', params: { handle: handle(segment[1]) } } : null;
    case 'pinterest': return /^\/pin\//.test(path) ? { shape: 'pinterest-pin', params: { url: url.href } } : null;
    default: return null;
  }
}
const TEXT_KEYS = ['full_text', 'text', 'caption', 'desc', 'description', 'selftext', 'body', 'content', 'title', 'biography', 'bio', 'about', 'public_description'];
const AUTHOR_KEYS = ['username', 'unique_id', 'screen_name', 'handle', 'author_name', 'display_name', 'name', 'nickname', 'title'];
const NESTED = ['data', 'post', 'tweet', 'video', 'media', 'item', 'result', 'pin', 'aweme_detail', 'aweme_info'];
const OWNERS = ['author', 'owner', 'user', 'channel', 'profile', 'creator', 'account', 'core'];
/** The text, author and date a page read carries, wherever its shape keeps them (at most a few levels deep). */
export function pageOf(data: unknown): { text: string; author: string; date?: string; imageUrl?: string } {
  const queue: ObjectValue[] = [object(data)], seen = new Set<unknown>();
  let content = '', author = '', date: string | undefined, imageUrl: string | undefined;
  for (let step = 0; queue.length && step < 24; step++) {
    const node = queue.shift()!;
    if (seen.has(node)) continue;
    seen.add(node);
    if (!content) for (const key of TEXT_KEYS) { const value = node[key]; if (typeof value === 'string' && value.trim().length >= 3) { content = value.trim(); break; } }
    if (!date) for (const key of DATE_KEYS) { const value = dateOf(node[key]); if (value) { date = value; break; } }
    if (!imageUrl) imageUrl = imageOf(node);
    if (!author) for (const owner of OWNERS) { const found = object(node[owner]); for (const key of AUTHOR_KEYS) { const value = found[key]; if (typeof value === 'string' && value.trim()) { author = value.trim(); break; } } if (author) break; }
    for (const key of [...NESTED, ...OWNERS]) if (node[key] && typeof node[key] === 'object' && !Array.isArray(node[key])) queue.push(object(node[key]));
  }
  if (!author) for (const key of AUTHOR_KEYS.slice(0, 7)) { const value = object(data)[key]; if (typeof value === 'string' && value.trim()) { author = value.trim(); break; } }
  return { text: content, author, ...(date ? { date } : {}), ...(imageUrl ? { imageUrl } : {}) };
}
/**
 * For a Collect URL run whose page neither the research nor the Browser Collector returned (owner direction: "only for
 * this type of inquiry we can lean back to social creators"): one direct read through the agents' Scrape Creators client.
 */
export async function readCollectedPage(request: SocialResearchRequest, options: { signal: AbortSignal; deps?: Dependencies }): Promise<{ evidence: Omit<BriefEvidence, 'id'> | null; note: string }> {
  const deps = options.deps ?? {}, address = request.url ?? '';
  const read = urlRead(request.platform, address);
  if (!read) return { evidence: null, note: `Neither the research nor the Browser Collector returned the page itself, and TraceGrid has no direct reader for ${request.platform === 'web' ? 'ordinary web pages' : `${platformName(request.platform)} addresses like this one`}.` };
  const key = (deps.scrapeKey ?? process.env.SCRAPE_CREATORS_API_KEY ?? '').trim();
  if (!key) return { evidence: null, note: 'Neither the research nor the Browser Collector returned the page itself, and the social collector is not configured (SCRAPE_CREATORS_API_KEY), so it was not read directly.' };
  try {
    const result = await (deps.operation ?? runScrapeCreatorsOperation)(read, key);
    const call = result.calls[0], page = call && call.status >= 200 && call.status < 300 ? pageOf(call.data) : null;
    if (!page?.text) return { evidence: null, note: `Neither the research nor the Browser Collector returned the page itself, and TraceGrid's social collector could not read it either${call ? ` (HTTP ${call.status})` : ''}.` };
    return { evidence: { url: address, title: firstLine(stripLinks(page.text)), publisher: page.author ? `${page.author} (${PLATFORM_LABELS[request.platform]})` : PLATFORM_LABELS[request.platform], ...(page.date ? { date: page.date } : {}), excerpt: clip(stripLinks(page.text), PAGE_CHARS), social: true, origin: 'supplemental', ...(page.imageUrl ? { imageUrl: page.imageUrl } : {}) }, note: 'Neither the research nor the Browser Collector returned the page itself, so TraceGrid read it directly with its social collector.' };
  } catch (error) {
    if (options.signal.aborted) throw error;
    return { evidence: null, note: `Neither the research nor the Browser Collector returned the page itself, and TraceGrid's social collector could not read it (${reason(error)}).` };
  }
}

/** Numbers a lane's evidence after what the run already holds: S# for the research, W# for web pages, P# for posts. */
export function numbered(items: readonly Omit<BriefEvidence, 'id'>[], origin: EvidenceOrigin, taken: ReadonlySet<string>): BriefEvidence[] {
  const prefix = ORIGIN_PREFIX[origin];
  let next = 1;
  return items.map(item => { while (taken.has(`${prefix}${next}`)) next++; const id = `${prefix}${next++}`; return { id, ...item, origin }; });
}
