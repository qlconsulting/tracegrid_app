import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abstractMcpCategories } from '../lib/tracegrid/gridlock/categories';

// A Teable stand-in for the Mission Tool Map: its field list, SQL reads, record inserts and updates, and field changes.
type Row = { __id: string; Tool_Key: string; Provider: string; Tool_Name: string; Capability: string; Abstract_MCP_Category: string | null } & Partial<Record<'Remote_Name' | 'Effect' | 'Agent_IDs' | 'Parameters' | 'Tool_ID' | 'Connection_ID', string> & { Renderable: boolean; Source_Scope: string[]; Source_Reach: string | null }>;
const COLUMNS: Record<string, string> = {
  fldJlTWM9WkPGMDTZ3g: 'Tool_Key', fldKcYYWRe79ZNvFTEn: 'Tool_Name', fldDkuiweWB3TnQJIYd: 'Provider', fldkHrfz9eVbXDtmM3B: 'Remote_Name', fldQbaTMriJQezrVtWL: 'Effect', fldRYZqWLh1ac4cRclz: 'Agent_IDs',
  fldrE3CFQT7EPzRE7M8: 'Capability', fldoMLtVu5Jh5yrJ20d: 'Parameters', fldTe2PieAIVs4DYZbA: 'Tool_ID', fld7V8yZejCgAjeyiJd: 'Connection_ID', fldRTrEPycuHkKpV13Q: 'Renderable', fldAbstrMcpCategory: 'Abstract_MCP_Category',
  fldSourceScopeInput: 'Source_Scope', fldSourceScopeReach: 'Source_Reach',
};
const table: { fields: Record<string, unknown>[]; rows: Row[]; calls: string[] } = {
  fields: [{ id: 'fldJlTWM9WkPGMDTZ3g', name: 'Tool Key', dbFieldName: 'Tool_Key', type: 'singleLineText' }],
  rows: [
    { __id: 'rec1', Tool_Key: 'provider_rtrvr-mcp:cloud_scrape', Provider: 'rtrvr MCP', Tool_Name: 'cloud_scrape', Capability: 'Primary web collector.', Abstract_MCP_Category: null },
    { __id: 'rec2', Tool_Key: 'provider_miromiro-mcp:extract_brand', Provider: 'MiroMiro MCP', Tool_Name: 'Extract brand', Capability: 'Brand assets.', Abstract_MCP_Category: null },
    { __id: 'rec3', Tool_Key: 'provider_fbi-cde-mcp:agency_summary', Provider: 'FBI Crime Data Explorer MCP', Tool_Name: 'agency_summary', Capability: 'Offense counts.', Abstract_MCP_Category: 'OPEN_WEB_INTEL' },
  ],
  calls: [],
};
let nextRecord = table.rows.length + 1;
const columns = (fields: Record<string, unknown>) => Object.fromEntries(Object.entries(fields).map(([id, value]) => [COLUMNS[id], value]));
process.env.TEABLE_API_URL = 'https://teable.test';
process.env.TEABLE_APP_TOKEN = 'test-token';
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const method = init?.method ?? 'GET';
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  table.calls.push(`${method} ${url.pathname}`);
  if (url.pathname.endsWith('/field') && method === 'GET') return Response.json(table.fields);
  if (url.pathname.endsWith('/field') && method === 'POST') { table.fields.push({ ...body, notNull: false }); return Response.json(body); }
  if (url.pathname.endsWith('/field/fldAbstrMcpCategory/convert') && method === 'PUT') {
    if (body.notNull && table.rows.some(row => !row.Abstract_MCP_Category)) return Response.json({ message: 'rows are empty' }, { status: 400 });
    Object.assign(table.fields.find(field => field.id === 'fldAbstrMcpCategory')!, body);
    return Response.json(body);
  }
  if (/\/field\/fld\w+$/.test(url.pathname) && method === 'PATCH') return new Response('', { status: 200 });
  if (url.pathname.endsWith('/sql-query')) {
    const sql = String(body.sql);
    if (sql.includes('AS category')) return Response.json({ rows: table.rows.map(row => ({ Tool_Key: row.Tool_Key, Tool_ID: row.Tool_ID, Agent_IDs: row.Agent_IDs, Renderable: row.Renderable, category: row.Abstract_MCP_Category })) });
    const wanted = sql.match(/ IN \(([^)]*)\)/)?.[1].split(',').map(name => name.trim().replace(/^'|'$/g, ''));
    return Response.json({ rows: table.rows.filter(row => !wanted || wanted.includes(String(row.Abstract_MCP_Category))).map(row => ({ ...row })) });
  }
  if (url.pathname.endsWith('/record') && method === 'POST') {
    for (const record of body.records) table.rows.push({ __id: `rec${nextRecord++}`, ...columns(record.fields) } as Row);
    return Response.json({ records: body.records });
  }
  if (url.pathname.endsWith('/record') && method === 'PATCH') {
    for (const record of body.records) Object.assign(table.rows.find(row => row.__id === record.id)!, columns(record.fields));
    return Response.json({ records: body.records });
  }
  if (url.pathname.endsWith('/record') && method === 'DELETE') {
    const ids = new Set((url.searchParams.get('recordIds') ?? '').split(','));
    table.rows = table.rows.filter(row => !ids.has(row.__id));
    return Response.json({});
  }
  return Response.json({ message: `unexpected ${method} ${url.pathname}` }, { status: 500 });
}) as typeof fetch;

test('the migration creates, fills and then requires Abstract_MCP_Category, keeping categories set in the table', async () => {
  const { migrateMissionToolMapCategories, toolMapCategoryReadiness } = await import('../lib/tracegrid/tool-map');
  const before = await toolMapCategoryReadiness();
  assert.equal(before.ready, false);
  assert.match(before.problems.join(' '), /does not exist yet/);
  assert.match(before.problems.join(' '), /The native row native:google_fact_check is missing/);
  assert.deepEqual(before.native, [{ key: 'native:google_fact_check', present: false }]);

  const deferred = await migrateMissionToolMapCategories({ deferRequired: true });
  assert.deepEqual(deferred.seeded, ['native:google_fact_check']);
  assert.deepEqual([deferred.field.created, deferred.rows, deferred.filled, deferred.kept, deferred.required], [true, 4, 2, 2, false]);
  const native = table.rows.find(row => row.Tool_Key === 'native:google_fact_check')!;
  assert.deepEqual({ ...native, Capability: native.Capability.split(' Planned: ')[0] }, {
    __id: 'rec4', Tool_Key: 'native:google_fact_check', Tool_Name: 'Google Fact Check API (Native)', Provider: 'native_platform', Remote_Name: 'fact_check:search_claims', Effect: 'read', Agent_IDs: 'a3,a8',
    Capability: 'Programmatically queries global cross-referenced verification items and truth verdicts using the Google Fact Check Explorer ecosystem.',
    Parameters: 'query, reviewPublisher, maxAgeDays, languageCode', Tool_ID: 'tool_native_gfactcheck_09282026_info_integrity', Connection_ID: '', Renderable: false, Abstract_MCP_Category: 'INFORMATION_INTEGRITY',
    Source_Scope: ['US national media', 'Foreign national media'], Source_Reach: 'Direct',
  }, 'the seed declares the native row; it stays planned until the app sees its connection check pass');
  const created = table.fields.find(field => field.id === 'fldAbstrMcpCategory') as { type: string; options: { choices: { name: string }[]; preventAutoNewOptions: boolean }; notNull: boolean };
  assert.equal(created.type, 'singleSelect');
  assert.deepEqual(created.options.choices.map(choice => choice.name), [...abstractMcpCategories]);
  assert.equal(created.options.preventAutoNewOptions, true);
  assert.equal(created.notNull, false, 'deferred: the deployed app may still create rows without the field');
  assert.deepEqual(table.rows.map(row => row.Abstract_MCP_Category), ['OPEN_WEB_INTEL', 'MEDIA_EXTRACTION', 'OPEN_WEB_INTEL', 'INFORMATION_INTEGRITY', 'REFERENCE_HOLDINGS', 'REFERENCE_HOLDINGS'], 'an administrator\'s category is kept and the native reference rows are seeded');
  assert.equal(table.calls.some(call => call === 'PUT /api/table/tblAZ3kiy9z5nZammqU/field/fldAbstrMcpCategory/convert'), false);

  const ready = await toolMapCategoryReadiness();
  assert.deepEqual([ready.ready, ready.missing, ready.field.required], [true, 0, false]);
  assert.deepEqual(ready.native, [{ key: 'native:google_fact_check', present: true, category: 'INFORMATION_INTEGRITY', renderable: false, toolId: 'tool_native_gfactcheck_09282026_info_integrity', agentIds: 'a3,a8' }]);

  const enforced = await migrateMissionToolMapCategories();
  assert.deepEqual([enforced.seeded, enforced.field.created, enforced.filled, enforced.kept, enforced.required], [[], false, 0, 6, true]);
  assert.equal(table.rows.some(row => row.Tool_Key === 'native:technical_analysis_weg_lookup' && row.Abstract_MCP_Category === 'REFERENCE_HOLDINGS'), true);
  assert.equal(table.rows.some(row => row.Tool_Key === 'native:doctrinal_references_lookup' && row.Abstract_MCP_Category === 'REFERENCE_HOLDINGS'), true);
  assert.equal(created.notNull, true, 'the default run makes the field NOT NULL');
  assert.equal((await toolMapCategoryReadiness()).field.required, true);

  const recategorized = await migrateMissionToolMapCategories({ recategorize: true });
  assert.equal(recategorized.filled, 1, '--recategorize replaces the category set by hand with the taxonomy\'s');
  assert.equal(table.rows[2].Abstract_MCP_Category, 'CRIME_PUBLIC_SAFETY');
  assert.equal(native.Abstract_MCP_Category, 'INFORMATION_INTEGRITY', 'the native row keeps the category its tool key declares');
});

test('the sync keeps the native row current, and GRIDLOCK reads it from the table exactly like an MCP row', async () => {
  const { syncMissionToolMap, teableToolMapReader } = await import('../lib/tracegrid/tool-map');
  const { bindTools } = await import('../lib/tracegrid/gridlock/binding');
  const { providerApiTools } = await import('../lib/tracegrid/provider-catalog');
  const declared = providerApiTools('google-fact-check-api')[0];
  const checked = { enabled: true, revision: 1, health: 'Connected', lastCheckedAt: '2026-09-28T00:00:00.000Z', error: null };
  const state = {
    agents: ['a1', 'a2', 'a3', 'a6', 'a8', 'a12'].map(id => ({ id, name: id, role: 'Role', enabled: true, missionIds: [], configuration: {} })),
    connections: [
      { id: 'provider_google-fact-check-api', providerId: 'google-fact-check-api', name: 'Google Fact Check API (Native)', kind: 'api', transport: 'https-json', endpoint: 'https://factchecktools.googleapis.com', credential: { kind: 'worker', alias: 'provider_google-fact-check-api', audience: 'https://factchecktools.googleapis.com', provider: 'google-fact-check-api' }, ...checked },
      { id: 'custom_news-fact-checker', providerId: 'news-fact-checker-mcp', name: 'News Fact Checker', kind: 'mcp', transport: 'streamable-http', endpoint: 'https://news-fact-checker.example/mcp', credential: { kind: 'none' }, ...checked },
    ],
    tools: [
      { ...declared, id: declared.id, connectionId: 'provider_google-fact-check-api', connectionRevision: 1, source: 'registered-api', available: true, schemaDigest: 'native' },
      { id: 'verify-claim', connectionId: 'custom_news-fact-checker', connectionRevision: 1, remoteName: 'verify_claim', title: 'Verify a news claim', inputSchema: { type: 'object', properties: { claim: { type: 'string' } } }, schemaDigest: 'mcp', effect: 'read', approvedForHarmlessTest: false, available: true, source: 'mcp-discovery' },
    ],
    grants: [],
  } as unknown as import('../lib/tracegrid/runtime/persistence-types').RuntimeState;
  await syncMissionToolMap(state);
  assert.equal(table.rows.filter(row => row.Tool_Key === 'native:google_fact_check').length, 1, 'the sync updates the seeded row in place');
  const read = await teableToolMapReader.rowsForCategories(['INFORMATION_INTEGRITY']);
  const native = read.find(row => row.key === 'native:google_fact_check')!, mcp = read.find(row => row.key === 'custom_news-fact-checker:verify_claim')!;
  assert.deepEqual(Object.keys(native).sort(), Object.keys(mcp).sort(), 'one row shape for both');
  assert.deepEqual([native.renderable, native.toolId, native.name, native.provider, native.agentIds, native.capability], [true, 'tool_native_gfactcheck_09282026_info_integrity', 'Google Fact Check API (Native)', 'native_platform', ['a3', 'a8'],
    'Programmatically queries global cross-referenced verification items and truth verdicts using the Google Fact Check Explorer ecosystem.']);
  assert.deepEqual([mcp.renderable, mcp.agentIds], [true, ['a6', 'a12', 'a1', 'a2']]);
  const intake = { categories: [{ category: 'INFORMATION_INTEGRITY', priority: 'primary', reasons: [] }] } as unknown as Parameters<typeof bindTools>[0];
  const binding = await bindTools(intake, teableToolMapReader);
  assert.deepEqual([binding.status, binding.categories[0].active.map(row => row.key)], ['PASS', ['custom_news-fact-checker:verify_claim', 'native:google_fact_check']]);
  await syncMissionToolMap({ ...state, connections: state.connections.slice(1), tools: state.tools.slice(1) });
  const planned = (await teableToolMapReader.rowsForCategories(['INFORMATION_INTEGRITY'])).find(row => row.key === 'native:google_fact_check')!;
  assert.deepEqual([planned.renderable, planned.toolId], [false, 'tool_native_gfactcheck_09282026_info_integrity'], 'without its connection the row stays in the table, planned');
  assert.equal((await bindTools(intake, teableToolMapReader)).categories[0].active.some(row => row.key === 'native:google_fact_check'), false);
});
