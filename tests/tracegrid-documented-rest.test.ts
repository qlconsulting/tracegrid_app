import assert from 'node:assert/strict';
import { test } from 'node:test';
import { documentedRestTools } from '../lib/tracegrid/documented-rest';
import { directApiSupersedesMcp, documentedApiForMcp, mcpFallbackForApi, mcpSuppressedByDirectApi, providerApiTools, providerDefinition, providerSecretAlias } from '../lib/tracegrid/provider-catalog';
import { compileInputContract } from '../lib/tracegrid/runtime/validation';

const ids = ['tavily-api', 'parallel-api', 'off-nadir-delta-api', 'tubeonai-api', 'pearch-api', 'exa-api', 'equibles-api', 'brightdata-api', 'apollo-api', 'worldmonitor-api', 'newsapi-ai', 'newsapi-ai-analytics', 'leadocean-api', 'altgen-api', 'socialclaw-api'] as const;

test('documented REST operations match the instruction file and compile', () => {
  for (const id of ids) {
    const tools = providerApiTools(id);
    assert.equal(tools.length, documentedRestTools(id).length, id);
    assert.ok(tools.length > 0, id);
    for (const tool of tools) compileInputContract(tool.inputSchema);
    const paths = tools.map(tool => `${tool.api.method} ${tool.api.path}`);
    assert.equal(new Set(paths).size, paths.length, id);
  }
  assert.equal(providerDefinition('newsapi-ai')?.agentIds.length, 0);
  assert.equal(providerDefinition('socialclaw-api')?.agentIds.length, 0);
  assert.equal(providerDefinition('altgen-api')?.agentIds.length, 0);
  assert.equal(providerDefinition('leadocean-api')?.agentIds.join(','), 'a5');
  assert.equal(providerDefinition('tubeonai-api')?.credentialKey, 'TUBE_ON_DEVELOPER_API_KEY');
  assert.equal(providerSecretAlias('leadocean-api', ['LEADOCEAN_API_KEY']), 'LEADOCEAN_API_KEY');
  assert.equal(providerSecretAlias('socialclaw-api', ['SOCIAL_CLAW_API_KEY']), 'SOCIAL_CLAW_API_KEY');
  const world = providerApiTools('worldmonitor-api').map(tool => tool.api.path);
  assert.equal(world.some(path => path.includes('company-monitoring')), false);
  assert.equal(world.some(path => path.includes('youtube-live')), false);
  const equibles = providerApiTools('equibles-api').map(tool => `${tool.api.method} ${tool.api.path}`);
  assert.equal(equibles.includes('POST /v1/portfolios'), false);
  assert.ok(equibles.includes('GET /v1/market/status'));
  const pearch = providerApiTools('pearch-api').map(tool => tool.api.path);
  assert.equal(pearch.includes('/v1/user'), false);
  assert.equal(pearch.includes('/v1/delete_jobs'), false);
  const social = providerApiTools('socialclaw-api').map(tool => tool.api.path);
  assert.equal(social.some(path => path.includes('/oauth/')), false);
  assert.equal(social.some(path => path.startsWith('/v1/keys') && path !== '/v1/keys/validate'), false);
  assert.ok(providerApiTools('newsapi-ai').some(tool => tool.api.path === '/api/v1/article/getArticles'));
  assert.ok(providerApiTools('tavily-api').some(tool => tool.api.method === 'POST' && tool.api.path === '/search'));
  assert.equal(providerApiTools('parallel-api').some(tool => tool.api.path.startsWith('/v1beta/')), false);
});

test('MCP stays primary until its documented API is connected, then yields after a definite failure only', () => {
  assert.equal(directApiSupersedesMcp('tavily-mcp'), true);
  assert.equal(directApiSupersedesMcp('worldmonitor'), true);
  assert.equal(directApiSupersedesMcp('parallel-search-mcp'), true);
  assert.equal(directApiSupersedesMcp('newsmcp'), false);
  assert.equal(directApiSupersedesMcp('paperguide-mcp'), false);
  assert.equal(directApiSupersedesMcp('rtrvr-mcp'), true);
  assert.equal(documentedApiForMcp('exa-mcp'), 'exa-api');
  assert.equal(mcpFallbackForApi('tavily-api'), 'tavily-mcp');
  assert.equal(mcpFallbackForApi('rtrvr-api'), 'rtrvr-mcp');
  const idle = [{ providerId: 'tavily-api', kind: 'api', enabled: true, health: 'Not configured', lastCheckedAt: null }];
  const live = [{ providerId: 'tavily-api', kind: 'api', enabled: true, health: 'Connected', lastCheckedAt: '2026-10-12T00:00:00.000Z' }];
  assert.equal(mcpSuppressedByDirectApi(idle, 'tavily-mcp'), false);
  assert.equal(mcpSuppressedByDirectApi(live, 'tavily-mcp'), true);
  assert.equal(mcpSuppressedByDirectApi([], 'rtrvr-mcp'), true);
  assert.equal(mcpSuppressedByDirectApi(live, 'newsmcp'), false);
});
