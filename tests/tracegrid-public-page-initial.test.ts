import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEARCH1_NEWS_OUTLETS, search1ApiAuthorization, search1ApiEnvAliases, runPublicPageInitial, rtrvrCancel, type InitialTransportFactory, type PublicPageJob } from '../lib/tracegrid/agents/public-page-initial';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';

const rtrvrKey = 'fixture-rtrvr-key';
const notteKey = 'fixture-notte-key';
const searchKey = 'fixture-search1-key';
const authorization = { rtrvr: `Bearer ${rtrvrKey}`, notte: `Bearer ${notteKey}`, search1: `Bearer ${searchKey}` };
const mcpToolIds = ['tool-mcp-a', 'tool-mcp-b'];
const page = 'https://example.com/report';

type Seen = { url: string; method: string; body?: string; authorization: string };

function harness(handler: (seen: Seen) => Response) {
  const seen: Seen[] = [];
  const factory: InitialTransportFactory = (_endpoint, _origins, headers) => ({
    close: async () => undefined,
    fetch: async (url, init) => {
      const address = String(url);
      const body = typeof init?.body === 'string' ? init.body : undefined;
      const record = { url: address, method: init?.method ?? 'GET', body, authorization: headers.Authorization ?? '' };
      seen.push(record);
      for (const secret of [rtrvrKey, notteKey, searchKey]) assert.equal(address.includes(secret) || body?.includes(secret) === true, false);
      return handler(record);
    },
  });
  return { factory, seen };
}

function run(job: PublicPageJob, handler: (seen: Seen) => Response, agentId = 'a3') {
  const { factory, seen } = harness(handler);
  return runPublicPageInitial({ agentId, job, mcpToolIds, authorization, transport: factory }).then(result => ({ result, seen }));
}

const collectedScrape = () => Response.json({ success: true, status: 'done', trajectoryId: 'traj-1', tabs: [{ url: page, title: 'Report', status: 'ok', content: 'The report text.', tree: null, elementLinkRecord: null }], usageData: { credits: 1 }, egress: null, metadata: { responseRef: 'ref-1', apiKey: 'must-drop' } });

test('Search1API reads the existing env alias and does not add a new name', () => {
  const aliases = search1ApiEnvAliases();
  assert.equal(aliases.includes('SEARCH_ONE_API_KEY'), true);
  assert.equal(aliases.includes('SEARCH1API_API_KEY'), false);
  assert.equal(search1ApiAuthorization({ SEARCH_ONE_API_KEY: 'fixture-search1' }), 'Bearer fixture-search1');
  assert.equal(search1ApiAuthorization({ SEARCH1API_KEY: 'fixture-search1-alt' }).startsWith('Bearer '), true);
});

test('a page that rtrvr collects does not call Notte or Search1API', async () => {
  const { result, seen } = await run({ kind: 'page', urls: [page] }, () => collectedScrape());
  assert.deepEqual(seen.map(item => item.url), ['https://api.rtrvr.ai/scrape']);
  assert.equal(seen[0].authorization, authorization.rtrvr);
  assert.equal(seen[0].method, 'POST');
  const body = JSON.parse(seen[0].body!);
  assert.deepEqual(body.urls, [page]);
  assert.equal(body.settings.extractionConfig.totalBudgetMs, 15000);
  assert.equal(body.response.inlineOutputMaxBytes, 1048576);
  assert.equal(result.calls[0].collected, true);
  assert.equal(result.followOn, true);
  assert.equal((result.calls[0].kept as { metadata?: { responseRef?: string; apiKey?: string } }).metadata?.responseRef, 'ref-1');
  assert.equal((result.calls[0].kept as { metadata?: { apiKey?: string } }).metadata?.apiKey, undefined);
  assert.deepEqual(result.mcpToolIds, mcpToolIds);
});

test('a missed page falls through rtrvr, Notte, then Search1API crawl once', async () => {
  const { seen } = await run({ kind: 'page', urls: [page], instructions: 'Extract the headline.' }, call => {
    if (call.url.endsWith('/scrape') && call.url.includes('rtrvr')) return Response.json({ success: false, tabs: [] });
    if (call.url === 'https://api.notte.cc/scrape') return Response.json({ markdown: '', images: null, structured: null, vault_id: 'must-drop' });
    return Response.json({ url: page, content: 'crawled text' });
  });
  assert.deepEqual(seen.map(item => item.url), ['https://api.rtrvr.ai/scrape', 'https://api.notte.cc/scrape', 'https://api.search1api.com/crawl']);
  const notte = JSON.parse(seen[1].body!);
  assert.deepEqual(Object.keys(notte).sort(), ['instructions', 'only_main_content', 'scrape_images', 'scrape_links', 'url']);
  assert.equal(notte.only_main_content, false);
  assert.equal(notte.scrape_links, true);
  assert.equal(notte.scrape_images, false);
  assert.equal(notte.vault_id, undefined);
  assert.deepEqual(JSON.parse(seen[2].body!), { url: page });
  assert.equal(seen[2].authorization, authorization.search1);
});

test('Notte content stops the chain before crawl', async () => {
  const { seen } = await run({ kind: 'page', urls: [page] }, call => call.url.includes('notte') ? Response.json({ markdown: 'Page text', images: [], structured: { title: 'Report' } }) : Response.json({ success: false, tabs: [] }));
  assert.deepEqual(seen.map(item => item.url), ['https://api.rtrvr.ai/scrape', 'https://api.notte.cc/scrape']);
});

test('a signed-in page uses one rtrvr MCP call', async () => {
  const { result, seen } = await run({ kind: 'signed-in', url: page, deviceId: 'device-1' }, () => Response.json({ success: true, content: 'signed in text' }));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, 'https://mcp.rtrvr.ai/');
  assert.deepEqual(JSON.parse(seen[0].body!), { tool: 'scrape', params: { target: 'extension' }, deviceId: 'device-1' });
  assert.equal(result.calls[0].collected, true);
  assert.deepEqual(result.mcpToolIds, mcpToolIds);
});

test('a planned job sends one rtrvr agent call with final verbosity', async () => {
  const { seen } = await run({ kind: 'planned', input: 'Read the named public page.', urls: [page] }, () => Response.json({ result: { text: 'done', json: null }, output: null, usage: {}, metadata: { trajectoryId: 'agent-1' }, status: 'completed' }));
  assert.equal(seen.length, 1);
  const body = JSON.parse(seen[0].body!);
  assert.equal(seen[0].url, 'https://api.rtrvr.ai/agent');
  assert.equal(body.response.verbosity, 'final');
  assert.equal(body.tools.mode, 'none');
  assert.equal(body.reuseArtifacts.mode, 'off');
  assert.equal(body.options.ui.enableVnc, false);
  assert.equal(body.enableAdditionalTools, undefined);
});

test('screenshot and sitemap run only when the page job asks, after a collected rtrvr read', async () => {
  const png = Uint8Array.from([137, 80, 78, 71]);
  const { result, seen } = await run({ kind: 'page', urls: [page], visual: true, links: true }, call => {
    if (call.url.endsWith('/screenshot')) return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
    if (call.url.endsWith('/sitemap')) return Response.json({ links: [page] });
    return collectedScrape();
  });
  assert.deepEqual(seen.map(item => new URL(item.url).pathname), ['/scrape', '/screenshot', '/sitemap']);
  const shot = JSON.parse(seen[1].body!);
  assert.equal(shot.format, 'png');
  assert.equal(shot.full_page, false);
  assert.deepEqual(shot.viewport, { width: 1440, height: 900, device_scale_factor: 1 });
  assert.equal(shot.wait_until, 'load');
  assert.equal(shot.animations, 'disabled');
  assert.deepEqual(JSON.parse(seen[2].body!), { url: page });
  const image = result.calls[1].kept as { mediaType: string; bytes: Uint8Array };
  assert.equal(image.mediaType, 'image/png');
  assert.equal(image.bytes.byteLength, 4);
});

test('a question with no URL uses Notte search then one Search1API ask', async () => {
  const { seen } = await run({ kind: 'question', query: 'What changed on the public site this week?' }, () => Response.json({ results: [] }));
  assert.deepEqual(seen.map(item => item.url), ['https://api.notte.cc/search', 'https://api.search1api.com/ask']);
  assert.deepEqual(JSON.parse(seen[0].body!), { q: 'What changed on the public site this week?', depth: 'standard', outputType: 'searchResults' });
  assert.deepEqual(JSON.parse(seen[1].body!), { query: 'What changed on the public site this week?' });
  assert.equal(seen.filter(item => item.url.endsWith('/ask')).length, 1);
});

test('a search query uses Notte search then Search1API search and does not call news', async () => {
  const { seen } = await run({ kind: 'search', query: 'public ferry notices' }, () => Response.json({ results: [] }));
  assert.deepEqual(seen.map(item => item.url), ['https://api.notte.cc/search', 'https://api.search1api.com/search']);
  assert.deepEqual(JSON.parse(seen[1].body!), { query: 'public ferry notices', search_service: 'google', max_results: 5, crawl_results: 0, image: false, include_sites: [], exclude_sites: [], language: '' });
  assert.equal(seen.some(item => item.url.endsWith('/news')), false);
});

test('a transport failure is a missed call with an honest reason, and the other base calls still run', async () => {
  const outlets = SEARCH1_NEWS_OUTLETS.map(item => item.id);
  const { result, seen } = await run({ kind: 'news', query: 'public ferry notices' }, call => {
    if (call.url.includes('notte')) throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    const service = JSON.parse(call.body!).search_service;
    if (service === outlets[0]) throw new TypeError('fetch failed', { cause: { code: 'UND_ERR_SOCKET' } });
    if (service === outlets[1]) throw new DOMException('The operation timed out.', 'TimeoutError');
    if (service === outlets[2]) throw new TypeError('fetch failed', { cause: new Error('Destination resolution failed') });
    if (service === outlets[3]) throw new RuntimeFailure('task_busy', 'Every slot stayed in use, so TraceGrid sent no request.', 429);
    if (service === outlets[4]) throw new Error('Unexpected failure while reading the answer.');
    return Response.json({ results: [] });
  });
  assert.equal(seen.length, 1 + SEARCH1_NEWS_OUTLETS.length, 'every base call was still made');
  assert.equal(result.calls[0].reason, 'failed', 'a refused connection never reached the provider');
  const news = result.calls.filter(item => item.url.endsWith('/news'));
  assert.deepEqual(news.map(item => item.reason ?? null), ['dropped', 'timeout', 'failed', 'failed', 'dropped', null], 'dropped and unknown failures may have been sent; a failed lookup or a busy slot sent nothing');
  assert.equal(news[5].status, 200);
});

test('base calls stop at the step window: a call in flight is aborted, and one not yet sent is not started', async () => {
  const window = new AbortController();
  let sent = 0;
  const slow: InitialTransportFactory = () => ({ close: async () => undefined, fetch: (_url, init) => { sent++; return new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason), { once: true })); } });
  const pending = runPublicPageInitial({ agentId: 'a3', job: { kind: 'search', query: 'public ferry notices' }, mcpToolIds, authorization, transport: slow, signal: window.signal });
  setTimeout(() => window.abort(new DOMException('The step window ended.', 'TimeoutError')), 20);
  const result = await pending;
  assert.deepEqual(result.calls.map(item => item.reason), ['timeout', 'not-started'], 'Notte was in flight; Search1API was never sent');
  assert.equal(sent, 1);
});

test('news asks every verified Search1API outlet and still continues', async () => {
  const { result, seen } = await run({ kind: 'news', query: 'public ferry notices' }, () => Response.json({ results: [{ title: 'Notice', link: page }] }));
  const news = seen.filter(item => item.url.endsWith('/news'));
  assert.deepEqual(news.map(item => JSON.parse(item.body!).search_service), SEARCH1_NEWS_OUTLETS.map(item => item.id));
  assert.equal(news.every(item => JSON.parse(item.body!).news_service === undefined), true);
  assert.deepEqual(result.calls.filter(item => item.url.endsWith('/news')).map(item => (item.kept as { outlet: string }).outlet), SEARCH1_NEWS_OUTLETS.map(item => item.outlet));
  assert.equal(result.followOn, true);
  assert.deepEqual(result.mcpToolIds, mcpToolIds);
});

test('trending is only the github example and is not added to a page read', async () => {
  const { seen } = await run({ kind: 'trending' }, () => Response.json({ topics: [] }));
  assert.deepEqual(seen.map(item => item.url), ['https://api.search1api.com/trending']);
  assert.deepEqual(JSON.parse(seen[0].body!), { search_service: 'github', max_results: 10 });
});

test('the Notte account trail is a GET and is not called while collecting a page', async () => {
  const { seen } = await run({ kind: 'account-trail', action: 'created' }, () => Response.json({ items: [{ id: 'e1', token: 'must-drop' }], next_cursor: null, has_more: false }));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].method, 'GET');
  assert.equal(seen[0].url.startsWith('https://api.notte.cc/audit-events?'), true);
  assert.equal(seen[0].body, undefined);
  const { result } = await run({ kind: 'account-trail' }, () => Response.json({ items: [{ token: 'must-drop' }], next_cursor: 'next', has_more: true }));
  assert.deepEqual(result.calls[0].kept, { items: [{}], next_cursor: 'next', has_more: true });
  const pageRun = await run({ kind: 'page', urls: [page] }, () => collectedScrape());
  assert.equal(pageRun.seen.some(item => item.url.includes('audit-events')), false);
});

test('an rtrvr 409 is recovered once and is not posted again', async () => {
  const { seen } = await run({ kind: 'page', urls: [page], trajectoryId: 'traj-reuse-1' }, call => {
    if (call.method === 'POST') return new Response('{}', { status: 409, headers: { 'content-type': 'application/json' } });
    return collectedScrape();
  });
  assert.deepEqual(seen.map(item => `${item.method} ${item.url}`), ['POST https://api.rtrvr.ai/scrape', 'GET https://api.rtrvr.ai/executions/traj-reuse-1']);
  assert.deepEqual(rtrvrCancel('scrape', 'traj-reuse-1'), { method: 'POST', url: 'https://api.rtrvr.ai/scrape/cancel', body: { trajectoryId: 'traj-reuse-1' } });
});

test('other agents are not given this catalog and the MCP list stays intact', async () => {
  const { result, seen } = await run({ kind: 'page', urls: [page] }, () => { throw new Error('no call'); }, 'a7');
  assert.equal(seen.length, 0);
  assert.deepEqual(result.calls, []);
  assert.deepEqual(result.mcpToolIds, mcpToolIds);
});
