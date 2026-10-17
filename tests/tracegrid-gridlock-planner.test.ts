import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { planningCatalog } from '../lib/tracegrid/conductor/service';
import type { StoredRun } from '../lib/tracegrid/conductor/contracts';
import { memoryToolMap, type CategoryToolRow } from '../lib/tracegrid/gridlock/binding';
import { resolveIntake, resolveIntakeWithHistory, shorthandPrompt } from '../lib/tracegrid/gridlock/gateway';
import { missionIntake } from '../lib/tracegrid/gridlock/mission';
import { routeMission, routingGaps } from '../lib/tracegrid/gridlock/planner';
import type { RuntimeState } from '../lib/tracegrid/runtime/persistence-types';
import { missionToolMap } from '../lib/tracegrid/tool-map';

const row = (key: string, category: CategoryToolRow['category'], renderable = true, agentIds = ['a3', 'a1'], capability = ''): CategoryToolRow =>
  ({ key, toolId: key, name: key.split(':').pop()!, provider: key.split(':')[0], category, renderable, agentIds, capability });
const table = [
  row('web:cloud_scrape', 'OPEN_WEB_INTEL', true, ['a3', 'a1'], 'Primary web collector.'),
  row('web:get_current_credits', 'OPEN_WEB_INTEL'),
  row('registry:corporate', 'CORPORATE_REGISTRY', false, ['a7']),
  row('filings:search_filings', 'CORPORATE_REGISTRY', true, ['a7', 'a1'], 'Company filings and registries.'),
  row('prices:closing_prices', 'FINANCIAL_MARKETS', true, ['a7', 'a1'], 'Equity prices.'),
  row('registry:crime', 'CRIME_PUBLIC_SAFETY', false, ['a7']),
  row('media:extract_brand', 'MEDIA_EXTRACTION', true, ['a10', 'a1'], 'Brand assets.'),
];
const intake = (raw_text_prompt: string, ui_feature_scopes: string[] = [], ui_collection_focus: string[] = []) => ({ raw_text_prompt, ui_feature_scopes, ui_collection_focus });

test('the planner receives only the tools GRIDLOCK finds by Abstract_MCP_Category', async () => {
  const front = await routeMission(intake("Assess the financial vulnerabilities and corporate infrastructure of the adversary's front company."), [], memoryToolMap(table), 'test');
  assert.deepEqual(front.rows.map(item => item.toolId).sort(), ['filings:search_filings', 'prices:closing_prices']);
  assert.equal(front.gridlock.status, 'PASS');
  assert.deepEqual(routingGaps(front.gridlock), []);
  const crime = await routeMission(intake('Burglary and assault trends near the base housing - pull police reports and crime stats for force protection.'), [], memoryToolMap(table), 'test');
  assert.deepEqual(crime.gridlock.categories.map(entry => [entry.category, entry.priority, entry.active]),
    [['CRIME_PUBLIC_SAFETY', 'primary', 0], ['CORPORATE_REGISTRY', 'candidate', 1], ['GEOPOLITICAL_RISK', 'candidate', 0], ['OPEN_WEB_INTEL', 'coverage', 2]]);
  assert.deepEqual(crime.rows.map(item => item.toolId).filter(id => id.startsWith('web:')), ['web:cloud_scrape', 'web:get_current_credits'], 'open-source collection covers a category with no connected server');
  assert.match(routingGaps(crime.gridlock)[0], /CRIME_PUBLIC_SAFETY, but no connected server serves it \(planned: registry\)/);
  const skipped = await routeMission(intake('Crime stats near the base for force protection, but no web scraping or online sources.'), [], memoryToolMap(table), 'test');
  assert.equal(skipped.gridlock.categories.some(entry => entry.priority === 'coverage' && skipped.gridlock.excluded.some(item => item.category === entry.category)), false);
  const vague = await routeMission(intake('Please help with this.'), [], memoryToolMap(table), 'test');
  assert.equal(vague.gridlock.status, 'FAIL');
  assert.equal(vague.rows.length, table.filter(item => item.renderable).length, 'with nothing resolved, the whole connected map stays available');
});

test('a tool added, moved or deleted in the Mission Tool Map reaches the planner without a code change', async () => {
  const ask = intake('Track equity price moves for the shell company network.');
  const before = await routeMission(ask, [], memoryToolMap(table), 'test');
  assert.equal(before.rows.some(item => item.toolId === 'media:extract_brand'), false);
  const moved = table.map(item => item.key === 'media:extract_brand' ? { ...item, category: 'FINANCIAL_MARKETS' as const } : item);
  assert.equal((await routeMission(ask, [], memoryToolMap(moved), 'test')).rows.some(item => item.toolId === 'media:extract_brand'), true);
  const added = [...table, row('markets:options_chain', 'FINANCIAL_MARKETS', true, ['a7', 'a1'])];
  assert.equal((await routeMission(ask, [], memoryToolMap(added), 'test')).rows.some(item => item.toolId === 'markets:options_chain'), true);
  const deleted = table.filter(item => item.key !== 'prices:closing_prices');
  assert.equal((await routeMission(ask, [], memoryToolMap(deleted), 'test')).rows.some(item => item.toolId === 'prices:closing_prices'), false);
});

const connection = (providerId: string, name: string) => ({
  id: `provider_${providerId}`, providerId, name, kind: 'mcp', transport: 'streamable-http', endpoint: `https://${providerId}.example/mcp`, enabled: true, revision: 1,
  credential: { kind: 'none' }, health: 'Connected', lastCheckedAt: '2026-09-28T00:00:00.000Z', error: null,
});
const tool = (id: string, providerId: string, remoteName: string, title: string) => ({
  id, connectionId: `provider_${providerId}`, connectionRevision: 1, remoteName, title, inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
  schemaDigest: id, effect: 'read', approvedForHarmlessTest: false, available: true, source: 'mcp-discovery',
});
const state = {
  agents: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11'].map(id => ({ id, name: id, role: 'Role', enabled: true, missionIds: [], configuration: {} })),
  connections: [connection('rtrvr-mcp', 'rtrvr MCP'), connection('search1api-mcp', 'Search1API MCP'), connection('miromiro-mcp', 'MiroMiro MCP'), connection('equibles-mcp', 'Equibles MCP')],
  tools: [tool('credits', 'rtrvr-mcp', 'get_current_credits', 'get_current_credits'), tool('cloud', 'rtrvr-mcp', 'cloud_scrape', 'cloud_scrape'), tool('search', 'search1api-mcp', 'search', 'Search the web'),
    tool('brand', 'miromiro-mcp', 'extract_brand', 'Extract brand'), tool('closing', 'equibles-mcp', 'GetLatestClosingPrices', 'Latest closing prices')],
  grants: [],
} as unknown as RuntimeState;

test('the planning catalog inherits the routing: bound tools only, labeled by category, primary categories first', async () => {
  const routing = await missionToolMap(state, intake('Track equity price moves and closing prices for the shell company network.'));
  assert.ok(routing, 'a provider registry has a Mission Tool Map');
  assert.equal(routing.gridlock.source, 'Mission Tool Map rows from current connections', 'without Teable the same rows are read by category in memory');
  const catalog = planningCatalog(state, 8, routing);
  assert.deepEqual(catalog.gridlock?.categories.map(entry => [entry.category, entry.priority, entry.active]),
    [['FINANCIAL_MARKETS', 'primary', 1], ['CORPORATE_REGISTRY', 'primary', 0], ['REALTIME_MONITORING', 'candidate', 0], ['PEOPLE_SOURCING', 'candidate', 0], ['OPEN_WEB_INTEL', 'coverage', 2]]);
  assert.deepEqual(catalog.tools.map(item => [item.id, item.category]), [['closing', 'FINANCIAL_MARKETS'], ['cloud', 'OPEN_WEB_INTEL'], ['search', 'OPEN_WEB_INTEL']]);
  assert.equal(catalog.tools.some(item => item.id === 'brand'), false, 'media extraction was not resolved, so its tool is not offered');
  assert.match(routingGaps(catalog.gridlock!)[0], /^GRIDLOCK resolved CORPORATE_REGISTRY, but no connected server serves it \(planned: Corporate Due Diligence/);
  assert.match(catalog.selectionRule, /GRIDLOCK bound this mission's MCP tools by Abstract MCP Category/);
  const web = planningCatalog(state, 8, await missionToolMap(state, intake('Scour forums and online sources for early warning of an attack on the pipeline.')));
  assert.deepEqual(web.tools.map(item => item.id), ['cloud', 'search'], 'account tools are not mission capabilities');
  assert.equal(await missionToolMap({ ...state, connections: [] } as unknown as RuntimeState, intake('anything')), undefined, 'controlled runs have no map');
  assert.equal(planningCatalog(state, 8).tools.length, 4, 'without a map the catalog still omits account tools');
});

const stored = (id: string, createdAt: string, text: string, overrides: Partial<StoredRun> = {}) => ({
  caller: { appId: 'app', baseId: 'base', subject: 'owner' },
  run: { id, createdAt },
  input: { missionRequest: { text, objective: 'Objective text', axiomEnabled: false, searchScope: { mode: 'selected', sources: ['x', 'us-media', 'web'], keywords: ['front company'], targets: [{ type: 'organization', value: 'Keel Freight' }] } }, features: { attribution: true, map: false, evidence: true } },
  mission: { focus: ['Corporate'] },
  ...overrides,
}) as unknown as StoredRun;

test('the mission intake comes from the stored mission', () => {
  const current = stored('m4', '2026-09-28T04:00:00.000Z', 'Run it again.');
  assert.deepEqual(missionIntake(current), {
    raw_text_prompt: 'Objective text\nRun it again.\nfront company\nKeel Freight',
    ui_feature_scopes: ['evidence', 'attribution'],
    ui_collection_focus: ['Corporate', 'Social Media', 'News'],
    ui_source_scope: ['x', 'us-media', 'web'],
  });
});

test('a system-embedded category resolves, has no server in the map, and its gap says the system covers it rather than asking for a server', async () => {
  // Owner direction, 2026-10-16: people sourcing is the people/business base's, run by the system; no agent task is planned for it.
  const people = await routeMission(intake('Profile the people behind the front company: LinkedIn profiles and contact details for each person.'), [], memoryToolMap(table), 'test');
  const entry = people.gridlock.categories.find(item => item.category === 'PEOPLE_SOURCING');
  assert.ok(entry && ['primary', 'secondary'].includes(entry.priority) && !entry.active, JSON.stringify(people.gridlock.categories));
  const gap = routingGaps(people.gridlock).find(item => item.includes('PEOPLE_SOURCING'))!;
  assert.match(gap, /^GRIDLOCK resolved PEOPLE_SOURCING: it is system-embedded, so the system covers it/);
  assert.doesNotMatch(gap, /no connected server serves it/);
});

test('Layer 1: a shorthand prompt inherits the last three missions, a detailed one does not, and exclusions still apply', () => {
  const history = [
    { ...intake("Assess the financial vulnerabilities and corporate infrastructure of the adversary's front company."), categories: undefined },
    intake('Burglary and assault trends near the base housing - pull police reports and crime stats for force protection.'),
    intake('Pull the legislation and think-tank research on the new export control rule.'),
  ];
  assert.equal(shorthandPrompt('Run it'), true);
  assert.equal(shorthandPrompt('Check the tags'), true);
  assert.equal(shorthandPrompt('Build a pattern of life on the cartel logistics cell covering daily routine, vehicle movements and bed-down locations.'), false);
  const primary = (result: ReturnType<typeof resolveIntake>) => result.categories.filter(entry => entry.priority === 'primary').map(entry => entry.category).sort();
  assert.deepEqual(resolveIntake(intake('Run it')).categories, []);
  const inherited = resolveIntakeWithHistory(intake('Run it'), history);
  assert.deepEqual(primary(inherited), ['CORPORATE_REGISTRY', 'FINANCIAL_MARKETS']);
  assert.deepEqual(inherited.categories.filter(entry => entry.priority === 'secondary').map(entry => entry.category).sort(), ['CRIME_PUBLIC_SAFETY', 'POLICY_RESEARCH']);
  assert.match(inherited.notes[0], /^Shorthand prompt: inherited CORPORATE_REGISTRY, FINANCIAL_MARKETS from the last 3 workspace missions\./);
  assert.ok(inherited.intents.some(intent => intent.sources.includes('history') && intent.capability === 'ORDER_OF_BATTLE_NETWORKS'));
  const tags = resolveIntakeWithHistory(intake('Check the tags', [], ['News']), history);
  assert.deepEqual(primary(tags), ['CORPORATE_REGISTRY', 'FINANCIAL_MARKETS']);
  assert.equal(tags.categories.find(entry => entry.category === 'REALTIME_MONITORING')?.priority, 'secondary', 'the current toggles stay, behind the inherited context');
  const recurring = resolveIntakeWithHistory(intake('same again'), [history[2], history[1], history[1]]);
  assert.deepEqual(primary(recurring), ['CRIME_PUBLIC_SAFETY', 'POLICY_RESEARCH'], 'a category in two older missions reaches 0.5');
  const skip = resolveIntakeWithHistory(intake('Run it again but skip the market data'), history);
  assert.equal(skip.categories.some(entry => entry.category === 'FINANCIAL_MARKETS'), false);
  const detailed = intake('Order of battle for the militia: command structure, key leaders and funding streams.');
  assert.deepEqual(resolveIntakeWithHistory(detailed, history), resolveIntake(detailed));
  assert.deepEqual(resolveIntakeWithHistory(intake('Run it'), []), resolveIntake(intake('Run it')));
});

test('every planner catalog in the interactive conductor comes from the GRIDLOCK routing', () => {
  const source = readFileSync('lib/tracegrid/conductor/interactive.ts', 'utf8');
  assert.equal(/missionToolMap\(state\)/.test(source), false, 'no catalog reads the map without the mission intake');
  assert.equal((source.match(/planningCatalog\(/g) ?? []).length, 2, 'one routed catalog per step, plus plan discussion');
  assert.equal((source.match(/await boundCatalog\(state\)/g) ?? []).length, 5);
  assert.match(source, /missionToolMap\(state,missionIntake\(record\)/);
  assert.equal(/workspaceHistory\(|readMissionRepository\(/.test(source), false, 'only the mission at hand is contemplated; earlier missions are never read');
  const toolMap = readFileSync('lib/tracegrid/tool-map.ts', 'utf8');
  assert.equal((toolMap.match(/routeMission\(intake, \[\],/g) ?? []).length, 2, 'GRIDLOCK routes each mission on its own intake with no workspace history');
});
