import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runPublicPageInitial } from '../lib/tracegrid/agents/public-page-initial';
import { runSignalMonitorBase, type SignalTransport } from '../lib/tracegrid/agents/signal-monitor-base';
import { refuseSocialCrawlPath, runSocialCrawlOperation, SOCIALCRAWL_COMMAND_OPERATIONS, SOCIALCRAWL_REFUSED_PATHS, type SocialCrawlTransport } from '../lib/tracegrid/agents/socialcrawl-operations';

const key = 'fixture-socialcrawl';

function transport(seen: { url: string; method: string; timeout: number; accept: string; idempotency?: string }[], body: unknown = { success: true, data: { tracks: null, followers: null, posts: '', adult: '0', ratio: 100, answer: 'kept', sources: [] }, credits_used: 1, request_id: 'req' }, status = 200): SocialCrawlTransport {
  return (_endpoint, _origins, headers, timeout) => ({
    close: async () => undefined,
    fetch: async (url, init) => {
      seen.push({ url: String(url), method: init?.method ?? 'GET', timeout, accept: new Headers(init?.headers).get('accept') ?? '', idempotency: new Headers(init?.headers).get('idempotency-key') ?? undefined });
      assert.equal(String(url).includes(key), false);
      assert.equal(headers['x-api-key'], key);
      return Response.json(body, { status });
    },
  });
}

test('the command catalog is not on the a3 or a4 base run', async () => {
  const page = readFileSync(new URL('../lib/tracegrid/agents/public-page-initial.ts', import.meta.url), 'utf8');
  const signal = readFileSync(new URL('../lib/tracegrid/agents/signal-monitor-base.ts', import.meta.url), 'utf8');
  assert.equal(page.includes('socialcrawl-operations'), false);
  assert.equal(signal.includes('runSocialCrawlOperation'), false);
  assert.equal(page.includes('/v1/content_analysis/'), false);
  assert.equal(signal.includes('/v1/finance'), false);
  const seen: string[] = [];
  const signalTransport: SignalTransport = () => ({ close: async () => undefined, fetch: async url => { seen.push(String(url)); return Response.json({ success: true, data: { posts: [], pagination: { has_more: false, next_cursor: null } }, credits_used: 1, request_id: 'req' }); } });
  const base = await runSignalMonitorBase({ handle: 'creator', platforms: ['tiktok'], apiKey: key, transport: signalTransport });
  assert.deepEqual(seen, ['https://www.socialcrawl.dev/v1/tiktok/profile/videos?handle=creator']);
  assert.equal(base.followOn, true);
  const pageSeen: string[] = [];
  const pages = await runPublicPageInitial({ agentId: 'a3', job: { kind: 'trending' }, mcpToolIds: [], authorization: { rtrvr: '', notte: '', search1: '' }, transport: () => ({ close: async () => undefined, fetch: async url => { pageSeen.push(String(url)); return new Response('{}'); } }) });
  assert.deepEqual(pageSeen, []);
  assert.equal(pages.calls.some(call => call.url.includes('socialcrawl.dev')), false);
  assert.equal(SOCIALCRAWL_COMMAND_OPERATIONS.some(item => item.path.startsWith('/v1/finance')), false);
  assert.equal(SOCIALCRAWL_COMMAND_OPERATIONS.some(item => item.path.endsWith('/errors')), false);
});

test('withdrawn Polymarket search, retired Naver paths, and invented finance paths are not called', async () => {
  const seen: { url: string }[] = [];
  const caller = transport(seen);
  for (const path of ['/v1/polymarket/search', ...SOCIALCRAWL_REFUSED_PATHS, '/v1/finance/quote', '/v1/finance', '/v1/web/jobs/job_1/errors']) assert.throws(() => refuseSocialCrawlPath(path), { status: 400 });
  await assert.rejects(runSocialCrawlOperation({ shape: 'polymarket-search' }, key, caller), { status: 400 });
  await assert.rejects(runSocialCrawlOperation({ shape: 'google-finance', path: '/v1/finance/quote' }, key, caller), { status: 400 });
  for (const path of ['/v1/naver/shop/search', '/v1/naver/book/search', '/v1/naver/doc/search'] as const) {
    await assert.rejects(runSocialCrawlOperation({ shape: 'naver-retired', path }, key, caller), { status: 400 });
  }
  await assert.rejects(runSocialCrawlOperation({ shape: 'naver-brief', query: 'news', corpora: 'news,shop' }, key, caller), { status: 400 });
  assert.equal(seen.length, 0);
});

test('a content-analysis ask calls summary and only the asked shape', async () => {
  const seen: { url: string }[] = [];
  const result = await runSocialCrawlOperation({ shape: 'content-search', keyword: 'public hymn', pageType: 'news', filters: [['country', '=', 'DE']] }, key, transport(seen));
  assert.deepEqual(seen.map(item => item.url), [
    'https://www.socialcrawl.dev/v1/content_analysis/summary?keyword=public+hymn&page_type=news&filters=%5B%5B%22country%22%2C%22%3D%22%2C%22DE%22%5D%5D',
    'https://www.socialcrawl.dev/v1/content_analysis/search?keyword=public+hymn&page_type=news&filters=%5B%5B%22country%22%2C%22%3D%22%2C%22DE%22%5D%5D',
  ]);
  assert.equal(result.followCatalog, false);
  assert.equal((result.calls[0].data as { tracks: unknown }).tracks, null);
  await assert.rejects(runSocialCrawlOperation({ shape: 'content-phrase-trends', keyword: 'hymn', dateFrom: '2026-10-01', dateTo: '2026-10-03' }, key, transport(seen)), { status: 400 });
  assert.equal(seen.length, 2);
  const taxonomy: { url: string }[] = [];
  await runSocialCrawlOperation({ shape: 'content-taxonomy' }, key, transport(taxonomy));
  assert.deepEqual(taxonomy.map(item => new URL(item.url).pathname), ['/v1/content_analysis/categories', '/v1/content_analysis/languages', '/v1/content_analysis/locations', '/v1/content_analysis/filters']);
});

test('web, perplexity, and universal search each stay on the asked lane', async () => {
  const seen: { url: string; method: string; timeout: number; accept: string; idempotency?: string }[] = [];
  await assert.rejects(runSocialCrawlOperation({ shape: 'web-sync', url: 'https://example.com', read: 'extract' }, key, transport(seen)), { status: 400 });
  const sync = await runSocialCrawlOperation({ shape: 'web-sync', url: 'https://example.com/page', read: 'scrape', proxy: 'auto' }, key, transport(seen));
  assert.deepEqual(sync.calls.map(call => call.path), ['/v1/web/map', '/v1/web/scrape']);
  const crawl = await runSocialCrawlOperation({ shape: 'web-crawl', url: 'https://example.com', mappedLinks: 4, idempotencyKey: 'idem-1' }, key, transport(seen, { success: true, data: { job_id: 'job_1' }, credits_used: 4, request_id: 'req' }));
  assert.equal(crawl.calls[0].path, '/v1/web/crawl');
  assert.equal(crawl.calls[1].path, '/v1/web/jobs/job_1');
  assert.equal(seen.find(item => item.url.endsWith('/v1/web/crawl'))?.idempotency, 'idem-1');
  await assert.rejects(runSocialCrawlOperation({ shape: 'web-crawl', url: 'https://example.com', limit: 1000 }, key, transport(seen)), { status: 400 });
  const blocked: { url: string }[] = [];
  const stopped = await runSocialCrawlOperation({ shape: 'web-sync', url: 'https://example.com/blocked', read: 'scrape' }, key, transport(blocked, { success: false, data: null, error: { type: 'site_not_supported' }, credits_used: 0, request_id: 'req' }, 404));
  assert.equal(stopped.calls.length, 1);
  assert.equal(blocked.length, 1);
  const perplexity: { url: string }[] = [];
  const research = await runSocialCrawlOperation({ shape: 'perplexity-research', query: 'one question' }, key, transport(perplexity, { success: false, data: null, error: { type: 'UPSTREAM_ERROR' }, credits_used: 0, request_id: 'req' }, 502));
  assert.equal(research.calls.length, 1);
  assert.equal(perplexity.length, 1);
  assert.equal(research.calls[0].path, '/v1/perplexity/research');
  const everywhere: { url: string; accept: string }[] = [];
  await runSocialCrawlOperation({ shape: 'search-everywhere', query: 'public hymn' }, key, transport(everywhere));
  assert.equal(new URL(everywhere[0].url).pathname, '/v1/search/everywhere');
  assert.equal(everywhere[0].accept, 'application/json');
  await assert.rejects(runSocialCrawlOperation({ shape: 'search-multi', query: 'hymn', cursor: 'next' }, key, transport(everywhere)), { status: 400 });
  await assert.rejects(runSocialCrawlOperation({ shape: 'search-news', query: 'hymn', engines: 'bing', publisher: 'bbc.com' }, key, transport(everywhere)), { status: 400 });
  const next: { url: string }[] = [];
  await runSocialCrawlOperation({ shape: 'search-multi', query: 'hymn', next: { platform: 'reddit', cursor: 'page-2' } }, key, transport(next));
  assert.equal(next[0].url, 'https://www.socialcrawl.dev/v1/reddit/search?query=hymn&cursor=page-2');
});

test('github, hacker news, naver, and trends keep the asked record intact', async () => {
  const seen: { url: string; timeout: number }[] = [];
  const github = await runSocialCrawlOperation({ shape: 'github-dossier', url: 'https://github.com/example/project' }, key, transport(seen));
  assert.equal(github.calls.map(call => call.path).join(','), '/v1/github/repo/dossier');
  assert.equal(seen[0].url.includes('handle='), false);
  await assert.rejects(runSocialCrawlOperation({ shape: 'github-profile', handle: 'owner/repo' }, key, transport(seen)), { status: 400 });
  const repos = await runSocialCrawlOperation({ shape: 'github-repos', handle: '@octocat' }, key, transport(seen));
  assert.equal(repos.calls[0].path, '/v1/github/profile/repos');
  assert.equal(new URL(seen.at(-1)!.url).searchParams.get('page'), '1');
  assert.equal(new URL(seen.at(-1)!.url).searchParams.get('per_page'), '30');
  const hn = await runSocialCrawlOperation({ shape: 'hn-search', query: 'trace' }, key, transport(seen, { success: true, data: { followers: null, posts: '', hits: [] }, credits_used: 1, request_id: 'req' }));
  const hnUrl = new URL(seen.at(-1)!.url);
  assert.equal(hnUrl.searchParams.get('page'), '0');
  assert.equal(hnUrl.searchParams.get('tags'), 'story');
  assert.equal((hn.calls[0].data as { followers: unknown; posts: unknown }).followers, null);
  assert.equal((hn.calls[0].data as { posts: unknown }).posts, '');
  const profile = await runSocialCrawlOperation({ shape: 'hn-profile', handle: 'PG' }, key, transport(seen));
  assert.equal(new URL(profile.calls[0].path && seen.at(-1)!.url).searchParams.get('handle'), 'PG');
  const adult = await runSocialCrawlOperation({ shape: 'naver-adult', query: 'term' }, key, transport(seen, { success: true, data: { adult: '0' }, credits_used: 1, request_id: 'req' }));
  assert.equal((adult.calls[0].data as { adult: unknown }).adult, '0');
  const local: { url: string }[] = [];
  await runSocialCrawlOperation({ shape: 'naver-corpus', corpus: 'local', query: '서울', display: 9, start: 3 }, key, transport(local, { success: true, data: { errata: '' }, credits_used: 1, request_id: 'e' }));
  assert.equal(new URL(local[0].url).pathname, '/v1/naver/errata');
  const places = new URL(local[1].url);
  assert.equal(places.pathname, '/v1/naver/local/search');
  assert.equal(places.searchParams.get('display'), '5');
  assert.equal(places.searchParams.has('start'), false);
  const trend: { url: string; timeout: number }[] = [];
  await runSocialCrawlOperation({ shape: 'google-trends-explore', keywords: 'hymn,psalm' }, key, transport(trend));
  assert.equal(trend[0].timeout, 60000);
  assert.equal(new URL(trend[0].url).searchParams.has('keyword'), false);
  await assert.rejects(runSocialCrawlOperation({ shape: 'google-trends-trending', location: 'US', keyword: 'hymn' }, key, transport(trend)), { status: 400 });
  const polymarket = await runSocialCrawlOperation({ shape: 'polymarket-research', query: 'election', limit: 3 }, key, transport(seen, { success: true, data: { gamma: null }, credits_used: 5, request_id: 'req' }));
  assert.equal(polymarket.calls[0].path, '/v1/polymarket/research');
  assert.equal((polymarket.calls[0].data as { gamma: unknown }).gamma, null);
});
