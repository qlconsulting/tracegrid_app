import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registryMapRows, renderableApiTools, renderableMcpTools, type ToolMapRow } from '../lib/tracegrid/tool-map';
import type { RuntimeState } from '../lib/tracegrid/runtime/persistence-types';
import { planningCatalog } from '../lib/tracegrid/conductor/service';
import { providerApiTools, providerDefinition } from '../lib/tracegrid/provider-catalog';
import { digest } from '../lib/tracegrid/runtime/validation';
import type { MissionRouting } from '../lib/tracegrid/gridlock/planner';

/** A routing in which GRIDLOCK bound every row, so these tests check the map's own filtering. */
const bound = (rows: ToolMapRow[]): MissionRouting => ({
  rows: rows.map(row => ({ toolId: row.toolId, agentIds: row.agentIds, capability: row.capability, category: row.abstractCategory, rank: 0 })),
  gridlock: { status: 'PASS', source: 'test', categories: [], excluded: [], notes: [] },
});

const state = {
  agents: [{ id: 'a3', name: 'Browser Collector', role: 'Collection', enabled: true, missionIds: [], configuration: {} }, { id: 'a7', name: 'Entity Research', role: 'Research', enabled: true, missionIds: [], configuration: {} }],
  connections: [
    { id: 'provider_rtrvr-mcp', providerId: 'rtrvr-mcp', name: 'rtrvr MCP', kind: 'mcp', transport: 'streamable-http', endpoint: 'https://mcp.rtrvr.ai/', enabled: true, revision: 1, credential: { kind: 'worker', alias: 'RTRVR_API_KEY', audience: 'https://mcp.rtrvr.ai/', provider: 'rtrvr-mcp' }, health: 'Connected', lastCheckedAt: '2026-09-24T00:00:00.000Z', error: null },
    { id: 'provider_search1api-mcp', providerId: 'search1api-mcp', name: 'Search1API MCP', kind: 'mcp', transport: 'streamable-http', endpoint: 'https://mcp.search1api.com/mcp', enabled: true, revision: 1, credential: { kind: 'worker', alias: 'SEARCH1API_KEY', audience: 'https://mcp.search1api.com/mcp', provider: 'search1api-mcp' }, health: 'Connected', lastCheckedAt: '2026-09-24T00:00:00.000Z', error: null },
  ],
  tools: [
    { id: 'cloud', connectionId: 'provider_rtrvr-mcp', connectionRevision: 1, remoteName: 'cloud_scrape', title: 'Cloud scrape', inputSchema: { type: 'object', properties: { urls: { type: 'array' } } }, schemaDigest: 'a', effect: 'unknown', approvedForHarmlessTest: false, available: true, source: 'mcp-discovery' },
    { id: 'chrome', connectionId: 'provider_rtrvr-mcp', connectionRevision: 1, remoteName: 'act_on_tab', title: 'Act on the signed-in tab', inputSchema: { type: 'object', properties: { user_input: { type: 'string' } } }, schemaDigest: 'b', effect: 'unknown', approvedForHarmlessTest: false, available: false, source: 'mcp-discovery' },
    { id: 'crawl', connectionId: 'provider_search1api-mcp', connectionRevision: 1, remoteName: 'crawl', title: 'Read a page', inputSchema: { type: 'object', properties: { url: { type: 'string' } } }, schemaDigest: 'c', effect: 'unknown', approvedForHarmlessTest: false, available: true, source: 'mcp-discovery' },
  ],
  grants: [],
} as unknown as RuntimeState;

test('the mission tool map keeps renderable MCP tools and drops provider-app tools', () => {
  const rows = renderableMcpTools(state);
  assert.deepEqual(rows.map(row => row.remoteName).sort(), ['cloud_scrape', 'crawl']);
  assert.equal(rows.find(row => row.remoteName === 'cloud_scrape')?.agentIds.includes('a3'), true);
  assert.equal(rows.some(row => row.remoteName === 'act_on_tab'), false);
  const catalog = planningCatalog(state, 8, bound(rows));
  assert.deepEqual(catalog.tools.map(tool => tool.id).sort(), ['cloud', 'crawl']);
  assert.equal(catalog.agents.find(agent => agent.id === 'a3')?.toolIds.includes('chrome'), false);
});

test('the mission tool map lists each tool for its domain agents and both command agents, and keeps other specialists out', () => {
  const commanded = {
    ...state,
    agents: [
      ...state.agents,
      { id: 'a1', name: 'Mission Conductor', role: 'Command', enabled: true, missionIds: [], configuration: {} },
      { id: 'a2', name: 'Planning Agent', role: 'Planning', enabled: true, missionIds: [], configuration: {} },
      { id: 'a12', name: 'Sentiment', role: 'Analysis', enabled: true, missionIds: [], configuration: {} },
    ],
  } as unknown as RuntimeState;
  const rows = renderableMcpTools(commanded);
  for (const row of rows) {
    assert.equal(row.agentIds.includes('a1'), true);
    assert.equal(row.agentIds.includes('a2'), true);
    assert.equal(row.renderable, true);
  }
  // rtrvr and Search1API are general web collectors for both public page collection (a3) and record research (a7).
  assert.deepEqual(rows.map(row => [row.remoteName, row.agentIds.filter(id => !['a1', 'a2'].includes(id)).sort()]), [['cloud_scrape', ['a3', 'a7']], ['crawl', ['a3', 'a7']]]);
  assert.equal(rows.some(row => row.agentIds.includes('a12')), false);
  const catalog = planningCatalog(commanded, 8, bound(rows));
  assert.equal(catalog.agents.some(agent => agent.id === 'a1'), false);
  assert.deepEqual(catalog.agents.find(agent => agent.id === 'a2')?.toolIds, ['cloud', 'crawl']);
  assert.deepEqual(catalog.agents.find(agent => agent.id === 'a3')?.toolIds, ['cloud', 'crawl']);
  assert.deepEqual(catalog.agents.find(agent => agent.id === 'a7')?.toolIds, ['cloud', 'crawl']);
  assert.deepEqual(catalog.agents.find(agent => agent.id === 'a12')?.toolIds, []);
  assert.match(catalog.selectionRule, /enabled for every mission-eligible connected TraceGrid MCP tool/);
});

test('every registered server that is not connected appears in the map as a non-renderable row, and a blocked server lists no agent', () => {
  const commanded = { ...state, agents: [...state.agents, { id: 'a1', name: 'Mission Conductor', role: 'Command', enabled: true, missionIds: [], configuration: {} }] } as unknown as RuntimeState;
  const rows = registryMapRows(commanded);
  assert.equal(rows.length, 29, 'Supplied catalog servers appear through their tools once added, not as registry rows');
  assert.equal(rows.some(row => row.key === 'registry:exa-mcp' || row.key === 'registry:pubmed-mcp'), false);
  assert.equal(rows.every(row => !row.renderable && row.key.startsWith('registry:') && row.connectionId === ''), true);
  const edgar = rows.find(row => row.key === 'registry:sec-edgar-xbrlkit');
  assert.equal(edgar?.provider, 'Corporate Due Diligence & Business Registry');
  assert.deepEqual(edgar?.agentIds, ['a7', 'a1']);
  const libgen = rows.find(row => row.key === 'registry:libgen-mcp');
  assert.deepEqual(libgen?.agentIds, []);
  assert.match(libgen?.capability ?? '', /^.+ Blocked: Library Genesis/);
  assert.equal(rows.some(row => row.key === 'registry:census-mcp'), true);
  const connected = { ...commanded, connections: [...commanded.connections, { ...commanded.connections[0], id: 'custom_census', providerId: 'census-mcp', name: 'Census' }] } as unknown as RuntimeState;
  assert.equal(registryMapRows(connected).some(row => row.key === 'registry:census-mcp'), false);
});

test('connected API tools whose results render in TraceGrid get GRIDLOCK rows; native, dashboard-only and disconnected ones do not', () => {
  const connection = (id: string, providerId: string, extra: Record<string, unknown> = {}) => ({ id, providerId, name: providerId, kind: 'api', transport: 'https-json', endpoint: providerDefinition(providerId)?.endpoint ?? `https://${providerId}.example.test`, enabled: true, revision: 1, credential: { kind: 'none' }, health: 'Connected', lastCheckedAt: '2026-09-28T00:00:00.000Z', error: null, ...extra });
  const declared = providerApiTools('miromiro-api').find(item => item.remoteName === 'brand')!;
  const reviewed = (id: string, connectionId: string, remoteName: string) => { const source = providerApiTools(connectionId.replace('provider_', '')).find(item => item.remoteName === remoteName) ?? declared; return { ...source, id, connectionId, connectionRevision: 1, schemaDigest: digest(source.inputSchema), source: 'registered-api' as const, available: true }; };
  const tool = (id: string, connectionId: string, remoteName: string, title: string, effect = 'unknown') => ({ id, connectionId, connectionRevision: 1, remoteName, title, inputSchema: { type: 'object', properties: { url: { type: 'string' } } }, schemaDigest: id, effect, approvedForHarmlessTest: false, available: true, source: 'registered-api' });
  const withApi = {
    ...state,
    agents: [...state.agents, { id: 'a8', name: 'Artifact extraction', role: 'Extraction', enabled: true, missionIds: [], configuration: {} }],
    connections: [...state.connections, connection('provider_miromiro-api', 'miromiro-api'), connection('provider_google-fact-check-api', 'google-fact-check-api'), connection('provider_customjs-api', 'customjs-api', { health: 'Unavailable' })],
    tools: [...state.tools, reviewed('brand', 'provider_miromiro-api', 'brand'), tool('claims', 'provider_google-fact-check-api', 'fact_check:search_claims', 'Search fact checks', 'read'), tool('pdf', 'provider_customjs-api', 'html2pdf', 'HTML to PDF'), tool('panel', 'provider_miromiro-api', 'panel', 'Open the result only in the provider dashboard')],
  } as unknown as RuntimeState;
  const rows = renderableApiTools(withApi);
  assert.deepEqual(rows.map(row => [row.toolId, row.abstractCategory, row.agentIds, row.renderable]), [['brand', 'MEDIA_EXTRACTION', ['a8'], true]], 'the native claim search keeps its own row and a disconnected API has none');
  const catalog = planningCatalog(withApi, 8, bound(rows));
  assert.deepEqual(catalog.tools.map(item => item.id), ['brand'], 'with routing, only tools GRIDLOCK bound reach the planner');
  assert.deepEqual(planningCatalog(withApi, 8, bound([])).tools, [], 'an API tool GRIDLOCK did not bind is not offered');
});
