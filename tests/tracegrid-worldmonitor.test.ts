import assert from 'node:assert/strict';
import { test } from 'node:test';
import live from './fixtures/worldmonitor-mcp-tools.json';
import registry from '../lib/tracegrid/mcp-registry.json';
import { providerDefinition, providerSecretAlias, selectProviderTools } from '../lib/tracegrid/provider-catalog';
import { providerCredentialStatus } from '../lib/tracegrid/provider-credential-status';
import { sourceScopeFor } from '../lib/tracegrid/gridlock/source-scope';
import { constrainMediaTool, mediaApprovalRequired, mediaEvidenceReady } from '../lib/tracegrid/media-mcp-policy';
import { WORLD_MONITOR_TOOLS, WORLD_MONITOR_ACCOUNT_RESOURCE, assertWorldMonitorArguments, assertWorldMonitorResult, worldMonitorProtocolFailure } from '../lib/tracegrid/worldmonitor-provider';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { createDirectProviderTransport, directProviderConnection } from '../lib/tracegrid/runtime/direct-provider-transport';
import { compileInputContract, digest, toolIdentity } from '../lib/tracegrid/runtime/validation';
import { authorizeTask, taskApprovalDigest, createAgentRuntime } from '../lib/tracegrid/runtime/engine';
import { taskContext, administrator, controlledStore } from './runtime-fixtures';
import type { Connection, ToolDefinition, JsonObject, Identity } from '../lib/tracegrid/runtime/contracts';

const definition = providerDefinition('worldmonitor')!;
function connection(): Connection {
  return { ...taskContext().connection, id: 'provider_worldmonitor', providerId: 'worldmonitor', name: definition.name, endpoint: definition.endpoint, credential: { kind: 'worker', provider: 'worldmonitor', alias: 'provider_worldmonitor', audience: definition.endpoint } };
}
function tools() {
  const c = connection();
  return selectProviderTools('worldmonitor', live.map(item => constrainMediaTool(c, { id: toolIdentity(c.id, item.name), connectionId: c.id, connectionRevision: c.revision, remoteName: item.name, title: item.name, inputSchema: item.inputSchema as JsonObject, schemaDigest: digest(item.inputSchema), effect: 'unknown', source: 'mcp-discovery', available: true, approvedForHarmlessTest: false } as ToolDefinition)));
}
const tool = (name: string) => tools().find(item => item.remoteName === name)!;
const permit = () => ({ signal: AbortSignal.timeout(10000), beforeDispatch: async () => {} });
const dataResult = (value: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value });
function fixture() {
  const state = { calls: [] as JsonObject[], schemas: structuredClone(live), error: undefined as { code: number; message: string } | undefined, badAccount: false, resolutions: 0, result: dataResult({ cached_at: '2026-09-30T00:00:00Z', stale: false, data: [{ sourceUrl: 'https://example.org/source', title: 'Source-linked observation' }] }) };
  const adapters = createAdapters({ vault: { resolve: async () => { state.resolutions++; return { headers: { 'X-WorldMonitor-Key': 'controlled-key' }, secretValues: ['controlled-key'] }; }, assertManagedGrant: async () => {} }, allowedOrigins: [], providerCatalog: [], managedCall: async () => { throw Error('Unexpected managed call'); }, transportFactory: () => ({ close: async () => {}, fetch: async (_url, init) => {
    if (init?.method !== 'POST') return new Response(null, { status: 405 });
    const request = JSON.parse(String(init.body));
    if (request.method.startsWith('notifications/')) return new Response(null, { status: 202 });
    state.calls.push(request);
    const result = request.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'worldmonitor-fixture', version: '1.22.0' } }
      : request.method === 'tools/list' ? { tools: state.schemas }
      : request.method === 'resources/read' ? { contents: [{ uri: WORLD_MONITOR_ACCOUNT_RESOURCE, mimeType: 'application/json', text: JSON.stringify(state.badAccount ? { error: 'no account' } : { used: 0, limit: 100, remaining: 100, accountName: 'PRIVATE ACCOUNT CONTENT' }) }] }
      : state.result;
    return Response.json({ jsonrpc: '2.0', id: request.id, ...(state.error && ['resources/read', 'tools/call'].includes(request.method) ? { error: state.error } : { result }) });
  } }) });
  return { state, adapters };
}

test('World Monitor pins the live catalog, local boundaries, matching registry and explicit secret alias', () => {
  assert.equal(live.length, 77); assert.equal(tools().length, 76);
  assert.deepEqual(registry.servers.find(s => s.id === 'worldmonitor')!.allowedTools, WORLD_MONITOR_TOOLS);
  assert.equal(registry.servers.find(s => s.id === 'worldmonitor')!.intake, false);
  for (const item of tools()) { assert(item.available, item.remoteName); assert.doesNotThrow(() => compileInputContract(item.inputSchema)); }
  assert(!tools().some(item => item.remoteName === 'open_news_dashboard' || item.approvedForHarmlessTest));
  assert.equal(providerSecretAlias('worldmonitor', ['WORLD_MONITOR_API_KEY']), 'WORLD_MONITOR_API_KEY');
  assert.equal(providerSecretAlias('worldmonitor', ['WORLD_MONITOR_API_KEY', 'WORLDMONITOR_API_KEY']), 'WORLDMONITOR_API_KEY');
  assert.equal(providerCredentialStatus(definition, null, { grantedSecrets: ['WORLD_MONITOR_API_KEY'], availableSecrets: ['WORLD_MONITOR_API_KEY'] }).canTest, true);
  const c = connection(); c.credential = { kind: 'oauth', alias: c.id, audience: c.endpoint, encryptedToken: 'saved-token', hasAccessToken: true };
  assert.equal(directProviderConnection(c), c);
});

test('bounded arguments reject uncapped defaults, projections, credential overrides and invalid dependent fields', () => {
  assertWorldMonitorArguments('get_conflict_events', { country: 'UA', limit: 5 });
  for (const args of [{}, { limit: 0 }, { limit: 51 }, { limit: 1.5 }, { limit: 1, api_key: 'override' }, { limit: 1, jmespath: '界'.repeat(400) }]) assert.throws(() => assertWorldMonitorArguments('get_conflict_events', args));
  assert.throws(() => assertWorldMonitorArguments('get_intel_timeline', { limit: 5 }));
  assertWorldMonitorArguments('get_intel_timeline', { limit: 5, country: 'UA' });
  assert.throws(() => assertWorldMonitorArguments('get_signal_convergence', { lat: 0 }));
  assertWorldMonitorArguments('get_signal_convergence', { lat: 0, lon: 0, radius_km: 50 });
  assert.throws(() => assertWorldMonitorArguments('get_five_factor_scorecard', { country_code: 'US', preset: 'NATO' }));
  assert.throws(() => assertWorldMonitorArguments('get_company_intelligence', { view: 'filings-search', query: 'energy', limit: 50 }));
  assert.throws(() => assertWorldMonitorArguments('search_flights', { origin: 'JFK', destination: 'LHR', departure_date: '2026-02-30' }));
  assert.throws(() => assertWorldMonitorArguments('search_flight_prices_by_date', { origin: 'JFK', destination: 'LHR', start_date: '2026-10-01', end_date: '2026-12-01' }));
});

test('connection check verifies account access, discards account contents and calls no research tools', async () => {
  const f = fixture(); const checked = await f.adapters.mcp.check(connection(), []);
  assert.equal(checked.tools.length, 76); assert.equal(f.state.resolutions, 2);
  assert.deepEqual(f.state.calls.map(c => c.method), ['initialize', 'tools/list', 'resources/read']);
  assert.deepEqual(f.state.calls[2].params, { uri: WORLD_MONITOR_ACCOUNT_RESOURCE });
  assert.doesNotMatch(JSON.stringify(checked), /PRIVATE ACCOUNT CONTENT|remaining|controlled-key/);
  f.state.badAccount = true;
  await assert.rejects(() => f.adapters.mcp.check(connection(), []), { code: 'authentication_required' });
});

test('public discovery cannot mark an invalid World Monitor account connected', async () => {
  const f = fixture(); f.state.error = { code: -32001, message: 'Private account message must not leak' };
  await assert.rejects(() => f.adapters.mcp.check(connection(), []), { code: 'authentication_required', status: 401 });
  assert(!f.state.calls.some(call => call.method === 'tools/call'));
});

test('direct transport admits only the fixed account resource and never places the credential in a request', async () => {
  const calls: JsonObject[] = [];
  const network = createDirectProviderTransport(connection(), { 'X-WorldMonitor-Key': 'controlled-key' }, [definition.endpoint], (_endpoint, _origins, headers) => {
    assert.deepEqual(headers, { 'X-WorldMonitor-Key': 'controlled-key' });
    return { close: async () => {}, fetch: async (url, init) => { assert(!String(url).includes('controlled-key')); const body = JSON.parse(String(init?.body)); calls.push(body); return Response.json({}); } };
  });
  const request = (method: string, params: JsonObject) => network.fetch(definition.endpoint, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  await request('resources/read', { uri: WORLD_MONITOR_ACCOUNT_RESOURCE });
  for (const uri of ['worldmonitor://countries/us/risk', 'ui://worldmonitor/world-brief.html', 'https://attacker.example']) await assert.rejects(() => request('resources/read', { uri }), { code: 'invalid_arguments' });
  await assert.rejects(() => request('resources/read', { uri: WORLD_MONITOR_ACCOUNT_RESOURCE, token: 'override' }));
  assert.equal(calls.length, 1);
});

test('soft errors in either content representation fail dispatch without retries or evidence', async () => {
  for (const payload of [{ _budget_exceeded: true }, { _jmespath_error: 'invalid_expression: private text' }, { error: 'not covered' }, { success: false }]) {
    const f = fixture(); f.state.result = dataResult(payload);
    await assert.rejects(() => f.adapters.mcp.execute(connection(), tool('get_conflict_events'), { limit: 5 }, permit()));
    assert.equal(f.state.calls.filter(c => c.method === 'tools/call').length, 1);
    assert.equal(mediaEvidenceReady(connection(), tool('get_conflict_events'), { limit: 5 }, f.state.result), false);
  }
  assert.throws(() => assertWorldMonitorResult({ _meta: { 'mcp/www_authenticate': ['Bearer'] }, content: [] }), { code: 'authentication_required' });
  assert.throws(() => assertWorldMonitorResult({ structuredContent: { data: [{ url: 'https://example.org' }] }, content: [{ type: 'text', text: '{"_budget_exceeded":true}' }] }));
});

test('World Monitor protocol failures distinguish credentials, entitlements, quotas, arguments and availability', async () => {
  assert.equal(worldMonitorProtocolFailure({ code: -32001, data: { timeout: 15000 } })?.code, 'timeout');
  assert.equal(worldMonitorProtocolFailure({ code: -32001, data: { maxTotalTimeout: 15000, totalElapsed: 15001 } })?.code, 'timeout');
  for (const [code, expected, status] of [[-32001, 'authentication_required', 401], [-32002, 'permission_denied', 403], [-32029, 'provider_error', 429], [-32602, 'invalid_arguments', 400], [-32603, 'provider_error', 503]] as const) {
    assert.equal(worldMonitorProtocolFailure({ code })?.code, expected);
    const f = fixture(); f.state.error = { code, message: 'PRIVATE PROVIDER DIAGNOSTICS' };
    await assert.rejects(() => f.adapters.mcp.execute(connection(), tool('get_conflict_events'), { limit: 1 }, permit()), error => {
      assert.equal((error as { code: string }).code, expected); assert.equal((error as { status: number }).status, status); assert.doesNotMatch(String(error), /PRIVATE/); return true;
    });
    assert.equal(f.state.calls.filter(c => c.method === 'tools/call').length, 1);
  }
});

test('fresh discovery, argument limits and the reviewed allowlist are enforced before dispatch', async () => {
  const f = fixture(), t = tool('get_conflict_events');
  await assert.rejects(() => f.adapters.mcp.execute(connection(), t, { limit: 0 }, permit()), { code: 'invalid_arguments' });
  await assert.rejects(() => f.adapters.mcp.execute(connection(), { ...t, remoteName: 'open_news_dashboard' }, {}, permit()));
  assert.equal(f.state.calls.length, 0);
  const changed = f.state.schemas.find(s => s.name === 'get_conflict_events')!;
  (changed.inputSchema.properties as JsonObject).newParameter = { type: 'string' };
  await assert.rejects(() => f.adapters.mcp.execute(connection(), t, { limit: 1 }, permit()), { code: 'tool_unavailable' });
  assert(!f.state.calls.some(c => c.method === 'tools/call'));
});

test('source mapping separates news, Reddit, X, intelligence and non-collecting analysis or metadata', () => {
  const scope = (name: string) => sourceScopeFor({ key: `worldmonitor:${name}`, providerId: 'worldmonitor', remoteName: name });
  assert.deepEqual(scope('get_social_velocity').sources, ['reddit']); assert.deepEqual(scope('list_x_feed').sources, ['x']);
  assert.deepEqual(scope('get_news_intelligence').sources, ['us-media', 'foreign-media']); assert.deepEqual(scope('search_intel_history').sources, ['intelligence']); assert.deepEqual(scope('get_similar_events').sources, ['intelligence']);
  for (const name of ['get_sources', 'describe_tool', 'analyze_situation', 'get_world_brief', 'generate_forecasts', 'open_news_dashboard', 'get_unreviewed_feed']) assert.deepEqual(scope(name), { sources: [] }, name);
});

test('derived, projected, empty, stale and degraded responses remain operational results rather than collected evidence', () => {
  const c = connection(), t = tool('get_conflict_events'), fresh = { cached_at: '2026-09-30T00:00:00Z', stale: false, data: [{ sourceUrl: 'https://example.org/source', title: 'Observation' }] };
  assert.equal(mediaEvidenceReady(c, t, { limit: 5 }, dataResult(fresh)), true);
  assert.equal(mediaEvidenceReady(c, tool('get_similar_events'), { situation: 'Historical precedent with original source records', limit: 5 }, dataResult(fresh)), true);
  for (const payload of [{ data: [] }, { ...fresh, stale: true }, { ...fresh, coverageState: 'degraded' }, { ...fresh, data: [{ ...fresh.data[0], sourceStatus: 'unavailable' }] }, { ...fresh, truncated: true }]) assert.equal(mediaEvidenceReady(c, t, { limit: 5 }, dataResult(payload)), false);
  for (const args of [{ limit: 1, summary: true }, { limit: 1, jmespath: 'data' }]) assert.equal(mediaEvidenceReady(c, t, args, dataResult(fresh)), false);
  for (const name of ['get_sources', 'get_world_brief', 'get_country_brief', 'generate_forecasts', 'classify_event']) assert.equal(mediaEvidenceReady(c, tool(name), {}, dataResult(fresh)), false);
});

test('on-demand analysis follows existing task authority even if relabeled as a read', () => {
  const c = connection(), t = { ...tool('analyze_situation'), effect: 'read' as const }, args = { query: 'Controlled analysis fixture' };
  assert(mediaApprovalRequired(c, t, args));
  const context = taskContext(); context.connection = c; context.tool = t;
  Object.assign(context.task, { connectionId: c.id, toolId: t.id, arguments: args });
  Object.assign(context.grant!, { connectionId: c.id, toolId: t.id, connectionRevision: c.revision, schemaDigest: t.schemaDigest });
  const actor: Identity = { subject: context.mission.authorizedSubjects[0], email: '', role: 'worker', taskId: context.task.id, missionId: context.mission.id };
  assert.throws(() => authorizeTask(context, actor), { code: 'approval_required' });
  context.task.writeApproval = { approvedBy: administrator.email, taskDigest: taskApprovalDigest(context.task, c, t) };
  assert.doesNotThrow(() => authorizeTask(context, actor));
});

test('runtime records failed soft envelopes without adding successful evidence', async () => {
  const f = fixture(), c = connection(), t = tool('get_conflict_events'), context = taskContext();
  context.connection = c; context.tool = t;
  Object.assign(context.task, { connectionId: c.id, toolId: t.id, arguments: { limit: 1 } });
  Object.assign(context.grant!, { connectionId: c.id, toolId: t.id, connectionRevision: c.revision, schemaDigest: t.schemaDigest });
  f.state.result = dataResult({ _budget_exceeded: true });
  const store = controlledStore(context), actor: Identity = { subject: context.mission.authorizedSubjects[0], email: '', role: 'worker', taskId: context.task.id, missionId: context.mission.id };
  const runtime = createAgentRuntime({ identity: { authenticate: async () => actor }, store: store.store, adapters: f.adapters });
  const invocation = await runtime.execute(context.task.id);
  assert.equal(invocation.status, 'failed'); assert.equal(invocation.error?.code, 'provider_error');
  assert.equal((await store.store.registry(administrator)).evidence.length, 0);
});
