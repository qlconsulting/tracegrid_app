import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';
import { PROVIDERS, classifyGrantedSecrets, providerDefinition, providerSecretAlias, providerSecretAliases, providerIds } from '../lib/tracegrid/provider-catalog';
import { credentialGroup, providerCredentialStatus } from '../lib/tracegrid/provider-credential-status';
import { providerCredentialInventory } from '../lib/tracegrid/runtime/provider-grants';
import { TeableCredentialVault } from '../lib/tracegrid/runtime/credentials';
import { RuntimeFailure, type Connection } from '../lib/tracegrid/runtime/contracts';
import { createProviderSetup } from '../lib/tracegrid/runtime/provider-setup';
import { requireAdministrator } from '../lib/tracegrid/runtime/engine';
import { administrator } from './runtime-fixtures';

const connection = (providerId: string): Connection => {
  const provider = providerDefinition(providerId)!;
  return { id: `provider_${providerId}`, providerId, name: provider.name, endpoint: provider.endpoint, kind: 'mcp', transport: 'streamable-http', enabled: true, revision: 1, health: 'Not configured', lastCheckedAt: null, error: null, credential: { kind: 'worker', alias: `provider_${providerId}`, audience: provider.endpoint, provider: providerId } };
};
const status = (id: string, grantedSecrets: string[] = [], availableSecrets = grantedSecrets, saved: Connection | null = connection(id)) => providerCredentialStatus(providerDefinition(id)!, saved, { grantedSecrets, availableSecrets });

test('credential status distinguishes supplied keys, missing keys, runtime availability and public tiers', () => {
  assert.equal(status('apollo-mcp', ['APOLLO_API_KEY']).state, 'supplied');
  assert.equal(status('worldmonitor').state, 'missing');
  assert.equal(status('worldmonitor').canTest, false);
  assert.equal(status('apollo-mcp', ['APOLLO_API_KEY'], []).state, 'runtime-unavailable');
  assert.equal(status('exa-mcp').state, 'optional');
  assert.equal(status('exa-mcp').canTest, true);
  assert.equal(status('pubmed-mcp', ['PUB_MED_API_KEY']).state, 'not-required');
  assert.deepEqual(status('pubmed-mcp', ['PUB_MED_API_KEY']).relatedSecrets, ['PUB_MED_API_KEY']);
  assert.equal(credentialGroup(status('pubmed-mcp')), 'keyless');
  assert.equal(status('fbi-crime-mcp').state, 'not-required');
  assert.equal(status('fbi-crime-mcp').canTest, true);
  assert.deepEqual(status('fbi-crime-mcp').aliases, []);
  const before = connection('apollo-mcp'); const snapshot = JSON.stringify(before);
  assert.equal(status('apollo-mcp', ['APOLLO_API_KEY'], ['APOLLO_API_KEY'], before).canTest, true);
  assert.equal(JSON.stringify(before), snapshot, 'Supplying a key does not mark Connected or change the saved connection');
});

test('only explicitly reviewed aliases satisfy their own provider and primary bindings stay preferred', () => {
  const aliases = ['GOV_INFO_API_KEY', 'LEGIS_API_KEY', 'CRAWL_BASE_API_KEY'];
  assert.deepEqual(classifyGrantedSecrets(aliases), { providerIds: ['govinfo-mcp', 'legismcp', 'crawlbase-mcp'], unmapped: [] });
  assert.equal(providerSecretAlias('govinfo-mcp', ['LEGIS_API_KEY']), undefined);
  assert.equal(providerSecretAlias('govinfo-mcp', ['GOVINFO_API_KEY']), undefined);
  assert.equal(providerSecretAlias('govinfo-mcp', ['GOV_INFO_API_KEY', 'DATA_GOV_API_KEY']), 'DATA_GOV_API_KEY');
  assert.deepEqual(providerSecretAliases('crawlbase-mcp'), ['CRAWLBASE_TOKEN', 'CRAWL_BASE_API_KEY']);
  const projected = status('govinfo-mcp', ['DATA_GOV_API_KEY', 'GOV_INFO_API_KEY'], ['GOV_INFO_API_KEY']);
  assert.equal(projected.state, 'runtime-unavailable'); assert.equal(projected.selectedAlias, 'DATA_GOV_API_KEY');
});

test('API-named secrets do not replace separate MCP access tokens', () => {
  for (const [id, alias] of [['localtry-mcp', 'LOCAL_TRY_API_KEY'], ['fuse-mcp', 'FUSE_AI_API_KEY']]) {
    assert.equal(status(id, [alias]).state, 'token-required'); assert.equal(status(id, [alias]).canTest, false);
    assert.deepEqual(status(id, [alias]).relatedSecrets, [alias]);
    const saved = connection(id); saved.credential = { kind: 'oauth', alias: saved.id, audience: saved.endpoint, hasAccessToken: true };
    assert.equal(status(id, [alias], [alias], saved).state, 'token-saved');
  }
});

async function controlledCredentials(run: (set: (value: unknown, ok?: boolean) => void) => Promise<void>) {
  const saved = { ...process.env }, original = globalThis.fetch;
  process.env.TEABLE_API_URL = 'https://teable.test'; process.env.TEABLE_APP_TOKEN = 'controlled-app-token'; process.env.TEABLE_APP_ID = 'appbZgHbvZ5bQ0pmIeb';
  let body: unknown = { grants: [] }, ok = true;
  globalThis.fetch = async () => ok ? Response.json(body) : new Response(null, { status: 503 });
  try { await run((next, nextOk = true) => { body = next; ok = nextOk; }); }
  finally { globalThis.fetch = original; for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]; Object.assign(process.env, saved); }
}

test('grant inventory returns metadata only and distinguishes a missing value from a missing grant', async () => {
  await controlledCredentials(async set => {
    process.env.APOLLO_API_KEY = 'controlled-key-value'; process.env.PEARCH_API_KEY = 'stale-value';
    delete process.env.EQUIBLES_API_KEY;
    set({ grants: [
      { alias: 'APOLLO_API_KEY', credentialType: 'secret', credential: { missing: false } },
      { alias: 'PEARCH_API_KEY', credentialType: 'secret', credential: { missing: true } },
      { alias: 'EQUIBLES_API_KEY', credentialType: 'secret' },
      { alias: 'CURSOR', credentialType: 'connection' },
      { alias: 'TEABLE_APP_TOKEN', credentialType: 'secret' },
    ] });
    assert.deepEqual(await providerCredentialInventory(), { grantedSecrets: ['APOLLO_API_KEY', 'EQUIBLES_API_KEY', 'PEARCH_API_KEY'], availableSecrets: ['APOLLO_API_KEY'] });
    assert.doesNotMatch(JSON.stringify(await providerCredentialInventory()), /controlled-key-value|stale-value|controlled-app-token/);
    set({ invalid: true }); await assert.rejects(providerCredentialInventory, { code: 'unavailable' });
    set({}, false); await assert.rejects(providerCredentialInventory, { code: 'unavailable' });
  });
});

test('runtime uses the same exact alias as the catalog and does not fall through an unavailable primary binding', async () => {
  await controlledCredentials(async set => {
    const vault = new TeableCredentialVault();
    for (const [id, alias, header] of [['govinfo-mcp', 'GOV_INFO_API_KEY', 'x-api-key'], ['legismcp', 'LEGIS_API_KEY', 'X-Congress-API-Key'], ['crawlbase-mcp', 'CRAWL_BASE_API_KEY', 'Authorization'], ['blitzreels-mcp', 'BLITZREELS_MCP_ACCESS_TOKEN', 'Authorization']]) {
      process.env[alias] = 'controlled-alias-value';
      set({ grants: [{ alias, credentialType: 'secret' }] });
      const result = await vault.resolve(connection(id).credential);
      assert.equal(result.headers[header], header === 'Authorization' ? 'Bearer controlled-alias-value' : 'controlled-alias-value');
      set({ grants: [] }); await assert.rejects(() => vault.resolve(connection(id).credential), { code: 'authentication_required' });
    }
    process.env.GOV_INFO_API_KEY = 'alternative'; delete process.env.DATA_GOV_API_KEY;
    set({ grants: [{ alias: 'DATA_GOV_API_KEY', credentialType: 'secret' }, { alias: 'GOV_INFO_API_KEY', credentialType: 'secret' }] });
    await assert.rejects(() => vault.resolve(connection('govinfo-mcp').credential), /not available/);
    process.env.DATA_GOV_API_KEY = 'primary'; assert.equal((await vault.resolve(connection('govinfo-mcp').credential)).headers['x-api-key'], 'primary');
    set({ grants: [{ alias: 'DATA_GOV_API_KEY', credentialType: 'secret', credential: { missing: true } }, { alias: 'GOV_INFO_API_KEY', credentialType: 'secret' }] });
    await assert.rejects(() => vault.resolve(connection('govinfo-mcp').credential), /not available/);
    set({}, false); await assert.rejects(() => vault.resolve(connection('govinfo-mcp').credential), { code: 'authentication_required' });
  });
});

test('BlitzReels MCP grants normalize OAuth bearer input and reject REST keys without falling back', async () => {
  await controlledCredentials(async set => {
    const vault = new TeableCredentialVault();
    process.env.BLITZREELS_API_KEY = 'br_live_controlled-rest-key';
    process.env.BLITZREELS_MCP_ACCESS_TOKEN = 'Bearer controlled-oauth-token';
    set({ grants: [{ alias: 'BLITZREELS_MCP_ACCESS_TOKEN', credentialType: 'secret' }, { alias: 'BLITZREELS_API_KEY', credentialType: 'secret' }] });
    const result = await vault.resolve(connection('blitzreels-mcp').credential);
    assert.equal(result.headers.Authorization, 'Bearer controlled-oauth-token');assert.ok(result.secretValues.includes('controlled-oauth-token'));
    process.env.BLITZREELS_MCP_ACCESS_TOKEN = process.env.BLITZREELS_API_KEY;
    await assert.rejects(() => vault.resolve(connection('blitzreels-mcp').credential), {code:'authentication_required'});
    set({ grants: [{ alias: 'BLITZREELS_API_KEY', credentialType: 'secret' }] });
    await assert.rejects(() => vault.resolve(connection('blitzreels-mcp').credential), {code:'authentication_required'});
  });
});

test('actual catalog GET refreshes credential status without writing or exposing it to customers', async () => {
  let actor = administrator, inventoryReads = 0, writes = 0, grants = ['APOLLO_API_KEY'];
  const store = { registry: async () => ({ connections: [connection('apollo-mcp')], tools: [] }), approveOrigin: async () => { writes++; }, configureConnection: async () => { writes++; } };
  const dependencies: Record<string, unknown> = {
    zod: { z }, '@/lib/tracegrid/runtime/bootstrap': { durableStore: store, runtimeService: { identity: async () => actor } },
    '@/lib/tracegrid/runtime/identity-scope': { withIdentityScope: (fn: unknown) => fn },
    '@/lib/tracegrid/runtime/engine': { requireAdministrator }, '@/lib/tracegrid/runtime/request-policy': { assertSameOriginBrowserRequest: () => {} },
    '@/lib/tracegrid/runtime/provider-setup': { createProviderSetup }, '@/lib/tracegrid/runtime/contracts': { RuntimeFailure },
    '@/lib/tracegrid/runtime/sanitize': { safeFailure: (error: RuntimeFailure) => ({ code: error.code, message: error.message }) },
    '@/lib/tracegrid/provider-catalog': { providerIds, classifyGrantedSecrets },
    '@/lib/tracegrid/provider-credential-status': { providerCredentialStatus },
    '@/lib/tracegrid/runtime/provider-grants': { providerCredentialInventory: async () => { inventoryReads++; return { grantedSecrets: grants, availableSecrets: grants }; } },
  };
  const exports: Record<string, (req: Request) => Promise<Response>> = {};
  vm.runInNewContext(ts.transpileModule(readFileSync('app/api/provider-integrations/route.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: (name: string) => { assert(name in dependencies, name); return dependencies[name]; }, Response, Request, Date });
  const first = await exports.GET(new Request('https://tracegrid.test/api/provider-integrations'));
  assert.equal(first.status, 200); assert.match(first.headers.get('cache-control')!, /private, no-store/);
  const body = await first.json(); assert.equal(body.providers.length, PROVIDERS.length); assert.equal(body.providers.find((p: { id: string }) => p.id === 'apollo-mcp').credentialStatus.state, 'supplied');
  grants = []; const second = await (await exports.GET(new Request('https://tracegrid.test/api/provider-integrations'))).json();
  assert.equal(second.providers.find((p: { id: string }) => p.id === 'apollo-mcp').credentialStatus.state, 'missing');
  actor = { ...administrator, role: 'user' }; assert.equal((await exports.GET(new Request('https://tracegrid.test/api/provider-integrations'))).status, 403);
  assert.equal(inventoryReads, 2); assert.equal(writes, 0);
});
