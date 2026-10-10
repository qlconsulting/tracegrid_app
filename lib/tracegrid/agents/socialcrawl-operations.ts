import { randomUUID } from 'node:crypto';
import { createSafeTransport, type SafeTransport } from '../runtime/network';
import { RuntimeFailure } from '../runtime/contracts';

/**
 * Commander-selectable SocialCrawl operations.
 * A mission asks for one shape. These calls are not part of runPublicPageInitial or runSignalMonitorBase,
 * and a successful base result does not continue into this catalog.
 */
export const SOCIALCRAWL_ORIGIN = 'https://www.socialcrawl.dev';

/** Withdrawn, retired, or absent. Never requested. */
export const SOCIALCRAWL_REFUSED_PATHS = [
  '/v1/polymarket/search',
  '/v1/naver/shop/search',
  '/v1/naver/book/search',
  '/v1/naver/doc/search',
] as const;

const PAGE_TYPES = ['news', 'blogs', 'ecommerce', 'message-boards', 'organization'] as const;
const TIMEFRAMES = ['past_hour', 'past_4_hours', 'past_day', 'past_7_days', 'past_30_days', 'past_90_days', 'past_12_months', 'past_5_years'] as const;
const MULTI_PLATFORMS = ['tiktok', 'instagram', 'youtube', 'reddit', 'threads', 'twitter', 'facebook', 'linkedin'] as const;
const MULTI_NEXT: Record<(typeof MULTI_PLATFORMS)[number], string> = {
  tiktok: '/v1/tiktok/search',
  instagram: '/v1/instagram/search/reels',
  youtube: '/v1/youtube/search',
  reddit: '/v1/reddit/search',
  threads: '/v1/threads/search',
  twitter: '/v1/twitter/search/tweets',
  facebook: '/v1/facebook/search/posts',
  linkedin: '/v1/linkedin/search/posts',
};
const NAVER_CORPORA = {
  blog: '/v1/naver/blog/search',
  cafearticle: '/v1/naver/cafearticle/search',
  kin: '/v1/naver/kin/search',
  news: '/v1/naver/news/search',
  webkr: '/v1/naver/webkr/search',
  encyc: '/v1/naver/encyc/search',
  image: '/v1/naver/image/search',
  local: '/v1/naver/local/search',
} as const;
const BRIEF_CORPORA = ['news', 'blog', 'cafearticle', 'kin', 'webkr'] as const;
const GITHUB_URL_PATHS = {
  'github-repo': '/v1/github/repo',
  'github-readme': '/v1/github/repo/readme',
  'github-releases': '/v1/github/repo/releases',
  'github-issues': '/v1/github/repo/issues',
  'github-issue': '/v1/github/issue',
  'github-issue-comments': '/v1/github/issue/comments',
} as const;

export const SOCIALCRAWL_COMMAND_OPERATIONS = [
  { shape: 'content-summary', method: 'GET', path: '/v1/content_analysis/summary' },
  { shape: 'content-search', method: 'GET', path: '/v1/content_analysis/search' },
  { shape: 'content-sentiment', method: 'GET', path: '/v1/content_analysis/sentiment' },
  { shape: 'content-rating-distribution', method: 'GET', path: '/v1/content_analysis/rating-distribution' },
  { shape: 'content-phrase-trends', method: 'GET', path: '/v1/content_analysis/phrase-trends' },
  { shape: 'content-category-trends', method: 'GET', path: '/v1/content_analysis/category-trends' },
  { shape: 'content-taxonomy', method: 'GET', path: '/v1/content_analysis/categories' },
  { shape: 'web-sync', method: 'GET', path: '/v1/web/map' },
  { shape: 'web-search', method: 'GET', path: '/v1/web/search' },
  { shape: 'web-crawl', method: 'POST', path: '/v1/web/crawl' },
  { shape: 'web-batch-scrape', method: 'POST', path: '/v1/web/batch-scrape' },
  { shape: 'web-agent', method: 'POST', path: '/v1/web/agent' },
  { shape: 'web-parse', method: 'POST', path: '/v1/web/parse' },
  { shape: 'web-job', method: 'GET', path: '/v1/web/jobs/{job_id}' },
  { shape: 'web-cancel', method: 'DELETE', path: '/v1/web/jobs/{job_id}' },
  { shape: 'polymarket-research', method: 'GET', path: '/v1/polymarket/research' },
  { shape: 'github-profile', method: 'GET', path: '/v1/github/profile' },
  { shape: 'github-repos', method: 'GET', path: '/v1/github/profile/repos' },
  { shape: 'github-velocity', method: 'GET', path: '/v1/github/user/profile-velocity' },
  { shape: 'github-dossier', method: 'GET', path: '/v1/github/repo/dossier' },
  { shape: 'github-top-issues', method: 'GET', path: '/v1/github/repo/top-issues' },
  { shape: 'github-repo', method: 'GET', path: '/v1/github/repo' },
  { shape: 'github-readme', method: 'GET', path: '/v1/github/repo/readme' },
  { shape: 'github-releases', method: 'GET', path: '/v1/github/repo/releases' },
  { shape: 'github-issues', method: 'GET', path: '/v1/github/repo/issues' },
  { shape: 'github-issue', method: 'GET', path: '/v1/github/issue' },
  { shape: 'github-issue-comments', method: 'GET', path: '/v1/github/issue/comments' },
  { shape: 'hn-search', method: 'GET', path: '/v1/hackernews/search' },
  { shape: 'hn-story', method: 'GET', path: '/v1/hackernews/story' },
  { shape: 'hn-comments', method: 'GET', path: '/v1/hackernews/story/comments' },
  { shape: 'hn-profile', method: 'GET', path: '/v1/hackernews/profile' },
  { shape: 'tavily-search', method: 'GET', path: '/v1/tavily/search' },
  { shape: 'tavily-extract', method: 'GET', path: '/v1/tavily/extract' },
  { shape: 'tavily-map', method: 'GET', path: '/v1/tavily/map' },
  { shape: 'tavily-crawl', method: 'GET', path: '/v1/tavily/crawl' },
  { shape: 'perplexity-research', method: 'GET', path: '/v1/perplexity/research' },
  { shape: 'prism-answers', method: 'GET', path: '/v1/prism/answers' },
  { shape: 'naver-corpus', method: 'GET', path: '/v1/naver/blog/search' },
  { shape: 'naver-brief', method: 'GET', path: '/v1/naver/brief' },
  { shape: 'naver-search-trend', method: 'GET', path: '/v1/naver/search-trend' },
  { shape: 'naver-shopping-category', method: 'GET', path: '/v1/naver/shopping-insight/category' },
  { shape: 'naver-shopping-keyword', method: 'GET', path: '/v1/naver/shopping-insight/keyword' },
  { shape: 'naver-adult', method: 'GET', path: '/v1/naver/adult' },
  { shape: 'google-trends-trending', method: 'GET', path: '/v1/google_trends/trending' },
  { shape: 'google-trends-explore', method: 'GET', path: '/v1/google_trends/explore' },
  { shape: 'google-trends-rising', method: 'GET', path: '/v1/google_trends/rising' },
  { shape: 'google-news', method: 'GET', path: '/v1/google_news/search' },
  { shape: 'google-search', method: 'GET', path: '/v1/google/search' },
  { shape: 'google-advertisers', method: 'GET', path: '/v1/google/adlibrary/advertisers/search' },
  { shape: 'google-company-ads', method: 'GET', path: '/v1/google/company/ads' },
  { shape: 'google-ad', method: 'GET', path: '/v1/google/ad' },
  { shape: 'google-business-info', method: 'GET', path: '/v1/google/business/info' },
  { shape: 'google-business-reviews', method: 'GET', path: '/v1/google/business/extended-reviews' },
  { shape: 'google-business-questions', method: 'GET', path: '/v1/google/business/questions' },
  { shape: 'google-business-updates', method: 'GET', path: '/v1/google/business/updates' },
  { shape: 'google-hotels-search', method: 'GET', path: '/v1/google/hotels/search' },
  { shape: 'google-hotels-info', method: 'GET', path: '/v1/google/hotels/info' },
  { shape: 'search-everywhere', method: 'GET', path: '/v1/search/everywhere' },
  { shape: 'search-forums', method: 'GET', path: '/v1/search/forums' },
  { shape: 'search-creators', method: 'GET', path: '/v1/search/creators' },
  { shape: 'search-news', method: 'GET', path: '/v1/search/news' },
  { shape: 'search-multi', method: 'GET', path: '/v1/search/multi' },
] as const;

export type SocialCrawlShape = typeof SOCIALCRAWL_COMMAND_OPERATIONS[number]['shape']
  | 'polymarket-search' | 'naver-retired' | 'google-finance';

type Query = Record<string, string>;
type Step = { method: 'GET' | 'POST' | 'DELETE'; path: string; query?: Query; body?: Record<string, unknown>; headers?: Record<string, string>; timeoutMs?: number; accept?: string };

export type SocialCrawlRequest =
  | { shape: 'content-summary' | 'content-search' | 'content-sentiment' | 'content-rating-distribution'; keyword: string; pageType?: string; filters?: unknown; cursor?: string }
  | { shape: 'content-phrase-trends'; keyword: string; dateFrom: string; dateTo?: string; dateGroup?: 'day' | 'week' | 'month'; pageType?: string; filters?: unknown }
  | { shape: 'content-category-trends'; categoryCode: string; dateFrom: string; dateTo?: string; dateGroup?: 'day' | 'week' | 'month'; filters?: unknown }
  | { shape: 'content-taxonomy' }
  | { shape: 'web-sync'; url: string; read: 'scrape' | 'extract'; schema?: string; prompt?: string; proxy?: 'basic' | 'auto' | 'enhanced'; pdfParse?: boolean }
  | { shape: 'web-search'; query: string; limit?: number; includeContent?: boolean }
  | { shape: 'web-crawl'; url: string; limit?: number; mappedLinks?: number; idempotencyKey?: string }
  | { shape: 'web-batch-scrape'; urls: string[]; idempotencyKey?: string }
  | { shape: 'web-agent'; url: string; prompt: string }
  | { shape: 'web-parse'; file: string; filename?: string }
  | { shape: 'web-job' | 'web-cancel'; jobId: string }
  | { shape: 'polymarket-research'; query: string; limit?: number }
  | { shape: 'polymarket-search' }
  | { shape: 'github-profile' | 'github-repos' | 'github-velocity'; handle: string; page?: number; perPage?: number }
  | { shape: 'github-dossier' | 'github-top-issues' | 'github-repo' | 'github-readme' | 'github-releases' | 'github-issues' | 'github-issue' | 'github-issue-comments'; url: string; page?: number; perPage?: number }
  | { shape: 'hn-search'; query: string; page?: number; tags?: string }
  | { shape: 'hn-story' | 'hn-comments'; objectId: string }
  | { shape: 'hn-profile'; handle: string }
  | { shape: 'tavily-search'; query: string }
  | { shape: 'tavily-extract'; urls: string }
  | { shape: 'tavily-map' | 'tavily-crawl'; url: string }
  | { shape: 'perplexity-research' | 'prism-answers'; query: string }
  | { shape: 'naver-corpus'; corpus: keyof typeof NAVER_CORPORA; query: string; display?: number; start?: number; sort?: string }
  | { shape: 'naver-brief'; query: string; corpora?: string }
  | { shape: 'naver-search-trend'; keywords?: string; groups?: string; ages?: string }
  | { shape: 'naver-shopping-category'; categoryCode: string; ages?: string }
  | { shape: 'naver-shopping-keyword'; categoryCode: string; keyword: string; ages?: string }
  | { shape: 'naver-adult'; query: string }
  | { shape: 'naver-retired'; path: string }
  | { shape: 'google-trends-trending'; location: string; timeframe?: string; keyword?: string }
  | { shape: 'google-trends-explore'; keywords: string; location?: string; timeframe?: string }
  | { shape: 'google-trends-rising'; keyword: string; location?: string; timeframe?: string }
  | { shape: 'google-news'; keyword: string; depth?: number; publisher?: string; from?: string; to?: string; locationCoordinate?: string; timeRange?: string }
  | { shape: 'google-search'; query: string }
  | { shape: 'google-advertisers'; query: string }
  | { shape: 'google-company-ads'; domain?: string; advertiserId?: string }
  | { shape: 'google-ad'; url: string }
  | { shape: 'google-business-info' | 'google-business-reviews' | 'google-business-questions'; keyword?: string; cid?: string; placeId?: string }
  | { shape: 'google-business-updates'; keyword?: string; cid?: string; placeId?: string }
  | { shape: 'google-hotels-search'; keyword: string }
  | { shape: 'google-hotels-info'; hotelIdentifier: string }
  | { shape: 'google-finance'; path?: string }
  | { shape: 'search-everywhere'; query: string; sources?: string; exclude?: string; lookbackDays?: number; fromDate?: string; toDate?: string; stream?: boolean }
  | { shape: 'search-forums' | 'search-creators'; query: string; brief?: string }
  | { shape: 'search-news'; query: string; engines?: string; publisher?: string; from?: string; to?: string; maxLegs?: number }
  | { shape: 'search-multi'; query: string; platforms?: string; cursor?: string; next?: { platform: string; cursor: string } };

export type SocialCrawlTransport = (endpoint: string, allowedOrigins: readonly string[], headers: Record<string, string>, timeoutMs: number) => SafeTransport;
export type SocialCrawlCall = { method: string; path: string; status: number; success: boolean | null; data: unknown; creditsUsed: unknown; requestId: unknown; errorType: string | null };
export type SocialCrawlOperationResult = { calls: SocialCrawlCall[]; followCatalog: false };

function fail(message: string, status = 400): never {
  throw new RuntimeFailure('invalid_arguments', message, status);
}

/** Finance, withdrawn Polymarket search, retired Naver corpora, and job error logs are not operations. */
export function refuseSocialCrawlPath(path: string): void {
  const bare = path.split('?')[0];
  if (bare === '/v1/finance' || bare.startsWith('/v1/finance/')) fail('Google Finance lists no endpoints.');
  if (bare.includes('/jobs/') && bare.endsWith('/errors')) fail('Job error logs are not an operation.');
  if ((SOCIALCRAWL_REFUSED_PATHS as readonly string[]).includes(bare)) fail(`${bare} is withdrawn or retired and is not called.`);
}

function hangul(value: string): boolean {
  return /[\uac00-\ud7af]/.test(value);
}

function isoDay(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) fail('A trend date is yyyy-mm-dd.');
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) fail('A trend date is yyyy-mm-dd.');
  return date.getTime();
}

function bucketable(dateFrom: string, dateTo: string | undefined, group: 'day' | 'week' | 'month'): void {
  const end = dateTo ?? new Date().toISOString().slice(0, 10);
  const startMs = isoDay(dateFrom);
  const endMs = isoDay(end);
  const days = Math.round((endMs - startMs) / 86400000) + 1;
  const minimum = group === 'day' ? 1 : group === 'week' ? 7 : 28;
  if (endMs < startMs || days < minimum) fail('phrase-trends and category-trends reject an unbucketable range before billing.');
}

function pageType(value?: string): string | undefined {
  if (!value) return undefined;
  const parts = value.split(',').map(item => item.trim()).filter(Boolean);
  if (!parts.length || parts.some(item => !(PAGE_TYPES as readonly string[]).includes(item))) fail('page_type is news, blogs, ecommerce, message-boards, or organization.');
  return parts.join(',');
}

function filters(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 8) fail('filters is a JSON array of up to 8 conditions.');
  return JSON.stringify(value);
}

function timeframe(value?: string): string | undefined {
  if (!value) return undefined;
  if (!(TIMEFRAMES as readonly string[]).includes(value)) fail('timeframe is one of the eight Google Trends presets.');
  return value;
}

function githubUrl(value: string): string {
  let url: URL;
  try { url = new URL(value); } catch { fail('A GitHub url is an https://github.com link.'); }
  if (url.protocol !== 'https:' || url.hostname !== 'github.com') fail('A GitHub url is an https://github.com link.');
  return url.toString();
}

function githubHandle(value: string): string {
  const handle = value.trim().replace(/^@/, '');
  if (!handle || /[/\s]/.test(handle)) fail('GitHub profile calls take a handle.');
  return handle;
}

function pageQuery(page?: number, perPage?: number): Query {
  const pageNo = page ?? 1;
  const size = perPage ?? 30;
  if (!Number.isInteger(pageNo) || pageNo < 1) fail('GitHub page starts at 1.');
  if (!Number.isInteger(size) || size < 1 || size > 100) fail('GitHub per_page is 1 to 100.');
  return { page: String(pageNo), per_page: String(size) };
}

function ages(value: string | undefined, allowed: readonly string[], label: string): string | undefined {
  if (!value) return undefined;
  const parts = value.split(',').map(item => item.trim()).filter(Boolean);
  if (!parts.length || parts.some(item => !allowed.includes(item))) fail(label);
  return parts.join(',');
}

function businessQuery(request: { keyword?: string; cid?: string; placeId?: string }, allowPlace: boolean): Query {
  if (!allowPlace && request.placeId) fail('Business updates take keyword or cid, not place_id.');
  const keyword = request.keyword?.trim();
  const cid = request.cid?.trim();
  const placeId = allowPlace ? request.placeId?.trim() : undefined;
  if ([keyword, cid, placeId].filter(Boolean).length !== 1) fail(allowPlace ? 'Business reads take keyword, cid, or place_id.' : 'Business updates take keyword or cid.');
  return { ...(keyword ? { keyword } : {}), ...(cid ? { cid } : {}), ...(placeId ? { place_id: placeId } : {}) };
}

function crawlLimit(limit?: number, mappedLinks?: number): number {
  if (mappedLinks !== undefined) {
    if (!Number.isInteger(mappedLinks) || mappedLinks < 1) fail('A crawl limit comes from the map.');
    return Math.min(mappedLinks, 10000);
  }
  if (limit === undefined) return 10;
  if (limit === 1000) fail('Do not submit a 1000-page crawl without the map count.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 10000) fail('Crawl limit is 1 to 10000.');
  return limit;
}

function contentQuery(request: { keyword?: string; pageType?: string; filters?: unknown; cursor?: string }, path: string): Query {
  const query: Query = {};
  if (request.keyword) query.keyword = request.keyword.trim().slice(0, 300);
  const kind = pageType(request.pageType);
  const expression = filters(request.filters);
  if (kind) query.page_type = kind;
  if (expression) query.filters = expression;
  if (request.cursor) {
    if (path !== '/v1/content_analysis/search') fail('Only content analysis search paginates.');
    query.cursor = request.cursor;
  }
  return query;
}

function stepsFor(request: SocialCrawlRequest): Step[] {
  switch (request.shape) {
    case 'polymarket-search':
      refuseSocialCrawlPath('/v1/polymarket/search');
      return [];
    case 'naver-retired':
      refuseSocialCrawlPath(request.path);
      return [];
    case 'google-finance':
      refuseSocialCrawlPath(request.path ?? '/v1/finance/quote');
      return [];
    case 'content-summary':
    case 'content-sentiment':
    case 'content-rating-distribution':
    case 'content-search': {
      if (!request.keyword.trim()) fail('Content analysis needs a keyword.');
      const path = request.shape === 'content-summary' ? '/v1/content_analysis/summary' : request.shape === 'content-search' ? '/v1/content_analysis/search' : request.shape === 'content-sentiment' ? '/v1/content_analysis/sentiment' : '/v1/content_analysis/rating-distribution';
      const follow = { method: 'GET' as const, path, query: contentQuery(request, path) };
      if (request.shape !== 'content-summary' && !request.cursor) return [{ method: 'GET', path: '/v1/content_analysis/summary', query: contentQuery({ keyword: request.keyword, pageType: request.pageType, filters: request.filters }, '/v1/content_analysis/summary') }, follow];
      return [follow];
    }
    case 'content-phrase-trends': {
      if (!request.keyword.trim() || !request.dateFrom) fail('phrase-trends needs a keyword and date_from.');
      bucketable(request.dateFrom, request.dateTo, request.dateGroup ?? 'month');
      const query = { ...contentQuery(request, '/v1/content_analysis/phrase-trends'), date_from: request.dateFrom, ...(request.dateTo ? { date_to: request.dateTo } : {}), ...(request.dateGroup ? { date_group: request.dateGroup } : {}) };
      return [{ method: 'GET', path: '/v1/content_analysis/summary', query: contentQuery(request, '/v1/content_analysis/summary') }, { method: 'GET', path: '/v1/content_analysis/phrase-trends', query }];
    }
    case 'content-category-trends': {
      if (!request.categoryCode.trim() || !request.dateFrom) fail('category-trends needs category_code and date_from.');
      bucketable(request.dateFrom, request.dateTo, request.dateGroup ?? 'month');
      return [{ method: 'GET', path: '/v1/content_analysis/category-trends', query: { category_code: request.categoryCode.trim(), date_from: request.dateFrom, ...(request.dateTo ? { date_to: request.dateTo } : {}), ...(request.dateGroup ? { date_group: request.dateGroup } : {}), ...(filters(request.filters) ? { filters: filters(request.filters)! } : {}) } }];
    }
    case 'content-taxonomy':
      return ['/v1/content_analysis/categories', '/v1/content_analysis/languages', '/v1/content_analysis/locations', '/v1/content_analysis/filters'].map(path => ({ method: 'GET' as const, path }));
    case 'web-sync': {
      if (request.read === 'extract' && !request.schema?.trim() && !request.prompt?.trim()) fail('Web extract needs schema or prompt.');
      const read: Step = request.read === 'scrape'
        ? { method: 'GET', path: '/v1/web/scrape', query: { url: request.url, ...(request.proxy ? { proxy: request.proxy } : {}), ...(request.pdfParse ? { pdf_parse: 'true' } : {}) } }
        : { method: 'GET', path: '/v1/web/extract', query: { url: request.url, ...(request.schema ? { schema: request.schema } : {}), ...(request.prompt ? { prompt: request.prompt } : {}) } };
      return [{ method: 'GET', path: '/v1/web/map', query: { url: request.url } }, read];
    }
    case 'web-search': {
      const limit = request.limit ?? 10;
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) fail('Web search limit is 1 to 100.');
      return [{ method: 'GET', path: '/v1/web/search', query: { query: request.query, limit: String(limit), ...(request.includeContent ? { include_content: 'true' } : {}) } }];
    }
    case 'web-crawl':
      return [{ method: 'POST', path: '/v1/web/crawl', body: { url: request.url, limit: crawlLimit(request.limit, request.mappedLinks) }, headers: { 'Idempotency-Key': request.idempotencyKey?.trim() || randomUUID() } }];
    case 'web-batch-scrape':
      if (!request.urls.length) fail('Batch scrape needs the URL list.');
      return [{ method: 'POST', path: '/v1/web/batch-scrape', body: { urls: request.urls }, headers: { 'Idempotency-Key': request.idempotencyKey?.trim() || randomUUID() } }];
    case 'web-agent':
      if (!request.prompt.trim()) fail('A web agent needs a click-path prompt.');
      return [{ method: 'POST', path: '/v1/web/agent', body: { url: request.url, prompt: request.prompt } }];
    case 'web-parse':
      if (!request.file.trim()) fail('Web parse runs only when the file is in hand.');
      return [{ method: 'POST', path: '/v1/web/parse', body: { file: request.file, ...(request.filename ? { filename: request.filename } : {}) } }];
    case 'web-job':
      return [{ method: 'GET', path: `/v1/web/jobs/${encodeURIComponent(request.jobId)}` }];
    case 'web-cancel':
      return [{ method: 'DELETE', path: `/v1/web/jobs/${encodeURIComponent(request.jobId)}` }];
    case 'polymarket-research':
      return [{ method: 'GET', path: '/v1/polymarket/research', query: { query: request.query, ...(request.limit ? { limit: String(request.limit) } : {}) } }];
    case 'github-profile':
      return [{ method: 'GET', path: '/v1/github/profile', query: { handle: githubHandle(request.handle) } }];
    case 'github-repos':
      return [{ method: 'GET', path: '/v1/github/profile/repos', query: { handle: githubHandle(request.handle), ...pageQuery(request.page, request.perPage) } }];
    case 'github-velocity':
      return [{ method: 'GET', path: '/v1/github/user/profile-velocity', query: { handle: githubHandle(request.handle) } }];
    case 'github-dossier':
      return [{ method: 'GET', path: '/v1/github/repo/dossier', query: { url: githubUrl(request.url) } }];
    case 'github-top-issues':
      return [{ method: 'GET', path: '/v1/github/repo/top-issues', query: { url: githubUrl(request.url) } }];
    case 'github-repo':
    case 'github-readme':
    case 'github-releases':
    case 'github-issues':
    case 'github-issue':
    case 'github-issue-comments': {
      const path = GITHUB_URL_PATHS[request.shape];
      const paged = request.shape === 'github-releases' || request.shape === 'github-issues' || request.shape === 'github-issue-comments';
      return [{ method: 'GET', path, query: { url: githubUrl(request.url), ...(paged ? pageQuery(request.page, request.perPage) : {}) } }];
    }
    case 'hn-search': {
      const page = request.page ?? 0;
      if (!Number.isInteger(page) || page < 0) fail('Hacker News search page is 0-indexed.');
      return [{ method: 'GET', path: '/v1/hackernews/search', query: { query: request.query, tags: request.tags ?? 'story', page: String(page) } }];
    }
    case 'hn-story':
      return [{ method: 'GET', path: '/v1/hackernews/story', query: { id: request.objectId } }];
    case 'hn-comments':
      return [{ method: 'GET', path: '/v1/hackernews/story/comments', query: { id: request.objectId } }];
    case 'hn-profile':
      if (request.handle !== request.handle.trim() || !request.handle) fail('A Hacker News handle is case-sensitive.');
      return [{ method: 'GET', path: '/v1/hackernews/profile', query: { handle: request.handle } }];
    case 'tavily-search':
      return [{ method: 'GET', path: '/v1/tavily/search', query: { query: request.query } }];
    case 'tavily-extract': {
      const urls = request.urls.split(',').map(item => item.trim()).filter(Boolean);
      if (!urls.length || urls.length > 20) fail('Tavily extract takes up to 20 comma-separated urls.');
      return [{ method: 'GET', path: '/v1/tavily/extract', query: { urls: urls.join(',') } }];
    }
    case 'tavily-map':
      return [{ method: 'GET', path: '/v1/tavily/map', query: { url: request.url } }];
    case 'tavily-crawl':
      return [{ method: 'GET', path: '/v1/tavily/map', query: { url: request.url } }, { method: 'GET', path: '/v1/tavily/crawl', query: { url: request.url } }];
    case 'perplexity-research':
      return [{ method: 'GET', path: '/v1/perplexity/research', query: { query: request.query } }];
    case 'prism-answers':
      return [{ method: 'GET', path: '/v1/prism/answers', query: { query: request.query } }];
    case 'naver-corpus': {
      if ((request.start ?? 1) > 100 && request.sort !== 'date') fail('Use sort=date to go past rank 100.');
      const query: Query = { query: request.query };
      if (request.corpus === 'local') {
        if (request.display !== undefined) query.display = String(Math.min(Math.max(request.display, 1), 5));
        if (request.sort === 'random' || request.sort === 'comment') query.sort = request.sort;
      } else {
        if (request.display !== undefined) query.display = String(request.display);
        if (request.start !== undefined) query.start = String(request.start);
        if (request.sort) query.sort = request.sort;
      }
      const call: Step = { method: 'GET', path: NAVER_CORPORA[request.corpus], query };
      return hangul(request.query) ? [{ method: 'GET', path: '/v1/naver/errata', query: { query: request.query } }, call] : [call];
    }
    case 'naver-brief': {
      const corpora = (request.corpora ?? BRIEF_CORPORA.join(',')).split(',').map(item => item.trim()).filter(Boolean);
      if (corpora.some(item => item === 'shop' || !(BRIEF_CORPORA as readonly string[]).includes(item))) fail('Naver brief rejects corpora=shop and any corpus outside news, blog, cafearticle, kin, and webkr.');
      const call: Step = { method: 'GET', path: '/v1/naver/brief', query: { query: request.query, corpora: corpora.join(',') } };
      return hangul(request.query) ? [{ method: 'GET', path: '/v1/naver/errata', query: { query: request.query } }, call] : [call];
    }
    case 'naver-search-trend': {
      if (Boolean(request.keywords) === Boolean(request.groups)) fail('Naver search-trend takes keywords or groups, not both.');
      return [{ method: 'GET', path: '/v1/naver/search-trend', query: { ...(request.keywords ? { keywords: request.keywords } : { groups: request.groups! }), ...(ages(request.ages, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'], 'Naver search-trend ages are 1 to 11.') ? { ages: ages(request.ages, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'], 'Naver search-trend ages are 1 to 11.')! } : {}) } }];
    }
    case 'naver-shopping-category':
    case 'naver-shopping-keyword': {
      if (!request.categoryCode.trim()) fail('Shopping insight needs category_code.');
      const band = ages(request.ages, ['10', '20', '30', '40', '50', '60'], 'Shopping insight ages are 10, 20, 30, 40, 50, or 60.');
      return [{ method: 'GET', path: request.shape === 'naver-shopping-category' ? '/v1/naver/shopping-insight/category' : '/v1/naver/shopping-insight/keyword', query: { category_code: request.categoryCode.trim(), ...(request.shape === 'naver-shopping-keyword' ? { keyword: request.keyword } : {}), ...(band ? { ages: band } : {}) } }];
    }
    case 'naver-adult':
      return [{ method: 'GET', path: '/v1/naver/adult', query: { query: request.query } }];
    case 'google-trends-trending':
      if (!request.location.trim() || request.keyword) fail('Google Trends trending needs a location and no keyword.');
      return [{ method: 'GET', path: '/v1/google_trends/trending', query: { location: request.location.trim(), ...(timeframe(request.timeframe) ? { timeframe: timeframe(request.timeframe)! } : {}) } }];
    case 'google-trends-explore': {
      const keywords = request.keywords.split(',').map(item => item.trim()).filter(Boolean);
      if (keywords.length < 1 || keywords.length > 5 || keywords.some(item => item.length < 2 || item.length > 100)) fail('Google Trends explore takes 1 to 5 keywords in one call.');
      return [{ method: 'GET', path: '/v1/google_trends/explore', timeoutMs: 60000, query: { keywords: keywords.join(','), ...(request.location ? { location: request.location } : {}), ...(timeframe(request.timeframe) ? { timeframe: timeframe(request.timeframe)! } : {}) } }];
    }
    case 'google-trends-rising':
      if (!request.keyword.trim() || request.keyword.includes(',') || request.keyword.trim().length < 2) fail('Google Trends rising takes one keyword.');
      return [{ method: 'GET', path: '/v1/google_trends/rising', timeoutMs: 60000, query: { keyword: request.keyword.trim(), ...(request.location ? { location: request.location } : {}), ...(timeframe(request.timeframe) ? { timeframe: timeframe(request.timeframe)! } : {}) } }];
    case 'google-news': {
      if (/site:/i.test(request.keyword) || (request.publisher && /site:/i.test(request.publisher))) fail('Google News uses publisher, not site:.');
      if (request.depth !== undefined && (request.depth < 10 || request.depth > 100 || request.depth % 10 !== 0)) fail('Google News depth is 10 to 100 in steps of 10.');
      if ((request.publisher || request.from || request.to) && (request.locationCoordinate || request.timeRange === 'hour')) fail('Google News does not combine publisher, from, or to with location_coordinate or time_range=hour.');
      return [{ method: 'GET', path: '/v1/google_news/search', query: { keyword: request.keyword, ...(request.depth ? { depth: String(request.depth) } : {}), ...(request.publisher ? { publisher: request.publisher } : {}), ...(request.from ? { from: request.from } : {}), ...(request.to ? { to: request.to } : {}), ...(request.locationCoordinate ? { location_coordinate: request.locationCoordinate } : {}), ...(request.timeRange ? { time_range: request.timeRange } : {}) } }];
    }
    case 'google-search':
      return [{ method: 'GET', path: '/v1/google/search', query: { query: request.query } }];
    case 'google-advertisers':
      return [{ method: 'GET', path: '/v1/google/adlibrary/advertisers/search', query: { query: request.query } }];
    case 'google-company-ads': {
      const domain = request.domain?.trim() ?? '';
      const advertiserId = request.advertiserId?.trim() ?? '';
      if (Boolean(domain) === Boolean(advertiserId)) fail('Company ads need a domain or an advertiser_id.');
      return [{ method: 'GET', path: '/v1/google/company/ads', query: { ...(domain ? { domain } : {}), ...(advertiserId ? { advertiser_id: advertiserId } : {}) } }];
    }
    case 'google-ad':
      if (!request.url.includes('/advertiser/') || !request.url.includes('/creative/')) fail('An ad read needs a creative URL containing /advertiser/ and /creative/.');
      return [{ method: 'GET', path: '/v1/google/ad', query: { url: request.url } }];
    case 'google-business-info':
    case 'google-business-reviews':
    case 'google-business-questions':
      return [{ method: 'GET', path: request.shape === 'google-business-info' ? '/v1/google/business/info' : request.shape === 'google-business-reviews' ? '/v1/google/business/extended-reviews' : '/v1/google/business/questions', query: businessQuery(request, true) }];
    case 'google-business-updates':
      return [{ method: 'GET', path: '/v1/google/business/updates', query: businessQuery(request, false) }];
    case 'google-hotels-search':
      return [{ method: 'GET', path: '/v1/google/hotels/search', query: { keyword: request.keyword } }];
    case 'google-hotels-info':
      if (!request.hotelIdentifier.trim()) fail('Hotel info needs hotel_identifier.');
      return [{ method: 'GET', path: '/v1/google/hotels/info', query: { hotel_identifier: request.hotelIdentifier.trim() } }];
    case 'search-everywhere': {
      if (request.sources && request.exclude) fail('sources and exclude are mutually exclusive.');
      if (request.lookbackDays !== undefined && (request.fromDate || request.toDate)) fail('lookback_days is mutually exclusive with from_date and to_date.');
      if (/site:/i.test(request.query) || /\b(AND|OR|NOT)\b/.test(request.query)) fail('Everywhere search does not take site: or boolean operators.');
      return [{ method: 'GET', path: '/v1/search/everywhere', accept: request.stream ? 'text/event-stream' : 'application/json', query: { query: request.query, ...(request.sources ? { sources: request.sources } : {}), ...(request.exclude ? { exclude: request.exclude } : {}), ...(request.lookbackDays !== undefined ? { lookback_days: String(request.lookbackDays) } : {}), ...(request.fromDate ? { from_date: request.fromDate } : {}), ...(request.toDate ? { to_date: request.toDate } : {}) } }];
    }
    case 'search-forums':
      return [{ method: 'GET', path: '/v1/search/forums', query: { query: request.query } }];
    case 'search-creators':
      return [{ method: 'GET', path: '/v1/search/creators', query: { query: request.query, ...(request.brief ? { brief: request.brief } : {}) } }];
    case 'search-news': {
      const engines = request.engines ?? 'google';
      const names = engines.split(',').map(item => item.trim()).filter(Boolean);
      if (names.some(item => item !== 'google' && item !== 'bing')) fail('News engines are google and, when asked, bing.');
      if (!names.includes('google') && (request.publisher || request.from || request.to)) fail('publisher, from, and to are google-only. A bing-only news search rejects them.');
      if (request.maxLegs !== undefined && (!Number.isInteger(request.maxLegs) || request.maxLegs < 1 || request.maxLegs > 12)) fail('max_legs is 1 to 12.');
      return [{ method: 'GET', path: '/v1/search/news', query: { query: request.query, engines: names.join(','), ...(request.publisher ? { publisher: request.publisher } : {}), ...(request.from ? { from: request.from } : {}), ...(request.to ? { to: request.to } : {}), ...(request.maxLegs !== undefined ? { max_legs: String(request.maxLegs) } : {}) } }];
    }
    case 'search-multi': {
      if (request.cursor) fail('Sending cursor to universal multi search is a 400.');
      if (request.next) {
        if (!(MULTI_PLATFORMS as readonly string[]).includes(request.next.platform)) fail('A multi-search platform name is not in the allowed set.');
        return [{ method: 'GET', path: MULTI_NEXT[request.next.platform as (typeof MULTI_PLATFORMS)[number]], query: { query: request.query, cursor: request.next.cursor } }];
      }
      const platforms = (request.platforms ?? 'tiktok,instagram,youtube,reddit,threads').split(',').map(item => item.trim()).filter(Boolean);
      if (platforms.some(item => !(MULTI_PLATFORMS as readonly string[]).includes(item))) fail('A multi-search platform name is not in the allowed set.');
      return [{ method: 'GET', path: '/v1/search/multi', query: { query: request.query, platforms: platforms.join(',') } }];
    }
    default:
      return [];
  }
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

function stopped(call: SocialCrawlCall): boolean {
  if (call.status === 404 && call.errorType === 'site_not_supported') return true;
  if (call.status === 502 && (call.errorType === 'UPSTREAM_ERROR' || call.errorType === 'ALL_LEGS_FAILED')) return true;
  return false;
}

function jobId(data: unknown): string | null {
  if (!data || typeof data !== 'object' || !('job_id' in data)) return null;
  const value = (data as { job_id?: unknown }).job_id;
  return typeof value === 'string' && value ? value : null;
}

function errataQuery(data: unknown, original: string): string {
  if (!data || typeof data !== 'object' || !('errata' in data)) return original;
  const value = (data as { errata?: unknown }).errata;
  return typeof value === 'string' && value.trim() ? value : original;
}

/** One commander-selected shape. Refused paths throw before a request. The catalog is not walked. */
export async function runSocialCrawlOperation(request: SocialCrawlRequest, apiKey: string, transport?: SocialCrawlTransport): Promise<SocialCrawlOperationResult> {
  const key = apiKey.trim();
  if (!key || /[\r\n]/.test(key)) throw new RuntimeFailure('authentication_required', 'The SocialCrawl credential is not available in this app runtime.', 401);
  const planned = stepsFor(request);
  for (const step of planned) refuseSocialCrawlPath(step.path);
  const networkFor = transport ?? ((endpoint, origins, headers, timeoutMs) => createSafeTransport(endpoint, origins, headers, timeoutMs));
  const calls: SocialCrawlCall[] = [];
  for (let index = 0; index < planned.length; index++) {
    const step = planned[index];
    if (step.path === '/v1/naver/errata') {
      const corrected = await send(step, key, networkFor);
      calls.push(corrected);
      if (stopped(corrected) || corrected.success !== true) break;
      const next = planned[index + 1];
      if (next?.query?.query) next.query.query = errataQuery(corrected.data, next.query.query);
      continue;
    }
    const call = await send(step, key, networkFor);
    calls.push(call);
    if (stopped(call) || call.success !== true) break;
    const created = jobId(call.data);
    if (created && (step.path === '/v1/web/crawl' || step.path === '/v1/web/batch-scrape' || step.path === '/v1/web/agent')) {
      const polled = await send({ method: 'GET', path: `/v1/web/jobs/${encodeURIComponent(created)}` }, key, networkFor);
      calls.push(polled);
      if (stopped(polled) || polled.success !== true) break;
    }
  }
  return { calls, followCatalog: false };
}

async function send(step: Step, key: string, transport: SocialCrawlTransport): Promise<SocialCrawlCall> {
  refuseSocialCrawlPath(step.path);
  const query = new URLSearchParams(step.query ?? {});
  const address = `${SOCIALCRAWL_ORIGIN}${step.path}${[...query.keys()].length ? `?${query}` : ''}`;
  if (address.includes(key)) fail('The SocialCrawl key cannot appear in the request URL.');
  const network = transport(SOCIALCRAWL_ORIGIN, [SOCIALCRAWL_ORIGIN], { 'x-api-key': key }, step.timeoutMs ?? 20000);
  try {
    const headers: Record<string, string> = { Accept: step.accept ?? 'application/json', ...step.headers };
    if (step.body) headers['Content-Type'] = 'application/json';
    const response = await network.fetch(address, { method: step.method, headers, ...(step.body ? { body: JSON.stringify(step.body) } : {}) });
    const parsed = envelope(await response.json().catch(() => null));
    return { method: step.method, path: step.path, status: response.status, success: parsed.success, data: parsed.data, creditsUsed: parsed.creditsUsed, requestId: parsed.requestId, errorType: typeof parsed.errorType === 'string' ? parsed.errorType : null };
  } finally {
    await network.close();
  }
}
