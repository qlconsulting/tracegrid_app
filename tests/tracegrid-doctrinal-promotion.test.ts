import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ACTIVE_BASELINE, SUPERSEDED, activeDirectoryRows, planDirectoryWrites, promoteApprovedDoctrinalReferences, resetDoctrinalPromotionForTests } from '../lib/tracegrid/intelligence/doctrinal-directory';

const row = (id: string, documentId: number, code: string, link: string, status: string) => ({
  id, fields: { 'Document ID': documentId, 'Country Code': code, 'Reference URL / Source Link': link, 'Operational Status': status },
});

test('a session uses only Active Baseline rows, the highest Document ID first', () => {
  const rows = activeDirectoryRows([
    row('old', 1, 'UKR', 'https://doc.example/ua-2019', SUPERSEDED),
    row('active', 2, 'UKR', 'https://doc.example/ua-2022', ACTIVE_BASELINE),
    row('newer', 3, 'UA', 'https://doc.example/ua-2024', ACTIVE_BASELINE),
    row('review', 4, 'UKR', 'https://doc.example/ua-2026', 'Under Review'),
    row('excluded', 5, 'PSE', 'https://doc.example/pse', ACTIVE_BASELINE),
  ]);
  assert.deepEqual([...rows.keys()], ['UKR']);
  assert.equal(rows.get('UKR')?.id, 'newer');
});

test('an approved document becomes a new Active Baseline row and supersedes the active one', () => {
  const records = [
    row('rec1', 1, 'UKR', 'https://doc.example/ua-2019', SUPERSEDED),
    row('rec2', 2, 'UKR', 'https://doc.example/ua-2022', ACTIVE_BASELINE),
    row('rec3', 3, 'AFG', 'https://doc.example/af', ACTIVE_BASELINE),
  ];
  const ukraine = { countryCode: 'UKR', link: 'https://doc.example/ua-2026', title: '2026 law' };
  const unitedStates = { countryCode: 'USA', link: 'https://doc.example/us', title: 'Strategy' };
  const writes = planDirectoryWrites([ukraine, { countryCode: 'AFG', link: 'https://doc.example/af', title: 'Same law' }, unitedStates], records);
  assert.deepEqual(writes, { create: [ukraine, unitedStates], supersede: ['rec2'] });
  assert.deepEqual(planDirectoryWrites([{ countryCode: 'UKR', link: 'https://doc.example/ua-2019', title: 'Old law' }], records), { create: [], supersede: [] });
});

test('the minute drain promotes over the Teable API once and then only reads approvals', async () => {
  const saved = { context: process.env.NODE_TEST_CONTEXT, url: process.env.TEABLE_API_URL, token: process.env.TEABLE_APP_TOKEN };
  const original = globalThis.fetch;
  const calls: { method: string; url: URL; body?: { records?: unknown[] } }[] = [];
  const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (method === 'GET' && url.pathname.endsWith('/table')) return json([{ id: 'tblContra', name: 'Operational Contradictions' }, { id: 'tblDir', name: 'Doctrinal Reference Directory' }]);
    if (url.pathname === '/api/table/tblContra/field') return json([{ id: 'fldReview', name: 'Review Status' }, { id: 'fldTarget', name: 'Target Table Reference' }]);
    if (url.pathname === '/api/table/tblDir/field') return json([{ id: 'fldDoc', name: 'Document ID' }, { id: 'fldCode', name: 'Country Code' }, { id: 'fldTitle', name: 'Document Title' }, { id: 'fldLink', name: 'Reference URL / Source Link' }, { id: 'fldStatus', name: 'Operational Status' }]);
    if (url.pathname === '/api/table/tblContra/record') {
      return json({ records: [{ fields: { 'Target Table Reference': 'Doctrinal Reference Directory', 'Field/Key Contradicted': 'UA', 'Proposed Contradictory Value': 'https://doc.example/ua-2026 2026 law', 'Review Status': 'Approved Override', 'Date and Time': '2026-10-02T12:00:00.000Z' } }] });
    }
    if (url.pathname === '/api/table/tblDir/record' && method === 'GET') return json({ records: [row('rec2', 2, 'UKR', 'https://doc.example/ua-2022', ACTIVE_BASELINE)] });
    if (url.pathname === '/api/table/tblDir/record') return json({ records: [] });
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  try {
    delete process.env.NODE_TEST_CONTEXT;
    process.env.TEABLE_API_URL = 'https://teable.test';
    process.env.TEABLE_APP_TOKEN = 'test-token';
    resetDoctrinalPromotionForTests();
    assert.deepEqual(await promoteApprovedDoctrinalReferences(), { promoted: 1 });
    const approvals = calls.find(call => call.url.pathname === '/api/table/tblContra/record');
    assert.deepEqual(JSON.parse(approvals!.url.searchParams.get('filter')!), {
      conjunction: 'and',
      filterSet: [{ fieldId: 'fldReview', operator: 'is', value: 'Approved Override' }, { fieldId: 'fldTarget', operator: 'is', value: 'Doctrinal Reference Directory' }],
    });
    const created = calls.find(call => call.method === 'POST' && call.url.pathname === '/api/table/tblDir/record');
    assert.deepEqual(created?.body?.records, [{ fields: { fldCode: 'UKR', fldTitle: '2026 law', fldLink: 'https://doc.example/ua-2026', fldStatus: ACTIVE_BASELINE } }]);
    const superseded = calls.find(call => call.method === 'PATCH');
    assert.deepEqual(superseded?.body?.records, [{ id: 'rec2', fields: { fldStatus: SUPERSEDED } }]);
    assert.equal(calls.some(call => call.method === 'POST' && call.url.pathname.endsWith('/table')), false);
    calls.length = 0;
    assert.deepEqual(await promoteApprovedDoctrinalReferences(), { promoted: 0 });
    assert.deepEqual(calls.map(call => `${call.method} ${call.url.pathname}`), ['GET /api/table/tblContra/record']);
  } finally {
    globalThis.fetch = original;
    for (const [key, value] of [['NODE_TEST_CONTEXT', saved.context], ['TEABLE_API_URL', saved.url], ['TEABLE_APP_TOKEN', saved.token]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    resetDoctrinalPromotionForTests();
  }
});

test('the minute drain route promotes after it drains', () => {
  const route = readFileSync('app/api/teable-budget/route.ts', 'utf8');
  assert.match(route, /await drainDeferredTeable\(\);\n\s+await promoteApprovedDoctrinalReferences\(\)\.catch\(/);
});
