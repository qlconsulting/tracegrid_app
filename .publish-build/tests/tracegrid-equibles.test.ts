import assert from 'node:assert/strict';
import { test } from 'node:test';
import live from './fixtures/equibles-mcp-tools.json';
import registry from '../lib/tracegrid/mcp-registry.json';
import { EQUIBLES_TOOLS, EQUIBLES_BLOCKED_TOOLS, EQUIBLES_ACCOUNT_TOOLS, EQUIBLES_SCHEMAS, EQUIBLES_PROBE, assertEquiblesArguments as assertArgs, assertEquiblesResult } from '../lib/tracegrid/equibles-provider';
import { providerDefinition, selectProviderTools, providerSecretAlias } from '../lib/tracegrid/provider-catalog';
import { providerAccountTool } from '../lib/tracegrid/provider-account-tools';
import { constrainMediaTool, mediaEvidenceReady } from '../lib/tracegrid/media-mcp-policy';
import { sourceScopeFor } from '../lib/tracegrid/gridlock/source-scope';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { directProviderConnection } from '../lib/tracegrid/runtime/direct-provider-transport';
import { createAgentRuntime, authorizeTask, taskApprovalDigest } from '../lib/tracegrid/runtime/engine';
import { digest, toolIdentity, compileInputContract } from '../lib/tracegrid/runtime/validation';
import type { Connection, ToolDefinition, JsonObject, Identity } from '../lib/tracegrid/runtime/contracts';
import { administrator, taskContext, controlledStore } from './runtime-fixtures';

const provider = providerDefinition('equibles-mcp')!;
const c: Connection = { ...taskContext().connection, id: 'provider_equibles-mcp', providerId: provider.id, name: provider.name, endpoint: provider.endpoint, credential: { kind: 'worker', provider: provider.id, alias: 'provider_equibles-mcp', audience: provider.endpoint } };
const selected = selectProviderTools(provider.id, live.map(item => constrainMediaTool(c, { id: toolIdentity(c.id, item.name), connectionId: c.id, connectionRevision: c.revision, remoteName: item.name, title: item.title, inputSchema: item.inputSchema as JsonObject, schemaDigest: digest(item.inputSchema), source: 'mcp-discovery', effect: 'unknown', available: true, approvedForHarmlessTest: false } as ToolDefinition)));
const tool = (name: string) => selected.find(item => item.remoteName === name)!;
const result = (value: unknown) => typeof value === 'string' ? { content: [{ type: 'text', text: value }] } : { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value };
const permit = (admin = false) => ({ signal: AbortSignal.timeout(15000), beforeDispatch: async () => {}, ...(admin ? { administrator: true as const } : {}) });
function fixture() {
  const state = { schemas: structuredClone(live), resolutions: 0, calls: [] as { name: string; arguments: JsonObject }[], value: result('## US Market Status\nMarket: Open\nSession: regular\nTimezone: America/New_York'), failure: undefined as number | undefined };
  const adapters = createAdapters({ vault: { resolve: async () => { state.resolutions++; return { headers: { Authorization: 'Bearer controlled-key' }, secretValues: ['controlled-key'] }; }, assertManagedGrant: async () => {} }, allowedOrigins: [], providerCatalog: [], managedCall: async () => { throw Error('Unexpected managed call'); }, transportFactory: () => ({ close: async () => {}, fetch: async (_url, init) => {
    if (init?.method !== 'POST') return new Response(null, { status: 405 });
    const request = JSON.parse(String(init.body));
    if (request.method.startsWith('notifications/')) return new Response(null, { status: 202 });
    if (request.method === 'tools/call') { state.calls.push(request.params); if (state.failure) return Response.json({ error: 'PRIVATE ACCOUNT ERROR' }, { status: state.failure }); }
    const data = request.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'Equibles controlled fixture', version: '1' } } : request.method === 'tools/list' ? { tools: state.schemas } : state.value;
    return Response.json({ jsonrpc: '2.0', id: request.id, result: data });
  } }) });
  return { state, adapters };
}
function contextFor(t: ToolDefinition, args: JsonObject) {
  const context = taskContext(); context.connection = c; context.tool = t;
  Object.assign(context.task, { connectionId: c.id, toolId: t.id, arguments: args });
  Object.assign(context.grant!, { connectionId: c.id, toolId: t.id, connectionRevision: c.revision, schemaDigest: t.schemaDigest });
  const actor: Identity = { subject: context.mission.authorizedSubjects[0], role: 'worker', email: '', taskId: context.task.id, missionId: context.mission.id };
  return { context, actor };
}

test('Equibles pins 107 read schemas from 117 live tools and matches its mission-only registry', () => {
  assert.equal(live.length, 117); assert.equal(selected.length, 107);
  assert.deepEqual(new Set(live.filter(t => !t.annotations.readOnlyHint).map(t => t.name)), new Set(EQUIBLES_BLOCKED_TOOLS));
  for (const t of selected) { assert(t.available, t.remoteName); assert.equal(t.effect, 'read'); assert.equal(t.approvedForHarmlessTest, false); assert.doesNotThrow(() => compileInputContract(t.inputSchema)); }
  const entry = registry.servers.find(s => s.id === provider.id)!;
  assert.deepEqual(entry.allowedTools, EQUIBLES_TOOLS); assert.equal(entry.intake, false);
  assert.equal(providerSecretAlias(provider.id, ['EQUIBLES_API_KEY']), 'EQUIBLES_API_KEY');
  const saved: Connection = { ...c, credential: { kind: 'oauth', alias: c.id, audience: c.endpoint, encryptedToken: 'encrypted-saved-token', hasAccessToken: true } };
  assert.equal(directProviderConnection(saved), saved);
});

test('arguments bound arrays, fiscal periods, dates, filing excerpts and screening ranges', () => {
  assertArgs('GetLatestClosingPrices', { tickers: ['BRK.B', 'AAPL'] });
  for (const tickers of [[], Array(26).fill('AAPL'), ['AAPL', 'AAPL']]) assert.throws(() => assertArgs('GetLatestClosingPrices', { tickers }));
  for (const args of [{ ticker: 'AAPL' }, { ticker: 'AAPL', maxResults: 0 }, { ticker: 'AAPL', maxResults: 51 }, { ticker: 'AAPL', maxResults: 1, api_key: 'override' }, { ticker: 'AAPL', maxResults: 1, startDate: '2026-02-30' }, { ticker: 'AAPL', maxResults: 1, startDate: '2026-09-01', endDate: '2026-08-01' }]) assert.throws(() => assertArgs('GetStockPrices', args));
  assertArgs('GetEarningsCallTranscript', { ticker: 'AAPL', fiscalYear: 2026, fiscalQuarter: 3, limit: 25 });
  assert.throws(() => assertArgs('GetEarningsCallTranscript', { ticker: 'AAPL', fiscalQuarter: 5, limit: 25 }));
  const documentId = 'f9e8f4f2-a4d7-4f5d-9359-e2a4b0bc6d74';
  assertArgs('ReadDocumentLines', { documentId, startLine: 100, endLine: 299 });
  for (const endLine of [300, 99]) assert.throws(() => assertArgs('ReadDocumentLines', { documentId, startLine: 100, endLine }));
  assertArgs('SearchDocuments', { query: 'Data Center revenue', maxResults: 5, maxExcerptChars: 1000 });
  assert.throws(() => assertArgs('SearchDocuments', { query: 'revenue', ticker: 'AAPL', excludeTickers: ['MSFT'], maxResults: 5, maxExcerptChars: 1000 }));
  assert.throws(() => assertArgs('GetEarningsBrief', { ticker: 'AAPL', limit: 9 }));
  assert.throws(() => assertArgs('ScreenStocks', { maxResults: 5, minMarketCap: 500, maxMarketCap: 100 }));
  for (const schema of Object.values(EQUIBLES_SCHEMAS)) assert.equal(schema.additionalProperties, false);
});

test('administrator check performs one market-status read and never fetches personal data', async () => {
  const f = fixture(), checked = await f.adapters.mcp.check(c, []);
  assert.equal(checked.tools.length, 107); assert(checked.tools.every(t => t.available));
  assert.deepEqual(f.state.calls, [{ name: EQUIBLES_PROBE, arguments: {} }]); assert.equal(f.state.resolutions, 2);
  assert.deepEqual(checked.tools.filter(t => t.administratorOnly).map(t => t.remoteName).sort(), [...EQUIBLES_ACCOUNT_TOOLS].sort());
  assert.doesNotMatch(JSON.stringify(checked), /controlled-key|Timezone/);
});

test('public discovery cannot mark rejected or quota-exhausted credentials connected', async () => {
  const f = fixture(); f.state.failure = 401;
  await assert.rejects(() => f.adapters.mcp.check(c, []), { code: 'authentication_required' });
  f.state.failure = undefined; f.state.value = result('Daily call limit exceeded. Resets at midnight UTC.');
  await assert.rejects(() => f.adapters.mcp.check(c, []), { code: 'provider_error', status: 429 });
  assert.equal(f.state.calls.length, 2);
});

test('missing or mutation-reclassified probes fail before any data call', async () => {
  const f = fixture(); f.state.schemas = f.state.schemas.filter(t => t.name !== EQUIBLES_PROBE);
  await assert.rejects(() => f.adapters.mcp.check(c, []), { code: 'tool_unavailable' });
  f.state.schemas = structuredClone(live); f.state.schemas.find(t => t.name === EQUIBLES_PROBE)!.annotations.readOnlyHint = false;
  await assert.rejects(() => f.adapters.mcp.check(c, []), { code: 'tool_unavailable' }); assert.equal(f.state.calls.length, 0);
});

test('portfolio, watchlist and feedback writes are refused before credentials or network access', async () => {
  const f = fixture();
  for (const name of EQUIBLES_BLOCKED_TOOLS) await assert.rejects(() => f.adapters.mcp.execute(c, { ...tool(EQUIBLES_PROBE), remoteName: name }, {}, permit(true)), { code: 'invalid_arguments' });
  assert.equal(f.state.resolutions, 0); assert.equal(f.state.calls.length, 0);
});

test('personal reads remain administrator-only despite stale classification, routing and approval', async () => {
  const f = fixture();
  for (const name of EQUIBLES_ACCOUNT_TOOLS) {
    const t = { ...tool(name), administratorOnly: false }, args = name === 'GetWebDataFeed' ? { dataFeed: 'known-feed' } : {};
    assert(providerAccountTool(t)); await assert.rejects(() => f.adapters.mcp.execute(c, t, args, permit()), { code: 'permission_denied' });
    const { context, actor } = contextFor(t, args); context.gridlockRouted = true; context.task.writeApproval = { approvedBy: administrator.email, taskDigest: taskApprovalDigest(context.task, c, t) };
    assert.throws(() => authorizeTask(context, actor), { code: 'permission_denied' });
  }
  assert.equal(f.state.resolutions, 0);
  for (const name of ['GetInstitutionPortfolio', 'GetFundProfile', 'GetInstitutionSummary']) assert.equal(providerAccountTool(tool(name)), false);
});

test('normal-result quota, plan, authentication and application failures are rejected', () => {
  for (const [value, code, status] of [
    ['Daily call limit exceeded.', 'provider_error', 429], ['Rate limit exceeded. Try later.', 'provider_error', 429],
    ['This tool requires a paid plan. Upgrade to Plus.', 'permission_denied', 403],
    ['Live quotes need a paid plan. Upgrade to Plus.', 'permission_denied', 403],
    ['This feature is only available to Plus and Pro subscribers.', 'permission_denied', 403],
    ['Your current plan does not include option chains.', 'permission_denied', 403],
    ['Invalid API key.', 'authentication_required', 401], ['Error: upstream data unavailable.', 'provider_error', 502],
    [{ code: 'rate_limited', message: 'Daily call limit exceeded.' }, 'provider_error', 429],
    [{ success: false, message: 'Unavailable' }, 'provider_error', 502],
  ] as const) assert.throws(() => assertEquiblesResult(result(value)), { code, status });
  assert.throws(() => assertEquiblesResult({ content: [], _meta: { 'mcp/www_authenticate': ['Bearer'] } }), { code: 'authentication_required' });
  assert.doesNotThrow(() => assertEquiblesResult(result('## Filing excerpt\n| Line | Text |\n|---|---|\n| 20 | Our supplier reported a daily call limit exceeded error in its product. |')));
});

test('a plan denial is recorded once as blocked without evidence or automatic retry', async () => {
  const f = fixture(); f.state.value = result('This tool requires a paid plan. Upgrade to Plus.');
  const { context, actor } = contextFor(tool('GetLiveQuote'), { tickers: ['AAPL'] }), store = controlledStore(context);
  const runtime = createAgentRuntime({ identity: { authenticate: async () => actor }, store: store.store, adapters: f.adapters });
  const invocation = await runtime.execute(context.task.id);
  assert.equal(invocation.status, 'blocked'); assert.equal(invocation.error?.code, 'permission_denied');
  assert.equal((await store.store.registry(administrator)).evidence.length, 0); assert.equal(f.state.calls.length, 1);
});

test('fresh schema and annotation changes invalidate dispatch before the data call', async () => {
  const f = fixture(), t = tool('GetLatestClosingPrices');
  (f.state.schemas.find(x => x.name === t.remoteName)!.inputSchema.properties as JsonObject).newField = { type: 'string' };
  await assert.rejects(() => f.adapters.mcp.execute(c, t, { tickers: ['AAPL'] }, permit()), { code: 'tool_unavailable' });
  f.state.schemas = structuredClone(live); f.state.schemas.find(x => x.name === t.remoteName)!.annotations.readOnlyHint = false;
  await assert.rejects(() => f.adapters.mcp.execute(c, t, { tickers: ['AAPL'] }, permit()), { code: 'tool_unavailable' }); assert.equal(f.state.calls.length, 0);
});

test('successful reads preserve share-class arguments, source dates and output verbatim', async () => {
  const f = fixture(), payload = '## Latest Closing Prices\n| Ticker | Close | Session |\n|---|---|---|\n| BRK.B | 450.25 | 2026-09-29 |\nSource: https://example.org/exchange/source'; f.state.value = result(payload);
  const executed = await f.adapters.mcp.execute(c, tool('GetLatestClosingPrices'), { tickers: ['BRK.B'] }, permit());
  assert.deepEqual(executed.data, result(payload)); assert.deepEqual(f.state.calls, [{ name: 'GetLatestClosingPrices', arguments: { tickers: ['BRK.B'] } }]);
  assert.equal(mediaEvidenceReady(c, tool('GetLatestClosingPrices'), { tickers: ['BRK.B'] }, executed.data), true);
});

test('derived output, metadata, private data, empty records and stale quotes are not source evidence', () => {
  const fresh = result('## Quote\n| Ticker | Price | Stale |\n|---|---|---|\n| AAPL | 100.25 | false |\nQuote as of 2026-09-30T14:00:00Z');
  for (const name of ['GetEarningsBrief', 'GetEarningsCallToneAndThemes', 'GetIndexForecast', 'GetInstitutionCloneBacktest', 'GetMyPortfolio', 'GetInvestorRelationsNews', 'GetInvestorEventSlideMetadata', 'ListInvestorEvents', 'GetUpcomingInvestorEvents', 'GetEarningsCallEvent', 'ListFilings', EQUIBLES_PROBE]) assert.equal(mediaEvidenceReady(c, tool(name), {}, fresh), false);
  const quote = tool('GetLiveQuote'); assert.equal(mediaEvidenceReady(c, quote, {}, fresh), true);
  for (const value of ['No readings are available for this ticker. It has no source quote.', '## Quote\nStale=true. The requested market observation is from a prior session.', '## Quote\n| Ticker | Price | Stale |\n|---|---|---|\n| AAPL | 100.25 | true |', { data: [], count: 0 }, { documentId: 'known-id' }, { Price: 100, Stale: true }, '## Option chain\nSnapshots are unavailable for the selected contract.', 'The operation completed and returned only a request identifier.']) assert.equal(mediaEvidenceReady(c, quote, {}, result(value)), false);
});

test('source mappings separate government records, financial intelligence and non-source operations', () => {
  const scope = (name: string) => sourceScopeFor({ key: `equibles-mcp:${name}`, providerId: 'equibles-mcp', remoteName: name });
  assert.deepEqual(scope('GetGovernmentContracts').sources, ['us-government']); assert.deepEqual(scope('GetInstitutionPortfolio').sources, ['intelligence']);
  for (const name of ['GetMyPortfolio', 'GetWebDataFeed', 'ListWebDataFeeds', 'GetEarningsBrief', EQUIBLES_PROBE, 'WatchInstrument', 'GetUnreviewedTool']) assert.deepEqual(scope(name), { sources: [] }, name);
});
