import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plannerCatalog, PLANNER_TOOL_LIMIT, PLANNER_TOOLS_PER_AGENT, PLANNER_TOOLS_PER_CONNECTION_CATEGORY } from '../lib/tracegrid/conductor/planner-catalog';
import type { planningCatalog } from '../lib/tracegrid/conductor/service';

type Catalog = ReturnType<typeof planningCatalog>;
type Tool = { id: string; name: string; provider: string; purpose: string; category?: string; effect: string; parameters: string[]; agentIds: string[]; sources?: string[]; reach?: 'direct' | 'broad' };
const gridlock = (status: 'PASS' | 'PARTIAL' | 'FAIL', sources: string[] = []) => ({ status, source: 'Mission Tool Map', categories: [], excluded: [], notes: ['Existing routing note.'], ...(sources.length ? { sources: sources.map(source => ({ source, label: source, direct: 1, broad: 0, planned: [] })) } : {}) });
function catalogOf(tools: Tool[], agentIds: string[], routing?: ReturnType<typeof gridlock>): Catalog {
  return { maxTasks: 8, selectionRule: 'Controlled rule.', agents: agentIds.map(id => ({ id, name: id, role: 'Collection', toolIds: tools.filter(tool => tool.agentIds.includes(id)).map(tool => tool.id), sources: [], focus: [], features: [], handoff: [] })), tools, ...(routing ? { gridlock: routing } : {}) } as unknown as Catalog;
}
const tool = (connection: string, category: string | undefined, index: number, agentIds: string[], name = `${connection} ${category ?? 'tool'} ${index}`): Tool =>
  ({ id: `${connection}:${category ?? 'none'}:${index}`, name, provider: connection, purpose: `Reads ${name}.`, ...(category ? { category } : {}), effect: 'read', parameters: ['query'], agentIds });
const stateFor = (tools: Tool[]) => ({ tools: tools.map(item => ({ id: item.id, connectionId: item.provider })) }) as never;
const groupCounts = (tools: readonly { id: string; category?: string; provider?: string }[]) => {
  const counts = new Map<string, number>();
  for (const item of tools) if (item.category) counts.set(`${item.provider}/${item.category}`, (counts.get(`${item.provider}/${item.category}`) ?? 0) + 1);
  return counts;
};

test('a catalog of 48 tools or fewer reaches the planner whole', () => {
  const tools = Array.from({ length: PLANNER_TOOL_LIMIT }, (_, index) => tool('c1', 'web_search', index, ['a3']));
  const catalog = catalogOf(tools, ['a3'], gridlock('PASS'));
  assert.equal(plannerCatalog(catalog, stateFor(tools), 'mission'), catalog);
});

test("a long routed catalog keeps GRIDLOCK's order with status tools last, 3 per connection and category, 4 per agent, one per selected source, and a note", () => {
  const tools: Tool[] = [];
  // The first server's status tools would lead GRIDLOCK's order; they go last instead.
  tools.push(tool('c0', 'web_search', 90, ['a3'], 'check crawl status'), tool('c0', 'web_search', 91, ['a3'], 'cancel crawl'));
  for (let connection = 0; connection < 10; connection++) for (const category of ['web_search', 'news']) for (let index = 0; index < 6; index++)
    tools.push(tool(`c${connection}`, category, index, connection < 5 ? ['a3'] : ['a4']));
  // An agent whose only tools share one connection and category still gets four, and one with two tools keeps both.
  for (let index = 0; index < 6; index++) tools.push(tool('c10', 'social', index, ['a5']));
  tools.push(tool('c11', 'maps', 0, ['a7']), tool('c11', 'maps', 1, ['a7']));
  // The only tool that collects a selected input comes last in GRIDLOCK's order, as Source Scope tools do.
  tools.push({ ...tool('c12', 'messaging', 0, ['a3'], 'Telegram channel posts'), sources: ['telegram'], reach: 'direct' });
  const catalog = catalogOf(tools, ['a3', 'a4', 'a5', 'a7'], gridlock('PARTIAL', ['telegram']));
  // Mission words that favor the later servers do not reorder a routed list.
  const capped = plannerCatalog(catalog, stateFor(tools), 'Read c9 and c8 news, c7 news first');
  assert.equal(capped.tools.length, PLANNER_TOOL_LIMIT);
  const order = new Map(tools.map((item, index) => [item.id, index]));
  const kept = capped.tools.filter(item => !['check crawl status', 'cancel crawl'].includes(item.name)).map(item => order.get(item.id)!);
  assert.deepEqual(kept, [...kept].sort((a, b) => a - b), "GRIDLOCK's order is kept");
  assert(!capped.tools.slice(0, -2).some(item => ['check crawl status', 'cancel crawl'].includes(item.name)), 'status tools are not ahead of a collecting tool');
  assert(capped.tools.some(item => item.name === 'Telegram channel posts'), "the selected input's only tool is kept");
  for (const [group, count] of groupCounts(capped.tools)) assert(count <= (group === 'c10/social' ? PLANNER_TOOLS_PER_AGENT : PLANNER_TOOLS_PER_CONNECTION_CATEGORY), `${group} holds ${count}`);
  for (const agent of capped.agents) {
    const own = tools.filter(item => item.agentIds.includes(agent.id)).length;
    assert(agent.toolIds.length >= Math.min(PLANNER_TOOLS_PER_AGENT, own), `${agent.id} keeps at least four tools`);
    assert(agent.toolIds.every(id => capped.tools.some(item => item.id === id)), `${agent.id} lists only tools the planner reads`);
  }
  assert.equal(capped.agents.find(agent => agent.id === 'a7')!.toolIds.length, 2);
  assert.deepEqual(capped.gridlock!.notes.slice(0, 1), ['Existing routing note.']);
  assert.match(capped.gridlock!.notes.at(-1)!, /^Planner tool list: 48 of 131 connected tools, in GRIDLOCK's order, .*The other 83 still count/);
  assert.equal(catalog.tools.length, 131, 'the full catalog is unchanged');
  assert.equal(catalog.gridlock!.notes.length, 1);
});

test('a catalog crowded into a few servers and categories yields fewer than 48, and the note says how many', () => {
  const tools = [...Array.from({ length: 40 }, (_, index) => tool('c1', 'quotes', index, ['a3'])), ...Array.from({ length: 21 }, (_, index) => tool('c2', 'filings', index, ['a3']))];
  const capped = plannerCatalog(catalogOf(tools, ['a3'], gridlock('PASS')), stateFor(tools), 'mission');
  assert.equal(capped.tools.length, 6, 'three from each server and category');
  assert.match(capped.gridlock!.notes.at(-1)!, /^Planner tool list: 6 of 61 connected tools/);
});

test('when GRIDLOCK routed nothing, the mission words rank the list and status tools come last', () => {
  // The status tool's purpose shares the most mission words, but it serves the provider's own jobs, not the mission.
  const tools: Tool[] = [{ ...tool('c1', undefined, 0, ['a3'], 'Check crawl status'), purpose: 'Status of container shipping vessel crawls near the port.' }];
  for (let index = 0; index < 60; index++) tools.push(tool(`c${index % 5}`, undefined, index + 1, ['a3'], index === 59 ? 'getContainerShippingVesselTracker' : `Generic reader ${index}`));
  const capped = plannerCatalog(catalogOf(tools, ['a3'], gridlock('FAIL')), stateFor(tools), 'Track container shipping vessels near the port');
  assert.equal(capped.tools.length, PLANNER_TOOL_LIMIT, 'tools without a category are limited only by the total');
  assert.equal(capped.tools[0].name, 'getContainerShippingVesselTracker', 'the tool that shares the most mission words leads, its name read word by word');
  assert(!capped.tools.some(item => item.name === 'Check crawl status'), 'the status tool is ranked last, so it is left out');
  assert.match(capped.gridlock!.notes.at(-1)!, /ranked by how many of the mission's words/);
  const unrouted = plannerCatalog(catalogOf(tools, ['a3']), stateFor(tools), 'Track container shipping vessels near the port');
  assert.equal(unrouted.gridlock, undefined);
  assert.match(unrouted.toolListNote!, /^Planner tool list: 48 of 61 connected tools/);
});
