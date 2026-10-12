import { createSafeTransport, type SafeTransport } from '../runtime/network';
import { RuntimeFailure } from '../runtime/contracts';
import { BaseWindowClosed, missedReason, withinWindow, type MissedReason } from './missed-call';

/** Public social monitoring. The conductor calls this agent Signal Monitor. */
export const SIGNAL_MONITOR_AGENT_ID = 'a4';
const SOCIALCRAWL_ORIGIN = 'https://www.socialcrawl.dev';
const PAGE_LIMIT = 10;

/**
 * Profile post lists confirmed from the public platform catalogues linked by
 * https://www.socialcrawl.dev/llms.txt. The utility endpoint requires x-api-key and was not called without one.
 */
/** One mission names one platform. Only that feed is called. */
export const SOCIAL_CRAWL_POST_LISTS = {
  tiktok: '/v1/tiktok/profile/videos',
  instagram: '/v1/instagram/profile/posts',
  youtube: '/v1/youtube/channel/videos',
  twitter: '/v1/twitter/user/tweets',
  facebook: '/v1/facebook/profile/posts',
  linkedin: '/v1/linkedin/profile/posts',
  reddit: '/v1/reddit/profile/posts',
  threads: '/v1/threads/user/posts',
  bluesky: '/v1/bluesky/user/posts',
  truthsocial: '/v1/truthsocial/user/posts',
  kwai: '/v1/kwai/user/posts',
  twitch: '/v1/twitch/user/videos',
  rumble: '/v1/rumble/channel/videos',
  pinterest: '/v1/pinterest/board',
} as const;
export type SocialCrawlPlatform = keyof typeof SOCIAL_CRAWL_POST_LISTS;
/** These platforms have no creator post feed in the catalogue. */
export const SOCIAL_CRAWL_NO_FEED = ['snapchat', 'kick', 'spotify', 'apple music'] as const;

const PLATFORM_NAMES: Record<string, SocialCrawlPlatform> = {
  tiktok: 'tiktok', instagram: 'instagram', youtube: 'youtube', twitter: 'twitter', x: 'twitter',
  facebook: 'facebook', linkedin: 'linkedin', reddit: 'reddit', threads: 'threads', bluesky: 'bluesky',
  truthsocial: 'truthsocial', 'truth social': 'truthsocial', kwai: 'kwai', twitch: 'twitch', rumble: 'rumble', pinterest: 'pinterest',
};
const NO_FEED = new Set(['snapchat', 'kick', 'spotify', 'apple music', 'applemusic', 'apple_music']);

export type SignalBaseSlot = {
  name: 'creator insights' | 'social crawl' | 'scrape creators';
  defined: boolean;
  providerId?: string;
  endpoint?: string;
  authHeader?: string;
  authAlias?: string;
  note: string;
};

/** Creator insights has no direct schema. Social crawl and the five Scrape Creators searches are named base calls. MCP is supplemental. */
export function signalMonitorBaseSlots(): SignalBaseSlot[] {
  return [
    { name: 'creator insights', defined: false, note: 'Unset. No tool name or request schema is in the repo, so a direct base call is not registered. creator-insights-mcp stays a supplemental MCP connection.' },
    { name: 'social crawl', defined: true, endpoint: SOCIALCRAWL_ORIGIN, authHeader: 'x-api-key', authAlias: 'SOCIALCRAWL_API_KEY', note: 'One named platform calls only its post list. Snapchat, Kick, Spotify, and Apple Music have no creator post feed. Pinterest is used only with a board URL.' },
    { name: 'scrape creators', defined: true, endpoint: 'https://api.scrapecreators.com', authHeader: 'x-api-key', authAlias: 'SCRAPE_CREATORS_API_KEY', note: 'Five named searches are direct base calls. The commander REST catalog is not on this run. scrapecreators-mcp stays supplemental.' },
  ];
}

export type SocialCrawlPage = { post: unknown; author: unknown };
/**
 * One crawl of a platform's post list, over up to `PAGE_LIMIT` pages. `status` and `success` describe the last page that
 * answered. `failure` is set when a later request failed without an answer; posts from earlier pages are kept.
 */
export type SocialCrawlCall = { platform: SocialCrawlPlatform; path: string; status: number; success: boolean | null; errorType: string | null; creditsUsed: unknown; requestId: unknown; posts: SocialCrawlPage[]; failure?: MissedReason };

export type SignalMonitorBaseResult = {
  agentId: typeof SIGNAL_MONITOR_AGENT_ID;
  slots: SignalBaseSlot[];
  calls: SocialCrawlCall[];
  followOn: true;
  mcpToolIds: readonly string[];
};

export type SignalTransport = (endpoint: string, allowedOrigins: readonly string[], headers: Record<string, string>) => SafeTransport;

/** The first platform the mission names. A later platform is not called on the same run. */
export function socialCrawlFeed(names: readonly string[]): SocialCrawlPlatform | 'none' | null {
  for (const name of names) {
    const key = name.trim().toLowerCase();
    if (NO_FEED.has(key)) return 'none';
    const platform = PLATFORM_NAMES[key];
    if (platform) return platform;
  }
  return null;
}

function handleOf(value: string | undefined): string {
  return (value ?? '').trim().replace(/^@/, '').slice(0, 80);
}

function envelope(body: unknown) {
  const record = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const error = record.error && typeof record.error === 'object' ? record.error as Record<string, unknown> : null;
  return {
    success: typeof record.success === 'boolean' ? record.success : null,
    data: 'data' in record ? record.data : null,
    creditsUsed: 'credits_used' in record ? record.credits_used : null,
    requestId: 'request_id' in record ? record.request_id : null,
    errorType: error && 'type' in error ? error.type ?? null : null,
  };
}

function postsFrom(data: unknown): SocialCrawlPage[] {
  const rows = Array.isArray(data) ? data : data && typeof data === 'object' && Array.isArray((data as { posts?: unknown }).posts) ? (data as { posts: unknown[] }).posts : [];
  return rows.flatMap(row => {
    if (!row || typeof row !== 'object') return [];
    const record = row as Record<string, unknown>;
    if (!('post' in record) && !('author' in record)) return [];
    return [{ post: 'post' in record ? record.post : null, author: 'author' in record ? record.author : null }];
  });
}

function nextPage(data: unknown): { cursor: string | null; hasMore: boolean } {
  const pagination = data && typeof data === 'object' ? (data as { pagination?: unknown }).pagination : undefined;
  if (!pagination || typeof pagination !== 'object') return { cursor: null, hasMore: false };
  const page = pagination as { next_cursor?: unknown; has_more?: unknown };
  const cursor = typeof page.next_cursor === 'string' && page.next_cursor ? page.next_cursor : null;
  return { cursor, hasMore: page.has_more === true && Boolean(cursor) };
}

async function crawlPlatform(platform: SocialCrawlPlatform, identity: { handle?: string; boardUrl?: string }, key: string, transport: SignalTransport): Promise<SocialCrawlCall | null> {
  const path = SOCIAL_CRAWL_POST_LISTS[platform];
  const posts: SocialCrawlPage[] = [];
  let cursor: string | null = null;
  let status = 0;
  let success: boolean | null = null;
  let errorType: string | null = null;
  let creditsUsed: unknown = null;
  let requestId: unknown = null;
  let attempted = false;
  let failure: MissedReason | undefined;
  for (let page = 0; page < PAGE_LIMIT; page++) {
    const query = new URLSearchParams();
    if (platform === 'pinterest') query.set('url', identity.boardUrl ?? '');
    else query.set('handle', identity.handle ?? '');
    if (cursor) query.set('cursor', cursor);
    const url = `${SOCIALCRAWL_ORIGIN}${path}?${query}`;
    if (url.includes(key)) throw new RuntimeFailure('invalid_arguments', 'The SocialCrawl key cannot appear in the request URL.', 400);
    const network = transport(SOCIALCRAWL_ORIGIN, [SOCIALCRAWL_ORIGIN], { 'x-api-key': key });
    try {
      const response = await network.fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
      attempted = true;
      status = response.status;
      const parsed = envelope(await response.json().catch(() => null));
      success = parsed.success;
      errorType = typeof parsed.errorType === 'string' ? parsed.errorType : parsed.errorType === null ? null : null;
      creditsUsed = parsed.creditsUsed;
      requestId = parsed.requestId;
      if (parsed.success !== true) break;
      posts.push(...postsFrom(parsed.data));
      const next = nextPage(parsed.data);
      if (!next.hasMore || !next.cursor) break;
      cursor = next.cursor;
    } catch (error) {
      // The crawl stops here and keeps the posts already read. A page the step window had no room for was not sent;
      // any other failure is reported with its reason and never repeated.
      if (!(error instanceof BaseWindowClosed)) { attempted = true; failure = missedReason(error); }
      break;
    } finally {
      await network.close();
    }
  }
  if (!attempted) return null;
  return { platform, path, status, success, errorType, creditsUsed, requestId, posts, ...(failure ? { failure } : {}) };
}

/** Base order: creator insights, social crawl, scrape creators. Follow-on tools still run after a successful crawl. */
/** `signal` is the step window: a page not yet requested when it fires is not sent, and a request in flight is aborted. */
export async function runSignalMonitorBase(input: { mcpToolIds?: readonly string[]; handle?: string; platforms?: readonly string[]; boardUrl?: string; apiKey?: string; transport?: SignalTransport; signal?: AbortSignal } = {}): Promise<SignalMonitorBaseResult> {
  const slots = signalMonitorBaseSlots();
  const handle = handleOf(input.handle);
  const platform = socialCrawlFeed(input.platforms ?? []);
  const boardUrl = input.boardUrl?.trim() ?? '';
  const key = input.apiKey?.trim() ?? '';
  const calls: SocialCrawlCall[] = [];
  const ready = Boolean(key && !/[\r\n]/.test(key) && platform && platform !== 'none' && (platform === 'pinterest' ? boardUrl.startsWith('https://') : handle));
  if (ready && platform && platform !== 'none') {
    const base: SignalTransport = input.transport ?? ((endpoint, origins, headers) => createSafeTransport(endpoint, origins, headers, 20000));
    const transport: SignalTransport = (endpoint, origins, headers) => withinWindow(base(endpoint, origins, headers), input.signal);
    const crawl = await crawlPlatform(platform, { handle, boardUrl }, key, transport);
    if (crawl) calls.push(crawl);
  }
  return { agentId: SIGNAL_MONITOR_AGENT_ID, slots, calls, followOn: true, mcpToolIds: input.mcpToolIds ?? [] };
}

/** Catalog reads only. Apple Music is not a creator post feed and is not on the platform switch. */
export const APPLE_MUSIC_CATALOG = {
  search: '/v1/apple_music/search',
  artist: '/v1/apple_music/artist',
  album: '/v1/apple_music/album',
  track: '/v1/apple_music/track',
} as const;
export type AppleMusicKind = keyof typeof APPLE_MUSIC_CATALOG;
export type AppleMusicRequest =
  | { kind: 'search'; query: string; type: 'song' | 'album' | 'artist' }
  | { kind: 'artist' | 'album' | 'track'; id?: string; url?: string };

export function appleMusicId(link: string): string | null {
  try {
    const url = new URL(link);
    if (url.hostname !== 'music.apple.com') return null;
    const segment = url.pathname.split('/').filter(Boolean).at(-1) ?? '';
    return /^\d+$/.test(segment) ? segment : null;
  } catch { return null; }
}

export type AppleMusicRead = { path: string; success: boolean | null; data: unknown; creditsUsed: unknown; requestId: unknown; errorType: string | null };

/** One catalogue GET. Search is a single page: no cursor and no offset. A record sends id or url, not both. */
export async function readAppleMusic(request: AppleMusicRequest, apiKey: string, transport?: SignalTransport): Promise<AppleMusicRead> {
  const key = apiKey.trim();
  if (!key || /[\r\n]/.test(key)) throw new RuntimeFailure('authentication_required', 'The SocialCrawl credential is not available in this app runtime.', 401);
  const path = APPLE_MUSIC_CATALOG[request.kind];
  const query = new URLSearchParams();
  if (request.kind === 'search') {
    if (!request.query.trim() || !['song', 'album', 'artist'].includes(request.type)) throw new RuntimeFailure('invalid_arguments', 'Apple Music search needs a query and a type of song, album, or artist.', 400);
    query.set('query', request.query.trim().slice(0, 300));
    query.set('type', request.type);
  } else {
    const id = request.id?.trim() ?? '';
    const url = request.url?.trim() ?? '';
    if (Boolean(id) === Boolean(url)) throw new RuntimeFailure('invalid_arguments', 'Apple Music needs exactly one of id or url.', 400);
    if (id && !/^\d+$/.test(id)) throw new RuntimeFailure('invalid_arguments', 'An Apple Music id is the numeric segment of a music.apple.com link.', 400);
    if (url && !appleMusicId(url)) throw new RuntimeFailure('invalid_arguments', 'An Apple Music url must be a music.apple.com link ending in its numeric id.', 400);
    if (id) query.set('id', id); else query.set('url', url);
  }
  const address = `${SOCIALCRAWL_ORIGIN}${path}?${query}`;
  if (address.includes(key) || query.has('cursor') || query.has('offset')) throw new RuntimeFailure('invalid_arguments', 'The SocialCrawl key cannot appear in the request URL.', 400);
  const network = (transport ?? ((endpoint, origins, headers) => createSafeTransport(endpoint, origins, headers, 20000)))(SOCIALCRAWL_ORIGIN, [SOCIALCRAWL_ORIGIN], { 'x-api-key': key });
  try {
    const response = await network.fetch(address, { method: 'GET', headers: { Accept: 'application/json' } });
    const parsed = envelope(await response.json().catch(() => null));
    return { path, success: parsed.success, data: parsed.data, creditsUsed: parsed.creditsUsed, requestId: parsed.requestId, errorType: typeof parsed.errorType === 'string' ? parsed.errorType : null };
  } finally { await network.close(); }
}
