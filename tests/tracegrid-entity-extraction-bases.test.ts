import assert from 'node:assert/strict';
import test from 'node:test';
import { callEntityBase, fanTracetifyCalls } from '../lib/tracegrid/agents/entity-bases';
import { LEADOCEAN_PLAN, leadOceanBasePaths, resetLeadOceanBudget } from '../lib/tracegrid/agents/leadocean-base';
import { MIROMIRO_PLAN, MIROMIRO_SHAPES, callMiroMiro, miroMiroBudget, noteMiroMiroResponse, resetMiroMiroBudget } from '../lib/tracegrid/agents/miromiro-extraction';
import { TRACETIFY_PLAN, resetTracetifyBudget } from '../lib/tracegrid/agents/tracetify-tools';
import { directProviderAuth, providerDefinition, selectProviderTools } from '../lib/tracegrid/provider-catalog';

const key = 'fixture-leadocean-key';

test('Entity Discovery can call LeadOcean and Entity Research cannot', async () => {
  resetLeadOceanBudget({ now: () => 0, sleep: async () => undefined });
  const seen: string[] = [];
  const transport = async (url: string, init: { headers: Record<string, string> }) => {
    seen.push(url);
    assert.equal(url.includes(key), false);
    assert.equal(init.headers['x-api-key'], key);
    return { status: 200, headers: {}, body: { data: [] } };
  };
  const result = await callEntityBase({ agentId: 'a5', leadOcean: { path: '/v1/people/search', query: { q: 'ada' }, apiKey: key, transport } });
  assert.equal(result.kind, 'leadocean');
  assert.equal(seen[0].startsWith('https://api.leadocean.io/v1/people/search?'), true);
  await assert.rejects(callEntityBase({ agentId: 'a7', leadOcean: { path: '/v1/people/search', query: { q: 'ada' }, apiKey: key, transport } }), /LeadOcean REST/);
  await assert.rejects(callEntityBase({ agentId: 'a5', leadOcean: { path: '/v1/account', apiKey: key, transport } }), { status: 409 });
  await assert.rejects(callEntityBase({ agentId: 'a5', leadOcean: { path: '/v1/usage', apiKey: key, transport } }), { status: 409 });
  await assert.rejects(callEntityBase({ agentId: 'a5', leadOcean: { path: '/v1/exports', apiKey: key, transport } }), { status: 409 });
  assert.equal(leadOceanBasePaths().some(path => path.startsWith('/v1/account') || path.startsWith('/v1/exports')), false);
  assert.equal(LEADOCEAN_PLAN.searchRecordsPerMonth, 25_000_000);
  assert.equal(LEADOCEAN_PLAN.searchWindow, 'month');
  assert.equal(LEADOCEAN_PLAN.requestsPerSecond, 200);
});

test('a5 and a7 share Tracetify MCP and LocalTry, and credit tools are not fanned', async () => {
  resetTracetifyBudget(() => 0);
  const names: string[] = [];
  const client = { async callTool(call: { name: string }) { names.push(call.name); return { slug: 'ada', library: true, timelineLocked: { cost: 10 } }; } };
  await callEntityBase({ agentId: 'a5', tracetify: { agentId: 'a5', name: 'search_reports', args: { query: 'ada' }, client } });
  await callEntityBase({ agentId: 'a7', tracetify: { agentId: 'a7', name: 'read_report', args: { slug: 'ada' }, client } });
  assert.deepEqual(names, ['search_reports', 'read_report']);
  assert.throws(() => fanTracetifyCalls(Array.from({ length: 32 }, () => ({ name: 'start_trace' }))), /credit tool/);
  assert.equal(TRACETIFY_PLAN.credits, 500);
  assert.equal(TRACETIFY_PLAN.tracesIfPoolIsOnlyStartTrace, 50);
  assert.deepEqual(providerDefinition('tracetify-mcp')?.agentIds, ['a5', 'a7']);
  const local = { async callTool(call: { name: string; arguments: Record<string, unknown> }) { assert.equal(call.name, 'run_social_research'); assert.equal(call.arguments.platform, 'web'); return { ok: true }; } };
  const ran = await callEntityBase({ agentId: 'a7', localTry: { query: 'ada lovelace', approved: true, client: local } });
  assert.equal(ran.kind, 'localtry');
  assert.deepEqual(providerDefinition('localtry-mcp')?.allowedRemoteNames, ['run_social_research']);
});

test('MiroMiro is nine GETs with the Tier 4 pool, and a live quota wins', async () => {
  resetMiroMiroBudget();
  const urls: string[] = [];
  const transport = async (url: string, init: { headers: Record<string, string> }) => {
    urls.push(url);
    assert.equal(url.includes('fixture-miro'), false);
    assert.equal(init.headers.Authorization, 'Bearer fixture-miro');
    return { status: 200, headers: { 'x-quota-remaining': '12' }, body: { usage: { remaining: 12, packCredits: 4 }, data: {} } };
  };
  const result = await callMiroMiro({ shape: 'brand', url: 'https://example.com', apiKey: 'fixture-miro', transport });
  assert.equal(result.method, 'GET');
  assert.equal(urls[0].startsWith('https://miromiro.app/api/v1/brand?url='), true);
  assert.equal(result.topUpOpened, false);
  assert.equal(miroMiroBudget().liveRemaining, 12);
  assert.equal(MIROMIRO_PLAN.oneTimeCredits, 3000);
  assert.equal(MIROMIRO_PLAN.monthlyCredits, 2000);
  assert.equal(MIROMIRO_PLAN.freeDeveloperCredits, 0);
  assert.equal(MIROMIRO_SHAPES.length, 9);
  noteMiroMiroResponse({ body: { topUpUrl: 'https://miromiro.app/billing' } });
});

test('Entity Discovery pre-registers CreatorLookup search_creators only', async () => {
  const provider = providerDefinition('creatorlookup-mcp');
  assert.equal(provider?.endpoint, 'https://creatorlookup.com/mcp');
  assert.deepEqual(provider?.agentIds, ['a5']);
  assert.deepEqual(provider?.allowedRemoteNames, ['search_creators']);
  assert.equal(provider?.credentialKey, 'CREATORLOOKUP_API_KEY');
  assert.deepEqual(directProviderAuth('creatorlookup-mcp'), { alias: 'CREATORLOOKUP_API_KEY', header: 'Authorization' });
  const seen: { name: string; arguments: Record<string, unknown> }[] = [];
  const client = { async callTool(call: { name: string; arguments: Record<string, unknown> }) { seen.push(call); return { ok: true }; } };
  const filters = { kept: 'caller-supplied' };
  const ran = await callEntityBase({ agentId: 'a5', creatorLookup: { arguments: filters, client } });
  assert.equal(ran.kind, 'creatorlookup');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].name, 'search_creators');
  assert.deepEqual(seen[0].arguments, filters);
  assert.equal(JSON.stringify(ran).includes('CREATORLOOKUP_API_KEY'), false);
  await assert.rejects(callEntityBase({ agentId: 'a7', creatorLookup: { arguments: filters, client } }), /CreatorLookup/);
  await assert.rejects(callEntityBase({ agentId: 'a5', leadOcean: { path: '/v1/people/search', apiKey: key, transport: async () => ({ status: 200, headers: {}, body: {} }) }, creatorLookup: { arguments: filters, client } }), /one entity base call/);
  for (const name of ['run_export', 'list_search_history', 'get_history_data', 'get_credit_balance']) {
    await assert.rejects(callEntityBase({ agentId: 'a5', creatorLookup: { name, arguments: filters, client } }), { status: 409 });
  }
  await assert.rejects(callEntityBase({ agentId: 'a5', creatorLookup: { arguments: { api_key: 'fixture-creatorlookup-key' }, client } }), { status: 400 });
  const discovered = ['search_creators', 'run_export', 'list_search_history', 'get_history_data', 'get_credit_balance'].map(remoteName => ({ remoteName, title: remoteName, effect: 'unknown' as const, approvedForHarmlessTest: false }));
  assert.deepEqual(selectProviderTools('creatorlookup-mcp', discovered, true).map(tool => tool.remoteName), ['search_creators']);
  assert.equal(seen.length, 1);
});
