import { SCRAPE_CREATORS_BASE_SEARCH_PATHS } from '../analyst/social-research/provider';
import { invokePublicPageBaseTool, PUBLIC_PAGE_BASE_NAMES, type PublicPageBaseName, type PublicPageJob, type InitialTransportFactory } from './public-page-initial';
import { runSignalMonitorBase, SOCIAL_CRAWL_POST_LISTS, type SignalTransport } from './signal-monitor-base';
import { createSafeTransport } from '../runtime/network';
import { RuntimeFailure } from '../runtime/contracts';

/**
 * Base APIs for a3 and a4, invoked by name.
 * MCP discovery is not the source of this list. Supplemental tools stay on the MCP assignment.
 * The SocialCrawl and Scrape Creators commander catalogs are not base tools.
 */
export const CREATOR_INSIGHTS_BASE_GAP = 'Creator Insights has no tool name or request schema in the repo or in twelve-agents.md. A direct base call is unset. creator-insights-mcp remains a supplemental MCP connection at https://api.creatorinsights.in/mcp.';

export type BaseToolRecord = {
  agentId: 'a3' | 'a4';
  name: string;
  order: number;
  method: string;
  target: string;
};

const socialFeeds = (Object.keys(SOCIAL_CRAWL_POST_LISTS) as (keyof typeof SOCIAL_CRAWL_POST_LISTS)[]).map(platform => ({
  agentId: 'a4' as const,
  name: `socialcrawl-${platform}`,
  order: 2,
  method: 'GET',
  target: `https://www.socialcrawl.dev${SOCIAL_CRAWL_POST_LISTS[platform]}`,
}));

const scrapeSearches = (Object.entries(SCRAPE_CREATORS_BASE_SEARCH_PATHS) as [keyof typeof SCRAPE_CREATORS_BASE_SEARCH_PATHS, string][]).map(([platform, path]) => ({
  agentId: 'a4' as const,
  name: `scrapecreators-${platform}-search`,
  order: 3,
  method: 'GET',
  target: `https://api.scrapecreators.com${path}`,
}));

const pageTargets: Record<PublicPageBaseName, { order: number; method: string; target: string }> = {
  'rtrvr-scrape': { order: 1, method: 'POST', target: 'https://api.rtrvr.ai/scrape' },
  'rtrvr-signed-in': { order: 1, method: 'POST', target: 'https://mcp.rtrvr.ai/' },
  'rtrvr-agent': { order: 1, method: 'POST', target: 'https://api.rtrvr.ai/agent' },
  'notte-scrape': { order: 2, method: 'POST', target: 'https://api.notte.cc/scrape' },
  'notte-search': { order: 2, method: 'POST', target: 'https://api.notte.cc/search' },
  'notte-audit': { order: 2, method: 'GET', target: 'https://api.notte.cc/audit-events' },
  'search1-crawl': { order: 3, method: 'POST', target: 'https://api.search1api.com/crawl' },
  'search1-screenshot': { order: 3, method: 'POST', target: 'https://api.search1api.com/screenshot' },
  'search1-trending': { order: 3, method: 'POST', target: 'https://api.search1api.com/trending' },
  'search1-sitemap': { order: 3, method: 'POST', target: 'https://api.search1api.com/sitemap' },
  'search1-ask': { order: 3, method: 'POST', target: 'https://api.search1api.com/ask' },
  'search1-search': { order: 3, method: 'POST', target: 'https://api.search1api.com/search' },
  'search1-news': { order: 3, method: 'POST', target: 'https://api.search1api.com/news' },
};

export const REGISTERED_BASE_TOOLS: readonly BaseToolRecord[] = [
  ...PUBLIC_PAGE_BASE_NAMES.map(name => ({ agentId: 'a3' as const, name, ...pageTargets[name] })),
  ...socialFeeds,
  ...scrapeSearches,
];

export const UNSET_BASE_TOOLS = [
  { agentId: 'a4' as const, name: 'creator insights', order: 1, gap: CREATOR_INSIGHTS_BASE_GAP },
];

/** Supplemental tool ids stay the MCP assignment. This list is not derived from the base catalog. */
export function supplementalMcpTools(mcpToolIds: readonly string[]): readonly string[] {
  return mcpToolIds;
}

export type ScrapeCreatorsSearchTransport = (endpoint: string, allowedOrigins: readonly string[], headers: Record<string, string>, timeoutMs: number) => { fetch: typeof fetch; close: () => Promise<void> };

const SCRAPE_ORIGIN = 'https://api.scrapecreators.com';

function scrapeQuery(platform: keyof typeof SCRAPE_CREATORS_BASE_SEARCH_PATHS, query: string, timeframeDays: number): URLSearchParams {
  const params = new URLSearchParams();
  params.set('query', query);
  const days = timeframeDays;
  if (platform === 'reddit') {
    params.set('filter', 'posts');
    params.set('sort', 'new');
    params.set('timeframe', days <= 1 ? 'day' : days <= 7 ? 'week' : days <= 30 ? 'month' : 'year');
  } else if (platform === 'youtube') {
    params.set('type', 'videos');
    params.set('uploadDate', days <= 1 ? 'today' : days <= 7 ? 'this_week' : days <= 30 ? 'this_month' : 'this_year');
  } else if (platform === 'tiktok') {
    params.set('sort_by', 'date-posted');
    params.set('date_posted', days <= 1 ? 'yesterday' : days <= 7 ? 'this-week' : days <= 30 ? 'this-month' : days <= 90 ? 'last-3-months' : days <= 180 ? 'last-6-months' : 'all-time');
  } else params.set('date_posted', platform === 'linkedin' && days <= 1 ? 'last-day' : days <= 7 ? 'last-week' : days <= 30 ? 'last-month' : 'last-year');
  return params;
}

/** One named base call. Creator Insights cannot be invoked. Commander catalogs are not names here. */
export async function invokeRegisteredBaseTool(name: string, input: {
  job?: PublicPageJob;
  authorization?: { rtrvr: string; notte: string; search1: string };
  pageTransport?: InitialTransportFactory;
  handle?: string;
  boardUrl?: string;
  socialKey?: string;
  socialTransport?: SignalTransport;
  query?: string;
  timeframeDays?: number;
  scrapeKey?: string;
  scrapeTransport?: ScrapeCreatorsSearchTransport;
} = {}): Promise<{ name: string; calls: { method: string; url: string }[]; supplemental: readonly string[] }> {
  if (name === 'creator insights') throw new RuntimeFailure('tool_unavailable', CREATOR_INSIGHTS_BASE_GAP, 409);
  if ((PUBLIC_PAGE_BASE_NAMES as readonly string[]).includes(name)) {
    if (!input.job || !input.authorization) throw new RuntimeFailure('invalid_arguments', `${name} needs a job and authorization.`, 400);
    const result = await invokePublicPageBaseTool(name as PublicPageBaseName, { job: input.job, authorization: input.authorization, transport: input.pageTransport });
    return { name, calls: result.calls.map(call => ({ method: call.method, url: call.url })), supplemental: [] };
  }
  if (name.startsWith('socialcrawl-')) {
    const platform = name.slice('socialcrawl-'.length);
    if (!(platform in SOCIAL_CRAWL_POST_LISTS)) throw new RuntimeFailure('invalid_arguments', `${name} is not a SocialCrawl post feed.`, 400);
    const result = await runSignalMonitorBase({ platforms: [platform], handle: input.handle, boardUrl: input.boardUrl, apiKey: input.socialKey, transport: input.socialTransport, mcpToolIds: [] });
    // The crawl reports a request that failed without an answer instead of throwing; a registered tool call still surfaces it.
    const failed = result.calls.find(call => call.failure);
    if (failed) throw new RuntimeFailure(failed.failure === 'timeout' || failed.failure === 'dropped' ? 'timeout' : failed.failure === 'refused' ? 'permission_denied' : 'provider_error', `${name} did not get a confirmed answer.`, failed.failure === 'refused' ? 403 : 502);
    return { name, calls: result.calls.map(call => ({ method: 'GET', url: `https://www.socialcrawl.dev${call.path}` })), supplemental: supplementalMcpTools([]) };
  }
  const scrapePlatform = (Object.keys(SCRAPE_CREATORS_BASE_SEARCH_PATHS) as (keyof typeof SCRAPE_CREATORS_BASE_SEARCH_PATHS)[]).find(platform => name === `scrapecreators-${platform}-search`);
  if (scrapePlatform) {
    const key = input.scrapeKey?.trim() ?? '';
    if (!key || /[\r\n]/.test(key)) throw new RuntimeFailure('authentication_required', 'The Scrape Creators credential is not available in this app runtime.', 401);
    const params = scrapeQuery(scrapePlatform, input.query ?? '', input.timeframeDays ?? 7);
    const path = SCRAPE_CREATORS_BASE_SEARCH_PATHS[scrapePlatform];
    const address = `${SCRAPE_ORIGIN}${path}?${params}`;
    if (address.includes(key)) throw new RuntimeFailure('invalid_arguments', 'The Scrape Creators key cannot appear in the request URL.', 400);
    const network = (input.scrapeTransport ?? ((endpoint, origins, headers, timeoutMs) => createSafeTransport(endpoint, origins, headers, timeoutMs)))(SCRAPE_ORIGIN, [SCRAPE_ORIGIN], { 'x-api-key': key }, 20000);
    try {
      await network.fetch(address, { method: 'GET', headers: { Accept: 'application/json' } });
    } finally {
      await network.close();
    }
    return { name, calls: [{ method: 'GET', url: address }], supplemental: [] };
  }
  throw new RuntimeFailure('tool_unavailable', `${name} is not a registered base tool.`, 409);
}
