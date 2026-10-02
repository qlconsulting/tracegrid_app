import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { agentMayUse } from '../lib/tracegrid/tool-access';
import { memoryToolMap, type CategoryToolRow } from '../lib/tracegrid/gridlock/binding';
import { routeMission, routingGaps, selectedSources } from '../lib/tracegrid/gridlock/planner';
import { collectionRank, parseSourceReach, parseSourceScope, sourceScopeFor, SOURCE_LABELS, SOURCE_REACH_CHOICES, SOURCE_SCOPE_CHOICES, VAGUE_SOURCES, type SourceReach } from '../lib/tracegrid/gridlock/source-scope';
import { enforceToolCoverage, proposalOnly, SOURCE_COVERAGE_NAME, type CallableTool, type CoverageCatalog, type CoveragePlan, type CoverageTool } from '../lib/tracegrid/conductor/tool-coverage';
import { sourceIds, type SourceId } from '../lib/tracegrid/source-governance';
import type { RuntimeState } from '../lib/tracegrid/runtime/persistence-types';

const scope = (providerId: string, remoteName: string, name = remoteName) => sourceScopeFor({ key: `provider_${providerId}:${remoteName}`, providerId, remoteName, name });
const OPEN_WEB = scope('rtrvr-mcp', 'cloud_scrape').sources;
const PRIVATE_MESSAGING: SourceId[] = ['discord', 'whatsapp', 'signal', 'wechat', 'line'];

test('the Mission Tool Map stores the Source Scope inputs exactly as the intake screen labels them', () => {
  const screen = readFileSync('components/tracegrid/intake/SourceScope.tsx', 'utf8');
  const labels = (name: string) => JSON.parse(screen.match(new RegExp(`const ${name}=(\\[[^\\]]*\\])`))![1].replace(/'/g, '"')) as string[];
  assert.deepEqual([...labels('socialLabels'), ...labels('researchLabels')], [...SOURCE_SCOPE_CHOICES]);
  assert.deepEqual(Object.keys(SOURCE_LABELS), [...sourceIds]);
  assert.deepEqual([...SOURCE_REACH_CHOICES], ['Direct', 'Broad']);
  assert.deepEqual(parseSourceScope('["Intelligence reports","Web"]'), ['web', 'intelligence']);
  assert.deepEqual(parseSourceScope(['X', 'telegram', 'not an input']), ['x', 'telegram']);
  assert.deepEqual(parseSourceScope(null), []);
  assert.deepEqual([parseSourceReach('Broad'), parseSourceReach('Direct'), parseSourceReach('')], ['broad', 'direct', undefined]);
});

test('a platform tool lists its platform, directly, whichever provider serves it', () => {
  assert.deepEqual(scope('scrapecreators-mcp', 'v1_tiktok_search_keyword'), { sources: ['tiktok'], reach: 'direct' });
  assert.deepEqual(scope('scrapecreators-mcp', 'v1_facebook_adLibrary_search_ads'), { sources: ['facebook'], reach: 'direct' });
  assert.deepEqual(scope('scrapecreators-mcp', 'v1_twitter_profile'), { sources: ['x'], reach: 'direct' });
  assert.deepEqual(scope('scrapecreators-mcp', 'v1_snapchat_profile'), { sources: ['snapchat'], reach: 'direct' });
  assert.deepEqual(scope('scrapecreators-mcp', 'v1_pinterest_search'), { sources: ['pinterest'], reach: 'direct' });
  assert.deepEqual(scope('scrapecreators-mcp', 'v1_twitch_profile'), { sources: ['twitch'], reach: 'direct' });
  assert.deepEqual(scope('creator-insights-mcp', 'fetch_x_profile'), { sources: ['x'], reach: 'direct' });
  assert.deepEqual(scope('creator-insights-mcp', 'fetch_insta_profile'), { sources: ['instagram'], reach: 'direct' });
  assert.deepEqual(scope('creator-insights-mcp', 'fetch_threads_profile'), { sources: ['threads'], reach: 'direct' });
  assert.deepEqual(scope('creator-insights-mcp', 'fetch_bluesky_profile'), { sources: ['bluesky'], reach: 'direct' });
  assert.deepEqual(scope('creator-insights-mcp', 'search_linkedin_posts'), { sources: ['linkedin'], reach: 'direct' });
  assert.deepEqual(scope('creator-insights-mcp', 'fetch_reddit_subreddit_info'), { sources: ['reddit'], reach: 'direct' });
  assert.deepEqual(scope('creator-insights-mcp', 'fetch_youtube_channel'), { sources: ['youtube'], reach: 'direct' });
  assert.deepEqual(scope('brightdata-mcp', 'web_data_linkedin_person_profile'), { sources: ['linkedin'], reach: 'direct' });
  assert.deepEqual(scope('worldmonitor', 'list_x_feed'), { sources: ['x'], reach: 'direct' });
  // Platforms the intake does not list, ad transparency outside them, and account tools collect no input.
  for (const [providerId, remoteName] of [['scrapecreators-mcp', 'v1_rumble_search'], ['scrapecreators-mcp', 'v1_account_credit_balance'], ['creator-insights-mcp', 'search_google_advertisers'], ['scrapecreators-mcp', 'v1_find_social_profiles']]) {
    assert.deepEqual(scope(providerId, remoteName), { sources: [] }, `${providerId} ${remoteName}`);
  }
});

test('the general web scrapers reach every vague input broadly, and their housekeeping and making tools collect nothing', () => {
  for (const [providerId, remoteName] of [['rtrvr-mcp', 'cloud_scrape'], ['rtrvr-mcp', 'cloud_agent'], ['rtrvr-mcp', 'scrape'], ['rtrvr-api', 'agent'], ['notte-mcp', 'browser_scrape'], ['customjs-mcp', 'customjs_scrape_html'], ['customjs-mcp', 'customjs_screenshot'], ['customjs-api', 'scrape'], ['search1api-mcp', 'search'], ['search1api-mcp', 'crawl'], ['exa-mcp', 'web_search_exa'], ['brave-search-api', 'web-search']]) {
    const mapping = scope(providerId, remoteName);
    assert.equal(mapping.reach, 'broad', `${providerId} ${remoteName}`);
    for (const source of VAGUE_SOURCES) assert.ok(mapping.sources.includes(source), `${providerId} ${remoteName} reaches ${source}`);
    assert.equal(mapping.sources.some(source => [...PRIVATE_MESSAGING, 'telegram', 'x', 'facebook', 'tiktok'].includes(source)), false, `${providerId} ${remoteName} does not claim a walled platform`);
  }
  for (const [providerId, remoteName] of [['rtrvr-mcp', 'get_current_credits'], ['rtrvr-mcp', 'list'], ['rtrvr-mcp', 'act_on_tab'], ['rtrvr-mcp', 'schedule'], ['rtrvr-mcp', 'extract_from_tab'], ['notte-mcp', 'manage_browsers'], ['customjs-mcp', 'customjs_run_code'], ['customjs-mcp', 'customjs_html_to_pdf'], ['customjs-mcp', 'customjs_host_html_page']]) {
    assert.deepEqual(scope(providerId, remoteName), { sources: [] }, `${providerId} ${remoteName}`);
  }
  assert.deepEqual(scope('search1api-mcp', 'news'), { sources: ['us-media', 'foreign-media', 'us-local', 'foreign-local', 'media-journals'], reach: 'direct' });
});

test('news, scholarly, government and intelligence services list their inputs directly', () => {
  assert.deepEqual(scope('brave-search-api', 'news-search'), { sources: ['us-media', 'foreign-media', 'us-local', 'foreign-local', 'media-journals'], reach: 'direct' });
  assert.deepEqual(scope('newsmcp', 'news'), { sources: ['us-media', 'foreign-media'], reach: 'direct' });
  assert.deepEqual(scope('newsmcp', 'check_limits'), { sources: [] });
  assert.deepEqual(scope('newzai', 'get_news_headlines'), { sources: ['us-media', 'foreign-media', 'us-local', 'foreign-local'], reach: 'direct' });
  assert.deepEqual(scope('pubmed-mcp', 'pubmed_search_articles'), { sources: ['academic'], reach: 'direct' });
  assert.deepEqual(scope('pubmed-mcp', 'pubmed_spell_check'), { sources: [] });
  assert.deepEqual(scope('springer-meta-api', 'search'), { sources: ['academic'], reach: 'direct' });
  assert.deepEqual(scope('arxiv-api', 'query'), { sources: ['academic'], reach: 'direct' });
  assert.deepEqual(scope('fbi-crime-mcp', 'get_state_crime_estimates'), { sources: ['us-government'], reach: 'direct' });
  assert.deepEqual(scope('legismcp', 'get-bill'), { sources: ['us-government'], reach: 'direct' });
  assert.deepEqual(scope('off-nadir-delta-mcp', 'get_world_brief'), { sources: ['intelligence'], reach: 'direct' });
  assert.deepEqual(scope('off-nadir-delta-mcp', 'query_signals'), { sources: ['intelligence'], reach: 'direct' }, 'event signals are not the Signal messenger');
  assert.deepEqual(scope('off-nadir-delta-mcp', 'get_usage'), { sources: [] });
  assert.deepEqual(scope('off-nadir-delta-mcp', 'search_imagery'), { sources: [] });
  assert.deepEqual(sourceScopeFor({ key: 'native:google_fact_check', remoteName: 'fact_check:search_claims', name: 'Google Fact Check API (Native)' }), { sources: ['us-media', 'foreign-media'], reach: 'direct' });
  assert.deepEqual(sourceScopeFor({ key: 'registry:world-intel-mcp', name: 'World Intelligence Server' }), { sources: ['intelligence'], reach: 'direct' });
  assert.deepEqual(sourceScopeFor({ key: 'registry:cred1-mcp', name: 'CRED-1 Domain Credibility Database' }), { sources: [] });
  for (const [providerId, remoteName] of [['anytospeech-mcp', 'speech_synthesize'], ['narrateai-mcp', 'generate_tts'], ['pixeldrive-mcp', 'generate_image'], ['worldbank-data360-mcp', 'data360_get_data']]) {
    assert.deepEqual(scope(providerId, remoteName), { sources: [] }, `${providerId} ${remoteName}`);
  }
});

test('no catalog tool lists a private messaging channel, and GRIDLOCK never binds the private channels', () => {
  const exported = JSON.parse(readFileSync('data/routing/app-providers.json', 'utf8')).providers as { id: string; tools?: { name: string; title?: string }[] }[];
  for (const provider of exported) for (const tool of provider.tools ?? []) {
    assert.equal(scope(provider.id, tool.name, tool.title ?? tool.name).sources.some(source => PRIVATE_MESSAGING.includes(source)), false, `${provider.id} ${tool.name}`);
  }
  assert.deepEqual(scope('scrapecreators-mcp', 'v1_telegram_channel'), { sources: ['telegram'], reach: 'direct' }, 'the map records the capability');
  assert.deepEqual(selectedSources({ ui_source_scope: ['telegram', 'x', 'whatsapp', 'intelligence', 'signal'] }), ['x', 'intelligence']);
});

test('the agents designed for vague inputs hold the general web scrapers the owner named', () => {
  for (const provider of ['rtrvr-mcp', 'rtrvr-api', 'notte-mcp', 'customjs-mcp', 'customjs-api', 'search1api-mcp']) assert.equal(agentMayUse(provider, 'a7'), true, `a7 on ${provider}`);
  for (const provider of ['rtrvr-mcp', 'notte-mcp', 'customjs-mcp', 'search1api-mcp']) assert.equal(agentMayUse(provider, 'a3'), true, `a3 on ${provider}`);
  assert.equal(agentMayUse('rtrvr-mcp', 'a12'), false);
});

test('search tools lead readers of one page, and sub-resources such as comments come last', () => {
  assert.ok(collectionRank('v1_instagram_search') > collectionRank('v1_instagram_profile'));
  assert.ok(collectionRank('v1_instagram_profile') > collectionRank('v2_instagram_post_comments'));
});

const row = (key: string, category: CategoryToolRow['category'], agentIds: string[], sources: SourceId[] = [], reach?: SourceReach, renderable = true): CategoryToolRow =>
  ({ key, toolId: key, name: key.split(':')[1], provider: key.split(':')[0], category, renderable, agentIds, capability: key, sources, ...(reach ? { reach } : {}) });
const table = [
  row('equibles:closing_prices', 'FINANCIAL_MARKETS', ['a7']),
  row('scrapecreators:v1_twitter_profile', 'MEDIA_EXTRACTION', ['a3', 'a4'], ['x'], 'direct'),
  row('offnadir:get_world_brief', 'REALTIME_MONITORING', ['a7'], ['intelligence'], 'direct'),
  row('rtrvr:cloud_scrape', 'OPEN_WEB_INTEL', ['a3', 'a7'], [...OPEN_WEB], 'broad'),
  row('scrapecreators:v1_telegram_channel', 'MEDIA_EXTRACTION', ['a3', 'a4'], ['telegram'], 'direct'),
  row('registry:world-intel-mcp', 'GEOPOLITICAL_RISK', [], ['intelligence'], 'direct', false),
];
const equities = 'Track equity price moves and closing prices for the shell company network.';

test('GRIDLOCK binds every connected tool listed for a selected input, after the resolved categories and direct before broad', async () => {
  const plain = await routeMission({ raw_text_prompt: equities, ui_feature_scopes: [], ui_collection_focus: [] }, [], memoryToolMap(table), 'test');
  assert.equal(plain.gridlock.sources, undefined, 'an intake with no selected input routes exactly as before');
  assert.equal(plain.rows.some(item => item.toolId === 'scrapecreators:v1_twitter_profile'), false, 'MEDIA_EXTRACTION is not resolved from these words');
  const routing = await routeMission({ raw_text_prompt: equities, ui_feature_scopes: [], ui_collection_focus: [], ui_source_scope: ['x', 'intelligence', 'telegram', 'mastodon', 'line'] }, [], memoryToolMap(table), 'test');
  assert.deepEqual(routing.gridlock.categories, plain.gridlock.categories, 'the Source Scope does not move GRIDLOCK\'s categories');
  const x = routing.rows.find(item => item.toolId === 'scrapecreators:v1_twitter_profile')!;
  assert.deepEqual([x.sources, x.reach], [['x'], 'direct']);
  assert.ok(routing.rows.filter(item => plain.rows.some(before => before.toolId === item.toolId)).every(item => item.rank < x.rank), 'category-bound tools lead');
  assert.equal(routing.rows.some(item => item.toolId === 'scrapecreators:v1_telegram_channel'), false, 'Telegram is a private channel TraceGrid does not collect');
  assert.deepEqual(routing.gridlock.sources, [
    { source: 'x', label: 'X', direct: 1, broad: 0, planned: [] },
    { source: 'mastodon', label: 'Mastodon', direct: 0, broad: 1, planned: [] },
    { source: 'line', label: 'LINE', direct: 0, broad: 0, planned: [] },
    { source: 'intelligence', label: 'Intelligence reports', direct: 1, broad: 1, planned: ['registry'] },
  ]);
  assert.match(routingGaps(routing.gridlock).join(' '), /GRIDLOCK found no connected tool in the Mission Tool Map that collects LINE\./);
});

const tool = (id: string, agentIds: string[], sources: SourceId[], reach: SourceReach, extra: Partial<CoverageTool> = {}): CoverageTool =>
  ({ id, name: id.split(':')[1], provider: id.split(':')[0], providerId: id.split(':')[0], agentIds, sources, reach, category: 'OPEN_WEB_INTEL', effect: 'unknown', ...extra });
const tools = [
  tool('scrapecreators-mcp:v1_tiktok_search_keyword', ['a3', 'a4'], ['tiktok'], 'direct'),
  tool('scrapecreators-mcp:v1_instagram_user_posts', ['a3', 'a4'], ['instagram'], 'direct'),
  tool('scrapecreators-mcp:v1_instagram_search', ['a3', 'a4'], ['instagram'], 'direct'),
  tool('creator-insights-mcp:fetch_x_tweets', ['a4', 'a7'], ['x'], 'direct'),
  tool('creator-insights-mcp:fetch_x_profile', ['a4', 'a7'], ['x'], 'direct'),
  tool('off-nadir-delta-mcp:get_world_brief', ['a7'], ['intelligence'], 'direct'),
  tool('rtrvr-mcp:cloud_scrape', ['a3', 'a7'], [...OPEN_WEB], 'broad', { purpose: 'Primary web collector.' }),
  tool('notte-mcp:browser_scrape', ['a3', 'a7', 'a8'], [...OPEN_WEB], 'broad', { purpose: 'Backup web collector after rtrvr fails.' }),
  tool('search1api-mcp:search', ['a3', 'a7'], [...OPEN_WEB], 'broad'),
];
const callable = new Map<string, CallableTool>(tools.map(item => [item.id, { server: item.providerId!, remoteName: item.name! }]));
const selected: SourceId[] = ['tiktok', 'instagram', 'x', 'mastodon', 'line', 'think-tanks', 'intelligence'];
const catalog: CoverageCatalog = { tools, gridlock: {
  categories: [{ category: 'OPEN_WEB_INTEL', priority: 'primary', reasons: [], active: tools.length, planned: [] }],
  sources: selected.map(source => ({ source, label: SOURCE_LABELS[source], direct: 0, broad: 0, planned: [] })),
} };
const proposal: CoveragePlan = { tasks: [{ agentId: 'a4', toolId: 'scrapecreators-mcp:v1_tiktok_search_keyword', task: 'Search public videos about the ferry strike response.', sources: ['tiktok', 'instagram', 'x'] }], gaps: [], blockers: [] };
const request = 'Assess the ferry strike response.';

test('every selected input gets a task on a tool that collects it, and a vague input also gets a broad web collector', () => {
  const { plan } = enforceToolCoverage(proposal, catalog, callable, request);
  const bySource = plan.tasks.filter(task => task.task.startsWith(SOURCE_COVERAGE_NAME)).map(task => [task.agentId, task.toolId, task.sources]);
  assert.deepEqual(bySource, [
    ['a4', 'scrapecreators-mcp:v1_instagram_search', ['instagram']],
    ['a4', 'creator-insights-mcp:fetch_x_profile', ['x']],
    ['a7', 'rtrvr-mcp:cloud_scrape', ['think-tanks', 'intelligence']],
    ['a7', 'off-nadir-delta-mcp:get_world_brief', ['intelligence']],
  ], 'TikTok is already collected; containment refuses the post and tweet readers; rtrvr is the primary reader');
  // A source task carries its agent's own proposal assignment, or the mission request for an agent the proposal did not task.
  const assignments = plan.tasks.filter(task => task.task.startsWith(SOURCE_COVERAGE_NAME)).map(task => [task.agentId, task.coverage, task.task.includes(task.agentId === 'a4' ? proposal.tasks[0].task : request)]);
  assert.deepEqual(assignments, [['a4', true, true], ['a4', true, true], ['a7', true, true], ['a7', true, true]]);
  assert.ok(plan.gaps.includes(`${SOURCE_COVERAGE_NAME} · No connected tool in the Mission Tool Map collects Mastodon for a4; LINE for a4.`));
  // Tool coverage then fills record research with its other routed tools, scoped to the inputs each one collects.
  const notte = plan.tasks.find(task => task.agentId === 'a7' && task.toolId === 'notte-mcp:browser_scrape')!;
  assert.deepEqual([notte.coverage, notte.sources], [true, ['think-tanks', 'intelligence']]);
  assert.equal(plan.tasks[0], proposal.tasks[0], 'the proposal task leads unchanged');
  assert.deepEqual(enforceToolCoverage(plan, catalog, callable, request).plan, plan, 'running it again changes nothing');
  assert.deepEqual(proposalOnly(plan), proposal, 'the planner revises only its own proposal');
});

test('without selected inputs the coverage pass adds no source task', () => {
  const { plan } = enforceToolCoverage(proposal, { tools, gridlock: { categories: catalog.gridlock!.categories } }, callable, request);
  assert.equal(plan.tasks.some(task => task.task.startsWith(SOURCE_COVERAGE_NAME)), false);
  assert.equal(plan.gaps.some(gap => gap.startsWith(SOURCE_COVERAGE_NAME)), false);
});

// A Teable stand-in for the Mission Tool Map, as in the migration test, extended with the Source Scope fields.
type Row = Record<string, unknown> & { __id: string; Tool_Key: string };
const COLUMNS: Record<string, string> = {
  fldJlTWM9WkPGMDTZ3g: 'Tool_Key', fldKcYYWRe79ZNvFTEn: 'Tool_Name', fldDkuiweWB3TnQJIYd: 'Provider', fldkHrfz9eVbXDtmM3B: 'Remote_Name', fldQbaTMriJQezrVtWL: 'Effect', fldRYZqWLh1ac4cRclz: 'Agent_IDs',
  fldrE3CFQT7EPzRE7M8: 'Capability', fldoMLtVu5Jh5yrJ20d: 'Parameters', fldTe2PieAIVs4DYZbA: 'Tool_ID', fld7V8yZejCgAjeyiJd: 'Connection_ID', fldRTrEPycuHkKpV13Q: 'Renderable', fldAbstrMcpCategory: 'Abstract_MCP_Category',
  fldSourceScopeInput: 'Source_Scope', fldSourceScopeReach: 'Source_Reach',
};
const teable: { fields: Record<string, unknown>[]; rows: Row[]; calls: string[] } = { fields: [], rows: [], calls: [] };
let nextRecord = 1;
const fake = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const method = init?.method ?? 'GET';
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  teable.calls.push(`${method} ${url.pathname}${method === 'DELETE' ? url.search : ''}`);
  if (url.pathname.endsWith('/field') && method === 'GET') return Response.json(teable.fields);
  if (url.pathname.endsWith('/field') && method === 'POST') { teable.fields.push({ ...body, notNull: false }); return Response.json(body); }
  if (/\/field\/fld\w+\/convert$/.test(url.pathname) && method === 'PUT') { Object.assign(teable.fields.find(field => url.pathname.endsWith(`${String(field.id)}/convert`))!, body); return Response.json(body); }
  if (/\/field\/fld\w+$/.test(url.pathname) && method === 'PATCH') return new Response('', { status: 200 });
  if (url.pathname.endsWith('/sql-query')) {
    const wanted = String(body.sql).match(/ IN \(([^)]*)\)/)?.[1].split(',').map(name => name.trim().replace(/^'|'$/g, ''));
    return Response.json({ rows: teable.rows.filter(item => !wanted || wanted.includes(String(item.Abstract_MCP_Category))).map(item => ({ ...item })) });
  }
  const columns = (fields: Record<string, unknown>) => Object.fromEntries(Object.entries(fields).map(([id, value]) => [COLUMNS[id], value]));
  if (url.pathname.endsWith('/record') && method === 'POST') { for (const record of body.records) teable.rows.push({ __id: `new${nextRecord++}`, ...columns(record.fields) } as Row); return Response.json({ records: body.records }); }
  if (url.pathname.endsWith('/record') && method === 'PATCH') { for (const record of body.records) Object.assign(teable.rows.find(item => item.__id === record.id)!, columns(record.fields)); return Response.json({ records: body.records }); }
  if (url.pathname.endsWith('/record') && method === 'DELETE') {
    if (url.searchParams.has('recordIds')) return Response.json({ message: 'Validation error: expected array, received string' }, { status: 400 });
    const ids = new Set(url.searchParams.getAll('recordIds[]'));
    teable.rows = teable.rows.filter(item => !ids.has(item.__id));
    return Response.json({ records: [] });
  }
  return Response.json({ message: `unexpected ${method} ${url.pathname}` }, { status: 500 });
}) as typeof fetch;

test('the sync adds the Source Scope fields, writes each row\'s inputs, keeps inputs set in the table, and removes repeated keys', async () => {
  const original = globalThis.fetch;
  process.env.TEABLE_API_URL = 'https://teable.test';
  process.env.TEABLE_APP_TOKEN = 'test-token';
  globalThis.fetch = fake;
  try {
    const { abstractMcpCategories } = await import('../lib/tracegrid/gridlock/categories');
    teable.fields.push({ id: 'fldJlTWM9WkPGMDTZ3g', name: 'Tool Key', dbFieldName: 'Tool_Key', type: 'singleLineText' },
      { id: 'fldAbstrMcpCategory', name: 'Abstract_MCP_Category', dbFieldName: 'Abstract_MCP_Category', type: 'singleSelect', options: { choices: abstractMcpCategories.map(name => ({ name })), preventAutoNewOptions: true } });
    const saved = { Tool_Name: 'Cloud scrape', Provider: 'rtrvr MCP', Remote_Name: 'cloud_scrape', Capability: 'Primary web collector.', Abstract_MCP_Category: 'OPEN_WEB_INTEL' };
    teable.rows.push(
      { __id: 'rec1', Tool_Key: 'provider_rtrvr-mcp:cloud_scrape', ...saved },
      { __id: 'rec2', Tool_Key: 'provider_rtrvr-mcp:cloud_scrape', ...saved },
      { __id: 'rec3', Tool_Key: 'provider_rtrvr-mcp:scrape', ...saved, Tool_Name: 'Scrape', Remote_Name: 'scrape', Source_Scope: ['Web'], Source_Reach: 'Broad' },
    );
    const { missionToolMap, syncMissionToolMap, teableToolMapReader, migrateMissionToolMapCategories, toolMapCategoryReadiness } = await import('../lib/tracegrid/tool-map');
    const checked = { enabled: true, revision: 1, health: 'Connected', lastCheckedAt: '2026-09-29T00:00:00.000Z', error: null };
    const rtrvr = (remoteName: string, title: string) => ({ id: `provider_rtrvr-mcp:${remoteName}`, connectionId: 'provider_rtrvr-mcp', connectionRevision: 1, remoteName, title, inputSchema: { type: 'object', properties: { urls: { type: 'array' } } }, schemaDigest: remoteName, effect: 'unknown', approvedForHarmlessTest: false, available: true, source: 'mcp-discovery' });
    const state = {
      agents: ['a1', 'a2', 'a3', 'a7', 'a12'].map(id => ({ id, name: id, role: 'Role', enabled: true, missionIds: [], configuration: {} })),
      connections: [{ id: 'provider_rtrvr-mcp', providerId: 'rtrvr-mcp', name: 'rtrvr MCP', kind: 'mcp', transport: 'streamable-http', endpoint: 'https://mcp.rtrvr.ai/', credential: { kind: 'worker', alias: 'provider_rtrvr-mcp', audience: 'https://mcp.rtrvr.ai/', provider: 'rtrvr-mcp' }, ...checked }],
      tools: [rtrvr('cloud_scrape', 'Cloud scrape'), rtrvr('scrape', 'Scrape')],
      grants: [],
    } as unknown as RuntimeState;
    await syncMissionToolMap(state, { requireCategory: false });
    const scopeField = teable.fields.find(field => field.id === 'fldSourceScopeInput') as { type: string; options: { choices: { name: string }[]; preventAutoNewOptions: boolean } };
    const reachField = teable.fields.find(field => field.id === 'fldSourceScopeReach') as { type: string; options: { choices: { name: string }[] } };
    assert.deepEqual([scopeField.type, scopeField.options.choices.map(choice => choice.name), scopeField.options.preventAutoNewOptions], ['multipleSelect', [...SOURCE_SCOPE_CHOICES], true]);
    assert.deepEqual([reachField.type, reachField.options.choices.map(choice => choice.name)], ['singleSelect', ['Direct', 'Broad']]);
    assert.equal(teable.rows.filter(item => item.Tool_Key === 'provider_rtrvr-mcp:cloud_scrape').length, 1, 'the later copy of a key is deleted');
    assert.equal(teable.rows.some(item => item.__id === 'rec2'), false);
    assert.ok(teable.calls.some(call => call.startsWith('DELETE') && decodeURIComponent(call).includes('recordIds[]=rec2')), 'Teable reads recordIds as an array');
    const cloud = teable.rows.find(item => item.__id === 'rec1')!;
    assert.deepEqual([cloud.Source_Scope, cloud.Source_Reach, cloud.Agent_IDs], [OPEN_WEB.map(source => SOURCE_LABELS[source]), 'Broad', 'a3,a7,a1,a2']);
    assert.deepEqual(teable.rows.find(item => item.__id === 'rec3')!.Source_Scope, ['Web'], 'inputs an administrator set in the table are kept');
    assert.equal(teable.rows.find(item => item.Tool_Key === 'native:google_fact_check')?.Source_Reach, 'Direct');
    assert.equal(teable.calls.some(call => call === 'PUT /api/table/tblAZ3kiy9z5nZammqU/field/fldAbstrMcpCategory/convert'), false, 'the category stays optional while an older deployment writes rows');
    const read = await teableToolMapReader.rowsForCategories(['OPEN_WEB_INTEL']);
    const readCloud = read.find(item => item.key === 'provider_rtrvr-mcp:cloud_scrape')!;
    assert.deepEqual([readCloud.sources, readCloud.reach], [OPEN_WEB, 'broad']);
    assert.deepEqual(read.find(item => item.key === 'provider_rtrvr-mcp:scrape')?.sources, ['web']);
    // Teable limits API calls per second, and the sync runs on most mission steps.
    const writes = () => teable.calls.filter(call => /^(POST|PATCH|DELETE) \/api\/table\/tblAZ3kiy9z5nZammqU\/record/.test(call)).length;
    const reads = () => teable.calls.filter(call => call.endsWith('/sql-query')).length;
    const written = writes();
    await syncMissionToolMap(state, { requireCategory: false });
    assert.equal(writes(), written, 'an unchanged map needs no write call');
    const readBefore = reads();
    const writesBeforeRoute = writes();
    const routing = await missionToolMap(state, { raw_text_prompt: 'Read the think tank reports on the export control rule.', ui_feature_scopes: [], ui_collection_focus: [], ui_source_scope: ['think-tanks'] });
    assert.equal(routing?.gridlock.source, 'Mission Tool Map');
    assert.equal(writes(), writesBeforeRoute, 'a mission reads the saved map and does not write it');
    assert.equal(reads() - readBefore, 1, 'GRIDLOCK routes from the synced rows: one page read, not a query per category group');
    assert.ok(routing!.rows.some(row => row.toolId === 'provider_rtrvr-mcp:cloud_scrape' && row.reach === 'broad'));
    await syncMissionToolMap(state);
    assert.equal((teable.fields.find(field => field.id === 'fldAbstrMcpCategory') as { notNull?: boolean }).notNull, true, 'a production sync makes the category mandatory once every row has one');
    teable.rows.push({ ...cloud, __id: 'rec9' });
    const migrated = await migrateMissionToolMapCategories({ deferRequired: true });
    assert.deepEqual([migrated.duplicates, migrated.sources.filled, migrated.required], [1, 0, true]);
    const ready = await toolMapCategoryReadiness();
    assert.deepEqual([ready.sources.present, ready.sources.choicesAligned, ready.duplicates, ready.missing], [true, true, 0, 0]);
    assert.ok((ready.sources.inputs.intelligence ?? 0) >= 2);
  } finally {
    globalThis.fetch = original;
  }
});
