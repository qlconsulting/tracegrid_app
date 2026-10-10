import 'server-only';
import { withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import type { SocialPost, SocialSearch } from './contract';

type Platform = SocialPost['platform'];
type ObjectValue = Record<string, unknown>;
const object = (value: unknown): ObjectValue => value && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : {};
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const count = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
const date = (value: unknown) => {
  const time = typeof value === 'number' ? value * (value < 1e12 ? 1000 : 1) : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? Date.parse(value) : NaN;
  return Number.isFinite(time) && time > 0 && time <= 8.64e15 ? new Date(time).toISOString() : undefined;
};

/** Named Scrape Creators base searches. The commander catalog is not part of this list. */
export const SCRAPE_CREATORS_BASE_SEARCH_PATHS = {
  reddit: '/v1/reddit/search',
  youtube: '/v1/youtube/search',
  tiktok: '/v1/tiktok/search/keyword',
  instagram: '/v2/instagram/reels/search',
  linkedin: '/v1/linkedin/search/posts',
} as const;
const endpoints = {
  reddit: [SCRAPE_CREATORS_BASE_SEARCH_PATHS.reddit, 'posts'], youtube: [SCRAPE_CREATORS_BASE_SEARCH_PATHS.youtube, 'videos'],
  tiktok: [SCRAPE_CREATORS_BASE_SEARCH_PATHS.tiktok, 'search_item_list'], instagram: [SCRAPE_CREATORS_BASE_SEARCH_PATHS.instagram, 'reels'], linkedin: [SCRAPE_CREATORS_BASE_SEARCH_PATHS.linkedin, 'posts'],
} as const;
export const SEARCHABLE_PLATFORMS = Object.keys(endpoints) as (keyof typeof endpoints)[];

function postUrl(value: unknown, platform: Platform) {
  try {
    const raw = text(value), url = new URL(raw), host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return undefined;
    const valid = platform === 'reddit' ? host === 'reddit.com' && /^\/r\/[^/]+\/comments\/[^/]+/.test(url.pathname)
      : platform === 'youtube' ? (host === 'youtube.com' && (url.pathname === '/watch' && !!url.searchParams.get('v') || /^\/shorts\/[^/]+/.test(url.pathname))) || host === 'youtu.be' && url.pathname.length > 1
      : platform === 'tiktok' ? host === 'tiktok.com' && /^\/@[^/]+\/video\/\d+/.test(url.pathname)
      : platform === 'instagram' ? host === 'instagram.com' && /^\/(reel|p)\/[^/]+/.test(url.pathname)
      : platform === 'linkedin' ? host === 'linkedin.com' && /^\/(posts\/[^/]+|feed\/update\/[^/]+)/.test(url.pathname) : false;
    return valid ? raw : undefined;
  } catch { return undefined; }
}

function normalize(platform: Platform, raw: unknown): SocialPost | undefined {
  const item = object(platform === 'tiktok' ? object(raw).aweme_info : raw);
  let author = '', content = '', originalUrl: unknown, published: unknown;
  let metrics: SocialPost['metrics'];
  if (platform === 'reddit') {
    if (item.subreddit_type && item.subreddit_type !== 'public') return;
    author = text(item.author); content = [text(item.title), text(item.selftext)].filter(Boolean).join('\n\n');
    const permalink = text(item.permalink);
    originalUrl = postUrl(item.url, platform) || (/^\/r\/[^/]+\/comments\//.test(permalink) ? `https://www.reddit.com${permalink}` : undefined);
    published = item.created_at_iso || item.created_utc;
    metrics = { likes: count(item.ups), comments: count(item.num_comments), shares: count(item.num_crossposts) };
  } else if (platform === 'youtube') {
    author = text(object(item.channel).title) || text(object(item.channel).handle);
    content = [text(item.title), text(item.description)].filter(Boolean).join('\n\n'); originalUrl = item.url; published = item.publishedTime;
    metrics = { views: count(item.viewCountInt) };
  } else if (platform === 'tiktok') {
    const owner = object(item.author), stats = object(item.statistics);
    if (owner.secret === 1 || object(item.status).is_private === true) return;
    author = text(owner.unique_id) || text(owner.nickname); content = text(item.desc);
    originalUrl = item.share_url || object(item.share_info).share_url; published = item.create_time;
    metrics = { likes: count(stats.digg_count), shares: count(stats.share_count), comments: count(stats.comment_count), views: count(stats.play_count) };
  } else if (platform === 'instagram') {
    const owner = object(item.owner);
    if (owner.is_private === true) return;
    author = text(owner.username) || text(owner.full_name); content = text(item.caption); originalUrl = item.url; published = item.taken_at;
    metrics = { likes: count(item.like_count), comments: count(item.comment_count) };
  } else if (platform === 'linkedin') {
    author = text(object(item.author).name); content = text(item.description); originalUrl = item.url; published = item.datePublished;
    metrics = { likes: count(item.likeCount), comments: count(item.commentCount) };
  }
  const url = postUrl(originalUrl, platform), publishedAt = date(published);
  // Missing authors, source links, content or dates cannot be verified against this search.
  if (!url || !author || !content || !publishedAt) return;
  const knownMetrics = Object.fromEntries(Object.entries(metrics ?? {}).filter(([, value]) => value !== undefined));
  return { platform, author: author.slice(0, 300), url, publishedAt, text: content.slice(0, 20_000), ...(Object.keys(knownMetrics).length ? { metrics: knownMetrics } : {}) };
}

/** Documented public search endpoints only. One first page per selected supported platform. */
export async function searchPlatform(platform: keyof typeof endpoints, input: SocialSearch, key: string, signal: AbortSignal) {
  const [path, field] = endpoints[platform], url = new URL(path, 'https://api.scrapecreators.com');
  const days = input.timeframeDays;
  url.searchParams.set('query', input.query);
  if (platform === 'reddit') {
    url.searchParams.set('filter', 'posts'); url.searchParams.set('sort', 'new');
    url.searchParams.set('timeframe', days <= 1 ? 'day' : days <= 7 ? 'week' : days <= 30 ? 'month' : 'year');
  } else if (platform === 'youtube') {
    url.searchParams.set('type', 'videos');
    url.searchParams.set('uploadDate', days <= 1 ? 'today' : days <= 7 ? 'this_week' : days <= 30 ? 'this_month' : 'this_year');
  } else if (platform === 'tiktok') {
    url.searchParams.set('sort_by', 'date-posted');
    url.searchParams.set('date_posted', days <= 1 ? 'yesterday' : days <= 7 ? 'this-week' : days <= 30 ? 'this-month' : days <= 90 ? 'last-3-months' : days <= 180 ? 'last-6-months' : 'all-time');
  } else url.searchParams.set('date_posted', platform === 'linkedin' && days <= 1 ? 'last-day' : days <= 7 ? 'last-week' : days <= 30 ? 'last-month' : 'last-year');
  try {
    const response = await withApiCoordination('scrapecreators', platform, () => fetch(url, { headers: { 'x-api-key': key, Accept: 'application/json' }, signal, cache: 'no-store', redirect: 'manual' }));
    if (response.status === 429) throw new RuntimeFailure('task_busy', 'The public-post search service is busy. Try again shortly.', 429);
    if (response.status === 401 || response.status === 403) throw new RuntimeFailure('provider_error', 'The public-post search service rejected TraceGrid’s access. An administrator must check the key and credits.', 502);
    if (!response.ok) throw new RuntimeFailure('provider_error', 'The public-post search service could not search this platform.', 502);
    // Bound the raw response; video/media bodies and extra detail requests are never fetched.
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Missing body');
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      while (true) {
        const next = await reader.read(); if (next.done) break;
        size += next.value.byteLength;
        if (size > 4_000_000) throw new Error('Oversize body');
        chunks.push(next.value);
      }
    } finally { await reader.cancel().catch(() => undefined); }
    const data = object(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if (data.success === false || !Array.isArray(data[field])) throw new Error('Unexpected response');
    const rows = (data[field] as unknown[]).slice(0, 500);
    const posts = rows.flatMap(row => { const post = normalize(platform, row); return post ? [post] : []; });
    return { posts, omitted: rows.length - posts.length };
  } catch (error) {
    if (error instanceof RuntimeFailure) throw error;
    if (signal.aborted) throw new RuntimeFailure('timeout', 'The public-post search service did not answer in time. Try again.', 504);
    throw new RuntimeFailure('provider_error', 'The public-post search service returned no usable response.', 502);
  }
}
