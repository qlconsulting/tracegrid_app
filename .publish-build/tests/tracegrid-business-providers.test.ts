import assert from 'node:assert/strict';
import { test } from 'node:test';
import { providerDefinition, selectProviderTools, keylessProvider } from '../lib/tracegrid/provider-catalog';
import { BRIGHT_DATA_GROUPS } from '../lib/tracegrid/business-provider-contracts';
import { createDirectProviderTransport } from '../lib/tracegrid/runtime/direct-provider-transport';
import { authenticatedMcpUrl } from '../lib/tracegrid/runtime/provider-query-auth';
import { createSafeTransport } from '../lib/tracegrid/runtime/network';
import type { Connection, ToolDefinition } from '../lib/tracegrid/runtime/contracts';

const secret = 'controlled-business-key';
const connection = (id: string): Connection => {
  const p = providerDefinition(id)!;
  return { id: `test-${id}`, providerId: id, name: p.name, kind: p.kind, transport: p.kind === 'api' ? 'https-json' : 'streamable-http', endpoint: p.endpoint, enabled: true, revision: 1, health: 'Connected', lastCheckedAt: new Date().toISOString(), error: null, credential: { kind: 'worker', alias: `test-${id}`, audience: p.endpoint, provider: id } };
};
const candidate = (remoteName: string): Pick<ToolDefinition, 'remoteName' | 'title' | 'effect' | 'approvedForHarmlessTest' | 'available'> => ({ remoteName, title: remoteName, effect: 'unknown' as const, approvedForHarmlessTest: false, available: true });

test('public access and hosted transports for the retained business MCP providers stay explicit', () => {
  assert.equal(keylessProvider('valueaddvc-mcp'), true);
  assert.equal(providerDefinition('tavily-mcp')?.endpoint, 'https://mcp.tavily.com/mcp');
  assert.equal(providerDefinition('brightdata-mcp')?.kind, 'mcp');
});

test('query credentials are injected only at the exact reviewed Bright Data MCP destination with fixed groups', async () => {
  const c = connection('brightdata-mcp');
  let calls = 0;
  const direct = createDirectProviderTransport(c, { Authorization: `Bearer ${secret}` }, [new URL(c.endpoint).origin], (endpoint, _origins, headers, _ms, options) => {
    assert.deepEqual(headers, {});
    assert.deepEqual(options?.mcpQueryAuth, { provider: 'brightdata-mcp', key: secret });
    return { close: async () => {}, fetch: async (url, init) => { calls++; assert.equal(String(url), endpoint); assert.equal(new Headers(init?.headers).get('authorization'), null); const outgoing = authenticatedMcpUrl(new URL(String(url)), init!.method!, options!.mcpQueryAuth!); assert.equal(outgoing.searchParams.get('token'), secret); assert.equal(outgoing.searchParams.get('groups'), BRIGHT_DATA_GROUPS); return Response.json({}); } };
  });
  await direct.fetch(c.endpoint, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  for (const url of [`${c.endpoint}?token=caller`, `${c.endpoint}?groups=browser`, `${c.endpoint}other`, 'https://attacker.example/mcp']) await assert.rejects(() => direct.fetch(url, { method: 'POST', body: '{}' }));
  assert.equal(calls, 1); assert.equal(JSON.stringify(c).includes(secret), false);
  for (const url of ['https://attacker.example/mcp', `${c.endpoint}?token=caller`, `${c.endpoint}other`]) assert.throws(() => authenticatedMcpUrl(new URL(url), 'POST', { provider: 'brightdata-mcp', key: secret }));
  assert.throws(() => createSafeTransport('https://attacker.example', ['https://attacker.example'], {}, 1000, { mcpQueryAuth: { provider: 'brightdata-mcp', key: secret } }));
});

test('MCP selection excludes expansion, outbound and unrelated tools while keeping documented read capabilities', () => {
  const bright = selectProviderTools('brightdata-mcp', ['search_engine', 'web_data_linkedin_posts', 'web_data_yahoo_finance_business', 'web_data_github_repository_file', 'scraping_browser_click_ref', 'ask_brightdata_assistant', 'discover'].map(candidate));
  assert.equal(bright.length, 4); assert.ok(bright.every(t => t.effect === 'read' && !t.approvedForHarmlessTest));
  assert.equal(selectProviderTools('valueaddvc-mcp', ['get_company', 'raise_radar', 'send_message'].map(candidate)).length, 2);
  assert.equal(selectProviderTools('tavily-mcp', ['tavily_search', 'tavily_research', 'send_email'].map(candidate)).length, 2);
});
