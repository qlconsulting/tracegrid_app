import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AGENT_ORCHESTRATION, AGENT_TOOL_CEILING, BASELINE_SLOT_COUNT, TEABLE_BASE, TEABLE_BASE_API_SLOT, assertStructuralOverride, baselineProviderIds, governCarriedTools, mandatedConnections, isTeableBaseApi, agentManifestTable } from '../lib/tracegrid/agents/governance';
import { agentReasoningClient } from '../lib/tracegrid/agents/provider-clients';

test('each agent has one encoded brain and one primary tool (Teable Base API is the other mandated connection)', () => {
  assert.equal(Object.keys(AGENT_ORCHESTRATION).length, 12);
  // Each agent carries a single primary tool; the Base API is the fixed second mandated connection, not stored per-agent.
  assert.ok(Object.values(AGENT_ORCHESTRATION).every(agent => 'primary' in agent && typeof agent.primary === 'object'));
  assert.equal(AGENT_ORCHESTRATION.a1.brain, 'anthropic');
  assert.equal(AGENT_ORCHESTRATION.a2.brain, 'anthropic');
  assert.equal(AGENT_ORCHESTRATION.a10.brain, 'anthropic');
  assert.deepEqual([AGENT_ORCHESTRATION.a3.brain, AGENT_ORCHESTRATION.a4.brain, AGENT_ORCHESTRATION.a5.brain], ['xai', 'xai', 'xai']);
  assert.deepEqual([AGENT_ORCHESTRATION.a6.brain, AGENT_ORCHESTRATION.a8.brain, AGENT_ORCHESTRATION.a9.brain, AGENT_ORCHESTRATION.a12.brain], ['google', 'google', 'google', 'google']);
  assert.deepEqual([AGENT_ORCHESTRATION.a1.brain, AGENT_ORCHESTRATION.a2.brain, AGENT_ORCHESTRATION.a7.brain, AGENT_ORCHESTRATION.a10.brain, AGENT_ORCHESTRATION.a11.brain], ['anthropic', 'anthropic', 'anthropic', 'anthropic', 'anthropic']);
  assert.deepEqual(baselineProviderIds('a3'), ['rtrvr-mcp']);
  assert.deepEqual(baselineProviderIds('a5'), ['keenable-mcp']);
  assert.deepEqual(baselineProviderIds('a8'), ['miromiro-mcp']);
  assert.deepEqual(baselineProviderIds('a1'), ['tavily-mcp']);
  assert.deepEqual(baselineProviderIds('a2'), ['tavily-mcp']);
  assert.deepEqual(baselineProviderIds('a4'), ['scrapecreators-mcp']);
  assert.deepEqual(baselineProviderIds('a6'), ['govinfo-mcp']);
  assert.deepEqual(baselineProviderIds('a11'), ['govinfo-mcp']);
  assert.equal(AGENT_ORCHESTRATION.a7.primary.providerId, 'tracetify-mcp');
  assert.equal(AGENT_ORCHESTRATION.a4.primary.providerId, 'scrapecreators-mcp');
});

test('the Teable Base API leads as a mandated connection, baselines follow, and the list stops at 10', () => {
  const tools = [
    { id: 'rtrvr-mcp', providerId: 'rtrvr-mcp' },
    { id: 'notte-mcp', providerId: 'notte-mcp' },
    ...Array.from({ length: 12 }, (_, index) => ({ id: `grid-${index}`, providerId: `grid-${index}` })),
  ];
  const allocation = { toolIds: tools.slice(2).map(tool => tool.id), unassigned: ['already'] };
  const carried = governCarriedTools('a3', allocation, tools);
  assert.equal(AGENT_TOOL_CEILING, 10);
  // a3's single baseline (rtrvr) leads, then grid tools, up to the collection ceiling of 10. The Teable Base API is a
  // mandated *reference* connection enforced separately (mandatedConnections) and is not a collection tool here.
  assert.equal(carried.toolIds.length, 10);
  assert.equal(carried.toolIds[0], 'rtrvr-mcp');
  assert.ok(!carried.toolIds.includes('teable-base-api'));
  assert.equal(carried.splitOps, undefined);
});

test('every agent has exactly two mandated connections and the Teable Base API is always one of them', () => {
  const ids = Object.keys(AGENT_ORCHESTRATION) as (keyof typeof AGENT_ORCHESTRATION)[];
  for (const id of ids) {
    const pair = mandatedConnections(id);
    assert.equal(pair.length, 2, `${id} must have exactly 2 mandated connections`);
    assert.equal(pair[0].providerId, 'teable-base-api', `${id} slot 1 must be the Teable Base API`);
    assert.ok(isTeableBaseApi(pair[0].providerId));
  }
  // The hardcoded GRIDLOCK table references created for this base.
  assert.equal(TEABLE_BASE.baseId, 'bsefETWqluitbiLBUXL');
  assert.equal(TEABLE_BASE.gridlock.capabilities, 'tblmhh3QjQqHG5voS2H');
  assert.equal(TEABLE_BASE.gridlock.agents, 'tblk6EW2pWkfdz7z3s8');
  assert.equal(TEABLE_BASE.gridlock.tools, 'tblnGUVP1PQktnzppC5');
  assert.equal(BASELINE_SLOT_COUNT, 2);
  // Every agent is coded to its OWN dedicated manifest table (strict silo), never the shared GRIDLOCK Agents table.
  for (const id of Object.keys(AGENT_ORCHESTRATION)) {
    const tbl = agentManifestTable(id);
    assert.ok(tbl && tbl.startsWith('tbl'), `${id} must have a dedicated manifest table`);
    assert.notEqual(tbl, TEABLE_BASE.gridlock.agents, `${id} must not point at the shared GRIDLOCK Agents table`);
  }
  // No two agents share a manifest table.
  const tables = Object.keys(AGENT_ORCHESTRATION).map(id => agentManifestTable(id));
  assert.equal(new Set(tables).size, tables.length, 'each agent manifest table is unique');
});

test('only Quintin can override the orchestration constraints', () => {
  assert.doesNotThrow(() => assertStructuralOverride('quintin@tracegrid.ai'));
  assert.throws(() => assertStructuralOverride('analyst@example.com'), /Only Quintin/);
  assert.throws(() => assertStructuralOverride(undefined), /Only Quintin/);
});

test('a Teable agent uses only the agents key and never the base token', async () => {
  const previousAgents = process.env.TEABLE_AGENTS_API_KEY;
  const previousBase = process.env.TEABLE_API_KEY;
  const previousApp = process.env.TEABLE_APP_TOKEN;
  const previousUrl = process.env.TEABLE_AI_API_BASE_URL;
  const previousTest = process.env.NODE_TEST_CONTEXT;
  const original = globalThis.fetch;
  const headers: string[] = [];
  process.env.NODE_TEST_CONTEXT = '1';
  process.env.TEABLE_AI_API_BASE_URL = 'https://agents.test';
  process.env.TEABLE_API_KEY = 'base-token';
  process.env.TEABLE_APP_TOKEN = 'app-token';
  delete process.env.TEABLE_AGENTS_API_KEY;
  globalThis.fetch = (() => { throw new Error('sent'); }) as typeof fetch;
  try {
    // No standing agent uses the Teable brain, so the Teable path is exercised through a non-agent id,
    // which agentBrain() resolves to 'teable'. This keeps the base-token-never-sent guard under test.
    await assert.rejects(agentReasoningClient('teable-probe', undefined, 'controlled-model'), /Nothing was sent/);
    process.env.TEABLE_AGENTS_API_KEY = 'base-token';
    await assert.rejects(agentReasoningClient('teable-probe', undefined, 'controlled-model'), /Nothing was sent/);
    process.env.TEABLE_AGENTS_API_KEY = 'agents-token';
    const reasoning = await agentReasoningClient('teable-probe', undefined, 'controlled-model');
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      headers.push(request.headers.get('x-api-key') ?? '');
      return Response.json({ id: 'controlled', type: 'message', role: 'assistant', model: 'controlled-model', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } });
    }) as typeof fetch;
    await reasoning.client.messages.create({ model: reasoning.model, max_tokens: 8, messages: [{ role: 'user', content: 'ok' }] });
    assert.deepEqual(headers, ['agents-token']);
  } finally {
    globalThis.fetch = original;
    if (previousAgents === undefined) delete process.env.TEABLE_AGENTS_API_KEY; else process.env.TEABLE_AGENTS_API_KEY = previousAgents;
    if (previousBase === undefined) delete process.env.TEABLE_API_KEY; else process.env.TEABLE_API_KEY = previousBase;
    if (previousApp === undefined) delete process.env.TEABLE_APP_TOKEN; else process.env.TEABLE_APP_TOKEN = previousApp;
    if (previousUrl === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = previousUrl;
    if (previousTest === undefined) delete process.env.NODE_TEST_CONTEXT; else process.env.NODE_TEST_CONTEXT = previousTest;
  }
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
