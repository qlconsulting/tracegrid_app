import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { planningCatalog } from '../lib/tracegrid/conductor/service';
import { NATIVE_FACT_CHECK } from '../lib/tracegrid/native-fact-check';
import { classifyGrantedSecrets, directProviderAuth, keylessProvider, providerApiTools, providerDefinition, providerSecretAlias, selectProviderTools } from '../lib/tracegrid/provider-catalog';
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
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { controlledLearning } from './learning-fixtures';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';

const secret = 'controlled-fact-check-credential';
const endpoint = 'https://factchecktools.googleapis.com';
const search = `${endpoint}/v1alpha1/claims:search`;
const connection = (): Connection => ({
  id: 'provider_google-fact-check-api', providerId: 'google-fact-check-api', name: NATIVE_FACT_CHECK.title,
  kind: 'api', transport: 'https-json', endpoint, enabled: true, revision: 1,
  credential: { kind: 'worker', alias: 'provider_google-fact-check-api', audience: endpoint, provider: 'google-fact-check-api' },
  health: 'Connected', lastCheckedAt: '2026-09-29T00:00:00.000Z', error: null,
});
const declared = providerApiTools('google-fact-check-api')[0];
const tool: ToolDefinition = { ...declared, id: NATIVE_FACT_CHECK.toolId, connectionId: connection().id, connectionRevision: 1, source: 'registered-api', available: true, schemaDigest: digest(declared.inputSchema) };
const permit = () => ({ signal: AbortSignal.timeout(10000), beforeDispatch: async () => undefined });
type Call = { url: string; init: RequestInit; credential: Record<string, string> };
function wire(calls: Call[], reply: () => Response = () => Response.json({ claims: [] })) {
  return (_endpoint: string, _origins: readonly string[], credential: Record<string, string>): SafeTransport => ({
    close: async () => undefined,
    fetch: async (url, init) => { calls.push({ url: String(url), init: init ?? {}, credential }); return reply(); },
  });
}
function adapters(calls: Call[], reply?: () => Response) {
  return createAdapters({
    vault: { resolve: async () => ({ headers: { 'X-Goog-Api-Key': secret }, secretValues: [secret] }), assertManagedGrant: async () => undefined },
    allowedOrigins: [endpoint], providerCatalog: [], managedCall: async () => ({ data: null, error: null }),
    transportFactory: (conn, headers) => createDirectProviderTransport(conn, headers, [endpoint], wire(calls, reply)),
  });
}
async function withGrant(run: (grant: { aliases: string[] }) => Promise<void>) {
  const saved = { ...process.env }, original = globalThis.fetch;
  const grant = { aliases: ['GOOGLE_FACT_CHECK_API_KEY'] };
  Object.assign(process.env, { TEABLE_API_URL: 'https://teable.test', TEABLE_APP_TOKEN: 'controlled-platform-token', TEABLE_APP_ID: 'appbZgHbvZ5bQ0pmIeb', GOOGLE_FACT_CHECK_API_KEY: secret });
  delete process.env.GOOGLE_FACT_CHECK_TOOLS_KEY;
  globalThis.fetch = async () => Response.json({ grants: grant.aliases.map(alias => ({ alias, credentialType: 'secret' })) });
  try { await run(grant); } finally {
    globalThis.fetch = original;
    for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
    Object.assign(process.env, saved);
  }
}

test('the existing Fact Check alias is supported without replacing any current research or FBI provider', () => {
  assert.equal(providerSecretAlias('google-fact-check-api', ['GOOGLE_FACT_CHECK_API_KEY']), 'GOOGLE_FACT_CHECK_API_KEY');
  assert.equal(providerSecretAlias('google-fact-check-api', ['GOOGLE_FACT_CHECK_API_KEY', 'GOOGLE_FACT_CHECK_TOOLS_KEY']), 'GOOGLE_FACT_CHECK_TOOLS_KEY');
  assert.deepEqual(classifyGrantedSecrets(['GOOGLE_FACT_CHECK_API_KEY']), { providerIds: ['google-fact-check-api'], unmapped: [] });
  assert.deepEqual(directProviderAuth('google-fact-check-api'), { alias: 'GOOGLE_FACT_CHECK_TOOLS_KEY', header: 'X-Goog-Api-Key' });
  for (const id of ['brave-search-api', 'keenable-api', 'keenable-mcp', 'off-nadir-delta-mcp', 'arxiv-api', 'springer-meta-api', 'springer-openaccess-api', 'fbi-crime-mcp']) assert.ok(providerDefinition(id), id);
  assert.equal(providerDefinition('fbi-crime-mcp')?.endpoint, 'https://mcp.olyport.com/fbi-crime/mcp');
  assert.equal(keylessProvider('fbi-cde-mcp'), true);
  const allowed = providerDefinition('fbi-cde-mcp')!.allowedRemoteNames!;
  const candidate = (remoteName: string) => ({ remoteName, title: remoteName, effect: 'unknown' as const, approvedForHarmlessTest: false, available: true });
  const kept = selectProviderTools('fbi-cde-mcp', [...allowed.map(candidate), candidate('send_message'), candidate('delete_agency')], true);
  assert.deepEqual(kept.map(item => item.remoteName), [...allowed]);
  assert.ok(kept.every(item => item.effect === 'unknown' && !item.approvedForHarmlessTest), 'discovery does not waive task approval');
});

test('Fact Check maps publisher parameters, confines credentials to headers and redacts echoed values', async () => {
  const calls: Call[] = [];
  const result = await adapters(calls, () => Response.json({ claims: [{ text: `Echo ${secret}` }] })).api.execute(connection(), tool, { query: 'A public claim', reviewPublisher: 'politifact.com', maxAgeDays: 30, languageCode: 'en' }, permit());
  assert.equal(calls.length, 1);
  assert.deepEqual([...new URL(calls[0].url).searchParams], [['query', 'A public claim'], ['reviewPublisherSiteFilter', 'politifact.com'], ['maxAgeDays', '30'], ['languageCode', 'en']]);
  assert.equal(calls[0].credential['X-Goog-Api-Key'], secret);
  assert.equal(calls[0].credential.Authorization, undefined);
  assert.equal(calls[0].url.includes(secret), false);
  assert.equal(calls[0].init.body, undefined);
  assert.equal(calls[0].init.redirect, 'manual');
  assert.equal(JSON.stringify(sanitize(result.data, result.secretValues)).includes(secret), false);
});

test('unreviewed parameters, destinations, credential URLs and revoked permits never dispatch', async () => {
  const calls: Call[] = [], api = adapters(calls).api;
  for (const args of [{ query: 'claim', key: secret }, { query: 'claim', api_key: secret }, { languageCode: 'en' }, { reviewPublisher: 'publisher.test', pageToken: 'next' }]) {
    await assert.rejects(() => api.execute(connection(), tool, args, permit()), { code: 'invalid_arguments' });
  }
  await assert.rejects(() => api.execute(connection(), tool, { query: secret }, permit()), { code: 'destination_blocked' });
  await assert.rejects(() => api.execute(connection(), tool, { query: 'claim' }, { ...permit(), beforeDispatch: async () => { throw Error('Approval revoked'); } }), /Approval revoked/);
  const transport = createDirectProviderTransport(connection(), { 'X-Goog-Api-Key': secret }, [endpoint], wire(calls));
  for (const [url, method] of [
    [`${search}?query=a&query=b`, 'GET'], [`${search}?reviewPublisher=publisher.test`, 'GET'],
    [`${search}?query=claim&key=another`, 'GET'], [`${search}?query=claim&pageToken=next`, 'GET'],
    [`${search}?query=claim`, 'POST'], [`${endpoint}/v1alpha1/pages`, 'GET'],
    ['https://other.example/v1alpha1/claims:search?query=claim', 'GET'],
  ]) await assert.rejects(() => transport.fetch(url, { method }));
  assert.equal(calls.length, 0);
});

test('connection checks use one search and preserve provider failures without retrying', async () => {
  const calls: Call[] = [];
  await adapters(calls).api.check(connection(), [tool]);
  assert.deepEqual(calls.map(call => call.url), [`${search}?query=fact+check`]);
  for (const status of [400, 401, 403, 503]) {
    const failed: Call[] = [];
    await assert.rejects(() => adapters(failed, () => new Response(null, { status })).api.check(connection(), [tool]), { code: status === 401 || status === 403 ? 'authentication_required' : 'provider_error' });
    assert.equal(failed.length, 1);
  }
  await assert.rejects(() => adapters([]).api.check(connection(), []), { code: 'tool_unavailable' });
});

test('the vault requires the current app grant and never silently switches a granted canonical key', async () => {
  await withGrant(async grant => {
    const vault = new TeableCredentialVault();
    assert.deepEqual(await vault.resolve(connection().credential), { headers: { 'X-Goog-Api-Key': secret }, secretValues: [secret] });
    grant.aliases = [];
    await assert.rejects(() => vault.resolve(connection().credential), { code: 'authentication_required' });
    grant.aliases = ['GOOGLE_FACT_CHECK_API_KEY', 'GOOGLE_FACT_CHECK_TOOLS_KEY'];
    await assert.rejects(() => vault.resolve(connection().credential), /not available/);
  });
});

test('explicit setup, planner admission and a collected result preserve agent boundaries and secret-free journals', async () => {
  await withGrant(async () => {
    const seed = seedCommit();
    Object.assign(seed.state, { connections: [], tools: [], grants: [], tasks: [] });
    seed.state.agents.push({ id: 'a3', name: 'Browser Collector', role: 'Collection', enabled: true, missionIds: ['mission-1'], configuration: {} });
    const rows: Commit[] = [seed];
    const journal: Journal = {
      async head() { return structuredClone(rows.at(-1)!); },
      async append(commit) { if (rows.some(row => row.version === commit.version)) throw Error('Unique revision'); rows.push(structuredClone(commit)); },
      async completions(id) { return rows.flatMap(row => row.completion && (!id || row.completion.invocation.id === id) ? [structuredClone(row.completion)] : []); },
    };
    const store = createDurableStore(journal, controlledLearning(['agent-1', 'a3', 'a1', 'a2']));
    const calls: Call[] = [];
    const service = createRuntimeService({ identity: { authenticate: async () => administrator }, store, allowedOrigins: store.approvedOrigins, approveOrigin: store.approveOrigin,
      adapters: createAdapters({ vault: new TeableCredentialVault(), allowedOrigins: store.approvedOrigins, providerCatalog: [], managedCall: async () => ({ data: null, error: null }),
        transportFactory: (conn, headers) => createDirectProviderTransport(conn, headers, [endpoint], wire(calls, () => Response.json({ claims: [{ text: `Echo ${secret}` }] }))) }) });
    const setup = createProviderSetup(store);
    await assert.rejects(() => setup.install('google-fact-check-api', { ...administrator, role: 'user' }), { code: 'permission_denied' });
    assert.equal(calls.length, 0);
    await setup.install('google-fact-check-api', administrator);
    await setup.install('google-fact-check-api', administrator);
    assert.equal(rows.at(-1)!.state.tools.length, 1, 'explicit registration is idempotent');
    assert.equal(calls.length, 0, 'registration does not run the provider');
    assert.equal(planningCatalog(rows.at(-1)!.state).tools.some(item => item.id === tool.id), false, 'unchecked connections are not offered');
    await service.command({ action: 'check', connectionId: connection().id });
    assert.deepEqual(planningCatalog(rows.at(-1)!.state).tools.find(item => item.id === tool.id)?.agentIds, ['a3']);
    const head = structuredClone(rows.at(-1)!); delete head.completion; delete head.rejection;
    head.version += 1; head.commitId = randomUUID();
    head.state.tasks.push({ id: 'task-fact-check', missionId: 'mission-1', agentId: 'a3', connectionId: connection().id, toolId: tool.id, arguments: { query: 'A public claim' }, purpose: 'collection', writeApproval: null, status: 'queued' });
    rows.push(head);
    const invocation = await service.command({ action: 'execute', taskId: 'task-fact-check' }) as Invocation;
    assert.equal(invocation.status, 'succeeded', JSON.stringify(invocation.error));
    assert.equal(calls.length, 2);
    assert.match(JSON.stringify(invocation.result), /\[redacted\]/);
    assert.equal(JSON.stringify(rows).includes(secret), false);
    assert.equal(JSON.stringify(await service.registry()).includes(secret), false);
  });
});
