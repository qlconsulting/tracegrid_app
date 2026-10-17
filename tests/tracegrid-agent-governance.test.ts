import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AGENT_ORCHESTRATION, AGENT_TOOL_CEILING, assertStructuralOverride, baselineProviderIds, governCarriedTools } from '../lib/tracegrid/agents/governance';
import { agentReasoningClient } from '../lib/tracegrid/agents/provider-clients';

test('each agent has one encoded brain and two initialized baseline slots', () => {
  assert.equal(Object.keys(AGENT_ORCHESTRATION).length, 12);
  assert.deepEqual(Object.values(AGENT_ORCHESTRATION).map(agent => agent.slots.length), Array(12).fill(2));
  assert.equal(AGENT_ORCHESTRATION.a1.brain, 'teable');
  assert.equal(AGENT_ORCHESTRATION.a2.brain, 'teable');
  assert.equal(AGENT_ORCHESTRATION.a10.brain, 'teable');
  assert.deepEqual([AGENT_ORCHESTRATION.a3.brain, AGENT_ORCHESTRATION.a4.brain, AGENT_ORCHESTRATION.a5.brain], ['xai', 'xai', 'xai']);
  assert.deepEqual([AGENT_ORCHESTRATION.a6.brain, AGENT_ORCHESTRATION.a8.brain, AGENT_ORCHESTRATION.a9.brain, AGENT_ORCHESTRATION.a12.brain], ['google', 'google', 'google', 'google']);
  assert.deepEqual([AGENT_ORCHESTRATION.a7.brain, AGENT_ORCHESTRATION.a11.brain], ['anthropic', 'anthropic']);
  assert.deepEqual(baselineProviderIds('a3'), ['rtrvr-mcp', 'notte-mcp']);
  assert.deepEqual(baselineProviderIds('a5'), ['keenable-mcp', 'brightdata-mcp']);
  assert.deepEqual(baselineProviderIds('a8'), ['miromiro-mcp', 'customjs-mcp']);
  assert.deepEqual(baselineProviderIds('a4'), []);
  assert.equal(AGENT_ORCHESTRATION.a7.slots[0].providerId, null, 'LeadsAgent has no catalog entry, so its slot stays empty');
  assert.equal(AGENT_ORCHESTRATION.a7.slots[1].providerId, 'tracetify-mcp');
});

test('carried tools keep the baseline slots and stop at 10, and the locked allocator result is not rewritten above that', () => {
  const tools = [
    { id: 'rtrvr-mcp', providerId: 'rtrvr-mcp' },
    { id: 'notte-mcp', providerId: 'notte-mcp' },
    ...Array.from({ length: 12 }, (_, index) => ({ id: `grid-${index}`, providerId: `grid-${index}` })),
  ];
  const allocation = { toolIds: tools.slice(2).map(tool => tool.id), unassigned: ['already'] };
  const carried = governCarriedTools('a3', allocation, tools);
  assert.equal(AGENT_TOOL_CEILING, 10);
  assert.deepEqual(carried.toolIds, ['rtrvr-mcp', 'notte-mcp', ...allocation.toolIds.slice(0, 8)]);
  assert.equal(carried.splitOps, undefined);
  assert.deepEqual(carried.unassigned, ['already', 'grid-8', 'grid-9', 'grid-10', 'grid-11']);
});

test('only Quintin can override the orchestration constraints', () => {
  assert.doesNotThrow(() => assertStructuralOverride('quintin@tracegrid.ai'));
  assert.throws(() => assertStructuralOverride('analyst@example.com'), /Only Quintin/);
  assert.throws(() => assertStructuralOverride(undefined), /Only Quintin/);
});

test('a missing provider key sends nothing', async () => {
  const previous = process.env.XAI_API_KEY;
  delete process.env.XAI_API_KEY;
  let called = false;
  const original = globalThis.fetch;
  globalThis.fetch = (() => { called = true; return Promise.resolve(new Response('{}')); }) as typeof fetch;
  try {
    await assert.rejects(agentReasoningClient('a3'), /Nothing was sent/);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = original;
    if (previous === undefined) delete process.env.XAI_API_KEY;
    else process.env.XAI_API_KEY = previous;
  }
});
