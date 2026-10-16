import 'server-only';
import { runScrapeCreatorsOperation, type ScrapeCreatorsRequest } from '@/lib/tracegrid/agents/scrape-creators-operations';
import { SCRAPE_SEARCH_PLATFORMS, searchScrapeCreatorsPosts, type ScrapeSearchPlatform, type ScrapedPost } from '@/lib/tracegrid/agents/scrape-creators-search';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { sameAddress, stripLinks, type Brief, type BriefEvidence } from './brief';
import { PLATFORM_LABELS, platformName, type ResearchPlatform, type SocialResearchRequest } from './contract';

/*
 * Supplemental public posts from TraceGrid's other tools, collected after the Mission Conductor has audited the research
 * (owner direction, 2026-10-16: the Conductor removes what is irrelevant "before collecting the information derived from
 * other agents/tools such as social creator"). Social Research itself runs on the research service; these reads only add
 * to it, through the agents' own Scrape Creators clients:
 * - Discover posts: the Signal Monitor's keyword search on the chosen platform where it has one, or all five of its
 *   searches for the public web; first page, newest first, the past 30 days.
 * - Collect URL: only when the research did not return the address itself (owner direction, 2026-10-16: "if thats the
 *   case than maybe only for this type of inquiry we can lean back to social creators"), the address is read directly.
 * Never fatal: a missing key or a failed read leaves the research as it is, and the run notes it for its owner.
 */

export const SUPPLEMENT_MS = 35_000;
const SINGLE = 8, EACH_OF_FIVE = 4, MOST = 12;

export type Supplement = { evidence: BriefEvidence[]; notes: string[]; collectedPage: boolean | null };
type Dependencies = {
  key?: string;
  search?: typeof searchScrapeCreatorsPosts;
  operation?: (request: ScrapeCreatorsRequest, key: string) => Promise<{ calls: { status: number; data: unknown }[] }>;
};

type ObjectValue = Record<string, unknown>;
const object = (value: unknown): ObjectValue => value && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : {};
const clip = (value: string, max: number) => { const text = value.replace(/\s+/g, ' ').trim(); return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`; };
const firstLine = (text: string) => clip(text.split(/\n/).find(line => line.trim()) ?? text, 160);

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
const DATE_KEYS = ['created_at', 'createdAt', 'create_time', 'taken_at', 'publishedTime', 'published_at', 'datePublished', 'publish_date', 'timestamp', 'date'];
const NESTED = ['data', 'post', 'tweet', 'video', 'media', 'item', 'result', 'pin', 'aweme_detail', 'aweme_info'];
const OWNERS = ['author', 'owner', 'user', 'channel', 'profile', 'creator', 'account', 'core'];

/** The text, author and date a page read carries, wherever its shape keeps them (at most a few levels deep). */
export function pageOf(data: unknown): { text: string; author: string; date?: string } {
  const queue: ObjectValue[] = [object(data)], seen = new Set<unknown>();
  let text = '', author = '', date: string | undefined;
  for (let step = 0; queue.length && step < 24; step++) {
    const node = queue.shift()!;
    if (seen.has(node)) continue;
    seen.add(node);
    if (!text) for (const key of TEXT_KEYS) { const value = node[key]; if (typeof value === 'string' && value.trim().length >= 3) { text = value.trim(); break; } }
    if (!date) for (const key of DATE_KEYS) {
      const value = node[key];
      const time = typeof value === 'number' ? value * (value < 1e12 ? 1000 : 1) : typeof value === 'string' ? Date.parse(value) : NaN;
      if (Number.isFinite(time) && time > 0 && time <= 8.64e15) { date = new Date(time).toISOString(); break; }
    }
    if (!author) for (const owner of OWNERS) { const found = object(node[owner]); for (const key of AUTHOR_KEYS) { const value = found[key]; if (typeof value === 'string' && value.trim()) { author = value.trim(); break; } } if (author) break; }
    for (const key of [...NESTED, ...OWNERS]) if (node[key] && typeof node[key] === 'object' && !Array.isArray(node[key])) queue.push(object(node[key]));
  }
  if (!author) for (const key of AUTHOR_KEYS.slice(0, 7)) { const value = object(data)[key]; if (typeof value === 'string' && value.trim()) { author = value.trim(); break; } }
  return { text, author, ...(date ? { date } : {}) };
}

const postEvidence = (post: ScrapedPost): Omit<BriefEvidence, 'id'> => {
  const metrics = Object.entries(post.metrics ?? {}).map(([name, value]) => `${name} ${value}`).join(' · ');
  return {
    url: post.url, title: firstLine(stripLinks(post.text)), publisher: `${post.author} (${PLATFORM_LABELS[post.platform]})`, date: post.publishedAt,
    excerpt: clip(`${stripLinks(post.text)}${metrics ? ` (source-reported engagement: ${metrics})` : ''}`, 1500), social: true, origin: 'supplemental',
  };
};
const reason = (error: unknown) => error instanceof RuntimeFailure ? error.message.replace(/\.$/, '') : 'no usable answer';

/** Supplemental posts for an audited brief. Never throws except when the run itself is stopped. */
export async function supplementBrief(request: SocialResearchRequest, brief: Brief, options: { signal: AbortSignal } & Dependencies): Promise<Supplement> {
  const key = (options.key ?? process.env.SCRAPE_CREATORS_API_KEY ?? '').trim();
  const known = new Set(brief.evidence.map(item => sameAddress(item.url)));
  const notes: string[] = [], found: Omit<BriefEvidence, 'id'>[] = [];
  const window = AbortSignal.any([options.signal, AbortSignal.timeout(SUPPLEMENT_MS)]);
  let collectedPage: boolean | null = null;

  if (request.mode === 'collect-url') {
    const address = request.url ?? '';
    collectedPage = known.has(sameAddress(address));
    if (!collectedPage) {
      const read = urlRead(request.platform, address);
      if (!read) notes.push(`The research did not return the page itself, and TraceGrid has no direct reader for ${request.platform === 'web' ? 'ordinary web pages' : `${platformName(request.platform)} addresses like this one`}; the report rests on what the research found.`);
      else if (!key) notes.push('The research did not return the page itself, and the supplemental social collector is not configured (SCRAPE_CREATORS_API_KEY), so it was not read directly.');
      else {
        try {
          const result = await (options.operation ?? runScrapeCreatorsOperation)(read, key);
          const call = result.calls[0];
          const page = call && call.status >= 200 && call.status < 300 ? pageOf(call.data) : null;
          if (page?.text) {
            found.push({ url: address, title: firstLine(stripLinks(page.text)), publisher: page.author ? `${page.author} (${PLATFORM_LABELS[request.platform]})` : PLATFORM_LABELS[request.platform], ...(page.date ? { date: page.date } : {}), excerpt: clip(stripLinks(page.text), 1500), social: true, origin: 'supplemental' });
            notes.push('The research did not return the page itself, so TraceGrid read it directly with its social collector.');
          } else notes.push(`The research did not return the page itself, and TraceGrid's social collector could not read it either${call ? ` (HTTP ${call.status})` : ''}.`);
        } catch (error) {
          if (options.signal.aborted) throw error;
          notes.push(`The research did not return the page itself, and TraceGrid's social collector could not read it (${reason(error)}).`);
        }
      }
    }
  } else {
    const platforms: ScrapeSearchPlatform[] = request.platform === 'web' ? [...SCRAPE_SEARCH_PLATFORMS] : (SCRAPE_SEARCH_PLATFORMS as readonly string[]).includes(request.platform) ? [request.platform as ScrapeSearchPlatform] : [];
    if (platforms.length && !key) notes.push('Supplemental posts were not collected: the supplemental social collector is not configured (SCRAPE_CREATORS_API_KEY).');
    else if (platforms.length) {
      const per = platforms.length === 1 ? SINGLE : EACH_OF_FIVE;
      const results = await Promise.allSettled(platforms.map(platform => (options.search ?? searchScrapeCreatorsPosts)(platform, { query: (request.query ?? '').slice(0, 300), timeframeDays: 30 }, key, window, `social-research-${platform}`)));
      if (options.signal.aborted) throw options.signal.reason ?? new DOMException('The operation was aborted.', 'AbortError');
      results.forEach((result, index) => {
        if (result.status === 'rejected') { notes.push(`Supplemental ${PLATFORM_LABELS[platforms[index]]} posts could not be read (${reason(result.reason)}).`); return; }
        const fresh = [...result.value.posts].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).filter(post => !known.has(sameAddress(post.url)));
        for (const post of fresh.slice(0, per)) { known.add(sameAddress(post.url)); found.push(postEvidence(post)); }
      });
      if (found.length) notes.push(`TraceGrid added ${Math.min(found.length, MOST)} supplemental public ${Math.min(found.length, MOST) === 1 ? 'post' : 'posts'} from its social collector after the Mission Conductor's review.`);
    }
  }
  const start = brief.evidence.length;
  return { evidence: found.slice(0, MOST).map((item, index) => ({ id: `S${start + index + 1}`, ...item })), notes, collectedPage };
}
