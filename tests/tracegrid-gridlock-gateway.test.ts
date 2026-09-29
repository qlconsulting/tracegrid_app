import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import specData from '../lib/tracegrid/gridlock/doctrinal-capabilities.json';
import indexData from '../lib/tracegrid/gridlock/doctrine-index.json';
import taxonomyData from '../lib/tracegrid/gridlock/tool-taxonomy.json';
import { memoryToolMap } from '../lib/tracegrid/gridlock/binding';
import { abstractMcpCategories, featureScopeId } from '../lib/tracegrid/gridlock/categories';
import { editDistance, metaphone, soundex } from '../lib/tracegrid/gridlock/fuzzy';
import { resolveIntake } from '../lib/tracegrid/gridlock/gateway';
import { mapProfiles } from '../lib/tracegrid/gridlock/planner';
import { CATALOG_KEYS, markdownMatrix, runSimulation, SIMULATION_CASES, snapshotToolMap } from '../lib/tracegrid/gridlock/simulation';
import { abstractCategoryFor } from '../lib/tracegrid/gridlock/taxonomy';
import { MCP_REGISTRY } from '../lib/tracegrid/mcp-registry';
import type { RuntimeState } from '../lib/tracegrid/runtime/persistence-types';
import { registryMapRows, renderableMcpTools } from '../lib/tracegrid/tool-map';

type Spec = { capabilities: { id: string; anchor: string; mandated: boolean; scopes: string[]; categories: string[]; terms: { term: string }[]; aliases: { alias: string; term: string }[] }[] };
type Index = { publications: { id: string }[]; terms: Record<string, { citations: { publication: string; page: number }[] }> };
const spec = specData as unknown as Spec;
const hybrid = (specData as unknown as { hybrid: { weights: Record<string, number> } }).hybrid;
const index = indexData as unknown as Index;
const taxonomy = taxonomyData as unknown as { categories: { id: string }[]; toolKeys: Record<string, string[]>; servers: Record<string, string[]> };

const connection = (providerId: string, name: string) => ({
  id: `provider_${providerId}`, providerId, name, kind: 'mcp', transport: 'streamable-http', endpoint: `https://${providerId}.example/mcp`, enabled: true, revision: 1,
  credential: { kind: 'none' }, health: 'Connected', lastCheckedAt: '2026-09-28T00:00:00.000Z', error: null,
});
const tool = (id: string, providerId: string, remoteName: string, title: string) => ({
  id, connectionId: `provider_${providerId}`, connectionRevision: 1, remoteName, title, inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
  schemaDigest: id, effect: 'read', approvedForHarmlessTest: false, available: true, source: 'mcp-discovery',
});
const state = {
  agents: ['a1', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10'].map(id => ({ id, name: id, role: 'Role', enabled: true, missionIds: [], configuration: {} })),
  connections: [connection('rtrvr-mcp', 'rtrvr MCP'), connection('miromiro-mcp', 'MiroMiro MCP'), connection('newsmcp', 'NewsMCP'), connection('equibles-mcp', 'Equibles MCP')],
  tools: [tool('cloud', 'rtrvr-mcp', 'cloud_scrape', 'Cloud scrape'), tool('brand', 'miromiro-mcp', 'extract_brand', 'Extract brand'),
    tool('news', 'newsmcp', 'search_news', 'Search news'), tool('closing', 'equibles-mcp', 'GetLatestClosingPrices', 'Latest closing prices')],
  grants: [],
} as unknown as RuntimeState;

test("the migration map applies the owner's server mappings exactly and categorizes every registry server", () => {
  assert.deepEqual(taxonomy.categories.map(category => category.id), [...abstractMcpCategories]);
  for (const [category, servers] of Object.entries(taxonomy.servers)) {
    for (const server of servers) assert.deepEqual(abstractCategoryFor({ key: `registry:${server}` }), { category, rule: 'server' }, server);
  }
  for (const key of ['provider_rtrvr-mcp:cloud_scrape', 'provider_notte-mcp:start_session']) assert.deepEqual(abstractCategoryFor({ key }), { category: 'OPEN_WEB_INTEL', rule: 'tool key' });
  for (const remote of ['extract_code', 'extract_brand', 'extract_assets']) {
    assert.deepEqual(abstractCategoryFor({ key: `provider_miromiro-mcp:${remote}` }), { category: 'MEDIA_EXTRACTION', rule: 'tool key' });
  }
  const listed = new Set(Object.values(taxonomy.servers).flat());
  for (const server of MCP_REGISTRY.servers) {
    const { category, rule } = abstractCategoryFor({ key: `registry:${server.id}` });
    assert.ok((abstractMcpCategories as readonly string[]).includes(category), server.id);
    assert.equal(rule, listed.has(server.id) ? 'server' : 'registry cluster', server.id);
  }
  assert.equal(abstractCategoryFor({ key: 'registry:scrapecreators-mcp' }).category, 'OPEN_WEB_INTEL', 'social-signals servers are open web intelligence');
  assert.equal(abstractCategoryFor({ key: 'registry:mcp-spec-validator' }).category, 'INFORMATION_INTEGRITY');
  const future = abstractCategoryFor({ key: 'provider_harbor-ais-mcp:vessel_positions', provider: 'Harbor AIS', name: 'Live vessel positions', capability: 'Vessel telemetry and incident alerts' });
  assert.deepEqual(future, { category: 'CRIME_PUBLIC_SAFETY', rule: 'keywords' }, 'a server outside the registry is categorized from its own words');
  assert.deepEqual(abstractCategoryFor({ key: 'custom:thing' }), { category: 'OPEN_WEB_INTEL', rule: 'default' });
});

test("GRIDLOCK's gateway never names a server: it finds tools only through Abstract_MCP_Category", () => {
  const sources = ['lib/tracegrid/gridlock/gateway.ts', 'lib/tracegrid/gridlock/binding.ts', 'lib/tracegrid/gridlock/categories.ts', 'lib/tracegrid/gridlock/doctrinal-capabilities.json']
    .map(path => [path, readFileSync(path, 'utf8')] as const);
  for (const [path, source] of sources) {
    assert.equal(source.includes('provider_'), false, path);
    for (const server of MCP_REGISTRY.servers) assert.equal(new RegExp(`(?<![\\w-])${server.id.replace(/[.-]/g, '\\$&')}(?![\\w-])`).test(source), false, `${path} names ${server.id}`);
  }
});

test('every doctrinal term is cited from the reviewed publications, every alias stands for one, and the four mandated concepts are as specified', () => {
  const publications = new Set(index.publications.map(publication => publication.id));
  for (const id of ['JP-2-0', 'DOD-DICTIONARY', 'JP-3-13', 'JP-3-13.3', 'JP-3-13.4', 'DODI-3115.12', 'DOD-OSINT-STRATEGY']) assert.ok(publications.has(id), id);
  for (const capability of spec.capabilities) {
    const terms = new Set(capability.terms.map(item => item.term));
    for (const term of terms) assert.ok(index.terms[term]?.citations.length, `${capability.id}: "${term}" is not cited`);
    for (const alias of capability.aliases) assert.ok(terms.has(alias.term), `${capability.id}: alias "${alias.alias}" stands for "${alias.term}", which it does not list`);
    assert.ok(index.terms[capability.anchor]?.citations.some(citation => citation.publication === 'JP-2-0'), `${capability.id} anchor is grounded in JP 2-0`);
  }
  const mandated = Object.fromEntries(spec.capabilities.filter(capability => capability.mandated).map(capability => [capability.id, [capability.scopes, capability.categories]]));
  assert.deepEqual(mandated, {
    INDICATIONS_AND_WARNING: [['signals', 'discovery'], ['REALTIME_MONITORING', 'OPEN_WEB_INTEL']],
    PATTERN_OF_LIFE: [['map', 'temporal'], ['GEOPOLITICAL_RISK', 'CRIME_PUBLIC_SAFETY']],
    ORDER_OF_BATTLE_NETWORKS: [['attribution', 'visual'], ['CORPORATE_REGISTRY', 'FINANCIAL_MARKETS', 'PEOPLE_SOURCING']],
    INFORMATION_ENVIRONMENT: [['polarization', 'bias'], ['INFORMATION_INTEGRITY', 'POLICY_RESEARCH']],
  });
  assert.equal(featureScopeId('FIRST_ALERT_FEED'), 'signals');
  assert.equal(featureScopeId('signals'), 'signals');
});

test('heavy doctrinal text fills an empty UI, leads a conflicting one, and an exclusion in the text overrides the toggles', () => {
  const primary = (result: ReturnType<typeof resolveIntake>) => result.categories.filter(entry => entry.priority === 'primary').map(entry => entry.category);
  const front = resolveIntake({ raw_text_prompt: "Assess the financial vulnerabilities and corporate infrastructure of the adversary's front company", ui_feature_scopes: [], ui_collection_focus: [] });
  assert.deepEqual(primary(front).sort(), ['CORPORATE_REGISTRY', 'FINANCIAL_MARKETS']);
  assert.equal(front.heavyText, true);
  assert.match(front.notes.join(' '), /no UI selection/);
  const telemetry = resolveIntake({ raw_text_prompt: 'Focus on public-safety telemetry around the port.', ui_feature_scopes: ['FIRST_ALERT_FEED'], ui_collection_focus: ['News'] });
  assert.deepEqual(primary(telemetry), ['CRIME_PUBLIC_SAFETY']);
  assert.equal(telemetry.categories.find(entry => entry.category === 'REALTIME_MONITORING')?.priority, 'secondary');
  const excluded = resolveIntake({ raw_text_prompt: 'Map the shell company directors but skip the news coverage.', ui_feature_scopes: [], ui_collection_focus: ['News'] });
  assert.equal(excluded.categories.some(entry => entry.category === 'REALTIME_MONITORING'), false);
  assert.deepEqual(excluded.excluded.map(entry => entry.category), ['REALTIME_MONITORING']);
  const typo = resolveIntake({ raw_text_prompt: 'check credibilty of the propagnda claims', ui_feature_scopes: [], ui_collection_focus: [] });
  assert.deepEqual(primary(typo), ['INFORMATION_INTEGRITY'], 'one-letter typos of doctrinal words still match');
  const empty = resolveIntake({ raw_text_prompt: 'Please help with this.', ui_feature_scopes: [], ui_collection_focus: [] });
  assert.deepEqual(empty.categories, []);
  assert.match(empty.notes.join(' '), /ask the operator/);
});

test('the Mission Tool Map schema and sync carry a mandatory, filterable Abstract_MCP_Category', () => {
  const schema = JSON.parse(readFileSync('schema/table-tblAZ3kiy9z5nZammqU.json', 'utf8')) as { fields: { id: string; name: string; dbFieldName: string; type: string; notNull?: boolean; options: string[] }[] };
  const field = schema.fields.find(item => item.name === 'Abstract_MCP_Category');
  assert.deepEqual(field && { id: field.id, dbFieldName: field.dbFieldName, type: field.type, notNull: field.notNull, options: field.options },
    { id: 'fldAbstrMcpCategory', dbFieldName: 'Abstract_MCP_Category', type: 'singleSelect', notNull: true, options: [...abstractMcpCategories] });
  assert.equal(readFileSync('axiom-forge/schema/table-tblAZ3kiy9z5nZammqU.json', 'utf8'), readFileSync('schema/table-tblAZ3kiy9z5nZammqU.json', 'utf8'));
  const source = readFileSync('lib/tracegrid/tool-map.ts', 'utf8');
  assert.match(source, /\[fields\.abstractCategory\]: row\.abstractCategory/);
  assert.match(source, /WHERE "\$\{ABSTRACT_CATEGORY_FIELD\.dbFieldName\}" IN/);
  const connected = Object.fromEntries(renderableMcpTools(state).map(row => [row.key, row.abstractCategory]));
  assert.deepEqual(connected, {
    'provider_rtrvr-mcp:cloud_scrape': 'OPEN_WEB_INTEL', 'provider_miromiro-mcp:extract_brand': 'MEDIA_EXTRACTION',
    'provider_newsmcp:search_news': 'REALTIME_MONITORING', 'provider_equibles-mcp:GetLatestClosingPrices': 'FINANCIAL_MARKETS',
  });
  const planned = Object.fromEntries(registryMapRows(state).map(row => [row.key, row.abstractCategory]));
  assert.equal(planned['registry:fbi-nibrs-mcp'], 'CRIME_PUBLIC_SAFETY');
  assert.equal(planned['registry:simple-fact-checker-mcp'], 'INFORMATION_INTEGRITY');
  assert.equal(planned['registry:cred1-mcp'], 'INFORMATION_INTEGRITY');
  assert.equal(Object.values(planned).every(category => (abstractMcpCategories as readonly string[]).includes(category)), true);
});

test('the simulation routes at least 15 messy intakes to a grounded doctrinal concept, the right categories and rows in the map', async () => {
  assert.ok(SIMULATION_CASES.length >= 15);
  const styles = SIMULATION_CASES.map(item => item.style).join(' ');
  for (const style of ['empty UI', 'conflict', 'formal']) assert.match(styles, new RegExp(style));
  const map = snapshotToolMap();
  const outcomes = await runSimulation(memoryToolMap(map), map);
  for (const outcome of outcomes) assert.deepEqual(outcome.failures, [], `case ${outcome.case.id}`);
  const gaps = new Set(outcomes.flatMap(outcome => outcome.binding.categories.filter(entry => !entry.active.length).map(entry => entry.category)));
  assert.deepEqual([...gaps].sort(), ['CRIME_PUBLIC_SAFETY', 'INFORMATION_INTEGRITY'], 'only categories whose servers are all planned lack active tools');
  assert.equal(markdownMatrix(outcomes).split('\n').length, outcomes.length + 2);
  const technical = outcomes.find(outcome => outcome.case.id === 21);
  const reference = technical?.binding.categories.find(entry => entry.category === 'REFERENCE_HOLDINGS');
  assert.equal(reference?.active.some(row => row.key === 'native:technical_analysis_weg_lookup' && row.agentIds.includes('a10') && !row.agentIds.includes('a1')), true);
  assert.equal(map.some(row => CATALOG_KEYS.has(row.key) && row.renderable), false, 'nothing in the catalog is active until it is connected');
  assert.equal(map.some(row => row.key.startsWith('provider_fbi-cde-mcp:')), false, 'a catalog server adds rows only once it is connected');
  const planned = map.find(row => row.key === 'native:google_fact_check');
  assert.deepEqual(planned && [planned.toolId, planned.name, planned.provider, planned.category, planned.renderable, planned.agentIds], ['tool_native_gfactcheck_09282026_info_integrity', 'Google Fact Check API (Native)', 'native_platform', 'INFORMATION_INTEGRITY', false, ['a3', 'a8']], 'the native row is always in the map, planned until connected');
  assert.equal(existsSync('lib/tracegrid/gridlock/simulation-proxies.json'), false, 'no proxy mock rows remain');
  // Connecting the FBI Crime Data Explorer adds its six reviewed tools; connecting the native claim search activates its row.
  const connected = snapshotToolMap({ connectCatalog: true });
  const catalogRows = connected.filter(row => CATALOG_KEYS.has(row.key)).map(row => [row.key, row.category, row.renderable] as const);
  assert.deepEqual(catalogRows.filter(([key]) => key === 'native:google_fact_check' || key.startsWith('provider_fbi-cde-mcp:')), [
    ['native:google_fact_check', 'INFORMATION_INTEGRITY', true],
    ...['list_agencies', 'get_agency', 'national_estimate', 'state_summary', 'agency_summary', 'list_offense_slugs'].map(name => [`provider_fbi-cde-mcp:${name}`, 'CRIME_PUBLIC_SAFETY', true] as const),
  ]);
  assert.equal(catalogRows.length, CATALOG_KEYS.size);
  assert.equal(catalogRows.every(([, category, renderable]) => renderable && Boolean(category)), true);
  const once = await runSimulation(memoryToolMap(connected), connected);
  for (const outcome of once) assert.deepEqual(outcome.failures, [], `case ${outcome.case.id}`);
  assert.deepEqual(once.filter(outcome => outcome.binding.status !== 'PASS').map(outcome => [outcome.case.id, outcome.binding.status]), [], 'every case binds a connected tool in every category');
  for (const id of [6, 8]) {
    const integrity = once.find(outcome => outcome.case.id === id)!.binding.categories.find(entry => entry.category === 'INFORMATION_INTEGRITY')!;
    assert.deepEqual(integrity.active.map(row => row.key), ['native:google_fact_check'], `case ${id} binds the native claim search like an MCP row`);
  }
  assert.match(markdownMatrix(once), /fbi-cde-mcp \(catalog, once connected\)/);
  assert.match(markdownMatrix(once), /native:google_fact_check \(catalog, once connected\)/);
});

test('Layer 3 reads misspelled doctrine by sound and leaves real English words alone', () => {
  assert.equal(soundex('Robert'), 'R163');
  assert.equal(soundex('Tymczak'), 'T522');
  assert.equal(metaphone('propoganda'), metaphone('propaganda'));
  assert.notEqual(metaphone('warming'), metaphone('warning'));
  assert.equal(editDistance('ca', 'ac'), 1);
  const pol = resolveIntake({ raw_text_prompt: 'Persistent survelence on the cartel cell: daily routeen and bed-down locations.', ui_feature_scopes: [], ui_collection_focus: [] });
  assert.ok(pol.intents.some(intent => intent.capability === 'PATTERN_OF_LIFE'));
  assert.match(pol.notes.join(' '), /"survelence" as "surveillance" \(metaphone\).*"routeen" as "routine" \(metaphone\)/);
  const iw = resolveIntake({ raw_text_prompt: 'Need the indicashuns and warnng picture for the border, flag anomolies.', ui_feature_scopes: [], ui_collection_focus: [] });
  assert.ok(iw.intents.some(intent => intent.capability === 'INDICATIONS_AND_WARNING'));
  for (const text of ['Assess the effect of global warming on the region.', 'Track the influenza outbreak in the capital.', 'Note their strategy and the commander\'s interest in it.']) {
    const result = resolveIntake({ raw_text_prompt: text, ui_feature_scopes: [], ui_collection_focus: [] });
    assert.equal(result.notes.some(note => note.startsWith('Spelling')), false, text);
    assert.equal(result.intents.some(intent => ['INDICATIONS_AND_WARNING', 'INFORMATION_ENVIRONMENT', 'ORDER_OF_BATTLE_NETWORKS'].includes(intent.capability)), false, text);
  }
});

test('Layer 2 scores every category as 0.5·V + 0.3·L + 0.2·U against the Mission Tool Map\'s own words, deterministically', () => {
  assert.deepEqual(hybrid.weights, { vector: 0.5, lexicon: 0.3, ui: 0.2 });
  const profiles = mapProfiles(snapshotToolMap());
  const ask = { raw_text_prompt: 'Get the dividend history and latest closing prices for the ticker.', ui_feature_scopes: [], ui_collection_focus: [] };
  const semantic = resolveIntake(ask, { profiles });
  assert.deepEqual(semantic.categories.map(entry => [entry.category, entry.priority]), [['FINANCIAL_MARKETS', 'primary']]);
  assert.match(semantic.categories[0].reasons[0], /^semantic match 0\.\d+ to "Get Latest Closing Prices"/);
  assert.deepEqual(resolveIntake(ask).categories, [], 'the doctrine alone does not know these words');
  for (const score of semantic.scores ?? []) assert.ok(Math.abs(score.final - (0.5 * score.vector + 0.3 * score.lexicon + 0.2 * score.ui)) < 0.002, score.category);
  assert.deepEqual(resolveIntake(ask, { profiles }), semantic, 'the same intake always resolves the same way');
  const desk = resolveIntake({ raw_text_prompt: 'Run the standard package for the Horn of Africa desk.', ui_feature_scopes: ['FIRST_ALERT_FEED', 'SOURCE_DISCOVERY'], ui_collection_focus: ['News'] }, { profiles });
  assert.deepEqual(desk.categories.filter(entry => entry.priority === 'primary').map(entry => entry.category).sort(), ['OPEN_WEB_INTEL', 'REALTIME_MONITORING'], 'a toggle outweighs a weaker similarity');
  const negated = resolveIntake({ raw_text_prompt: "Map the front company's ownership chain and directors, but do not pull any market or financial data.", ui_feature_scopes: [], ui_collection_focus: [] }, { profiles });
  assert.equal(negated.categories.some(entry => entry.category === 'FINANCIAL_MARKETS'), false, 'negated words never feed the similarity');
});
