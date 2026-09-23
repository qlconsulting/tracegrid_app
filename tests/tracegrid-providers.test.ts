import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync } from 'node:crypto';
import { createTraceGridWorker } from '../worker/stratsight/lib/tracegrid-tools';
import { createWorkerTransport, workerSignature } from '../lib/tracegrid/runtime/worker-transport';
import { PROVIDERS, providerApiTools, WORKER_PROTOCOL, WORKER_URL } from '../lib/tracegrid/provider-catalog';
import { createProviderSetup } from '../lib/tracegrid/runtime/provider-setup';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { aliasSchema, digest } from '../lib/tracegrid/runtime/validation';
import type { Connection } from '../lib/tracegrid/runtime/contracts';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';
const pair = generateKeyPairSync('ed25519');
const signingKey = pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
const publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const secret = 'fixture-provider-private-key';
function envelope(overrides: Record<string, unknown> = {}) { return { protocol: WORKER_PROTOCOL, providerId: 'miromiro-mcp', operation: 'request', method: 'POST', path: '/mcp', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }), headers: { accept: 'application/json, text/event-stream' }, ...overrides }; }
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

test('Paperguide uses x-api-key and rtrvr rejects shared-state overrides and enforces bounded task defaults', async () => {
  const f = fixture(); const paper = envelope({ providerId: 'paperguide-api', method: 'GET', path: '/v1/search?query=climate' }); delete paper.body;
  assert.equal((await f.handle(request(paper))).status, 200); assert.equal(new Headers(f.calls[0].init.headers).get('x-api-key'), secret); assert.equal(new Headers(f.calls[0].init.headers).get('Authorization'), null);
  const agent = envelope({ providerId: 'rtrvr-api', path: '/agent', body: JSON.stringify({ input: 'Read public information' }) });
  assert.equal((await f.handle(request(agent))).status, 200);
  const body = JSON.parse(String(f.calls[1].init.body)); assert.equal(body.response.verbosity, 'final'); assert.equal(body.options.limits.creditCeiling.credits, 5); assert.equal(body.continuePlanning, false); assert.equal(body.tools.mode, 'none'); assert.equal(body.reuseArtifacts.mode, 'off');
  for (const key of ['history', 'trajectoryId', 'settings', 'tools', 'webhooks']) assert.equal((await f.handle(request({ ...agent, body: JSON.stringify({ input: 'test', [key]: {} }) }))).status, 400);
  assert.equal(f.calls.length, 2);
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
  const registry = await store.registry(administrator); assert.equal(registry.connections.length, 5); assert.equal(registry.tools.length, 3); assert.equal(registry.grants.length, 0);
  assert(registry.connections.every(item => item.health === 'Not configured' && item.lastCheckedAt === null));
  const oauth = registry.connections.find(item => item.providerId === 'paperguide-mcp')!; assert.equal(oauth.credential.kind, 'oauth');
  const before = rows.length; for (const provider of PROVIDERS) await setup.install(provider.id, administrator); assert.equal(rows.length, before);
  rows.at(-1)!.state.tools = [];
  await setup.install('paperguide-api', administrator); assert.equal((await store.registry(administrator)).tools.length, 2);
  assert.equal((await createProviderSetup(createDurableStore(journal)).list(administrator)).length, 5);
  await assert.rejects(() => setup.install('rtrvr-api', { ...administrator, role: 'worker' }), { code: 'permission_denied' });
});

test('dispatch rejects changes to encoded API paths and input contracts', async () => {
  const adapters = createAdapters({ vault: { resolve: async () => ({ headers: {}, secretValues: [] }), assertManagedGrant: async () => undefined }, allowedOrigins: [], providerCatalog: [], managedCall: async () => ({ data: {}, error: null }), transportFactory: () => { throw new Error('Must block before networking'); } });
  const conn = connection('rtrvr-api'); const declared = providerApiTools('rtrvr-api')[0]; const tool = { ...declared, id: 'test', connectionId: conn.id, connectionRevision: 1, schemaDigest: digest(declared.inputSchema), source: 'registered-api' as const, available: true };
  await assert.rejects(() => adapters.api.execute(conn, { ...tool, api: { ...tool.api, path: '/different' } }, { input: 'test' }, { signal: AbortSignal.timeout(1000), beforeDispatch: async () => undefined }), { code: 'tool_unavailable' }); assert.equal(tool.effect, 'unknown'); assert.equal(tool.approvedForHarmlessTest, false);
});
