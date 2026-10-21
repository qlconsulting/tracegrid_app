import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appleMusicId, readAppleMusic, runSignalMonitorBase, SIGNAL_MONITOR_AGENT_ID, SOCIAL_CRAWL_POST_LISTS, type SignalTransport } from '../lib/tracegrid/agents/signal-monitor-base';

test('creator insights stays unset and scrape creators base calls are direct', async () => {
  const result = await runSignalMonitorBase({ mcpToolIds: ['tool-mcp-a'] });
  assert.equal(result.agentId, SIGNAL_MONITOR_AGENT_ID);
  assert.equal(result.followOn, true);
  assert.equal(result.slots[0].defined, false);
  assert.equal(result.slots[0].name, 'creator insights');
  assert.deepEqual(result.slots.slice(1).map(slot => [slot.name, slot.endpoint, slot.authAlias]), [
    ['social crawl', 'https://www.socialcrawl.dev', 'SOCIALCRAWL_API_KEY'],
    ['scrape creators', 'https://api.scrapecreators.com', 'SCRAPE_CREATORS_API_KEY'],
  ]);
  assert.equal(result.slots[2].authHeader, 'x-api-key');
  assert.deepEqual(result.mcpToolIds, ['tool-mcp-a']);
  assert.equal(result.calls.length, 0);
});

test('a mission names one platform, and platforms without a post feed are not invented', async () => {
  const seen: string[] = [];
  const transport: SignalTransport = () => ({ close: async () => undefined, fetch: async url => { seen.push(String(url)); return Response.json({ success: true, data: { posts: [], pagination: { has_more: false, next_cursor: null } }, credits_used: 1, request_id: 'req' }); } });
  const both = await runSignalMonitorBase({ handle: 'creator', platforms: ['facebook', 'tiktok'], apiKey: 'fixture-socialcrawl', transport });
  assert.deepEqual(seen, ['https://www.socialcrawl.dev/v1/facebook/profile/posts?handle=creator']);
  assert.equal(both.calls.length, 1);
  const none = await runSignalMonitorBase({ handle: 'creator', platforms: ['snapchat', 'kick', 'spotify', 'apple music'], apiKey: 'fixture-socialcrawl', transport });
  assert.equal(none.calls.length, 0);
  const board = await runSignalMonitorBase({ platforms: ['pinterest'], boardUrl: 'https://www.pinterest.com/example/board/', apiKey: 'fixture-socialcrawl', transport });
  assert.equal(board.calls[0].path, SOCIAL_CRAWL_POST_LISTS.pinterest);
  assert.equal(seen.at(-1), 'https://www.socialcrawl.dev/v1/pinterest/board?url=https%3A%2F%2Fwww.pinterest.com%2Fexample%2Fboard%2F');
  const noBoard = await runSignalMonitorBase({ handle: 'creator', platforms: ['pinterest'], apiKey: 'fixture-socialcrawl', transport });
  assert.equal(noBoard.calls.length, 0);
});

test('social crawl uses the confirmed post lists and stops when has_more is false', async () => {
  const seen: { url: string; key: string }[] = [];
  const key = 'fixture-socialcrawl';
  const transport: SignalTransport = (_endpoint, _origins, headers) => ({
    close: async () => undefined,
    fetch: async url => {
      const address = String(url);
      seen.push({ url: address, key: headers['x-api-key'] ?? '' });
      assert.equal(address.includes(key), false);
      assert.equal(headers['x-api-key'], key);
      const cursor = new URL(address).searchParams.get('cursor');
      const body = cursor
        ? { success: true, platform: 'tiktok', endpoint: SOCIAL_CRAWL_POST_LISTS.tiktok, data: { posts: [{ post: { id: '2' }, author: null }], pagination: { next_cursor: null, has_more: false } }, credits_used: 0, credits_remaining: null, request_id: 'req-2', cached: false, ignored: true }
        : { success: true, platform: 'tiktok', endpoint: SOCIAL_CRAWL_POST_LISTS.tiktok, data: { posts: [{ post: { id: '1' }, author: { handle: 'creator' } }], pagination: { next_cursor: 'page-2', has_more: true } }, credits_used: 1, request_id: 'req-1' };
      return Response.json(body);
    },
  });
  const result = await runSignalMonitorBase({ handle: '@creator', platforms: ['tiktok', 'facebook'], apiKey: key, transport, mcpToolIds: ['tool-mcp-a'] });
  assert.deepEqual(seen.map(item => item.url), [
    'https://www.socialcrawl.dev/v1/tiktok/profile/videos?handle=creator',
    'https://www.socialcrawl.dev/v1/tiktok/profile/videos?handle=creator&cursor=page-2',
  ]);
  assert.equal(SOCIAL_CRAWL_POST_LISTS.tiktok, '/v1/tiktok/profile/videos');
  assert.equal('apple_music' in SOCIAL_CRAWL_POST_LISTS, false);
  assert.deepEqual(result.calls[0].posts, [{ post: { id: '1' }, author: { handle: 'creator' } }, { post: { id: '2' }, author: null }]);
  assert.equal(result.calls[0].creditsUsed, 0);
  assert.equal(result.followOn, true);
  assert.deepEqual(result.mcpToolIds, ['tool-mcp-a']);
});

test('a page that fails keeps the posts already read and reports its own outcome; the step window stops the crawl', async () => {
  const key = 'fixture-socialcrawl';
  const firstPage = { success: true, data: { posts: [{ post: { id: '1' }, author: null }], pagination: { next_cursor: 'page-2', has_more: true } }, credits_used: 1, request_id: 'req-1' };
  const dropped: SignalTransport = () => ({ close: async () => undefined, fetch: async url => {
    if (new URL(String(url)).searchParams.get('cursor')) throw new TypeError('fetch failed', { cause: { code: 'UND_ERR_SOCKET' } });
    return Response.json(firstPage);
  } });
  const crawl = await runSignalMonitorBase({ handle: 'creator', platforms: ['tiktok'], apiKey: key, transport: dropped });
  assert.deepEqual(crawl.calls[0].posts, [{ post: { id: '1' }, author: null }]);
  assert.equal(crawl.calls[0].failure, 'dropped', 'the second page may have been sent');
  const refused: SignalTransport = () => ({ close: async () => undefined, fetch: async () => { throw new TypeError('fetch failed', { cause: { message: 'Destination resolution failed' } }); } });
  assert.equal((await runSignalMonitorBase({ handle: 'creator', platforms: ['tiktok'], apiKey: key, transport: refused })).calls[0].failure, 'failed', 'a name that never resolved sent nothing');
  const window = new AbortController();
  window.abort();
  let sent = 0;
  const counted: SignalTransport = () => ({ close: async () => undefined, fetch: async () => { sent++; return Response.json(firstPage); } });
  assert.equal((await runSignalMonitorBase({ handle: 'creator', platforms: ['tiktok'], apiKey: key, transport: counted, signal: window.signal })).calls.length, 0, 'a crawl the window had no room for is not attempted');
  assert.equal(sent, 0);
});

test('Apple Music is a single-page catalog read and is not a post feed', async () => {
  const seen: string[] = [];
  const transport: SignalTransport = () => ({ close: async () => undefined, fetch: async url => { seen.push(String(url)); return Response.json({ success: true, data: { tracks: null }, credits_used: 1, credits_remaining: null, request_id: 'req-am' }); } });
  const key = 'fixture-socialcrawl';
  const search = await readAppleMusic({ kind: 'search', query: 'public hymn', type: 'song' }, key, transport);
  assert.equal(search.path, '/v1/apple_music/search');
  assert.equal(seen[0].includes('cursor'), false);
  assert.equal(seen[0].includes('offset'), false);
  assert.equal(search.data && typeof search.data === 'object' && 'tracks' in search.data ? (search.data as { tracks: unknown }).tracks : 'missing', null);
  assert.equal(appleMusicId('https://music.apple.com/us/song/title/12345'), '12345');
  await assert.rejects(() => readAppleMusic({ kind: 'track', id: '12345', url: 'https://music.apple.com/us/song/title/12345' }, key, transport), { status: 400 });
  await assert.rejects(() => readAppleMusic({ kind: 'album' }, key, transport), { status: 400 });
  assert.equal(seen.length, 1);
  const post = await runSignalMonitorBase({ handle: 'artist', platforms: ['apple music'], apiKey: key, transport });
  assert.equal(post.calls.length, 0);
});
