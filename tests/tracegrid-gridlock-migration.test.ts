import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abstractMcpCategories } from '../lib/tracegrid/gridlock/categories';

// A Teable stand-in for the Mission Tool Map: its field list, SQL reads, record updates and field changes.
type Row = { __id: string; Tool_Key: string; Provider: string; Tool_Name: string; Capability: string; Abstract_MCP_Category: string | null };
const table: { fields: Record<string, unknown>[]; rows: Row[]; calls: string[] } = {
  fields: [{ id: 'fldJlTWM9WkPGMDTZ3g', name: 'Tool Key', dbFieldName: 'Tool_Key', type: 'singleLineText' }],
  rows: [
    { __id: 'rec1', Tool_Key: 'provider_rtrvr-mcp:cloud_scrape', Provider: 'rtrvr MCP', Tool_Name: 'cloud_scrape', Capability: 'Primary web collector.', Abstract_MCP_Category: null },
    { __id: 'rec2', Tool_Key: 'provider_miromiro-mcp:extract_brand', Provider: 'MiroMiro MCP', Tool_Name: 'Extract brand', Capability: 'Brand assets.', Abstract_MCP_Category: null },
    { __id: 'rec3', Tool_Key: 'provider_fbi-cde-mcp:agency_summary', Provider: 'FBI Crime Data Explorer MCP', Tool_Name: 'agency_summary', Capability: 'Offense counts.', Abstract_MCP_Category: 'OPEN_WEB_INTEL' },
  ],
  calls: [],
};
process.env.TEABLE_API_URL = 'https://teable.test';
process.env.TEABLE_APP_TOKEN = 'test-token';
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const method = init?.method ?? 'GET';
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  table.calls.push(`${method} ${url.pathname}`);
  if (url.pathname.endsWith('/field') && method === 'GET') return Response.json(table.fields);
  if (url.pathname.endsWith('/field') && method === 'POST') { table.fields.push({ ...body, notNull: false }); return Response.json(body); }
  if (url.pathname.endsWith('/field/fldAbstrMcpCategory') && method === 'PATCH') {
    if (table.rows.some(row => !row.Abstract_MCP_Category)) return Response.json({ message: 'rows are empty' }, { status: 400 });
    Object.assign(table.fields.find(field => field.id === 'fldAbstrMcpCategory')!, body);
    return Response.json({});
  }
  if (url.pathname.endsWith('/sql-query')) {
    const sql = String(body.sql);
    if (sql.includes('AS category')) return Response.json({ rows: table.rows.map(row => ({ category: row.Abstract_MCP_Category })) });
    return Response.json({ rows: table.rows.map(row => ({ ...row })) });
  }
  if (url.pathname.endsWith('/record') && method === 'PATCH') {
    for (const record of body.records) table.rows.find(row => row.__id === record.id)!.Abstract_MCP_Category = record.fields.fldAbstrMcpCategory;
    return Response.json({ records: body.records });
  }
  if (url.pathname.endsWith('/record') && method === 'POST') {
    for (const record of body.records) {
      table.rows.push({ __id: `rec${table.rows.length + 1}`, Tool_Key: record.fields.fldJlTWM9WkPGMDTZ3g, Provider: record.fields.fldDkuiweWB3TnQJIYd, Tool_Name: record.fields.fldKcYYWRe79ZNvFTEn, Capability: record.fields.fldrE3CFQT7EPzRE7M8, Abstract_MCP_Category: record.fields.fldAbstrMcpCategory });
    }
    return Response.json({ records: body.records });
  }
  return Response.json({ message: `unexpected ${method} ${url.pathname}` }, { status: 500 });
}) as typeof fetch;

test('the migration creates, fills and then requires Abstract_MCP_Category, keeping categories set in the table', async () => {
  const { migrateMissionToolMapCategories, toolMapCategoryReadiness } = await import('../lib/tracegrid/tool-map');
  const before = await toolMapCategoryReadiness();
  assert.equal(before.ready, false);
  assert.match(before.problems.join(' '), /does not exist yet/);

  const deferred = await migrateMissionToolMapCategories({ deferRequired: true });
  assert.deepEqual([deferred.field.created, deferred.rows, deferred.filled, deferred.kept, deferred.required], [true, 3, 2, 1, false]);
  const created = table.fields.find(field => field.id === 'fldAbstrMcpCategory') as { type: string; options: { choices: { name: string }[]; preventAutoNewOptions: boolean }; notNull: boolean };
  assert.equal(created.type, 'singleSelect');
  assert.deepEqual(created.options.choices.map(choice => choice.name), [...abstractMcpCategories]);
  assert.equal(created.options.preventAutoNewOptions, true);
  assert.equal(created.notNull, false, 'deferred: the deployed app may still create rows without the field');
  assert.deepEqual(table.rows.map(row => row.Abstract_MCP_Category), ['OPEN_WEB_INTEL', 'MEDIA_EXTRACTION', 'OPEN_WEB_INTEL', 'REFERENCE_HOLDINGS', 'REFERENCE_HOLDINGS'], 'an administrator\'s category is kept and the native reference rows are seeded');
  assert.equal(table.calls.some(call => call === 'PATCH /api/table/tblAZ3kiy9z5nZammqU/field/fldAbstrMcpCategory'), false);

  const ready = await toolMapCategoryReadiness();
  assert.deepEqual([ready.ready, ready.missing, ready.field.required], [true, 0, false]);

  const enforced = await migrateMissionToolMapCategories();
  assert.deepEqual([enforced.field.created, enforced.filled, enforced.kept, enforced.required], [false, 0, 5, true]);
  assert.equal(enforced.seeded, 0, 'the native reference rows are seeded once');
  assert.equal(table.rows.some(row => row.Tool_Key === 'native:technical_analysis_weg_lookup' && row.Abstract_MCP_Category === 'REFERENCE_HOLDINGS'), true);
  assert.equal(table.rows.some(row => row.Tool_Key === 'native:doctrinal_references_lookup' && row.Abstract_MCP_Category === 'REFERENCE_HOLDINGS'), true);
  assert.equal(created.notNull, true, 'the default run makes the field NOT NULL');
  assert.equal((await toolMapCategoryReadiness()).field.required, true);

  const recategorized = await migrateMissionToolMapCategories({ recategorize: true });
  assert.equal(recategorized.filled, 1, '--recategorize replaces the category set by hand with the taxonomy\'s');
  assert.equal(table.rows[2].Abstract_MCP_Category, 'CRIME_PUBLIC_SAFETY');
});
