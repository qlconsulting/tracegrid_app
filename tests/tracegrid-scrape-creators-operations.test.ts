import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runPublicPageInitial } from '../lib/tracegrid/agents/public-page-initial';
import { runSignalMonitorBase, SOCIAL_CRAWL_NO_FEED, type SignalTransport } from '../lib/tracegrid/agents/signal-monitor-base';
import { runScrapeCreatorsOperation, SCRAPE_CREATORS_ACCOUNT_PATHS, SCRAPE_CREATORS_AUDIENCE_PATH, SCRAPE_CREATORS_COMMAND_OPERATIONS, SCRAPE_CREATORS_SEARCH_PATHS, type ScrapeCreatorsTransport } from '../lib/tracegrid/agents/scrape-creators-operations';

const key = 'fixture-scrape-creators';

function transport(seen: { url: string; method: string; timeout: number; body?: string }[], payload: unknown = { transcript: null }, status = 200): ScrapeCreatorsTransport {
  return (_endpoint, _origins, headers, timeout) => ({
    close: async () => undefined,
    fetch: async (url, init) => {
      const address = String(url);
      seen.push({ url: address, method: init?.method ?? 'GET', timeout, body: typeof init?.body === 'string' ? init.body : undefined });
      assert.equal(address.includes(key), false);
      assert.equal(headers['x-api-key'], key);
      return Response.json(payload, { status });
    },
  });
}

test('account routes and audience are not on the a3 or a4 base run, and the key stays out of the URL', async () => {
  const page = readFileSync(new URL('../lib/tracegrid/agents/public-page-initial.ts', import.meta.url), 'utf8');
  const signal = readFileSync(new URL('../lib/tracegrid/agents/signal-monitor-base.ts', import.meta.url), 'utf8');
  const provider = readFileSync(new URL('../lib/tracegrid/analyst/social-research/provider.ts', import.meta.url), 'utf8');
  assert.equal(page.includes('scrape-creators-operations'), false);
  assert.equal(signal.includes('scrape-creators-operations'), false);
  assert.equal(signal.includes(SCRAPE_CREATORS_AUDIENCE_PATH), false);
  for (const path of SCRAPE_CREATORS_ACCOUNT_PATHS) {
    assert.equal(signal.includes(path), false);
    assert.equal(page.includes(path), false);
  }
  for (const path of SCRAPE_CREATORS_SEARCH_PATHS) assert.equal(provider.includes(`'${path}'`), true);
  assert.equal(SCRAPE_CREATORS_COMMAND_OPERATIONS.some(item => (SCRAPE_CREATORS_SEARCH_PATHS as readonly string[]).includes(item.path)), false);
  assert.equal(SCRAPE_CREATORS_COMMAND_OPERATIONS.some(item => (SCRAPE_CREATORS_ACCOUNT_PATHS as readonly string[]).includes(item.path)), false);
  assert.equal(SOCIAL_CRAWL_NO_FEED.includes('apple music'), true);
  const seen: string[] = [];
  const signalTransport: SignalTransport = () => ({ close: async () => undefined, fetch: async url => { seen.push(String(url)); return Response.json({ success: true, data: { posts: [], pagination: { has_more: false, next_cursor: null } }, credits_used: 1, request_id: 'req' }); } });
  await runSignalMonitorBase({ handle: 'creator', platforms: ['tiktok'], apiKey: 'fixture-socialcrawl', transport: signalTransport });
  const pages: string[] = [];
  await runPublicPageInitial({ agentId: 'a3', job: { kind: 'trending' }, mcpToolIds: [], authorization: { rtrvr: '', notte: '', search1: '' }, transport: () => ({ close: async () => undefined, fetch: async url => { pages.push(String(url)); return new Response('{}'); } }) });
  const baseUrls = [...seen, ...pages].join('\n');
  assert.equal(baseUrls.includes('/v1/account/'), false);
  assert.equal(baseUrls.includes(SCRAPE_CREATORS_AUDIENCE_PATH), false);
  assert.equal(baseUrls.includes('api.scrapecreators.com'), false);
  const calls: { url: string }[] = [];
  const profile = await runScrapeCreatorsOperation({ shape: 'tiktok-profile', params: { handle: 'creator' } }, key, transport(calls));
  assert.equal(profile.calls.length, 1);
  assert.equal(profile.followCatalog, false);
  assert.equal(profile.calls[0].retry, false);
  assert.equal(calls[0].url, 'https://api.scrapecreators.com/v1/tiktok/profile?handle=creator');
  assert.equal(calls[0].url.includes(key), false);
  assert.equal(calls[0].url.includes('/v1/account/'), false);
  assert.equal(calls[0].url.includes(SCRAPE_CREATORS_AUDIENCE_PATH), false);
});

test('audience, account, media, and Truth Social follow the ask', async () => {
  const seen: { url: string; timeout: number }[] = [];
  await assert.rejects(runScrapeCreatorsOperation({ shape: 'account-credit-balance' }, key, transport(seen)), { status: 400 });
  await assert.rejects(runScrapeCreatorsOperation({ shape: 'tiktok-video', params: { url: 'https://www.tiktok.com/@creator/video/1', download_media: 'true' } }, key, transport(seen)), { status: 400 });
  assert.equal(seen.length, 0);
  const account = await runScrapeCreatorsOperation({ shape: 'account-credit-balance', accountTrail: true }, key, transport(seen));
  assert.equal(account.calls[0].path, '/v1/account/credit-balance');
  const audience = await runScrapeCreatorsOperation({ shape: 'tiktok-audience', params: { handle: 'creator' } }, key, transport(seen));
  assert.equal(audience.calls[0].path, SCRAPE_CREATORS_AUDIENCE_PATH);
  const quiet: { url: string }[] = [];
  const video = await runScrapeCreatorsOperation({ shape: 'tiktok-video', params: { url: 'https://www.tiktok.com/@creator/video/1' } }, key, transport(quiet));
  assert.equal(new URL(quiet[0].url).searchParams.has('download_media'), false);
  assert.equal(video.calls[0].path, '/v2/tiktok/video');
  const media: { url: string }[] = [];
  await runScrapeCreatorsOperation({ shape: 'tiktok-video', params: { url: 'https://www.tiktok.com/@creator/video/1' }, flags: { downloadMedia: true } }, key, transport(media));
  assert.equal(new URL(media[0].url).searchParams.get('download_media'), 'true');
  const truth: { url: string }[] = [];
  const failed = await runScrapeCreatorsOperation({ shape: 'truthsocial-profile', params: { handle: 'small' } }, key, transport(truth, { error: 'not prominent' }, 404));
  assert.equal(truth.length, 1);
  assert.equal(failed.calls[0].retry, false);
  assert.equal(failed.calls[0].status, 404);
  const apple = await runScrapeCreatorsOperation({ shape: 'apple-music-artist', params: { id: '12345' } }, key, transport(seen));
  assert.equal(apple.calls[0].path, '/v1/apple-music/artist');
  assert.equal(apple.calls[0].path.includes('apple_music'), false);
  const kept = await runScrapeCreatorsOperation({ shape: 'youtube-transcript', params: { url: 'https://www.youtube.com/watch?v=abc' } }, key, transport([], { transcript: null }));
  assert.equal(kept.calls.length, 1);
  assert.equal((kept.calls[0].data as { transcript: unknown }).transcript, null);
  await assert.rejects(runScrapeCreatorsOperation({ shape: 'google-search', params: { query: 'hymn', page: '12' } }, key, transport(seen)), { status: 400 });
  await assert.rejects(runScrapeCreatorsOperation({ shape: 'tiktok-ad-search', params: { adv_biz_ids: '1' } }, key, transport(seen)), { status: 400 });
  const comments: { url: string; timeout: number }[] = [];
  await runScrapeCreatorsOperation({ shape: 'instagram-comments', params: { url: 'https://www.instagram.com/p/abc/' }, flags: { includeReplies: true } }, key, transport(comments));
  assert.equal(comments[0].timeout, 35000);
  assert.equal(new URL(comments[0].url).searchParams.get('include_replies'), 'true');
});
