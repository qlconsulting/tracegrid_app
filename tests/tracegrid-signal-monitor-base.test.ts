import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runSignalMonitorBase, SIGNAL_MONITOR_AGENT_ID, SOCIAL_CRAWL_POST_LISTS, type SignalTransport } from '../lib/tracegrid/agents/signal-monitor-base';

test('creator insights and scrape creators stay the registered MCP connections', async () => {
  const result = await runSignalMonitorBase({ mcpToolIds: ['tool-mcp-a'] });
  assert.equal(result.agentId, SIGNAL_MONITOR_AGENT_ID);
  assert.equal(result.followOn, true);
  assert.deepEqual(result.slots.map(slot => [slot.name, slot.endpoint, slot.authAlias]), [
    ['creator insights', 'https://api.creatorinsights.in/mcp', 'CREATOR_INSIGHTS_API_KEY'],
    ['social crawl', 'https://www.socialcrawl.dev', 'SOCIALCRAWL_API_KEY'],
    ['scrape creators', 'https://api.scrapecreators.com/mcp', 'SCRAPE_CREATORS_API_KEY'],
  ]);
  assert.equal(result.slots[0].authHeader, 'Authorization');
  assert.equal(result.slots[2].authHeader, 'x-api-key');
  assert.equal(result.calls.length, 0);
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
  assert.deepEqual(result.calls[0].posts, [{ post: { id: '1' }, author: { handle: 'creator' } }, { post: { id: '2' }, author: null }]);
  assert.equal(result.calls[0].creditsUsed, 0);
  assert.equal(result.followOn, true);
  assert.deepEqual(result.mcpToolIds, ['tool-mcp-a']);
});
