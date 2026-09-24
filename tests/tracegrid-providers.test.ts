import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync } from 'node:crypto';
import { createTraceGridWorker } from '../worker/stratsight/lib/tracegrid-tools';
import { createWorkerTransport, workerSignature } from '../lib/tracegrid/runtime/worker-transport';
import { PROVIDERS, TEABLE_WORKER_SECRETS, classifyNetlifyEnvironmentKeys, providerDefinition, providerApiTools, selectProviderTools, WORKER_PROTOCOL, WORKER_URL } from '../lib/tracegrid/provider-catalog';
import { providerAppToolBlocked } from '../lib/tracegrid/result-access';
import { collectNetlifyProviderKeys } from '../lib/tracegrid/netlify-provider-sync';
import type { NetlifyEnvironmentMetadata, NetlifySource } from '../lib/tracegrid/netlify-settings';
import { createProviderSetup } from '../lib/tracegrid/runtime/provider-setup';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { aliasSchema, compileInputContract, digest } from '../lib/tracegrid/runtime/validation';
import type { Connection } from '../lib/tracegrid/runtime/contracts';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';
const pair = generateKeyPairSync('ed25519');
const signingKey = pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
const publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const secret = 'fixture-provider-private-key';
function envelope(overrides: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { protocol: WORKER_PROTOCOL, providerId: 'miromiro-mcp', operation: 'request', method: 'POST', path: '/mcp', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }), headers: { accept: 'application/json, text/event-stream' }, ...overrides };
  if (TEABLE_WORKER_SECRETS[data.providerId as keyof typeof TEABLE_WORKER_SECRETS] && !Object.prototype.hasOwnProperty.call(overrides, 'credential')) data.credential = secret;
  if (data.credential === null) delete data.credential;
  return data;
}
function request(data: unknown, extra: Record<string, string> = {}, timestamp = String(Date.now())) { const body = JSON.stringify(data); return new Request(WORKER_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-tracegrid-timestamp': timestamp, 'x-tracegrid-signature': workerSignature(body, timestamp, signingKey), ...extra }, body }); }
function fixture(response?: () => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const handle = createTraceGridWorker({ publicKey, env: () => secret, fetch: async (url, init) => { calls.push({ url: String(url), init: init! }); return response ? response() : Response.json({ ok: true }); } });
  return { handle, calls };
}
function connection(id = 'miromiro-mcp'): Connection { const provider = PROVIDERS.find(item => item.id === id)!; return { id: `provider_${id}`, providerId: id, name: provider.name, kind: provider.kind, transport: provider.kind === 'mcp' ? 'streamable-http' : 'https-json', endpoint: provider.endpoint, enabled: true, credential: { kind: 'worker', alias: `provider_${id}`, audience: provider.endpoint, provider: id }, revision: 1, health: 'Not configured', lastCheckedAt: null, error: null }; }

test('signed worker requests use provider-specific authentication and preserve only protocol headers', async () => {
  const f = fixture(() => Response.json({ jsonrpc: '2.0', id: 1, result: {} }, { headers: { 'mcp-session-id': 'session1', 'set-cookie': 'private-cookie' } }));
  const response = await f.handle(request(envelope()));
  assert.equal(response.status, 200); assert.equal(response.headers.get('mcp-session-id'), 'session1'); assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(f.calls[0].url, 'https://miromiro.app/mcp'); assert.equal(new Headers(f.calls[0].init.headers).get('Authorization'), `Bearer ${secret}`); assert.equal(f.calls[0].init.redirect, 'manual');
});

test('unsigned, stale, tampered and browser requests never contact providers', async () => {
  const f = fixture();
  assert.equal((await f.handle(new Request(WORKER_URL, { method: 'POST', body: '{}' }))).status, 401);
  assert.equal((await f.handle(request(envelope(), {}, String(Date.now() - 120000)))).status, 401);
  for (const extra of [{ origin: 'https://attacker.example' }, { 'sec-fetch-site': 'same-origin' }]) assert.equal((await f.handle(request(envelope(), extra))).status, 403);
  assert.equal((await f.handle(request(envelope(), { 'x-tracegrid-signature': 'A'.repeat(86) }))).status, 401); assert.equal(f.calls.length, 0);
});

test('worker rejects arbitrary destinations, credential names and unsupported requests', async () => {
  const f = fixture();
  for (const overrides of [{ path: 'https://evil.example/mcp' }, { path: '/other' }, { path: '/mcp?access_key=secret' }, { providerId: 'paperguide-mcp' }, { key: 'NETLIFY_ACCESS_TOKEN' }, { headers: { authorization: 'injected' } }, { body: JSON.stringify({ jsonrpc: '2.0', method: 'resources/read' }) }, { providerId: 'paperguide-api', method: 'POST', path: '/v1/search' }]) assert.equal((await f.handle(request(envelope(overrides)))).status, 400);
  assert.equal(f.calls.length, 0); assert(!aliasSchema.safeParse('TRACEGRID_WORKER_SIGNING_KEY').success);
});

test('CustomJS sends x-api-key and allows only the reviewed hosts and paths', async () => {
  const f = fixture();
  const html = envelope({ providerId: 'customjs-api', path: '/html2pdf', body: JSON.stringify({ input: { html: '<h1>Hello</h1>' } }) });
  assert.equal((await f.handle(request(html))).status, 200);
  assert.equal(f.calls[0].url, 'https://e.customjs.io/html2pdf');
  assert.equal(new Headers(f.calls[0].init.headers).get('x-api-key'), secret);
  assert.equal(new Headers(f.calls[0].init.headers).get('Authorization'), null);
  for (const [path, body] of [['/markdown2pdf', { input: { markdown: '# Hello' } }], ['/screenshot', { input: { url: 'https://example.com', commands: [{ action: 'wait', value: 1000 }] } }], ['/ai-scraper', { input: { goal: 'Extract the title from https://example.com', output: 'html' } }], ['/__js1-', { code: 'const { HTML2PDF } = require("./utils"); return HTML2PDF(input.html);', input: { html: '<h1>Hello World</h1>' }, returnBinary: 'true' }]] as const) {
    const data = envelope({ providerId: 'customjs-api', path, body: JSON.stringify(body) });
    assert.equal((await f.handle(request(data))).status, 200);
  }
  const pages = envelope({ providerId: 'customjs-pages', method: 'GET', path: '/pages/api/page' }); delete pages.body;
  assert.equal((await f.handle(request(pages))).status, 200);
  assert.equal(f.calls.at(-1)!.url, 'https://api.app.customjs.io/pages/api/page');
  for (const path of ['/scraper', '/__js1-' + secret, '/html2pdf?x-api-key=secret']) {
    const data = envelope({ providerId: 'customjs-api', path, body: JSON.stringify({ input: { html: '<h1>Hello</h1>' } }) });
    assert.equal((await f.handle(request(data))).status, 400);
  }
  const credentials = envelope({ providerId: 'customjs-api', path: '/ai-scraper', body: JSON.stringify({ input: { goal: 'Log in', credentials: { password: 'secret' } } }) });
  assert.equal((await f.handle(request(credentials))).status, 400);
  assert.equal(f.calls.length, 6);
});

test('CustomJS screenshot accepts the documented commands and crop and returns the PNG unchanged', async () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const f = fixture(() => new Response(png, { headers: { 'content-type': 'image/png', 'x-ratelimit-limit': '500', 'x-ratelimit-used': '12', 'x-ratelimit-remaining': '488' } }));
  const body = { input: { url: 'https://example.com', commands: [{ action: 'click', selector: '#accept-cookies' }, { action: 'type', selector: '#email', value: 'me@example.com' }, { action: 'wait', value: 1000 }, { action: 'scroll', value: 500 }], box: { x: 0, y: 0, width: 1200, height: 800 } } };
  const screenshot = providerApiTools('customjs-api').find(tool => tool.remoteName === 'screenshot')!;
  const validate = compileInputContract(screenshot.inputSchema);
  assert.equal(validate(body), true);
  assert.equal(validate({ input: { url: 'https://example.com', commands: [] } }), true);
  assert.equal(validate({ input: { url: 'https://example.com', box: { x: 0, y: 0, width: 0, height: 800 } } }), false);
  assert.equal(validate({ input: { url: 'https://example.com', commands: [{ action: 'click' }] } }), false);
  const response = await f.handle(request(envelope({ providerId: 'customjs-api', path: '/screenshot', body: JSON.stringify(body) })));
  assert.equal(response.status, 200); assert.equal(response.headers.get('content-type'), 'image/png'); assert.equal(response.headers.get('x-ratelimit-remaining'), '488');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), png);
  const empty = envelope({ providerId: 'customjs-api', path: '/screenshot', body: JSON.stringify({ input: { url: 'https://example.com', commands: [] } }) });
  assert.equal((await f.handle(request(empty))).status, 200);
  const crop = envelope({ providerId: 'customjs-api', path: '/screenshot', body: JSON.stringify({ input: { url: 'https://example.com', box: { x: 0, y: 0, width: 0, height: 800 } } }) });
  assert.equal((await f.handle(request(crop))).status, 400);
  const click = envelope({ providerId: 'customjs-api', path: '/screenshot', body: JSON.stringify({ input: { url: 'https://example.com', commands: [{ action: 'click' }] } }) });
  assert.equal((await f.handle(request(click))).status, 400);
  const leaked = fixture(() => new Response(Uint8Array.from([...png, ...new TextEncoder().encode(secret)]), { headers: { 'content-type': 'image/png' } }));
  const withheld = await leaked.handle(request(envelope({ providerId: 'customjs-api', path: '/screenshot', body: JSON.stringify({ input: { url: 'https://example.com' } }) })));
  assert.equal(withheld.status, 502); assert(!(await withheld.text()).includes(secret));
  assert.equal(f.calls.length, 2);
});

test('CustomJS scraper accepts an agent goal or exact commands and returns JSON', async () => {
  const body = { status: 'success', extractions: { titles: ['Product A'], prices: ['$12.99'], final: 'https://example.s3.amazonaws.com/step.png' }, note: secret };
  const f = fixture(() => Response.json(body, { headers: { 'x-ratelimit-limit': '500', 'x-ratelimit-used': '12', 'x-ratelimit-remaining': '488' } }));
  const goal = { input: { goal: 'Go to shop.example.com/products and extract all product names and prices' } };
  const shot = { input: { goal: 'Go to dashboard.example.com, wait for the charts to load, and take a screenshot', output: 'screenshot' } };
  const commands = { input: { url: 'https://example.com', commands: [{ action: 'navigate', url: 'https://example.com/search' }, { action: 'type', selector: 'input[name=q]', value: 'customjs' }, { action: 'wait', ms: 1500 }, { action: 'extract', selector: 'h3.result-title', multiple: true, as: 'titles' }, { action: 'extract', selector: '.price', multiple: true, as: 'prices' }, { action: 'click', selector: 'button' }, { action: 'scroll', direction: 'down', amount: 400 }, { action: 'evaluate', expression: 'document.title', as: 'title' }, { action: 'screenshot', as: 'final' }], returnType: 'json' } };
  const scrape = providerApiTools('customjs-api').find(tool => tool.remoteName === 'scrape')!;
  const validate = compileInputContract(scrape.inputSchema);
  for (const args of [goal, shot, commands]) assert.equal(validate(args), true, JSON.stringify(args.input));
  assert.equal(validate({ input: { goal: 'Log in', credentials: { username: 'me', password: 'secret' } } }), false);
  assert.equal(validate({ input: { goal: 'Extract', commands: [{ action: 'click', selector: 'a' }] } }), false);
  const response = await f.handle(request(envelope({ providerId: 'customjs-api', path: '/ai-scraper', body: JSON.stringify(commands) })));
  assert.equal(response.status, 200); assert.equal(response.headers.get('content-type'), 'application/json'); assert.equal(response.headers.get('x-ratelimit-remaining'), '488');
  const text = await response.text(); assert.equal(text.includes(secret), false); assert.match(text, /\[redacted\]/); assert.match(text, /Product A/);
  assert.equal((await f.handle(request(envelope({ providerId: 'customjs-api', path: '/ai-scraper', body: JSON.stringify(goal) })))).status, 200);
  for (const rejected of [{ input: { url: 'https://example.com', commands: [] } }, { input: { url: 'https://example.com', commands: [{ action: 'wait', value: 1500 }] } }, { input: { goal: 'Log in', credentials: { password: 'secret' } } }, { input: { goal: 'Extract', commands: [{ action: 'click', selector: 'a' }] } }]) {
    assert.equal((await f.handle(request(envelope({ providerId: 'customjs-api', path: '/ai-scraper', body: JSON.stringify(rejected) })))).status, 400);
  }
  assert.equal(f.calls.length, 2);
});

test('CustomJS runs inline JavaScript without the key in the path and calls a stored function by ID', async () => {
  const pdf = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3]);
  const f = fixture(() => new Response(pdf, { headers: { 'content-type': 'application/pdf' } }));
  const inline = { input: { html: '<h1>Hello World</h1>' }, code: 'const { HTML2PDF } = require("./utils"); return HTML2PDF(input.html);', returnBinary: 'true' };
  const tool = providerApiTools('customjs-api').find(item => item.remoteName === 'run-javascript')!;
  const indexed = { input: '{"name":"Jon Doe"}', code: 'return input.name' };
  assert.equal(compileInputContract(tool.inputSchema)(inline), true);
  assert.equal(compileInputContract(tool.inputSchema)(indexed), true);
  const response = await f.handle(request(envelope({ providerId: 'customjs-api', path: '/__js1-', body: JSON.stringify(inline) })));
  assert.equal(response.status, 200); assert.equal(response.headers.get('content-type'), 'application/pdf');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), pdf);
  assert.equal((await f.handle(request(envelope({ providerId: 'customjs-api', path: '/__js1-', body: JSON.stringify(indexed) })))).status, 200);
  assert.equal(f.calls[0].url, 'https://e.customjs.io/__js1-');
  assert.equal(new Headers(f.calls[0].init.headers).get('x-api-key'), secret);
  const stored = providerApiTools('customjs-api').find(item => item.remoteName === 'call-stored-function')!;
  const args = { scriptId: '5CbuoC', Users: '[{"name":"John","lastName":"Doe"}]' };
  assert.equal(compileInputContract(stored.inputSchema)(args), true);
  const called = await f.handle(request(envelope({ providerId: 'customjs-api', path: '/5CbuoC', body: JSON.stringify({ Users: args.Users }) })));
  assert.equal(called.status, 200); assert.equal(f.calls[2].url, 'https://e.customjs.io/5CbuoC');
  for (const path of ['/' + secret, '/__js1-' + secret, '/not-an-id']) {
    assert.equal((await f.handle(request(envelope({ providerId: 'customjs-api', path, body: JSON.stringify({ Users: '[]' }) })))).status, 400);
  }
  const coded = envelope({ providerId: 'customjs-api', path: '/5CbuoC', body: JSON.stringify({ code: 'return 1' }) });
  assert.equal((await f.handle(request(coded))).status, 400);
  assert.equal(f.calls.length, 3);
});

test('CustomJS HTML pages list, create, and update the documented routes', async () => {
  const previous = process.env.CUSTOM_JS_API_KEY;
  process.env.CUSTOM_JS_API_KEY = secret;
  const f = apiFixture('customjs-pages');
  const list = f.tools.find(tool => tool.remoteName === 'list-pages')!;
  const upload = f.tools.find(tool => tool.remoteName === 'upload-page')!;
  const update = f.tools.find(tool => tool.remoteName === 'update-page')!;
  assert.equal(list.approvedForHarmlessTest, true); assert.equal(upload.effect, 'write'); assert.equal(update.effect, 'write');
  const permit = { signal: AbortSignal.timeout(1000), beforeDispatch: async () => undefined };
  await f.adapters.api.execute(f.conn, list, {}, permit);
  assert.equal(f.calls[0].url, 'https://api.app.customjs.io/pages/api/page'); assert.equal(f.calls[0].init.method, 'GET');
  assert.equal(new Headers(f.calls[0].init.headers).get('x-api-key'), secret);
  await f.adapters.api.execute(f.conn, upload, { name: 'Launch page', htmlContent: '<h1>Launch day</h1>' }, permit);
  assert.equal(f.calls[1].url, 'https://api.app.customjs.io/pages/page/upload-html'); assert.equal(f.calls[1].init.method, 'POST');
  assert.deepEqual(JSON.parse(String(f.calls[1].init.body)), { name: 'Launch page', htmlContent: '<h1>Launch day</h1>' });
  await f.adapters.api.execute(f.conn, update, { pageId: 'pg_8f21', name: 'Launch page', htmlContent: '<h1>Launch day v2</h1>' }, permit);
  assert.equal(f.calls[2].url, 'https://api.app.customjs.io/pages/api/page/id/pg_8f21/update-html'); assert.equal(f.calls[2].init.method, 'PUT');
  assert.deepEqual(JSON.parse(String(f.calls[2].init.body)), { name: 'Launch page', htmlContent: '<h1>Launch day v2</h1>' });
  await assert.rejects(() => f.adapters.api.execute(f.conn, upload, { name: 'Launch page' }, permit), { code: 'invalid_arguments' });
  await assert.rejects(() => f.adapters.api.execute(f.conn, update, { pageId: 'pg/8f21', htmlContent: '<h1>Launch day</h1>' }, permit), { code: 'invalid_arguments' });
  const missing = envelope({ providerId: 'customjs-pages', path: '/pages/page/upsert', body: JSON.stringify({ name: 'Launch page', htmlContent: '<h1>Launch day</h1>' }) });
  assert.equal((await f.handle(request(missing))).status, 400);
  assert.equal(f.calls.length, 3);
  if (previous === undefined) delete process.env.CUSTOM_JS_API_KEY; else process.env.CUSTOM_JS_API_KEY = previous;
});

test('Paperguide uses the signed TraceGrid secret as x-api-key and ignores the Netlify variable', async () => {
  const calls: { url: string; apiKey: string | null; authorization: string | null }[] = []; const keys: string[] = [];
  const handle = createTraceGridWorker({ publicKey, env: key => { keys.push(key); return 'netlify-old-key'; }, fetch: async (url, init) => { calls.push({ url: String(url), apiKey: new Headers(init?.headers).get('x-api-key'), authorization: new Headers(init?.headers).get('Authorization') }); return Response.json({ ok: true }); } });
  const paper = envelope({ providerId: 'paperguide-api', method: 'GET', path: '/v1/search?query=climate', credential: secret }); delete paper.body;
  assert.equal((await handle(request(paper))).status, 200);
  assert.deepEqual(calls, [{ url: 'https://api.paperguide.ai/v1/search?query=climate', apiKey: secret, authorization: null }]);
  assert.deepEqual(keys, []);
  const missing = envelope({ providerId: 'paperguide-api', method: 'GET', path: '/v1/usage', credential: null }); delete missing.body;
  assert.equal((await handle(request(missing))).status, 400);
  assert.equal((await handle(request(envelope({ credential: secret })))).status, 400);
  assert.equal(calls.length, 1);
  const previous = process.env.PAPER_GUIDE_API_KEY;
  process.env.PAPER_GUIDE_API_KEY = secret;
  try {
    let sent = '';
    const transport = createWorkerTransport(connection('paperguide-api'), { signingKey, network: { close: async () => undefined, fetch: async (_url, init) => { sent = String(init?.body); return new Response('{}', { status: 200, headers: { 'x-tracegrid-worker': WORKER_PROTOCOL } }); } } });
    await transport.fetch('https://api.paperguide.ai/v1/usage', { method: 'GET' });
    const parsed = JSON.parse(sent);
    assert.equal(parsed.credential, secret);
    assert.equal(parsed.providerId, 'paperguide-api');
    assert.equal(parsed.path, '/v1/usage');
  } finally { if (previous === undefined) delete process.env.PAPER_GUIDE_API_KEY; else process.env.PAPER_GUIDE_API_KEY = previous; }
  await assert.rejects(() => createWorkerTransport(connection('paperguide-api'), { signingKey, network: { close: async () => undefined, fetch: async () => new Response(null) } }).fetch('https://api.paperguide.ai/v1/usage', { method: 'GET' }), { code: 'authentication_required' });
});

test('Paperguide uses x-api-key and rtrvr rejects shared-state overrides and enforces bounded task defaults', async () => {
  const f = fixture(); const paper = envelope({ providerId: 'paperguide-api', method: 'GET', path: '/v1/search?query=climate', credential: secret }); delete paper.body;
  assert.equal((await f.handle(request(paper))).status, 200); assert.equal(new Headers(f.calls[0].init.headers).get('x-api-key'), secret); assert.equal(new Headers(f.calls[0].init.headers).get('Authorization'), null);
  const agent = envelope({ providerId: 'rtrvr-api', path: '/agent', body: JSON.stringify({ input: 'Read public information' }) });
  assert.equal((await f.handle(request(agent))).status, 200);
  const body = JSON.parse(String(f.calls[1].init.body)); assert.equal(body.response.verbosity, 'final'); assert.equal(body.options.limits.creditCeiling.credits, 5); assert.equal(body.continuePlanning, false); assert.equal(body.tools.mode, 'none'); assert.equal(body.reuseArtifacts.mode, 'off');
  for (const key of ['history', 'trajectoryId', 'settings', 'tools', 'webhooks']) assert.equal((await f.handle(request({ ...agent, body: JSON.stringify({ input: 'test', [key]: {} }) }))).status, 400);
  assert.equal(f.calls.length, 2);
});

test('rtrvr HTTP tool envelopes cannot target the signed-in browser or place the key in the URL', async () => {
  const f = fixture();
  for (const tool of ['planner', 'agent', 'scrape', 'take_page_action', 'schedule', 'user_function', 'upload_file']) {
    assert.equal((await f.handle(request(envelope({ body: JSON.stringify({ tool, params: { user_input: 'open the inbox' } }) })))).status, 400);
  }
  assert.equal((await f.handle(request(envelope({ path: '/?apiKey=rtrvr_secret&deviceId=device' })))).status, 400);
  assert.equal(f.calls.length, 0);
});

test('rtrvr capability checking reads account metadata without running an agent', async () => {
  const f = fixture(); const probe = envelope({ providerId: 'rtrvr-api', method: 'GET', path: '/agent', operation: 'probe' }); delete probe.body;
  assert.equal((await f.handle(request(probe))).status, 200); assert.equal(f.calls[0].url, 'https://mcp.rtrvr.ai/'); assert.deepEqual(JSON.parse(String(f.calls[0].init.body)), { tool: 'get_current_credits', params: {} });
});

test('streamed credential echoes are redacted across chunks; error bodies and redirects are hidden', async () => {
  const f = fixture(() => new Response(new ReadableStream({ start(controller) { for (const part of [`data: {"text":"${secret.slice(0, 8)}`, `${secret.slice(8)}"}\n\n`]) controller.enqueue(new TextEncoder().encode(part)); controller.close(); } }), { headers: { 'Content-Type': 'text/event-stream' } }));
  assert.equal(await (await f.handle(request(envelope()))).text(), 'data: {"text":"[redacted]"}\n\n');
  for (const status of [302, 401, 403, 500]) { const f = fixture(() => new Response(secret, { status, headers: { location: 'https://evil.example' } })); const response = await f.handle(request(envelope())); assert(!(await response.text()).includes(secret)); assert.equal(response.headers.get('location'), null); }
});

test('transport signs requests without forwarding provider keys, cookies or administrative tokens', async () => {
  const f = fixture(); let sent = '';
  const transport = createWorkerTransport(connection(), { signingKey, network: { close: async () => undefined, fetch: async (url, init) => { assert.equal(String(url), WORKER_URL); sent = String(init?.body); return f.handle(new Request(url, init)); } } });
  assert.equal((await transport.fetch('https://miromiro.app/mcp', { method: 'POST', headers: { Cookie: 'private-cookie', Authorization: 'admin-token' }, body: envelope().body })).status, 200);
  for (const hidden of [secret, 'private-cookie', 'admin-token']) assert(!sent.includes(hidden));
  await assert.rejects(() => transport.fetch('https://evil.example/mcp'), { code: 'destination_blocked' }); assert.equal(f.calls.length, 1);
  assert.throws(() => createWorkerTransport({ ...connection(), endpoint: 'https://evil.example' }), { code: 'destination_blocked' });
});

test('missing deployment and missing Netlify credentials cannot become a successful connection', async () => {
  const transport = createWorkerTransport(connection(), { signingKey, network: { close: async () => undefined, fetch: async () => new Response('Missing page', { status: 404 }) } });
  await assert.rejects(() => transport.fetch('https://miromiro.app/mcp'), { code: 'not_configured' });
  const handle = createTraceGridWorker({ publicKey, env: () => undefined }); assert.equal((await handle(request(envelope()))).status, 503);
});

test('provider setup is durable, idempotent, repairs partial registration and grants no tools', async () => {
  const rows: Commit[] = [seedCommit()]; rows[0].state.connections = []; rows[0].state.tools = []; rows[0].state.grants = [];
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { rows.push(structuredClone(commit)); }, async completions() { return []; } };
  const store = createDurableStore(journal); const setup = createProviderSetup(store);
  for (const provider of PROVIDERS) await setup.install(provider.id, administrator);
  const registry = await store.registry(administrator); assert.equal(registry.connections.length, 21); assert.equal(registry.tools.length, 51); assert.equal(registry.grants.length, 0);
  assert(registry.connections.every(item => item.health === 'Not configured' && item.lastCheckedAt === null));
  const oauth = registry.connections.find(item => item.providerId === 'paperguide-mcp')!; assert.equal(oauth.credential.kind, 'oauth');
  const localtry = registry.connections.find(item => item.providerId === 'localtry-mcp')!; assert.equal(localtry.endpoint, 'https://mcp.localtry.com/mcp'); assert.equal(localtry.credential.kind, 'oauth'); assert.match(localtry.error ?? '', /LocalTry OAuth/); assert.equal(registry.tools.some(tool => tool.connectionId === localtry.id), false); assert.deepEqual(PROVIDERS.find(item => item.id === 'localtry-mcp')!.agentIds, ['a4', 'a7', 'a12']); assert.deepEqual(PROVIDERS.find(item => item.id === 'localtry-mcp')!.allowedRemoteNames, ['run_social_research']);
  const before = rows.length; for (const provider of PROVIDERS) await setup.install(provider.id, administrator); assert.equal(rows.length, before);
  rows.at(-1)!.state.tools = [];
  await setup.install('paperguide-api', administrator); assert.equal((await store.registry(administrator)).tools.length, 2);
  assert.equal((await createProviderSetup(createDurableStore(journal)).list(administrator)).length, 21);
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

test('Flow discovery keeps the documented tools and marks reads separately from writes', () => {
  const names = ['flow_get_me', 'flow_list_team', 'flow_list_leads', 'flow_get_lead', 'flow_get_lead_activity', 'flow_list_lists', 'flow_get_list', 'flow_get_search_capabilities', 'flow_resolve_search_filters', 'flow_search_linkedin', 'flow_get_lead_messages', 'flow_get_lead_posts', 'flow_get_lead_scheduled_message', 'flow_get_dashboard_metrics', 'flow_get_invite_cap', 'flow_list_sent_invitations', 'flow_list_received_invitations', 'flow_send_message', 'flow_schedule_message', 'flow_cancel_scheduled_message', 'flow_send_connection_request', 'flow_withdraw_invitation', 'flow_respond_to_invitation', 'flow_react_to_post', 'flow_add_leads_to_list', 'flow_remove_lead_from_list', 'flow_update_lead', 'flow_create_lead', 'flow_create_list', 'flow_activate_list', 'flow_pause_list', 'flow_add_lead_from_url', 'flow_enrich_lead'];
  const discovered = [...names, 'flow_admin'].map(remoteName => ({ remoteName, title: remoteName, effect: 'unknown' as const, approvedForHarmlessTest: true }));
  const kept = selectProviderTools('chooseflow-mcp', discovered);
  assert.deepEqual(kept.map(tool => tool.remoteName), names);
  assert.equal(kept.find(tool => tool.remoteName === 'flow_search_linkedin')!.effect, 'read');
  assert.equal(kept.find(tool => tool.remoteName === 'flow_get_me')!.effect, 'read');
  assert.equal(kept.find(tool => tool.remoteName === 'flow_send_message')!.effect, 'write');
  assert.equal(kept.find(tool => tool.remoteName === 'flow_withdraw_invitation')!.effect, 'write');
  assert.equal(kept.every(tool => tool.approvedForHarmlessTest === false), true);
  const provider = PROVIDERS.find(item => item.id === 'chooseflow-mcp')!;
  assert.equal(provider.endpoint, 'https://api.chooseflow.ai/mcp');
  assert.equal(provider.credentialKey, null);
  assert.equal(provider.endpoint.includes('token='), false);
  assert.deepEqual(provider.agentIds, ['a4', 'a5', 'a7']);
});

test('Press Ranger discovery keeps only the journalist-database search', () => {
  const provider = PROVIDERS.find(item => item.id === 'pressranger-mcp')!;
  assert.equal(provider.endpoint, 'https://pressranger.com/mcp');
  assert.equal(provider.credentialKey, null);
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
  assert.throws(() => selectProviderTools('pressranger-mcp', [...discovered, { remoteName: 'find_journalists', title: 'Find journalists', detail: 'Search the journalist database', effect: 'unknown' as const, approvedForHarmlessTest: false }]), { code: 'tool_unavailable' });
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
  const previous = process.env.CUSTOM_JS_API_KEY;
  process.env.CUSTOM_JS_API_KEY = secret;
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const f = fixture(() => new Response(png, { headers: { 'content-type': 'image/png' } }));
  const adapters = createAdapters({ vault: { resolve: async () => ({ headers: {}, secretValues: [] }), assertManagedGrant: async () => undefined }, allowedOrigins: [], providerCatalog: [], managedCall: async () => ({ data: {}, error: null }), transportFactory: conn => createWorkerTransport(conn, { signingKey, network: { close: async () => undefined, fetch: async (url, init) => f.handle(new Request(url, init)) } }) });
  const conn = connection('customjs-api');
  const declared = providerApiTools('customjs-api').find(tool => tool.remoteName === 'screenshot')!;
  const tool = { ...declared, id: 'screenshot', connectionId: conn.id, connectionRevision: 1, schemaDigest: digest(declared.inputSchema), source: 'registered-api' as const, available: true };
  const result = await adapters.api.execute(conn, tool, { input: { url: 'https://example.com' } }, { signal: AbortSignal.timeout(1000), beforeDispatch: async () => undefined });
  assert.deepEqual(result.data, { mediaType: 'image/png', encoding: 'base64', body: Buffer.from(png).toString('base64') });
  if (previous === undefined) delete process.env.CUSTOM_JS_API_KEY; else process.env.CUSTOM_JS_API_KEY = previous;
});

test('the discarded Yorby integration cannot be reinstalled or dispatched by the worker', async () => {
  assert.equal(providerDefinition('anything-yorby-mcp'), undefined);
  assert.deepEqual(classifyNetlifyEnvironmentKeys(['NOTTE_API_KEY']).providerIds, ['notte-mcp']);
  const f = fixture(); assert.equal((await f.handle(request(envelope({ providerId: 'anything-yorby-mcp' })))).status, 400); assert.equal(f.calls.length, 0);
});

test('dispatch rejects changes to encoded API paths and input contracts', async () => {
  const adapters = createAdapters({ vault: { resolve: async () => ({ headers: {}, secretValues: [] }), assertManagedGrant: async () => undefined }, allowedOrigins: [], providerCatalog: [], managedCall: async () => ({ data: {}, error: null }), transportFactory: () => { throw new Error('Must block before networking'); } });
  const conn = connection('rtrvr-api'); const declared = providerApiTools('rtrvr-api')[0]; const tool = { ...declared, id: 'test', connectionId: conn.id, connectionRevision: 1, schemaDigest: digest(declared.inputSchema), source: 'registered-api' as const, available: true };
  await assert.rejects(() => adapters.api.execute(conn, { ...tool, api: { ...tool.api, path: '/different' } }, { input: 'test' }, { signal: AbortSignal.timeout(1000), beforeDispatch: async () => undefined }), { code: 'tool_unavailable' }); assert.equal(tool.effect, 'unknown'); assert.equal(tool.approvedForHarmlessTest, false);
});

test('new MCP providers pin their own origins, exact Netlify key names and authentication headers', async () => {
  for (const [id, expectedKey, header] of [['notte-mcp', 'NOTTE_API_KEY', 'Authorization'], ['narrateai-mcp', 'NARRATE_AI_API_KEY', 'x-api-key'], ['rival-ads-mcp', 'RIVAL_ADS_API_KEY', 'Authorization'], ['anytospeech-mcp', 'ANYTOSPEECH_API_KEY', 'Authorization'], ['tracetify-mcp', 'TRACETIFY_API_KEY', 'Authorization']]) {
    const provider = PROVIDERS.find(item => item.id === id)!; const calls: string[] = []; const keys: string[] = [];
    const handle = createTraceGridWorker({ publicKey, env: key => { keys.push(key); return secret; }, fetch: async (url, init) => { calls.push(String(url)); assert.equal(new Headers(init?.headers).get(header), header === 'Authorization' ? `Bearer ${secret}` : secret); assert.equal(new Headers(init?.headers).get(header === 'Authorization' ? 'x-api-key' : 'Authorization'), null); return Response.json({ jsonrpc: '2.0', id: 1, result: {} }); } });
    assert.equal((await handle(request(envelope({ providerId: id, path: new URL(provider.endpoint).pathname })))).status, 200);
    assert.deepEqual(calls, [provider.endpoint]); assert.deepEqual(keys, [expectedKey]);
    assert.equal((await handle(request(envelope({ providerId: id, path: 'https://backend.proshare.in/mcp' })))).status, 400); assert.equal(calls.length, 1);
  }
});

test('Search1, CustomJS, and Creator Insights use signed TraceGrid secrets and ignore Netlify variables', async () => {
  for (const [id, alias, header] of [['creator-insights-mcp', 'CREATOR_INSIGHTS_API_KEY', 'Authorization'], ['search1api-mcp', 'SEARCH_ONE_API_KEY', 'Authorization'], ['customjs-mcp', 'CUSTOM_JS_API_KEY', 'x-api-key']] as const) {
    const calls: { url: string; value: string | null }[] = []; const keys: string[] = [];
    const handle = createTraceGridWorker({ publicKey, env: key => { keys.push(key); return 'netlify-old-key'; }, fetch: async (url, init) => { calls.push({ url: String(url), value: new Headers(init?.headers).get(header) }); return Response.json({ jsonrpc: '2.0', id: 1, result: {} }); } });
    const provider = PROVIDERS.find(item => item.id === id)!;
    assert.equal((await handle(request(envelope({ providerId: id, path: new URL(provider.endpoint).pathname, credential: secret })))).status, 200);
    assert.deepEqual(calls, [{ url: provider.endpoint, value: header === 'Authorization' ? `Bearer ${secret}` : secret }]);
    assert.deepEqual(keys, []);
    assert.equal((await handle(request(envelope({ providerId: id, path: new URL(provider.endpoint).pathname, credential: null })))).status, 400);
    assert.equal((await handle(request(envelope({ credential: secret })))).status, 400);
    const previous = process.env[alias];
    process.env[alias] = secret;
    try {
      let sent = '';
      const transport = createWorkerTransport(connection(id), { signingKey, network: { close: async () => undefined, fetch: async (_url, init) => { sent = String(init?.body); return new Response('{}', { status: 200, headers: { 'x-tracegrid-worker': WORKER_PROTOCOL } }); } } });
      await transport.fetch(provider.endpoint, { method: 'POST', headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) });
      const parsed = JSON.parse(sent);
      assert.equal(parsed.credential, secret);
      assert.equal(parsed.providerId, id);
    } finally { if (previous === undefined) delete process.env[alias]; else process.env[alias] = previous; }
    await assert.rejects(() => createWorkerTransport(connection(id), { signingKey, network: { close: async () => undefined, fetch: async () => new Response(null) } }).fetch(provider.endpoint, { method: 'POST', body: '{}' }), { code: 'authentication_required' });
  }
});

const siteBeaconExamples: Record<string, Record<string, unknown>> = {
  account: {}, 'search-leads': { keyword: 'plumbers', location: 'Madrid, Spain', searchMode: 'website' }, 'list-searches': { limit: 10 }, 'get-search': { searchId: 'search-1' },
  'get-lead': { placeId: 'place1', findEmail: false }, 'enrich-lead': { placeId: 'place1', findEmail: true }, 'analyze-lead': { placeId: 'place1' },
  'list-crm-leads': { suppressed: false, outreachStatus: 'replied' }, 'save-lead': { placeId: 'place1', searchId: 'search1' }, 'get-crm-lead': { leadId: 'lead1' }, 'update-lead': { leadId: 'lead1', notes: 'Reviewed', status: 'New Lead' },
  'find-contact': { leadId: 'lead1' }, 'set-lead-status': { leadId: 'lead1', action: 'no-thanks' }, 'ai-visibility': { category: 'plumbers', city: 'Trieste', language: 'Italian' },
  'website-audit': { websiteUrl: 'https://example.com', businessName: 'Example', selectedContextId: 'individual' },
};
function apiFixture(providerId = 'sitebeacon-api') {
  const f = fixture();
  const adapters = createAdapters({ vault: { resolve: async () => ({ headers: {}, secretValues: [] }), assertManagedGrant: async () => undefined }, allowedOrigins: [], providerCatalog: [], managedCall: async () => ({ data: {}, error: null }), transportFactory: conn => createWorkerTransport(conn, { signingKey, network: { close: async () => undefined, fetch: async (url, init) => f.handle(new Request(url, init)) } }) });
  const conn = connection(providerId);
  const tools = providerApiTools(providerId).map(declared => ({ ...declared, id: declared.remoteName, connectionId: conn.id, connectionRevision: 1, schemaDigest: digest(declared.inputSchema), source: 'registered-api' as const, available: declared.available !== false }));
  return { ...f, adapters, conn, tools };
}

test('SiteBeacon contracts route query, record IDs and request bodies through the worker', async () => {
  const f = apiFixture(); let dispatches = 0;
  for (const tool of f.tools.filter(item => item.available)) {
    const args = siteBeaconExamples[tool.remoteName]; assert(compileInputContract(tool.inputSchema)(args), tool.remoteName);
    await f.adapters.api.execute(f.conn, tool, args, { signal: AbortSignal.timeout(1000), beforeDispatch: async () => { dispatches++; } });
    const call = f.calls.at(-1)!; const url = new URL(call.url);
    assert.equal(url.origin, 'https://sitebeacon.ai'); assert.equal(new Headers(call.init.headers).get('Authorization'), `Bearer ${secret}`);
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
  const f = apiFixture(); const permit = { signal: AbortSignal.timeout(1000), beforeDispatch: async () => undefined };
  const getSearch = f.tools.find(item => item.remoteName === 'get-search')!;
  for (const searchId of ['../me', '%2e%2e', 'x/y', 'x?teamId=other', 'https://evil.example']) await assert.rejects(() => f.adapters.api.execute(f.conn, getSearch, { searchId }, permit), { code: 'invalid_arguments' });
  const enrich = f.tools.find(item => item.remoteName === 'enrich-lead')!;
  await assert.rejects(() => f.adapters.api.execute(f.conn, { ...enrich, effect: 'read', approvedForHarmlessTest: true }, siteBeaconExamples['enrich-lead'], permit), { code: 'tool_unavailable' });
  await assert.rejects(() => f.adapters.api.execute(f.conn, { ...enrich, inputSchema: { type: 'object' } }, siteBeaconExamples['enrich-lead'], permit), { code: 'tool_unavailable' });
  const audit = f.tools.find(item => item.remoteName === 'website-audit')!;
  await assert.rejects(() => f.adapters.api.execute(f.conn, { ...audit, available: true }, siteBeaconExamples['website-audit'], permit), { code: 'tool_unavailable' });
  assert.equal((await f.handle(request(envelope({ providerId: 'sitebeacon-api', method: 'POST', path: '/api/ai/website-audit', body: JSON.stringify(siteBeaconExamples['website-audit']) })))).status, 409);
  assert.equal(f.calls.length, 0);
});

test('SiteBeacon worker refuses unknown parameters, implicit email charges and duplicate query arguments', async () => {
  const f = fixture();
  for (const path of ['/api/agent/lead?placeId=p', '/api/agent/me?api_key=anything', '/api/agent/leads?limit=1&limit=200', '/api/agent/searches/a%2Fb', '/api/agent/leads?outreachStatus=unsuppressed']) {
    const data = envelope({ providerId: 'sitebeacon-api', method: 'GET', path }); delete data.body; assert.equal((await f.handle(request(data))).status, 400);
  }
  assert.equal((await f.handle(request(envelope({ providerId: 'sitebeacon-api', method: 'PATCH', path: '/api/agent/leads/lead1', body: JSON.stringify({ suppressed: false }) })))).status, 400);
  assert.equal(f.calls.length, 0);
});

test('provider rate limits preserve numeric Retry-After without forwarding response bodies or retrying', async () => {
  const f = fixture(() => new Response(secret, { status: 429, headers: { 'Retry-After': '60' } }));
  const data = envelope({ providerId: 'sitebeacon-api', method: 'GET', path: '/api/agent/me' }); delete data.body;
  const result = await f.handle(request(data)); assert.equal(result.status, 429); assert.equal(result.headers.get('Retry-After'), '60'); assert(!(await result.text()).includes(secret)); assert.equal(f.calls.length, 1);
});

test('Netlify variable names install only catalog providers and leave platform and unknown keys unmapped', async () => {
  const classified = classifyNetlifyEnvironmentKeys(['NOTTE_API_KEY', 'RTRVR_API_KEY', 'PAPERGUIDE_API_KEY', 'CUSTOM_RESEARCH_KEY', 'TEABLE_APP_TOKEN', 'NETLIFY_ACCESS_TOKEN', 'TRACEGRID_WORKER_SIGNING_KEY', 'NEXT_PUBLIC_AUTH_PROVIDERS', 'AXIOM_FORGE_API_KEY', 'STRATSIGHT_PUBLIC_KEY', '']);
  assert.deepEqual(classified.providerIds, ['paperguide-api', 'rtrvr-mcp', 'rtrvr-api', 'notte-mcp']);
  assert.deepEqual(classified.unmapped, ['CUSTOM_RESEARCH_KEY']);
  const rows: Commit[] = [seedCommit()]; rows[0].state.connections = []; rows[0].state.tools = []; rows[0].state.grants = [];
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { rows.push(structuredClone(commit)); }, async completions() { return []; } };
  const store = createDurableStore(journal); const setup = createProviderSetup(store);
  const first = await setup.sync(['MIRO_MIRO_API_KEY', 'SITE_BEACON_API_KEY', 'UNMAPPED_API_TOKEN', 'NETLIFY_ACCESS_TOKEN'], administrator);
  assert.deepEqual(first.installed, ['miromiro-mcp', 'sitebeacon-api']); assert.deepEqual(first.alreadyPresent, []); assert.deepEqual(first.unmapped, ['UNMAPPED_API_TOKEN']);
  const registry = await store.registry(administrator); assert.equal(registry.connections.length, 2); assert.equal(registry.grants.length, 0);
  const writes = rows.length; const second = await setup.sync(['MIRO_MIRO_API_KEY', 'SITE_BEACON_API_KEY'], administrator);
  assert.deepEqual(second.installed, []); assert.deepEqual(second.alreadyPresent, ['miromiro-mcp', 'sitebeacon-api']); assert.equal(rows.length, writes);
  await assert.rejects(() => setup.sync(['MIRO_MIRO_API_KEY'], { ...administrator, role: 'worker' }), { code: 'permission_denied' });
  const source: NetlifySource = { siteId: '1d77afce-570d-4309-8ec6-7ff9d0e64c47', context: 'production', scope: 'runtime' };
  const seen: string[] = [];
  const collected = await collectNetlifyProviderKeys(source, async input => {
    seen.push(input.scope);
    const variables = input.scope === 'functions'
      ? [{ key: 'NARRATE_AI_API_KEY', source: 'site' as const, scopes: ['functions'], contexts: ['production'], availability: 'netlify-only' as const }, { key: 'UNUSED_KEY', source: 'site' as const, scopes: ['functions'], contexts: ['production'], availability: 'not-set' as const }]
      : [{ key: 'CREATOR_INSIGHTS_API_KEY', source: 'site' as const, scopes: [input.scope], contexts: ['production'], availability: 'available' as const }];
    return { site: { id: source.siteId, name: 'strats-sight', accountId: 'account' }, variables, sharedVariablesAvailable: input.scope !== 'builds' } satisfies NetlifyEnvironmentMetadata;
  });
  assert.deepEqual(seen, ['builds', 'functions', 'runtime']);
  assert.deepEqual(collected.keys, ['CREATOR_INSIGHTS_API_KEY', 'NARRATE_AI_API_KEY']);
  assert.equal(collected.sharedVariablesAvailable, false);
});

test('Rival Ads accepts the workspace read and rejects keys in URLs or unknown routes', async () => {
  const f = fixture();
  const workspace = envelope({ providerId: 'rival-ads-api', method: 'GET', path: '/api/v1/workspace' }); delete workspace.body;
  assert.equal((await f.handle(request(workspace))).status, 200);
  assert.equal(f.calls[0].url, 'https://www.rivalads.io/api/v1/workspace');
  assert.equal(new Headers(f.calls[0].init.headers).get('Authorization'), `Bearer ${secret}`);
  for (const path of ['/api/v1/workspace?apiKey=ra_live_secret', '/api/v1/other']) {
    const data = envelope({ providerId: 'rival-ads-api', method: 'GET', path }); delete data.body; assert.equal((await f.handle(request(data))).status, 400);
  }
  assert.equal((await f.handle(request(envelope({ providerId: 'rival-ads-api', method: 'POST', path: '/api/v1/monitors', body: JSON.stringify({ name: 'Weekly', facebookPageUrl: 'https://facebook.com/example', apiKey: 'injected' }) })))).status, 400);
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

test('all Rival Ads contracts reach their exact worker routes, including PUT saved ads', async () => {
  const f = apiFixture('rival-ads-api'); let dispatches = 0;
  for (const tool of f.tools) {
    const args = rivalAdsExamples[tool.remoteName]; assert(args, tool.remoteName);
    assert(compileInputContract(tool.inputSchema)(args), tool.remoteName);
    await f.adapters.api.execute(f.conn, tool, args, { signal: AbortSignal.timeout(1000), beforeDispatch: async () => { dispatches++; } });
    const call = f.calls.at(-1)!; const url = new URL(call.url);
    assert.equal(url.origin, 'https://www.rivalads.io'); assert.equal(new Headers(call.init.headers).get('Authorization'), `Bearer ${secret}`);
    if (tool.remoteName === 'save-ad') {
      assert.equal(call.init.method, 'PUT'); assert.equal(url.pathname, '/api/v1/library/ads/ad-1');
      assert.deepEqual(JSON.parse(String(call.init.body)), { folderId: 'folder-1', note: 'Reviewed' });
    }
    if (tool.remoteName === 'request-sync') { assert.equal(call.init.method, 'POST'); assert.equal(call.init.body, undefined); }
    if (tool.remoteName === 'get-sync') { assert.equal(url.searchParams.get('jobId'), 'job-1'); assert.equal(call.init.method, 'GET'); }
  }
  assert.equal(dispatches, 24); assert.equal(f.calls.length, 24);
});

test('Rival Ads connectivity checks stay read-only and rejected dispatch never reaches the worker', async () => {
  const f = apiFixture('rival-ads-api'); await f.adapters.api.check(f.conn, f.tools);
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].url, 'https://www.rivalads.io/api/v1/workspace');
  assert.equal(f.calls[0].init.method, 'GET');
  const save = f.tools.find(tool => tool.remoteName === 'save-ad')!;
  assert.equal(save.effect, 'write'); assert.equal(save.approvedForHarmlessTest, false);
  const beforeDispatch = async () => { throw new Error('Approval revoked'); };
  await assert.rejects(() => f.adapters.api.execute(f.conn, save, rivalAdsExamples['save-ad'], { signal: AbortSignal.timeout(1000), beforeDispatch }), /Approval revoked/);
  assert.equal(f.calls.length, 1);
  const share = f.tools.find(tool => tool.remoteName === 'update-report-share')!;
  await assert.rejects(() => f.adapters.api.execute(f.conn, share, { monitorId: 'monitor-1', password: 'must-not-dispatch' }, { signal: AbortSignal.timeout(1000), beforeDispatch: async () => undefined }), { code: 'invalid_arguments' });
  for (const adId of ['../workspace', 'a/b', '%2e%2e', 'a?apiKey=key']) await assert.rejects(() => f.adapters.api.execute(f.conn, save, { adId }, { signal: AbortSignal.timeout(1000), beforeDispatch: async () => undefined }), { code: 'invalid_arguments' });
  assert.equal(f.calls.length, 1);
  const forbidden = envelope({ method: 'PUT' });
  assert.equal((await f.handle(request(forbidden))).status, 400); assert.equal(f.calls.length, 1);
});
