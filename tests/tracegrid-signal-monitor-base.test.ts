import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runSignalMonitorBase, SIGNAL_MONITOR_AGENT_ID } from '../lib/tracegrid/agents/signal-monitor-base';

test('the signal monitor base order uses only defined providers and leaves social crawl unset', () => {
  const result = runSignalMonitorBase(['tool-mcp-a']);
  assert.equal(result.agentId, SIGNAL_MONITOR_AGENT_ID);
  assert.equal(result.followOn, true);
  assert.deepEqual(result.mcpToolIds, ['tool-mcp-a']);
  assert.deepEqual(result.slots.map(slot => slot.name), ['creator insights', 'social crawl', 'scrape creators']);
  assert.equal(result.slots[0].defined, true);
  assert.equal(result.slots[0].providerId, 'creator-insights-mcp');
  assert.equal(result.slots[0].endpoint, 'https://api.creatorinsights.in/mcp');
  assert.equal(result.slots[0].authAlias, 'CREATOR_INSIGHTS_API_KEY');
  assert.equal(result.slots[1].defined, false);
  assert.equal(result.slots[1].endpoint, undefined);
  assert.equal(result.slots[2].defined, true);
  assert.equal(result.slots[2].providerId, 'scrapecreators-mcp');
  assert.equal(result.slots[2].endpoint, 'https://api.scrapecreators.com/mcp');
  assert.equal(result.slots[2].authHeader, 'x-api-key');
  assert.equal(result.slots[2].authAlias, 'SCRAPE_CREATORS_API_KEY');
});
