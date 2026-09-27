import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { ROUTING_PROVIDERS_PATH, routingProviders } from '../scripts/routing-providers';

test('routing data records exactly what the app exposes from each connected provider', () => {
  assert.deepEqual(JSON.parse(readFileSync(ROUTING_PROVIDERS_PATH, 'utf8')), routingProviders(),
    'Run pnpm routing:providers after changing lib/tracegrid/provider-catalog.ts or data/routing/tool-catalog.json.');
});

test('the app rules narrow documented tools: LocalTry keeps one tool and rtrvr app-only tools stay blocked', () => {
  const providers = new Map(routingProviders().providers.map(provider => [provider.id, provider]));
  assert.deepEqual(providers.get('localtry-mcp')?.tools.map(tool => tool.name), ['run_social_research']);
  assert.ok(providers.get('rtrvr-mcp')?.tools.some(tool => tool.name === 'act_on_tab' && !tool.available));
  assert.equal(providers.get('sitebeacon-api')?.kind, 'api');
  assert.ok(providers.get('sitebeacon-api')?.tools.some(tool => tool.name === 'search-leads' && tool.available));
});
