import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DIRECT_PROVIDER_SECRETS, PROVIDERS, RTRVR_CREDIT_CHECK_ENDPOINT, classifyGrantedSecrets, directProvider, directProviderAuth, providerDefinition, providerApiTools, selectProviderTools } from '../lib/tracegrid/provider-catalog';
import { providerAppToolBlocked } from '../lib/tracegrid/result-access';
import { createProviderSetup } from '../lib/tracegrid/runtime/provider-setup';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { createDirectProviderTransport } from '../lib/tracegrid/runtime/direct-provider-transport';
import { sanitize } from '../lib/tracegrid/runtime/sanitize';
import { aliasSchema, compileInputContract, digest } from '../lib/tracegrid/runtime/validation';
import type { Connection } from '../lib/tracegrid/runtime/contracts';
import type { SafeTransport } from '../lib/tracegrid/runtime/network';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';
const secret = 'fixture-provider-private-key';
const initialize = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
const permit = { signal: AbortSignal.timeout(10000), beforeDispatch: async () => undefined };
type Call = { url: string; init: RequestInit; credential: Record<string, string> };
function connection(id = 'miromiro-mcp'): Connection { const provider = PROVIDERS.find(item => item.id === id)!; return { id: `provider_${id}`, providerId: id, name: provider.name, kind: provider.kind, transport: provider.kind === 'mcp' ? 'streamable-http' : 'https-json', endpoint: provider.endpoint, enabled: true, credential: { kind: 'worker', alias: `provider_${id}`, audience: provider.endpoint, provider: id }, revision: 1, health: 'Not configured', lastCheckedAt: null, error: null }; }
function credentialHeader(id: string): Record<string, string> { const auth = directProviderAuth(id)!; return { [auth.header]: auth.header === 'Authorization' ? `Bearer ${secret}` : secret }; }
/** A network that records what TraceGrid would send. The credential header arrives the way the safe transport adds it. */
function recorder(calls: Call[], response?: () => Response) {
  return (_endpoint: string, _origins: readonly string[], credential: Record<string, string>): SafeTransport => ({ close: async () => undefined, fetch: async (url, init) => { calls.push({ url: String(url), init: init ?? {}, credential }); return response ? response() : Response.json({ ok: true }); } });
}
function direct(id = 'miromiro-mcp', response?: () => Response) {
  const calls: Call[] = [];
  const transport = createDirectProviderTransport(connection(id), credentialHeader(id), [new URL(providerDefinition(id)!.endpoint).origin], recorder(calls, response));
  return { transport, calls };
}
function apiFixture(providerId = 'sitebeacon-api', response?: () => Response) {
  const calls: Call[] = []; const network = recorder(calls, response);
  const adapters = createAdapters({ vault: { resolve: async () => ({ headers: credentialHeader(providerId), secretValues: [secret] }), assertManagedGrant: async () => undefined }, allowedOrigins: [], providerCatalog: [], managedCall: async () => ({ data: {}, error: null }), transportFactory: (conn, headers) => conn.endpoint === RTRVR_CREDIT_CHECK_ENDPOINT ? network(conn.endpoint, [], headers) : createDirectProviderTransport(conn, headers, [new URL(conn.endpoint).origin], network) });
  const conn = connection(providerId);
  const tools = providerApiTools(providerId).map(declared => ({ ...declared, id: declared.remoteName, connectionId: conn.id, connectionRevision: 1, schemaDigest: digest(declared.inputSchema), source: 'registered-api' as const, available: declared.available !== false }));
  return { calls, adapters, conn, tools };
}
/** What the provider receives: the credential header plus the forwarded protocol headers. */
const sent = (call: Call, name: string) => new Headers({ ...Object.fromEntries(new Headers(call.init.headers)), ...call.credential }).get(name);

test('direct MCP requests carry the provider credential and forward only protocol headers', async () => {
  const f = direct('miromiro-mcp', () => Response.json({ jsonrpc: '2.0', id: 1, result: {} }, { headers: { 'mcp-session-id': 'session1' } }));
  const response = await f.transport.fetch('https://miromiro.app/mcp', { method: 'POST', headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json', Cookie: 'private-cookie', Authorization: 'admin-token' }, body: initialize });
  assert.equal(response.headers.get('mcp-session-id'), 'session1');
  assert.equal(f.calls[0].url, 'https://miromiro.app/mcp'); assert.equal(sent(f.calls[0], 'Authorization'), `Bearer ${secret}`); assert.equal(f.calls[0].init.redirect, 'manual');
  const forwarded = new Headers(f.calls[0].init.headers); assert.equal(forwarded.get('cookie'), null); assert.equal(forwarded.get('authorization'), null); assert.equal(forwarded.get('accept'), 'application/json, text/event-stream');
  await f.transport.fetch('https://miromiro.app/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 7, result: {} }) });
  await f.transport.fetch('https://miromiro.app/mcp', { method: 'GET' });
  assert.equal(f.calls.length, 3);
});

test('direct transport rejects other destinations, keys in requests and unreviewed MCP messages', async () => {
  const f = direct();
  const cases: [string, RequestInit, string][] = [
    ['https://evil.example/mcp', { method: 'POST', body: initialize }, 'destination_blocked'],
    ['https://miromiro.app/other', { method: 'POST', body: initialize }, 'destination_blocked'],
    ['https://miromiro.app/mcp?access_key=secret', { method: 'POST', body: initialize }, 'destination_blocked'],
    ['https://miromiro.app/mcp', { method: 'PUT', body: initialize }, 'destination_blocked'],
    ['https://miromiro.app/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'resources/read' }) }, 'invalid_arguments'],
    ['https://miromiro.app/mcp', { method: 'POST', body: JSON.stringify([{ jsonrpc: '2.0', id: 3, method: 'tools/list' }]) }, 'invalid_arguments'],
    ['https://miromiro.app/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { arguments: { token: secret } } }) }, 'invalid_arguments'],
    ['https://miromiro.app/mcp', { method: 'GET', body: initialize }, 'invalid_arguments'],
  ];
  for (const [url, init, code] of cases) await assert.rejects(() => f.transport.fetch(url, init), { code }, `${init.method} ${url}`);
  assert.equal(f.calls.length, 0);
  assert.throws(() => createDirectProviderTransport({ ...connection(), endpoint: 'https://evil.example' }, credentialHeader('miromiro-mcp'), [], recorder([])), { code: 'destination_blocked' });
  assert(!aliasSchema.safeParse('TRACEGRID_WORKER_SIGNING_KEY').success);
});

test('a missing TraceGrid secret cannot become a successful connection', () => {
  assert.throws(() => createDirectProviderTransport(connection(), {}, [], recorder([])), { code: 'authentication_required' });
  assert.throws(() => createDirectProviderTransport(connection('rtrvr-api'), { 'x-api-key': secret }, [], recorder([])), { code: 'authentication_required' });
});

test('every keyed provider dispatches with its TraceGrid secret in its own header and origin', async () => {
  assert.deepEqual(PROVIDERS.filter(provider => provider.credentialKey && !DIRECT_PROVIDER_SECRETS[provider.id]).map(provider => provider.id), [], 'Every keyed provider has a TraceGrid secret');
  const expected: Record<string, { alias: string; header: string }> = {
    'rtrvr-mcp': { alias: 'RTRVR_API_KEY', header: 'Authorization' }, 'notte-mcp': { alias: 'NOTTE_API_KEY', header: 'Authorization' },
    'miromiro-mcp': { alias: 'MIRO_MIRO_API_KEY', header: 'Authorization' }, 'rival-ads-mcp': { alias: 'RIVAL_ADDS_API_KEY', header: 'Authorization' },
    'tracetify-mcp': { alias: 'TRACETIFY_API_KEY', header: 'Authorization' }, 'narrateai-mcp': { alias: 'NARRATE_AI_API_KEY', header: 'x-api-key' },
    'anytospeech-mcp': { alias: 'ANY_TO_SPEECH_API_KEY', header: 'Authorization' }, 'creator-insights-mcp': { alias: 'CREATOR_INSIGHTS_API_KEY', header: 'Authorization' },
    'search1api-mcp': { alias: 'SEARCH_ONE_API_KEY', header: 'Authorization' }, 'customjs-mcp': { alias: 'CUSTOM_JS_API_KEY', header: 'x-api-key' },
    'sitebeacon-api': { alias: 'SIGHT_BEACON_API_KEY', header: 'Authorization' }, 'rival-ads-api': { alias: 'RIVAL_ADDS_API_KEY', header: 'Authorization' },
    'rtrvr-api': { alias: 'RTRVR_API_KEY', header: 'Authorization' }, 'paperguide-api': { alias: 'PAPER_GUIDE_API_KEY', header: 'x-api-key' },
  };
  for (const [id, auth] of Object.entries(expected)) assert.deepEqual(directProviderAuth(id), auth, id);
  for (const provider of PROVIDERS.filter(item => item.kind === 'mcp' && DIRECT_PROVIDER_SECRETS[item.id])) {
    const auth = directProviderAuth(provider.id)!; const f = direct(provider.id, () => Response.json({ jsonrpc: '2.0', id: 1, result: {} }));
    await f.transport.fetch(provider.endpoint, { method: 'POST', body: initialize });
    assert.deepEqual(f.calls.map(call => call.url), [provider.endpoint], provider.id);
    assert.equal(sent(f.calls[0], auth.header), ['brightdata-mcp','connectsafely-mcp'].includes(provider.id) ? null : auth.header === 'Authorization' ? `Bearer ${secret}` : secret, provider.id);
    assert.equal(sent(f.calls[0], auth.header === 'Authorization' ? 'x-api-key' : 'Authorization'), null, provider.id);
    await assert.rejects(() => f.transport.fetch('https://backend.proshare.in/mcp', { method: 'POST', body: initialize }), { code: 'destination_blocked' });
  }
});

test('CustomJS sends x-api-key and allows only the reviewed hosts and paths', async () => {
  const f = direct('customjs-api');
  await f.transport.fetch('https://e.customjs.io/html2pdf', { method: 'POST', body: JSON.stringify({ input: { html: '<h1>Hello</h1>' } }) });
  assert.equal(f.calls[0].url, 'https://e.customjs.io/html2pdf'); assert.equal(sent(f.calls[0], 'x-api-key'), secret); assert.equal(sent(f.calls[0], 'Authorization'), null);
  for (const [path, body] of [['/markdown2pdf', { input: { markdown: '# Hello' } }], ['/screenshot', { input: { url: 'https://example.com', commands: [{ action: 'wait', value: 1000 }] } }], ['/ai-scraper', { input: { goal: 'Extract the title from https://example.com', output: 'html' } }], ['/__js1-', { code: 'const { HTML2PDF } = require("./utils"); return HTML2PDF(input.html);', input: { html: '<h1>Hello World</h1>' }, returnBinary: 'true' }]] as const) {
    await f.transport.fetch(`https://e.customjs.io${path}`, { method: 'POST', body: JSON.stringify(body) });
  }
  const pages = direct('customjs-pages'); await pages.transport.fetch('https://api.app.customjs.io/pages/api/page', { method: 'GET' });
  assert.equal(pages.calls[0].url, 'https://api.app.customjs.io/pages/api/page');
  for (const path of ['/scraper', '/__js1-' + secret, '/html2pdf?x-api-key=secret']) await assert.rejects(() => f.transport.fetch(`https://e.customjs.io${path}`, { method: 'POST', body: JSON.stringify({ input: { html: '<h1>Hello</h1>' } }) }), path);
  await assert.rejects(() => f.transport.fetch('https://e.customjs.io/ai-scraper', { method: 'POST', body: JSON.stringify({ input: { goal: 'Log in', credentials: { password: 'secret' } } }) }), { code: 'invalid_arguments' });
  assert.equal(f.calls.length, 5);
});

test('CustomJS screenshot accepts the documented commands and crop and returns the PNG unchanged', async () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const f = direct('customjs-api', () => new Response(png, { headers: { 'content-type': 'image/png', 'x-ratelimit-remaining': '488' } }));
  const body = { input: { url: 'https://example.com', commands: [{ action: 'click', selector: '#accept-cookies' }, { action: 'type', selector: '#email', value: 'me@example.com' }, { action: 'wait', value: 1000 }, { action: 'scroll', value: 500 }], box: { x: 0, y: 0, width: 1200, height: 800 } } };
  const screenshot = providerApiTools('customjs-api').find(tool => tool.remoteName === 'screenshot')!;
  const validate = compileInputContract(screenshot.inputSchema);
  assert.equal(validate(body), true);
  assert.equal(validate({ input: { url: 'https://example.com', commands: [] } }), true);
  assert.equal(validate({ input: { url: 'https://example.com', box: { x: 0, y: 0, width: 0, height: 800 } } }), false);
  assert.equal(validate({ input: { url: 'https://example.com', commands: [{ action: 'click' }] } }), false);
  const response = await f.transport.fetch('https://e.customjs.io/screenshot', { method: 'POST', body: JSON.stringify(body) });
  assert.equal(response.headers.get('content-type'), 'image/png'); assert.equal(response.headers.get('x-ratelimit-remaining'), '488');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), png);
  await f.transport.fetch('https://e.customjs.io/screenshot', { method: 'POST', body: JSON.stringify({ input: { url: 'https://example.com', commands: [] } }) });
  await assert.rejects(() => f.transport.fetch('https://e.customjs.io/screenshot', { method: 'POST', body: JSON.stringify({ input: { url: 'https://example.com', box: { x: 0, y: 0, width: 0, height: 800 } } }) }), { code: 'invalid_arguments' });
  await assert.rejects(() => f.transport.fetch('https://e.customjs.io/screenshot', { method: 'POST', body: JSON.stringify({ input: { url: 'https://example.com', commands: [{ action: 'click' }] } }) }), { code: 'invalid_arguments' });
  assert.equal(f.calls.length, 2);
  const leaked = apiFixture('customjs-api', () => new Response(Uint8Array.from([...png, ...new TextEncoder().encode(secret)]), { headers: { 'content-type': 'image/png' } }));
  await assert.rejects(() => leaked.adapters.api.execute(leaked.conn, leaked.tools.find(tool => tool.remoteName === 'screenshot')!, { input: { url: 'https://example.com' } }, permit), { code: 'provider_error' });
});

test('CustomJS scraper accepts an agent goal or exact commands, and results carry the secret for redaction', async () => {
  const f = direct('customjs-api');
  const goal = { input: { goal: 'Go to shop.example.com/products and extract all product names and prices' } };
  const shot = { input: { goal: 'Go to dashboard.example.com, wait for the charts to load, and take a screenshot', output: 'screenshot' } };
  const commands = { input: { url: 'https://example.com', commands: [{ action: 'navigate', url: 'https://example.com/search' }, { action: 'type', selector: 'input[name=q]', value: 'customjs' }, { action: 'wait', ms: 1500 }, { action: 'extract', selector: 'h3.result-title', multiple: true, as: 'titles' }, { action: 'extract', selector: '.price', multiple: true, as: 'prices' }, { action: 'click', selector: 'button' }, { action: 'scroll', direction: 'down', amount: 400 }, { action: 'evaluate', expression: 'document.title', as: 'title' }, { action: 'screenshot', as: 'final' }], returnType: 'json' } };
  const scrape = providerApiTools('customjs-api').find(tool => tool.remoteName === 'scrape')!;
  const validate = compileInputContract(scrape.inputSchema);
  for (const args of [goal, shot, commands]) assert.equal(validate(args), true, JSON.stringify(args.input));
  assert.equal(validate({ input: { goal: 'Log in', credentials: { username: 'me', password: 'secret' } } }), false);
  assert.equal(validate({ input: { goal: 'Extract', commands: [{ action: 'click', selector: 'a' }] } }), false);
  for (const args of [commands, goal]) await f.transport.fetch('https://e.customjs.io/ai-scraper', { method: 'POST', body: JSON.stringify(args) });
  for (const rejected of [{ input: { url: 'https://example.com', commands: [] } }, { input: { url: 'https://example.com', commands: [{ action: 'wait', value: 1500 }] } }, { input: { goal: 'Log in', credentials: { password: 'secret' } } }, { input: { goal: 'Extract', commands: [{ action: 'click', selector: 'a' }] } }]) {
    await assert.rejects(() => f.transport.fetch('https://e.customjs.io/ai-scraper', { method: 'POST', body: JSON.stringify(rejected) }), { code: 'invalid_arguments' });
  }
  assert.equal(f.calls.length, 2);
  const echoed = apiFixture('customjs-api', () => Response.json({ status: 'success', extractions: { titles: ['Product A'] }, note: secret }));
  const result = await echoed.adapters.api.execute(echoed.conn, echoed.tools.find(tool => tool.remoteName === 'scrape')!, commands, permit);
  assert.deepEqual(result.secretValues, [secret]);
  const stored = JSON.stringify(sanitize(result.data, result.secretValues)); assert.equal(stored.includes(secret), false); assert.match(stored, /Product A/);
});

test('CustomJS runs inline JavaScript without the key in the path and calls a stored function by ID', async () => {
  const f = direct('customjs-api');
  const inline = { input: { html: '<h1>Hello World</h1>' }, code: 'const { HTML2PDF } = require("./utils"); return HTML2PDF(input.html);', returnBinary: 'true' };
  const tool = providerApiTools('customjs-api').find(item => item.remoteName === 'run-javascript')!;
  const indexed = { input: '{"name":"Jon Doe"}', code: 'return input.name' };
  assert.equal(compileInputContract(tool.inputSchema)(inline), true);
  assert.equal(compileInputContract(tool.inputSchema)(indexed), true);
  await f.transport.fetch('https://e.customjs.io/__js1-', { method: 'POST', body: JSON.stringify(inline) });
  await f.transport.fetch('https://e.customjs.io/__js1-', { method: 'POST', body: JSON.stringify(indexed) });
  assert.equal(f.calls[0].url, 'https://e.customjs.io/__js1-'); assert.equal(sent(f.calls[0], 'x-api-key'), secret);
  const stored = providerApiTools('customjs-api').find(item => item.remoteName === 'call-stored-function')!;
  const args = { scriptId: '5CbuoC', Users: '[{"name":"John","lastName":"Doe"}]' };
  assert.equal(compileInputContract(stored.inputSchema)(args), true);
  await f.transport.fetch('https://e.customjs.io/5CbuoC', { method: 'POST', body: JSON.stringify({ Users: args.Users }) });
  assert.equal(f.calls[2].url, 'https://e.customjs.io/5CbuoC');
  for (const path of ['/' + secret, '/__js1-' + secret, '/not-an-id']) await assert.rejects(() => f.transport.fetch(`https://e.customjs.io${path}`, { method: 'POST', body: JSON.stringify({ Users: '[]' }) }), path);
  await assert.rejects(() => f.transport.fetch('https://e.customjs.io/5CbuoC', { method: 'POST', body: JSON.stringify({ code: 'return 1' }) }), { code: 'invalid_arguments' });
  assert.equal(f.calls.length, 3);
});

test('CustomJS HTML pages list, create, and update the documented routes', async () => {
  const f = apiFixture('customjs-pages');
  const list = f.tools.find(tool => tool.remoteName === 'list-pages')!;
  const upload = f.tools.find(tool => tool.remoteName === 'upload-page')!;
  const update = f.tools.find(tool => tool.remoteName === 'update-page')!;
  assert.equal(list.approvedForHarmlessTest, true); assert.equal(upload.effect, 'write'); assert.equal(update.effect, 'write');
  await f.adapters.api.execute(f.conn, list, {}, permit);
  assert.equal(f.calls[0].url, 'https://api.app.customjs.io/pages/api/page'); assert.equal(f.calls[0].init.method, 'GET');
  assert.equal(sent(f.calls[0], 'x-api-key'), secret);
  await f.adapters.api.execute(f.conn, upload, { name: 'Launch page', htmlContent: '<h1>Launch day</h1>' }, permit);
  assert.equal(f.calls[1].url, 'https://api.app.customjs.io/pages/page/upload-html'); assert.equal(f.calls[1].init.method, 'POST');
  assert.deepEqual(JSON.parse(String(f.calls[1].init.body)), { name: 'Launch page', htmlContent: '<h1>Launch day</h1>' });
  await f.adapters.api.execute(f.conn, update, { pageId: 'pg_8f21', name: 'Launch page', htmlContent: '<h1>Launch day v2</h1>' }, permit);
  assert.equal(f.calls[2].url, 'https://api.app.customjs.io/pages/api/page/id/pg_8f21/update-html'); assert.equal(f.calls[2].init.method, 'PUT');
  assert.deepEqual(JSON.parse(String(f.calls[2].init.body)), { name: 'Launch page', htmlContent: '<h1>Launch day v2</h1>' });
  await assert.rejects(() => f.adapters.api.execute(f.conn, upload, { name: 'Launch page' }, permit), { code: 'invalid_arguments' });
  await assert.rejects(() => f.adapters.api.execute(f.conn, update, { pageId: 'pg/8f21', htmlContent: '<h1>Launch day</h1>' }, permit), { code: 'invalid_arguments' });
  await assert.rejects(() => direct('customjs-pages').transport.fetch('https://api.app.customjs.io/pages/page/upsert', { method: 'POST', body: JSON.stringify({ name: 'Launch page', htmlContent: '<h1>Launch day</h1>' }) }), { code: 'invalid_arguments' });
  assert.equal(f.calls.length, 3);
});

test('Paperguide sends its TraceGrid secret as x-api-key and allows only its reviewed reads', async () => {
  const f = direct('paperguide-api');
  await f.transport.fetch('https://api.paperguide.ai/v1/search?query=climate', { method: 'GET' });
  assert.equal(f.calls[0].url, 'https://api.paperguide.ai/v1/search?query=climate'); assert.equal(sent(f.calls[0], 'x-api-key'), secret); assert.equal(sent(f.calls[0], 'Authorization'), null);
  for (const [url, init] of [['https://api.paperguide.ai/v1/search', { method: 'POST', body: '{}' }], ['https://api.paperguide.ai/v1/other', { method: 'GET' }], ['https://api.paperguide.ai/v1/usage?query=x', { method: 'GET' }]] as const) await assert.rejects(() => f.transport.fetch(url, init), { code: 'invalid_arguments' });
  assert.equal(f.calls.length, 1);
});

test('rtrvr agent tasks keep tool mode off and bounded defaults and reject shared-state overrides', async () => {
  const f = direct('rtrvr-api');
  await f.transport.fetch('https://api.rtrvr.ai/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ input: 'Read public information' }) });
  const body = JSON.parse(String(f.calls[0].init.body)); assert.equal(body.response.verbosity, 'final'); assert.equal(body.options.limits.creditCeiling.credits, 5); assert.equal(body.continuePlanning, false); assert.equal(body.tools.mode, 'none'); assert.equal(body.reuseArtifacts.mode, 'off');
  assert.equal(sent(f.calls[0], 'Authorization'), `Bearer ${secret}`);
  for (const key of ['history', 'trajectoryId', 'settings', 'tools', 'webhooks']) await assert.rejects(() => f.transport.fetch('https://api.rtrvr.ai/agent', { method: 'POST', body: JSON.stringify({ input: 'test', [key]: {} }) }), { code: 'invalid_arguments' });
  await assert.rejects(() => f.transport.fetch('https://api.rtrvr.ai/other', { method: 'POST', body: JSON.stringify({ input: 'test' }) }), { code: 'invalid_arguments' });
  assert.equal(f.calls.length, 1);
});

test('rtrvr MCP requests cannot target the signed-in browser or place the key in the URL', async () => {
  const f = direct('rtrvr-mcp');
  for (const tool of ['planner', 'agent', 'scrape', 'take_page_action', 'schedule', 'user_function', 'upload_file']) {
    await assert.rejects(() => f.transport.fetch('https://mcp.rtrvr.ai/', { method: 'POST', body: JSON.stringify({ tool, params: { user_input: 'open the inbox' } }) }), { code: 'invalid_arguments' });
  }
  await assert.rejects(() => f.transport.fetch('https://mcp.rtrvr.ai/?apiKey=rtrvr_secret&deviceId=device', { method: 'POST', body: initialize }), { code: 'destination_blocked' });
  assert.equal(f.calls.length, 0);
});

test('rtrvr capability checking reads account credits without running an agent', async () => {
  const f = apiFixture('rtrvr-api', () => Response.json({ success: true, data: { credits: 12 } }));
  await f.adapters.api.check(f.conn, f.tools);
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].url, RTRVR_CREDIT_CHECK_ENDPOINT); assert.equal(f.calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(String(f.calls[0].init.body)), { tool: 'get_current_credits', params: {} }); assert.equal(sent(f.calls[0], 'Authorization'), `Bearer ${secret}`);
  const rejected = apiFixture('rtrvr-api', () => new Response(null, { status: 401 }));
  await assert.rejects(() => rejected.adapters.api.check(rejected.conn, rejected.tools), { code: 'authentication_required' });
});

test('provider setup is durable, idempotent, repairs partial registration and grants no tools', async () => {
  const rows: Commit[] = [seedCommit()]; rows[0].state.connections = []; rows[0].state.tools = []; rows[0].state.grants = [];
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { rows.push(structuredClone(commit)); }, async completions() { return []; } };
  const store = createDurableStore(journal); const setup = createProviderSetup(store);
  for (const provider of PROVIDERS) await setup.install(provider.id, administrator);
  const registry = await store.registry(administrator); assert.equal(registry.connections.length, PROVIDERS.length); assert.equal(registry.tools.length, PROVIDERS.reduce((total,provider)=>total+providerApiTools(provider.id).length,0)); assert.equal(registry.grants.length, 0);
  assert.equal(registry.tools.find(tool => tool.connectionId === 'provider_google-fact-check-api')?.id, 'tool_native_gfactcheck_09282026_info_integrity', 'the native claim search keeps its declared tool id');
  assert(registry.connections.every(item => item.health === 'Not configured' && item.lastCheckedAt === null));
  for (const item of registry.connections) assert.equal(item.credential.kind, directProvider(item.providerId ?? '') ? 'worker' : 'oauth', item.providerId);
  assert((await store.approvedOrigins()).includes(new URL(RTRVR_CREDIT_CHECK_ENDPOINT).origin), 'rtrvr API approves its account-check host');
  const oauth = registry.connections.find(item => item.providerId === 'paperguide-mcp')!; assert.equal(oauth.credential.kind, 'oauth');
  const localtry = registry.connections.find(item => item.providerId === 'localtry-mcp')!; assert.equal(localtry.endpoint, 'https://mcp.localtry.com/mcp'); assert.equal(localtry.credential.kind, 'oauth'); assert.match(localtry.error ?? '', /LocalTry OAuth/); assert.equal(registry.tools.some(tool => tool.connectionId === localtry.id), false); assert.deepEqual(PROVIDERS.find(item => item.id === 'localtry-mcp')!.agentIds, ['a4', 'a5', 'a7', 'a12']); assert.deepEqual(PROVIDERS.find(item => item.id === 'localtry-mcp')!.allowedRemoteNames, ['run_social_research']);
  const blitz = registry.connections.find(item => item.providerId === 'blitzreels-mcp')!; assert.equal(blitz.endpoint, 'https://blitzreels.com/api/mcp'); assert.equal(blitz.credential.kind, 'worker'); assert.match(blitz.error ?? '', /app-granted/); assert.equal(registry.tools.some(tool => tool.connectionId === blitz.id), false); assert.deepEqual(PROVIDERS.find(item => item.id === 'blitzreels-mcp')!.agentIds, ['a8', 'a12']);
  const pubmed = registry.connections.find(item => item.providerId === 'pubmed-mcp')!; assert.deepEqual(pubmed.credential, { kind: 'worker', alias: pubmed.id, audience: 'https://pubmed.caseyjhand.com/mcp', provider: 'pubmed-mcp' }); assert.match(pubmed.error ?? '', /no credential is needed/);
  const fbi = registry.connections.find(item => item.providerId === 'fbi-crime-mcp')!;
  assert.equal(fbi.endpoint, 'https://mcp.olyport.com/fbi-crime/mcp');
  assert.deepEqual(fbi.credential, { kind: 'worker', alias: fbi.id, audience: fbi.endpoint, provider: 'fbi-crime-mcp' });
  assert.match(fbi.error ?? '', /no credential is needed/);
  assert.equal(registry.tools.some(tool => tool.connectionId === fbi.id), false, 'Adding the public server does not discover or invent tools');
  const exa = registry.connections.find(item => item.providerId === 'exa-mcp')!; assert.equal(exa.credential.kind, 'worker'); assert.match(exa.error ?? '', /free tier until the Teable secret EXA_API_KEY is granted/);
  const legis = registry.connections.find(item => item.providerId === 'legismcp')!; assert.match(legis.error ?? '', /app-granted key directly/);
  const before = rows.length; for (const provider of PROVIDERS) await setup.install(provider.id, administrator); assert.equal(rows.length, before);
  rows.at(-1)!.state.tools = [];
  await setup.install('paperguide-api', administrator); assert.equal((await store.registry(administrator)).tools.length, 2);
  assert.equal((await createProviderSetup(createDurableStore(journal)).list(administrator)).length, PROVIDERS.length);
  await assert.rejects(() => setup.install('rtrvr-api', { ...administrator, role: 'worker' }), { code: 'permission_denied' });
});

test('LocalTry discovery keeps only social research and drops the rest of the CRM catalog', () => {
  const discovered = ['search_crm', 'run_social_research', 'run_localtry_command'].map(remoteName => ({ remoteName, title: remoteName, effect: 'unknown' as const, approvedForHarmlessTest: false }));
  const kept = selectProviderTools('localtry-mcp', discovered, true);
  assert.deepEqual(kept.map(tool => tool.remoteName), ['run_social_research']);
  assert.equal(kept[0].effect, 'write');
  assert.equal(kept[0].approvedForHarmlessTest, false);
  assert.equal(selectProviderTools('tracetify-mcp', discovered).length, 3);
  assert.throws(() => selectProviderTools('localtry-mcp', discovered.filter(tool => tool.remoteName !== 'run_social_research'), true), { code: 'tool_unavailable' });
});

test('Fuse discovery keeps the documented tools and marks the read-only ones', () => {
  const names = ['prospect_search', 'prospect_lists', 'campaigns', 'inbox', 'agents', 'smart_actions', 'analytics', 'website_intent', 'power_dialer', 'research', 'settings', 'integrations', 'deep_research_start', 'deep_research_status', 'rest_proxy'];
  const discovered = names.map(remoteName => ({ remoteName, title: remoteName, effect: 'unknown' as const, approvedForHarmlessTest: false }));
  const kept = selectProviderTools('fuse-mcp', discovered);
  assert.deepEqual(kept.map(tool => tool.remoteName), names.filter(name => name !== 'rest_proxy'));
  assert.equal(kept.find(tool => tool.remoteName === 'analytics')!.effect, 'read');
  assert.equal(kept.find(tool => tool.remoteName === 'website_intent')!.effect, 'read');
  assert.equal(kept.find(tool => tool.remoteName === 'power_dialer')!.effect, 'read');
  assert.equal(kept.find(tool => tool.remoteName === 'campaigns')!.effect, 'unknown');
  assert.equal(kept.every(tool => tool.approvedForHarmlessTest === false), true);
  const fuse = PROVIDERS.find(item => item.id === 'fuse-mcp')!;
  assert.equal(fuse.endpoint, 'https://mcp.tryfuse.ai');
  assert.equal(fuse.credentialKey, null);
  assert.equal(kept.every(tool => providerAppToolBlocked('fuse-mcp', tool.remoteName, tool.title)), false);
});

test('Press Ranger discovery keeps the journalist search and verified MCP credential', () => {
  const provider = PROVIDERS.find(item => item.id === 'pressranger-mcp')!;
  assert.equal(provider.endpoint, 'https://pressranger.com/mcp');
  assert.equal(provider.credentialKey, 'PRESS_RANGER_API_KEY');
  assert.deepEqual(provider.agentIds, ['a5', 'a7']);
  const discovered = [
    { remoteName: 'list_companies', title: 'List companies', detail: 'Manage company profiles', effect: 'unknown' as const, approvedForHarmlessTest: false },
    { remoteName: 'search_journalists', title: 'Search journalists', detail: 'Search the journalist database by the articles they publish', effect: 'unknown' as const, approvedForHarmlessTest: true },
    { remoteName: 'save_contact_list', title: 'Save a shortlist', detail: 'Save journalists to a contact list', effect: 'unknown' as const, approvedForHarmlessTest: false },
    { remoteName: 'create_release', title: 'Create a press release', detail: 'Draft a release', effect: 'unknown' as const, approvedForHarmlessTest: false },
  ];
  const kept = selectProviderTools('pressranger-mcp', discovered);
  assert.deepEqual(kept.map(tool => tool.remoteName), ['search_journalists']);
  assert.equal(kept[0].title, 'Search the journalist database');
  assert.equal(kept[0].effect, 'unknown');
  assert.equal(kept[0].approvedForHarmlessTest, false);
  assert.equal('detail' in kept[0], false);
  assert.throws(() => selectProviderTools('pressranger-mcp', discovered.filter(tool => tool.remoteName !== 'search_journalists')), { code: 'tool_unavailable' });
  assert.throws(() => selectProviderTools('pressranger-mcp', [...discovered, { remoteName: 'search-journalists', title: 'Find journalists', detail: 'Search the journalist database', effect: 'unknown' as const, approvedForHarmlessTest: false }]), { code: 'tool_unavailable' });
});

test('tools that only live in the provider application stay uncallable unless an API returns the result', () => {
  const tool = (remoteName: string, title = remoteName) => ({ remoteName, title, effect: 'unknown' as const, approvedForHarmlessTest: false, available: true });
  const rtrvr = selectProviderTools('rtrvr-mcp', ['act_on_tab', 'list_skills', 'get_skill'].map(name => tool(name)));
  assert.equal(rtrvr.find(item => item.remoteName === 'act_on_tab')!.available, false);
  assert.equal(rtrvr.find(item => item.remoteName === 'list_skills')!.available, true);
  const narrate = selectProviderTools('narrateai-mcp', [tool('narrate', 'The file is only available in the provider app')]);
  assert.equal(narrate[0].available, false);
  const custom = selectProviderTools('customjs-mcp', [tool('screenshot', 'View the result in the provider app')]);
  assert.equal(custom[0].available, true);
  assert.equal(providerAppToolBlocked('fuse-mcp', 'inbox', 'Answers in plain text. Results also appear in the Fuse app.'), false);
});

test('API image responses are stored so TraceGrid can render them', async () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const f = apiFixture('customjs-api', () => new Response(png, { headers: { 'content-type': 'image/png' } }));
  const result = await f.adapters.api.execute(f.conn, f.tools.find(tool => tool.remoteName === 'screenshot')!, { input: { url: 'https://example.com' } }, permit);
  assert.deepEqual(result.data, { mediaType: 'image/png', encoding: 'base64', body: Buffer.from(png).toString('base64') });
});

test('the discarded Yorby integration cannot be reinstalled or dispatched', () => {
  assert.equal(providerDefinition('anything-yorby-mcp'), undefined);
  assert.deepEqual(classifyGrantedSecrets(['NOTTE_API_KEY']).providerIds, ['notte-mcp']);
  const base = connection();
  assert.throws(() => createDirectProviderTransport({ ...base, providerId: 'anything-yorby-mcp', credential: { kind: 'worker', alias: base.id, audience: base.endpoint, provider: 'anything-yorby-mcp' } } as unknown as Connection, credentialHeader('miromiro-mcp'), [], recorder([])), { code: 'destination_blocked' });
});

test('dispatch rejects changes to encoded API paths and input contracts', async () => {
  const adapters = createAdapters({ vault: { resolve: async () => ({ headers: {}, secretValues: [] }), assertManagedGrant: async () => undefined }, allowedOrigins: [], providerCatalog: [], managedCall: async () => ({ data: {}, error: null }), transportFactory: () => { throw new Error('Must block before networking'); } });
  const conn = connection('rtrvr-api'); const declared = providerApiTools('rtrvr-api')[0]; const tool = { ...declared, id: 'test', connectionId: conn.id, connectionRevision: 1, schemaDigest: digest(declared.inputSchema), source: 'registered-api' as const, available: true };
  await assert.rejects(() => adapters.api.execute(conn, { ...tool, api: { ...tool.api, path: '/different' } }, { input: 'test' }, { signal: AbortSignal.timeout(1000), beforeDispatch: async () => undefined }), { code: 'tool_unavailable' }); assert.equal(tool.effect, 'unknown'); assert.equal(tool.approvedForHarmlessTest, false);
});

const siteBeaconExamples: Record<string, Record<string, unknown>> = {
  account: {}, 'search-leads': { keyword: 'plumbers', location: 'Madrid, Spain', searchMode: 'website' }, 'list-searches': { limit: 10 }, 'get-search': { searchId: 'search-1' },
  'get-lead': { placeId: 'place1', findEmail: false }, 'enrich-lead': { placeId: 'place1', findEmail: true }, 'analyze-lead': { placeId: 'place1' },
  'list-crm-leads': { suppressed: false, outreachStatus: 'replied' }, 'save-lead': { placeId: 'place1', searchId: 'search1' }, 'get-crm-lead': { leadId: 'lead1' }, 'update-lead': { leadId: 'lead1', notes: 'Reviewed', status: 'New Lead' },
  'find-contact': { leadId: 'lead1' }, 'set-lead-status': { leadId: 'lead1', action: 'no-thanks' }, 'ai-visibility': { category: 'plumbers', city: 'Trieste', language: 'Italian' },
  'website-audit': { websiteUrl: 'https://example.com', businessName: 'Example', selectedContextId: 'individual' },
};

test('SiteBeacon contracts route query, record IDs and request bodies through their reviewed routes', async () => {
  const f = apiFixture(); let dispatches = 0;
  for (const tool of f.tools.filter(item => item.available)) {
    const args = siteBeaconExamples[tool.remoteName]; assert(compileInputContract(tool.inputSchema)(args), tool.remoteName);
    await f.adapters.api.execute(f.conn, tool, args, { signal: AbortSignal.timeout(1000), ...(tool.remoteName === 'account' ? {administrator:true as const} : {}), beforeDispatch: async () => { dispatches++; } });
    const call = f.calls.at(-1)!; const url = new URL(call.url);
    assert.equal(url.origin, 'https://sitebeacon.ai'); assert.equal(sent(call, 'Authorization'), `Bearer ${secret}`);
    if (tool.remoteName === 'get-lead') assert.equal(url.searchParams.get('findEmail'), 'false');
    if (tool.remoteName === 'enrich-lead') assert.equal(url.searchParams.get('findEmail'), 'true');
    if (tool.remoteName === 'get-search') assert.equal(url.pathname, '/api/agent/searches/search-1');
    if (tool.remoteName === 'update-lead') { assert.equal(url.pathname, '/api/agent/leads/lead1'); assert.equal(call.init.method, 'PATCH'); assert.deepEqual(JSON.parse(String(call.init.body)), { notes: 'Reviewed', status: 'New Lead' }); }
    if (tool.remoteName === 'set-lead-status') assert.equal(JSON.parse(String(call.init.body)).action, 'no-thanks');
  }
  assert.equal(dispatches, 14); assert.equal(f.calls.length, 14);
});

test('SiteBeacon free account check never starts a search, enrichment or CRM mutation', async () => {
  const f = apiFixture(); await f.adapters.api.check(f.conn, f.tools);
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].url, 'https://sitebeacon.ai/api/agent/me'); assert.equal(f.calls[0].init.method, 'GET');
  for (const name of ['search-leads', 'enrich-lead', 'analyze-lead', 'save-lead', 'update-lead', 'find-contact', 'set-lead-status', 'ai-visibility', 'website-audit']) {
    const tool = f.tools.find(item => item.remoteName === name)!; assert.notEqual(tool.effect, 'read'); assert.equal(tool.approvedForHarmlessTest, false);
  }
});

test('SiteBeacon rejects path injection, altered approval metadata and long-running audits before dispatch', async () => {
  const f = apiFixture();
  const getSearch = f.tools.find(item => item.remoteName === 'get-search')!;
  for (const searchId of ['../me', '%2e%2e', 'x/y', 'x?teamId=other', 'https://evil.example']) await assert.rejects(() => f.adapters.api.execute(f.conn, getSearch, { searchId }, permit), { code: 'invalid_arguments' });
  const enrich = f.tools.find(item => item.remoteName === 'enrich-lead')!;
  await assert.rejects(() => f.adapters.api.execute(f.conn, { ...enrich, effect: 'read', approvedForHarmlessTest: true }, siteBeaconExamples['enrich-lead'], permit), { code: 'tool_unavailable' });
  await assert.rejects(() => f.adapters.api.execute(f.conn, { ...enrich, inputSchema: { type: 'object' } }, siteBeaconExamples['enrich-lead'], permit), { code: 'tool_unavailable' });
  const audit = f.tools.find(item => item.remoteName === 'website-audit')!;
  await assert.rejects(() => f.adapters.api.execute(f.conn, { ...audit, available: true }, siteBeaconExamples['website-audit'], permit), { code: 'tool_unavailable' });
  await assert.rejects(() => direct('sitebeacon-api').transport.fetch('https://sitebeacon.ai/api/ai/website-audit', { method: 'POST', body: JSON.stringify(siteBeaconExamples['website-audit']) }), { code: 'tool_unavailable' });
  assert.equal(f.calls.length, 0);
});

test('SiteBeacon refuses unknown parameters, implicit email charges and duplicate query arguments', async () => {
  const f = direct('sitebeacon-api');
  for (const path of ['/api/agent/lead?placeId=p', '/api/agent/me?api_key=anything', '/api/agent/leads?limit=1&limit=200', '/api/agent/searches/a%2Fb', '/api/agent/leads?outreachStatus=unsuppressed']) {
    await assert.rejects(() => f.transport.fetch(`https://sitebeacon.ai${path}`, { method: 'GET' }), { code: 'invalid_arguments' }, path);
  }
  await assert.rejects(() => f.transport.fetch('https://sitebeacon.ai/api/agent/leads/lead1', { method: 'PATCH', body: JSON.stringify({ suppressed: false }) }), { code: 'invalid_arguments' });
  assert.equal(f.calls.length, 0);
});

test('provider rate limits fail the call without returning the response body or retrying', async () => {
  const f = apiFixture('sitebeacon-api', () => new Response(secret, { status: 429, headers: { 'Retry-After': '60' } }));
  const account = f.tools.find(tool => tool.remoteName === 'account')!;
  await assert.rejects(() => f.adapters.api.execute(f.conn, account, {}, {...permit,administrator:true}), (error: Error & { code?: string }) => error.code === 'provider_error' && !error.message.includes(secret));
  assert.equal(f.calls.length, 1);
});

test('granted secret classification never provisions connections and bulk setup stays disabled', async () => {
  const classified = classifyGrantedSecrets(['NOTTE_API_KEY', 'RTRVR_API_KEY', 'PAPER_GUIDE_API_KEY', 'PAPERGUIDE_API_KEY', 'CUSTOM_RESEARCH_KEY', 'TEABLE_APP_TOKEN', 'NETLIFY_ACCESS_TOKEN', 'TRACEGRID_WORKER_SIGNING_KEY', 'NEXT_PUBLIC_AUTH_PROVIDERS', 'AXIOM_FORGE_API_KEY', 'VIRALSKY_API_KEY', '']);
  assert.deepEqual(classified.providerIds, ['paperguide-api', 'rtrvr-mcp', 'rtrvr-api', 'notte-mcp', 'viralsky-mcp', 'viralsky-api']);
  assert.deepEqual(classified.unmapped, ['CUSTOM_RESEARCH_KEY', 'PAPERGUIDE_API_KEY']);
  const rows: Commit[] = [seedCommit()]; rows[0].state.connections = []; rows[0].state.tools = []; rows[0].state.grants = [];
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { rows.push(structuredClone(commit)); }, async completions() { return []; } };
  const store = createDurableStore(journal); const setup = createProviderSetup(store);
  await assert.rejects(() => setup.sync(['MIRO_MIRO_API_KEY', 'SITE_BEACON_API_KEY', 'UNMAPPED_API_TOKEN', 'NETLIFY_ACCESS_TOKEN'], administrator), { code: 'permission_denied' });
  await setup.list(administrator);
  const registry = await store.registry(administrator); assert.equal(registry.connections.length, 0); assert.equal(registry.grants.length, 0);
  assert.equal(rows.length, 1);
  await assert.rejects(() => setup.sync(['MIRO_MIRO_API_KEY'], { ...administrator, role: 'worker' }), { code: 'permission_denied' });
});

test('Rival Ads accepts the workspace read and rejects keys in URLs or unknown routes', async () => {
  const f = direct('rival-ads-api');
  await f.transport.fetch('https://www.rivalads.io/api/v1/workspace', { method: 'GET' });
  assert.equal(f.calls[0].url, 'https://www.rivalads.io/api/v1/workspace'); assert.equal(sent(f.calls[0], 'Authorization'), `Bearer ${secret}`);
  for (const path of ['/api/v1/workspace?apiKey=ra_live_secret', '/api/v1/other']) await assert.rejects(() => f.transport.fetch(`https://www.rivalads.io${path}`, { method: 'GET' }), { code: 'invalid_arguments' }, path);
  await assert.rejects(() => f.transport.fetch('https://www.rivalads.io/api/v1/monitors', { method: 'POST', body: JSON.stringify({ name: 'Weekly', facebookPageUrl: 'https://facebook.com/example', apiKey: 'injected' }) }), { code: 'invalid_arguments' });
  assert.equal(f.calls.length, 1);
});

const rivalAdsExamples: Record<string, Record<string, unknown>> = {
  workspace: {}, 'list-monitors': { limit: 10, cursor: 'next-page' },
  'create-monitor': { name: 'Weekly', facebookPageUrl: 'https://facebook.com/example' },
  'get-monitor': { monitorId: 'monitor-1' }, 'update-monitor': { monitorId: 'monitor-1', isActive: false },
  'delete-monitor': { monitorId: 'monitor-1' }, 'monitor-ads': { monitorId: 'monitor-1', period: 'week', region: 'US' },
  'monitor-analyses': { monitorId: 'monitor-1', limit: 10 }, 'request-sync': { monitorId: 'monitor-1' },
  'get-sync': { monitorId: 'monitor-1', jobId: 'job-1' }, 'list-projects': {},
  'create-project': { name: 'Review' }, 'get-project': { projectId: 'project-1' },
  'update-project': { projectId: 'project-1', name: 'Updated' }, 'delete-project': { projectId: 'project-1' },
  'list-folders': {}, 'create-folder': { name: 'Reviewed' }, 'update-folder': { folderId: 'folder-1', name: 'Renamed' },
  'delete-folder': { folderId: 'folder-1' }, 'list-saved-ads': { folderId: 'folder-1', limit: 10 },
  'save-ad': { adId: 'ad-1', folderId: 'folder-1', note: 'Reviewed' }, 'unsave-ad': { adId: 'ad-1' },
  'get-report-share': { monitorId: 'monitor-1' }, 'update-report-share': { monitorId: 'monitor-1', enabled: false },
};

test('all Rival Ads contracts reach their exact routes, including PUT saved ads', async () => {
  const f = apiFixture('rival-ads-api'); let dispatches = 0;
  for (const tool of f.tools) {
    const args = rivalAdsExamples[tool.remoteName]; assert(args, tool.remoteName);
    assert(compileInputContract(tool.inputSchema)(args), tool.remoteName);
    await f.adapters.api.execute(f.conn, tool, args, { signal: AbortSignal.timeout(1000), ...(tool.remoteName === 'workspace' ? {administrator:true as const} : {}), beforeDispatch: async () => { dispatches++; } });
    const call = f.calls.at(-1)!; const url = new URL(call.url);
    assert.equal(url.origin, 'https://www.rivalads.io'); assert.equal(sent(call, 'Authorization'), `Bearer ${secret}`);
    if (tool.remoteName === 'save-ad') {
      assert.equal(call.init.method, 'PUT'); assert.equal(url.pathname, '/api/v1/library/ads/ad-1');
      assert.deepEqual(JSON.parse(String(call.init.body)), { folderId: 'folder-1', note: 'Reviewed' });
    }
    if (tool.remoteName === 'request-sync') { assert.equal(call.init.method, 'POST'); assert.equal(call.init.body, undefined); }
    if (tool.remoteName === 'get-sync') { assert.equal(url.searchParams.get('jobId'), 'job-1'); assert.equal(call.init.method, 'GET'); }
  }
  assert.equal(dispatches, 24); assert.equal(f.calls.length, 24);
});

test('Rival Ads connectivity checks stay read-only and rejected dispatch never reaches the provider', async () => {
  const f = apiFixture('rival-ads-api'); await f.adapters.api.check(f.conn, f.tools);
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].url, 'https://www.rivalads.io/api/v1/workspace');
  assert.equal(f.calls[0].init.method, 'GET');
  const save = f.tools.find(tool => tool.remoteName === 'save-ad')!;
  assert.equal(save.effect, 'write'); assert.equal(save.approvedForHarmlessTest, false);
  const beforeDispatch = async () => { throw new Error('Approval revoked'); };
  await assert.rejects(() => f.adapters.api.execute(f.conn, save, rivalAdsExamples['save-ad'], { signal: AbortSignal.timeout(1000), beforeDispatch }), /Approval revoked/);
  assert.equal(f.calls.length, 1);
  const share = f.tools.find(tool => tool.remoteName === 'update-report-share')!;
  await assert.rejects(() => f.adapters.api.execute(f.conn, share, { monitorId: 'monitor-1', password: 'must-not-dispatch' }, permit), { code: 'invalid_arguments' });
  for (const adId of ['../workspace', 'a/b', '%2e%2e', 'a?apiKey=key']) await assert.rejects(() => f.adapters.api.execute(f.conn, save, { adId }, permit), { code: 'invalid_arguments' });
  assert.equal(f.calls.length, 1);
  await assert.rejects(() => direct().transport.fetch('https://miromiro.app/mcp', { method: 'PUT', body: initialize }), { code: 'destination_blocked' });
});
