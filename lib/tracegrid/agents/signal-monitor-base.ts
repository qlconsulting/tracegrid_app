import { providerDefinition, providerSecretAliases } from '../provider-catalog';
import { createSafeTransport, type SafeTransport } from '../runtime/network';
import { RuntimeFailure } from '../runtime/contracts';

/** Public social monitoring. The conductor calls this agent Signal Monitor. */
export const SIGNAL_MONITOR_AGENT_ID = 'a4';
const SOCIALCRAWL_ORIGIN = 'https://www.socialcrawl.dev';
const PAGE_LIMIT = 10;

/**
 * Profile post lists confirmed from the public platform catalogues linked by
 * https://www.socialcrawl.dev/llms.txt. The utility endpoint requires x-api-key and was not called without one.
 */
export const SOCIAL_CRAWL_POST_LISTS = {
  tiktok: '/v1/tiktok/profile/videos',
  instagram: '/v1/instagram/profile/posts',
  youtube: '/v1/youtube/channel/videos',
  twitter: '/v1/twitter/user/tweets',
} as const;
export type SocialCrawlPlatform = keyof typeof SOCIAL_CRAWL_POST_LISTS;

const PLATFORM_NAMES: Record<string, SocialCrawlPlatform> = { tiktok: 'tiktok', instagram: 'instagram', youtube: 'youtube', twitter: 'twitter', x: 'twitter' };

export type SignalBaseSlot = {
  name: 'creator insights' | 'social crawl' | 'scrape creators';
  defined: boolean;
  providerId?: string;
  endpoint?: string;
  authHeader?: string;
  authAlias?: string;
  note: string;
};

function definedProvider(id: string, name: SignalBaseSlot['name'], note: string): SignalBaseSlot {
  const provider = providerDefinition(id);
  if (!provider) return { name, defined: false, note: `No provider ${id} is registered.` };
  const alias = providerSecretAliases(id)[0];
  return { name, defined: true, providerId: provider.id, endpoint: provider.endpoint, authHeader: id === 'scrapecreators-mcp' ? 'x-api-key' : 'Authorization', ...(alias ? { authAlias: alias } : {}), note };
}

/** Creator insights and scrape creators stay the registered MCP connections. Social crawl is SocialCrawl's confirmed post lists. */
export function signalMonitorBaseSlots(): SignalBaseSlot[] {
  return [
    definedProvider('creator-insights-mcp', 'creator insights', 'Creator Insights MCP is registered. Its tools appear after authenticated discovery, so no fixed request body is registered.'),
    { name: 'social crawl', defined: true, endpoint: SOCIALCRAWL_ORIGIN, authHeader: 'x-api-key', authAlias: 'SOCIALCRAWL_API_KEY', note: 'Public posts use the confirmed profile post list for each platform the mission names.' },
    definedProvider('scrapecreators-mcp', 'scrape creators', 'ScrapeCreators MCP is registered. Its tools appear after discovery and are not pre-registered, so no fixed request body is sent.'),
  ];
}

export type SocialCrawlPage = { post: unknown; author: unknown };
export type SocialCrawlCall = { platform: SocialCrawlPlatform; path: string; status: number; success: boolean | null; errorType: string | null; creditsUsed: unknown; requestId: unknown; posts: SocialCrawlPage[] };

export type SignalMonitorBaseResult = {
  agentId: typeof SIGNAL_MONITOR_AGENT_ID;
  slots: SignalBaseSlot[];
  calls: SocialCrawlCall[];
  followOn: true;
  mcpToolIds: readonly string[];
};

export type SignalTransport = (endpoint: string, allowedOrigins: readonly string[], headers: Record<string, string>) => SafeTransport;

function namedPlatforms(names: readonly string[]): SocialCrawlPlatform[] {
  const chosen: SocialCrawlPlatform[] = [];
  for (const name of names) {
    const platform = PLATFORM_NAMES[name.trim().toLowerCase()];
    if (platform && !chosen.includes(platform)) chosen.push(platform);
  }
  return chosen;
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

async function crawlPlatform(platform: SocialCrawlPlatform, handle: string, key: string, transport: SignalTransport): Promise<SocialCrawlCall> {
  const path = SOCIAL_CRAWL_POST_LISTS[platform];
  const posts: SocialCrawlPage[] = [];
  let cursor: string | null = null;
  let status = 0;
  let success: boolean | null = null;
  let errorType: string | null = null;
  let creditsUsed: unknown = null;
  let requestId: unknown = null;
  for (let page = 0; page < PAGE_LIMIT; page++) {
    const query = new URLSearchParams({ handle });
    if (cursor) query.set('cursor', cursor);
    const url = `${SOCIALCRAWL_ORIGIN}${path}?${query}`;
    if (url.includes(key)) throw new RuntimeFailure('invalid_arguments', 'The SocialCrawl key cannot appear in the request URL.', 400);
    const network = transport(SOCIALCRAWL_ORIGIN, [SOCIALCRAWL_ORIGIN], { 'x-api-key': key });
    try {
      const response = await network.fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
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
    } finally {
      await network.close();
    }
  }
  return { platform, path, status, success, errorType, creditsUsed, requestId, posts };
}

/** Base order: creator insights, social crawl, scrape creators. Follow-on tools still run after a successful crawl. */
export async function runSignalMonitorBase(input: { mcpToolIds?: readonly string[]; handle?: string; platforms?: readonly string[]; apiKey?: string; transport?: SignalTransport } = {}): Promise<SignalMonitorBaseResult> {
  const slots = signalMonitorBaseSlots();
  const handle = handleOf(input.handle);
  const platforms = namedPlatforms(input.platforms ?? []);
  const key = input.apiKey?.trim() ?? '';
  const calls: SocialCrawlCall[] = [];
  if (handle && platforms.length && key && !/[\r\n]/.test(key)) {
    const transport = input.transport ?? ((endpoint, origins, headers) => createSafeTransport(endpoint, origins, headers, 20000));
    for (const platform of platforms) calls.push(await crawlPlatform(platform, handle, key, transport));
  }
  return { agentId: SIGNAL_MONITOR_AGENT_ID, slots, calls, followOn: true, mcpToolIds: input.mcpToolIds ?? [] };
}
