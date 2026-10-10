import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { providerDefinition } from '../lib/tracegrid/provider-catalog';
import { CREATOR_INSIGHTS_BASE_GAP, invokeRegisteredBaseTool, REGISTERED_BASE_TOOLS, supplementalMcpTools, UNSET_BASE_TOOLS } from '../lib/tracegrid/agents/base-tool-registry';
import { SCRAPE_CREATORS_ACCOUNT_PATHS, SCRAPE_CREATORS_AUDIENCE_PATH } from '../lib/tracegrid/agents/scrape-creators-operations';

const bearer = 'Bearer fixture-rtrvr-key';

test('base tools are callable by name and supplemental ids stay the MCP assignment', async () => {
  const registry = readFileSync(new URL('../lib/tracegrid/agents/base-tool-registry.ts', import.meta.url), 'utf8');
  assert.equal(registry.includes('tools/list'), false);
  assert.equal(registry.includes('socialcrawl-operations'), false);
  assert.equal(registry.includes('scrape-creators-operations'), false);
  assert.equal(UNSET_BASE_TOOLS[0].gap, CREATOR_INSIGHTS_BASE_GAP);
  assert.equal(REGISTERED_BASE_TOOLS.some(tool => tool.name === 'creator insights'), false);
  assert.equal(REGISTERED_BASE_TOOLS.some(tool => tool.target.includes(SCRAPE_CREATORS_AUDIENCE_PATH)), false);
  for (const path of SCRAPE_CREATORS_ACCOUNT_PATHS) assert.equal(REGISTERED_BASE_TOOLS.some(tool => tool.target.endsWith(path)), false);
  assert.equal(providerDefinition('creator-insights-mcp')?.endpoint, 'https://api.creatorinsights.in/mcp');
  assert.equal(providerDefinition('scrapecreators-mcp')?.endpoint, 'https://api.scrapecreators.com/mcp');
  const supplemental = supplementalMcpTools(['tool-mcp-a', 'tool-mcp-b']);
  assert.deepEqual(supplemental, ['tool-mcp-a', 'tool-mcp-b']);
  const seen: string[] = [];
  const search = await invokeRegisteredBaseTool('search1-search', {
    job: { kind: 'search', query: 'public hymn' },
    authorization: { rtrvr: bearer, notte: bearer, search1: bearer },
    pageTransport: () => ({ close: async () => undefined, fetch: async url => { seen.push(String(url)); return Response.json({ results: [] }); } }),
  });
  assert.deepEqual(seen, ['https://api.search1api.com/search']);
  assert.equal(search.calls.length, 1);
  assert.equal(search.supplemental.length, 0);
  const social: string[] = [];
  await invokeRegisteredBaseTool('socialcrawl-tiktok', {
    handle: 'creator',
    socialKey: 'fixture-socialcrawl',
    socialTransport: () => ({ close: async () => undefined, fetch: async url => { social.push(String(url)); return Response.json({ success: true, data: { posts: [], pagination: { has_more: false, next_cursor: null } }, credits_used: 1, request_id: 'req' }); } }),
  });
  assert.equal(social.length, 1);
  assert.equal(social[0].startsWith('https://www.socialcrawl.dev/v1/tiktok/profile/videos?'), true);
  const scraped: string[] = [];
  await invokeRegisteredBaseTool('scrapecreators-reddit-search', {
    query: 'public hymn',
    scrapeKey: 'fixture-scrape-creators',
    scrapeTransport: (_e, _o, headers) => ({ close: async () => undefined, fetch: async url => { scraped.push(String(url)); assert.equal(String(url).includes('fixture-scrape-creators'), false); assert.equal(headers['x-api-key'], 'fixture-scrape-creators'); return Response.json({}); } }),
  });
  assert.equal(scraped[0].startsWith('https://api.scrapecreators.com/v1/reddit/search?'), true);
  await assert.rejects(invokeRegisteredBaseTool('creator insights'), { status: 409 });
});
