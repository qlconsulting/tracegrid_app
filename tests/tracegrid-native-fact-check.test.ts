import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { planningCatalog } from '../lib/tracegrid/conductor/service';
import { registryServer } from '../lib/tracegrid/mcp-registry';
import { NATIVE_FACT_CHECK, NATIVE_FACT_CHECK_PROBE } from '../lib/tracegrid/native-fact-check';
import { classifyGrantedSecrets, directProviderAuth, providerApiTools, providerDefinition } from '../lib/tracegrid/provider-catalog';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { TeableCredentialVault } from '../lib/tracegrid/runtime/credentials';
import { createDirectProviderTransport } from '../lib/tracegrid/runtime/direct-provider-transport';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createProviderSetup } from '../lib/tracegrid/runtime/provider-setup';
import { sanitize } from '../lib/tracegrid/runtime/sanitize';
import { createRuntimeService } from '../lib/tracegrid/runtime/service';
import { digest } from '../lib/tracegrid/runtime/validation';
import type { Connection, Invocation, ToolDefinition } from '../lib/tracegrid/runtime/contracts';
import type { SafeTransport } from '../lib/tracegrid/runtime/network';
import type { Commit, Journal, RuntimeState } from '../lib/tracegrid/runtime/persistence-types';
import { missionToolMap, nativeMapRows } from '../lib/tracegrid/tool-map';
import { controlledLearning } from './learning-fixtures';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';

const secret = 'controlled-google-fact-check-key';
const ENDPOINT = 'https://factchecktools.googleapis.com';
const SEARCH = `${ENDPOINT}/v1alpha1/claims:search`;
const CHECKED = { health: 'Connected' as const, lastCheckedAt: '2026-09-28T00:00:00.000Z' };
type Call = { url: string; init: RequestInit; credential: Record<string, string> };

const connection = (overrides: Partial<Connection> = {}): Connection => ({
  id: 'provider_google-fact-check-api', providerId: 'google-fact-check-api', name: NATIVE_FACT_CHECK.title, kind: 'api', transport: 'https-json', endpoint: ENDPOINT, enabled: true,
  credential: { kind: 'worker', alias: 'provider_google-fact-check-api', audience: ENDPOINT, provider: 'google-fact-check-api' }, revision: 1, health: 'Not configured', lastCheckedAt: null, error: null, ...overrides,
});
const declared = providerApiTools('google-fact-check-api')[0];
const tool: ToolDefinition = { ...declared, id: declared.id!, connectionId: 'provider_google-fact-check-api', connectionRevision: 1, source: 'registered-api', available: true, schemaDigest: digest(declared.inputSchema) };
const permit = { signal: AbortSignal.timeout(10000), beforeDispatch: async () => undefined };
const claims = { claims: [{ text: 'A ceasefire was signed on Monday.', claimant: 'Channel', claimReview: [{ publisher: { name: 'PolitiFact', site: 'politifact.com' }, url: 'https://www.politifact.com/factchecks/example/', textualRating: 'False', languageCode: 'en' }] }] };

/** Google's side of the wire: records each request, with the credential header the safe transport would add. */
function google(calls: Call[], respond: () => Response = () => Response.json(claims)) {
  return (_endpoint: string, _origins: readonly string[], credential: Record<string, string>): SafeTransport => ({ close: async () => undefined, fetch: async (url, init) => { calls.push({ url: String(url), init: init ?? {}, credential }); return respond(); } });
}
function adapters(calls: Call[], respond?: () => Response) {
  return createAdapters({ vault: { resolve: async () => ({ headers: { 'X-Goog-Api-Key': secret }, secretValues: [secret] }), assertManagedGrant: async () => undefined }, allowedOrigins: [ENDPOINT], providerCatalog: [], managedCall: async () => ({ data: null, error: null }),
    transportFactory: (conn, headers) => createDirectProviderTransport(conn, headers, [ENDPOINT], google(calls, respond)) });
}
const sent = (call: Call, name: string) => new Headers({ ...Object.fromEntries(new Headers(call.init.headers)), ...call.credential }).get(name);
/** The Teable credential grant list and the app runtime environment, as the vault reads them. */
async function withGrantedKey<T>(run: (grant: { granted: boolean }) => Promise<T>): Promise<T> {
  const saved = { ...process.env }, original = globalThis.fetch, grant = { granted: true };
  Object.assign(process.env, { TEABLE_API_URL: 'https://teable.test', TEABLE_APP_TOKEN: 'controlled-platform-token', TEABLE_APP_ID: 'appbZgHbvZ5bQ0pmIeb', GOOGLE_FACT_CHECK_TOOLS_KEY: secret });
  globalThis.fetch = async () => Response.json({ grants: grant.granted ? [{ alias: 'GOOGLE_FACT_CHECK_TOOLS_KEY', credentialType: 'secret' }] : [] });
  try { return await run(grant); } finally {
    globalThis.fetch = original;
    for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
    Object.assign(process.env, saved);
  }
}
const agents = (ids: string[], disabled: string[] = []) => ids.map(id => ({ id, name: id, role: 'Role', enabled: !disabled.includes(id), missionIds: [], configuration: {} }));

test('the native module declares the owner\'s Mission Tool Map entry and keeps its key-boundary policy at the head of the file', () => {
  assert.deepEqual({ ...NATIVE_FACT_CHECK }, {
    providerId: 'google-fact-check-api', key: 'native:google_fact_check', toolId: 'tool_native_gfactcheck_09282026_info_integrity', remoteName: 'fact_check:search_claims',
    title: 'Google Fact Check API (Native)', provider: 'native_platform',
    capability: 'Programmatically queries global cross-referenced verification items and truth verdicts using the Google Fact Check Explorer ecosystem.',
  });
  const source = readFileSync('lib/tracegrid/native-fact-check.ts', 'utf8');
  assert.ok(source.startsWith('/**\n * @file native-fact-check.ts\n'), 'the policy block opens the file');
  const head = source.slice(0, source.indexOf('*/') + 2);
  for (const rule of ['@security COGNITIVE LAYER & PARAMETER BOUNDARY POLICY', '1. KEY RETRIEVAL DOMAIN:', 'server-side environment injection (e.g., process.env.GOOGLE_FACT_CHECK_TOOLS_KEY)',
    '2. PARAMETER CONTAINMENT:', 'tool configuration argument, or validation schema descriptor', '3. JOURNAL SECURITY (ANTI-LEAK GUARD):', "(e.g., 'X-Goog-Api-Key')", 'immutable TraceGrid Mission Journal is an immediate compliance']) {
    assert.ok(head.includes(rule), rule);
  }
  assert.ok(head.includes('new URL("https://factchecktools.googleapis.com/v1alpha1/claims:search")'), 'the example pins the Fact Check origin and path');
  assert.equal(/googleapis\.com[`{$]/.test(head), false, 'the example never appends caller text to the host');
});

test('the claim search is a reviewed read-only GET whose only inputs are the four search parameters', () => {
  const provider = providerDefinition('google-fact-check-api')!;
  assert.deepEqual([provider.name, provider.kind, provider.endpoint, provider.credentialKey, provider.agentIds], ['Google Fact Check API (Native)', 'api', ENDPOINT, 'GOOGLE_FACT_CHECK_TOOLS_KEY', ['a3', 'a8']]);
  assert.deepEqual(directProviderAuth('google-fact-check-api'), { alias: 'GOOGLE_FACT_CHECK_TOOLS_KEY', header: 'X-Goog-Api-Key' });
  assert.deepEqual(classifyGrantedSecrets(['GOOGLE_FACT_CHECK_TOOLS_KEY']), { providerIds: ['google-fact-check-api'], unmapped: [] });
  assert.equal(providerApiTools('google-fact-check-api').length, 1);
  assert.deepEqual([declared.id, declared.remoteName, declared.title, declared.effect, declared.approvedForHarmlessTest], ['tool_native_gfactcheck_09282026_info_integrity', 'fact_check:search_claims', 'Google Fact Check API (Native)', 'read', false]);
  assert.deepEqual(declared.api, { method: 'GET', path: '/v1alpha1/claims:search', queryKeys: ['query', 'reviewPublisher', 'maxAgeDays', 'languageCode'], queryNames: { reviewPublisher: 'reviewPublisherSiteFilter' }, sendJsonBody: false });
  assert.deepEqual(Object.keys(declared.inputSchema.properties as object), ['query', 'reviewPublisher', 'maxAgeDays', 'languageCode']);
  assert.equal(declared.inputSchema.additionalProperties, false);
  assert.equal(/key|token|secret|password|authorization|default|example/i.test(JSON.stringify(declared.inputSchema)), false, 'no schema field or descriptor can carry the key');
  assert.equal(registryServer('google-fact-check-mcp'), undefined, 'the AG2 server is no longer a planned route');
});

test('each search sends the key only in the X-Goog-Api-Key header on the fixed route, and output that echoes it is redacted', async () => {
  const calls: Call[] = [];
  const echo = () => Response.json({ claims: [{ text: `Channel repeated ${secret}`, claimReview: [] }] });
  const result = await adapters(calls, echo).api.execute(connection(CHECKED), tool, { query: 'Ceasefire signed Monday', reviewPublisher: 'politifact.com', maxAgeDays: 30, languageCode: 'en' }, permit);
  assert.equal(calls.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(`${url.origin}${url.pathname}`, SEARCH);
  assert.deepEqual([...url.searchParams], [['query', 'Ceasefire signed Monday'], ['reviewPublisherSiteFilter', 'politifact.com'], ['maxAgeDays', '30'], ['languageCode', 'en']]);
  assert.deepEqual([calls[0].init.method, calls[0].init.body, calls[0].init.redirect], ['GET', undefined, 'manual']);
  assert.equal(sent(calls[0], 'X-Goog-Api-Key'), secret);
  assert.equal(sent(calls[0], 'Authorization'), null);
  assert.equal(calls[0].url.includes(secret), false);
  assert.deepEqual(result.secretValues, [secret]);
  const stored = JSON.stringify(sanitize(result.data, result.secretValues));
  assert.equal(stored.includes(secret), false); assert.match(stored, /\[redacted\]/);
});

test('the key cannot be passed as an argument: credential fields are refused and its value never leaves in a URL', async () => {
  const calls: Call[] = []; const api = adapters(calls).api;
  for (const args of [{ query: 'claim', key: secret }, { query: 'claim', api_key: secret }, { query: 'claim', 'X-Goog-Api-Key': secret }, { reviewPublisher: 'politifact.com', pageToken: 'next' }, { languageCode: 'en' }]) {
    await assert.rejects(() => api.execute(connection(CHECKED), tool, args, permit), { code: 'invalid_arguments' }, Object.keys(args).join(','));
  }
  await assert.rejects(() => api.execute(connection(CHECKED), tool, { query: `verify ${secret}` }, permit), { code: 'destination_blocked' }, 'the key typed into a query never reaches Google');
  assert.equal(calls.length, 0);
});

test('the direct transport admits only the reviewed claims:search request', async () => {
  const calls: Call[] = [];
  const transport = createDirectProviderTransport(connection(), { 'X-Goog-Api-Key': secret }, [ENDPOINT], google(calls));
  await transport.fetch(`${SEARCH}?query=ceasefire&reviewPublisherSiteFilter=politifact.com&maxAgeDays=7&languageCode=en`, { method: 'GET' });
  const refused: [string, string][] = [
    [`${SEARCH}?query=ceasefire&key=${secret}`, 'GET'], [`${SEARCH}?query=ceasefire&key=another`, 'GET'], [`${SEARCH}?query=ceasefire&pageToken=next`, 'GET'],
    [`${SEARCH}?reviewPublisher=politifact.com`, 'GET'], [`${SEARCH}?query=a&query=b`, 'GET'], [`${SEARCH}?languageCode=en`, 'GET'],
    [`${ENDPOINT}/v1alpha1/claims:imageSearch?imageUri=https%3A%2F%2Fexample.com%2Fa.png`, 'GET'], [`${ENDPOINT}/v1alpha1/pages`, 'GET'],
    [`${SEARCH}?query=ceasefire`, 'POST'], ['https://googleapis.com/v1alpha1/claims:search?query=ceasefire', 'GET'],
  ];
  for (const [url, method] of refused) await assert.rejects(() => transport.fetch(url, { method }), `${method} ${url}`);
  assert.equal(calls.length, 1);
  assert.equal(sent(calls[0], 'X-Goog-Api-Key'), secret);
});

test('the connection check is one free search with fixed arguments, and a refused key reads as authentication required', async () => {
  const calls: Call[] = [];
  await adapters(calls).api.check(connection(), [tool]);
  assert.deepEqual(NATIVE_FACT_CHECK_PROBE, { query: 'fact check' });
  assert.deepEqual(calls.map(call => call.url), [`${SEARCH}?query=fact+check`]);
  assert.equal(sent(calls[0], 'X-Goog-Api-Key'), secret);
  const invalidKey = () => Response.json({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }, { status: 400 });
  await assert.rejects(() => adapters([], invalidKey).api.check(connection(), [tool]), (error: Error & { code?: string }) => error.code === 'authentication_required' && /GOOGLE_FACT_CHECK_TOOLS_KEY as invalid/.test(error.message) && !error.message.includes(secret));
  await assert.rejects(() => adapters([], () => new Response(null, { status: 403 })).api.check(connection(), [tool]), { code: 'authentication_required' });
  await assert.rejects(() => adapters([], () => new Response(null, { status: 503 })).api.check(connection(), [tool]), { code: 'provider_error' });
  await assert.rejects(() => adapters([]).api.check(connection(), []), { code: 'tool_unavailable' });
});

test('the key comes from the server environment only after its Teable grant is confirmed, and fails closed without either', async () => {
  await withGrantedKey(async grant => {
    const vault = new TeableCredentialVault();
    assert.deepEqual(await vault.resolve(connection().credential), { headers: { 'X-Goog-Api-Key': secret }, secretValues: [secret] });
    grant.granted = false; await assert.rejects(() => vault.resolve(connection().credential), /not granted/);
    grant.granted = true; delete process.env.GOOGLE_FACT_CHECK_TOOLS_KEY; await assert.rejects(() => vault.resolve(connection().credential), /not available/);
  });
});

test('a search run end to end never writes the key to the mission journal or to the registry the screens read', async () => {
  await withGrantedKey(async () => {
    const seed = seedCommit();
    Object.assign(seed.state, { connections: [], tools: [], grants: [], tasks: [] });
    seed.state.agents.push({ id: 'a3', name: 'Browser Collector', role: 'Collection', enabled: true, missionIds: ['mission-1'], configuration: {} });
    const rows: Commit[] = [seed];
    const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { if (rows.some(row => row.version === commit.version)) throw Error('Unique revision'); rows.push(structuredClone(commit)); }, async completions(id) { return rows.flatMap(row => row.completion && (!id || row.completion.invocation.id === id) ? [structuredClone(row.completion)] : []); } };
    const store = createDurableStore(journal, controlledLearning(['agent-1', 'a3', 'a1', 'a2']));
    const calls: Call[] = [];
    const echo = () => Response.json({ claims: [{ text: `Channel repeated ${secret}`, claimReview: [{ publisher: { site: 'politifact.com' }, url: 'https://www.politifact.com/factchecks/example/', textualRating: 'False' }] }] });
    const service = createRuntimeService({ identity: { authenticate: async () => administrator }, store, allowedOrigins: store.approvedOrigins, approveOrigin: store.approveOrigin,
      adapters: createAdapters({ vault: new TeableCredentialVault(), allowedOrigins: store.approvedOrigins, providerCatalog: [], managedCall: async () => ({ data: null, error: null }), transportFactory: (conn, headers) => createDirectProviderTransport(conn, headers, [ENDPOINT], google(calls, echo)) }) });
    await createProviderSetup(store).install('google-fact-check-api', administrator);
    assert.equal((await service.command({ action: 'check', connectionId: 'provider_google-fact-check-api' }) as { health: string }).health, 'Connected');
    const head = structuredClone(rows.at(-1)!); delete head.completion; delete head.rejection;
    head.version += 1; head.commitId = randomUUID();
    head.state.tasks.push({ id: 'task-fact-check', missionId: 'mission-1', agentId: 'a3', connectionId: 'provider_google-fact-check-api', toolId: NATIVE_FACT_CHECK.toolId, arguments: { query: 'Ceasefire signed Monday', reviewPublisher: 'politifact.com' }, purpose: 'collection', writeApproval: null, status: 'queued' });
    rows.push(head);
    const invocation = await service.command({ action: 'execute', taskId: 'task-fact-check' }) as Invocation;
    assert.equal(invocation.status, 'succeeded', JSON.stringify(invocation.error));
    assert.equal(calls.length, 2, 'the connection check and the search');
    for (const call of calls) { assert.equal(sent(call, 'X-Goog-Api-Key'), secret); assert.equal(call.url.includes(secret), false); }
    assert.match(JSON.stringify(invocation.result), /\[redacted\]/);
    assert.equal(JSON.stringify(rows).includes(secret), false, 'no journal commit holds the key');
    assert.equal(JSON.stringify(await service.registry()).includes(secret), false, 'nor does anything the screens read');
  });
});

test('the Mission Tool Map row carries the declared entry, planned until the connection check passes, then renderable like an MCP row', () => {
  const state = (overrides: Partial<RuntimeState> = {}) => ({ agents: agents(['a1', 'a2', 'a3', 'a6', 'a8', 'a12']), connections: [connection(CHECKED)], tools: [tool], grants: [], ...overrides }) as unknown as RuntimeState;
  const [planned] = nativeMapRows(state({ connections: [], tools: [] }));
  assert.deepEqual({ ...planned, capability: planned.capability.split(' Planned: ')[0] }, {
    key: 'native:google_fact_check', toolId: 'tool_native_gfactcheck_09282026_info_integrity', connectionId: '', name: 'Google Fact Check API (Native)', provider: 'native_platform', remoteName: 'fact_check:search_claims', effect: 'read',
    agentIds: ['a3', 'a8'], capability: NATIVE_FACT_CHECK.capability, parameters: 'query, reviewPublisher, maxAgeDays, languageCode', renderable: false, abstractCategory: 'INFORMATION_INTEGRITY',
    sourceScope: ['us-media', 'foreign-media'], sourceReach: 'direct',
  });
  assert.match(planned.capability, / Planned: an administrator adds Google Fact Check API \(Native\) under Integrations and tests the connection\./);
  const [live] = nativeMapRows(state());
  assert.deepEqual(live, { ...planned, connectionId: 'provider_google-fact-check-api', capability: NATIVE_FACT_CHECK.capability, renderable: true });
  assert.equal(nativeMapRows(state({ connections: [connection({ ...CHECKED, health: 'Authentication required' })] }))[0].renderable, false);
  assert.equal(nativeMapRows(state({ connections: [connection({ ...CHECKED, enabled: false })] }))[0].renderable, false);
  assert.equal(nativeMapRows(state({ tools: [{ ...tool, connectionRevision: 2 }] }))[0].renderable, false, 'a tool from an older connection revision is not usable');
  assert.deepEqual(nativeMapRows(state({ agents: agents(['a1', 'a3', 'a8'], ['a8']) }))[0].agentIds, ['a3']);
  assert.deepEqual(nativeMapRows(state({ grants: [{ agentId: 'a3', connectionId: 'provider_google-fact-check-api', toolId: tool.id, enabled: false, schemaDigest: tool.schemaDigest, connectionRevision: 1 }] }))[0].agentIds, ['a8']);
});

test('GRIDLOCK binds the native row like an MCP row in INFORMATION_INTEGRITY, and the planner offers both only when that category is resolved', async () => {
  const mcp = { id: 'custom_news-fact-checker', providerId: 'news-fact-checker-mcp', name: 'News Fact Checker', kind: 'mcp', transport: 'streamable-http', endpoint: 'https://news-fact-checker.example/mcp', enabled: true, revision: 1, credential: { kind: 'none' }, ...CHECKED, error: null };
  const equibles = { id: 'provider_equibles-mcp', providerId: 'equibles-mcp', name: 'Equibles MCP', kind: 'mcp', transport: 'streamable-http', endpoint: 'https://mcp.equibles.com/mcp', enabled: true, revision: 1, credential: { kind: 'none' }, ...CHECKED, error: null };
  const mcpTool = (id: string, connectionId: string, remoteName: string, title: string) => ({ id, connectionId, connectionRevision: 1, remoteName, title, inputSchema: { type: 'object', properties: { query: { type: 'string' } } }, schemaDigest: id, effect: 'read', approvedForHarmlessTest: false, available: true, source: 'mcp-discovery' });
  const state = {
    agents: agents(['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11', 'a12']),
    connections: [connection(CHECKED), mcp, equibles],
    tools: [tool, mcpTool('verify-claim', mcp.id, 'verify_claim', 'Verify a news claim'), mcpTool('closing', equibles.id, 'GetLatestClosingPrices', 'Latest closing prices')],
    grants: [],
  } as unknown as RuntimeState;
  const intake = (raw_text_prompt: string, ui_collection_focus: string[] = []) => ({ raw_text_prompt, ui_feature_scopes: [], ui_collection_focus });
  const routing = (await missionToolMap(state, intake('need eyes on the disinfo campaign pushing fake ceasefire claims - check credibilty of the sources pls', ['Social Media'])))!;
  const bound = routing.rows.filter(row => row.category === 'INFORMATION_INTEGRITY');
  assert.deepEqual(bound.map(row => row.toolId), ['verify-claim', NATIVE_FACT_CHECK.toolId], 'both rows are active in the category, in map order');
  assert.equal(new Set(bound.map(row => row.rank)).size, 1, 'at the same category rank');
  assert.equal(routing.gridlock.categories.find(entry => entry.category === 'INFORMATION_INTEGRITY')?.active, 2);
  const catalog = planningCatalog(state, 8, routing);
  const offered = (id: string) => catalog.tools.find(item => item.id === id);
  assert.deepEqual([offered(NATIVE_FACT_CHECK.toolId)?.category, offered(NATIVE_FACT_CHECK.toolId)?.agentIds, offered(NATIVE_FACT_CHECK.toolId)?.purpose], ['INFORMATION_INTEGRITY', ['a3', 'a8'], NATIVE_FACT_CHECK.capability]);
  assert.deepEqual([offered('verify-claim')?.category, offered('verify-claim')?.agentIds], ['INFORMATION_INTEGRITY', ['a2', 'a12']]);
  assert.match(catalog.selectionRule, /native tools have Mission Tool Map rows too and are bound the same way/);
  const equity = planningCatalog(state, 8, await missionToolMap(state, intake('Track equity price moves and closing prices for the shell company network.')));
  assert.equal(equity.tools.some(item => item.id === 'closing'), true);
  assert.equal(equity.tools.some(item => item.id === NATIVE_FACT_CHECK.toolId || item.id === 'verify-claim'), false, 'neither is offered when the category is not resolved');
});
