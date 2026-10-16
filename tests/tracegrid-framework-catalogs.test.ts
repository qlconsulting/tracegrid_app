import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFrameworkDictionary, frameworkSchema, type FrameworkRow, type FrameworkPage } from '../lib/tracegrid/intelligence/framework-catalog';
import { createFrameworkSessionStore } from '../lib/tracegrid/intelligence/framework-session';
import { createFrameworkPageReader } from '../lib/tracegrid/intelligence/framework-transport';
import { createNocodebackendClient, type NocodebackendClient, type NocodebackendRow } from '../lib/tracegrid/runtime/nocodebackend';
import { CLOSED_FRAMEWORK_TABLES } from '../lib/tracegrid/intelligence/framework-policy';
import { createLearningRecord } from '../lib/tracegrid/runtime/native-data';
import { stageOperationalContradiction, pendingContradictions, resetContradictionsForTests } from '../lib/tracegrid/intelligence/contradictions';
import type { FrameworkDictionary } from '../lib/tracegrid/intelligence/framework-types';

function fixture() {
  const row = (key: keyof typeof frameworkSchema, id: string, named: Record<string, unknown>): FrameworkRow => ({ id, fields: Object.fromEntries(Object.entries(named).map(([name, value]) => [frameworkSchema[key].fields[name] ?? name, value])) });
  const version = row('versions', 'recVersion', { Framework: 'ATT&CK Enterprise', Status: 'Active Baseline', 'Version Key': 'ATTACK-ENT-test', Version: 'test', 'Approved By': 'owner@example.org', 'Approval Date': '2026-01-01T00:00:00Z', 'Import Verified': true, 'Record Count': 102, 'Source Commit': 'a'.repeat(40), 'Source SHA-256': 'b'.repeat(64), 'License Notice': 'Test license notice', 'Source / Release URL': 'https://example.org/release' });
  const versions = [{ id: 'recVersion' }];
  const tactics = [row('attackTactics', 'recTactic', { 'Tactic ID': 'TA0001', Name: 'Tactic', 'Framework Version': versions, Description: 'Short reference.' })];
  const techniques = Array.from({ length: 101 }, (_, index) => row('attackTechniques', `recTechnique${index}`, { 'Technique ID': `T${9000 + index}`, Name: `Technique ${index}`, 'Analyst Summary': 'Reference sentence. '.repeat(30), 'Official Description': 'LONG_OFFICIAL_DESCRIPTION', 'Framework Version': versions, Tactics: [{ id: 'recTactic' }], Collectors: 'PRIVATE_COLLECTOR', 'GRIDLOCK Categories': 'PRIVATE_ROUTE', 'Report Sections': 'PRIVATE_SECTION' }));
  const all = new Map<string, FrameworkRow[]>([[frameworkSchema.versions.tableId, [version]], [frameworkSchema.attackTactics.tableId, tactics], [frameworkSchema.attackTechniques.tableId, techniques], [frameworkSchema.mitigations.tableId, []]]);
  const calls: Parameters<FrameworkPage>[0][] = [];
  const read: FrameworkPage = async input => { calls.push(input); return { records: (all.get(input.tableId) ?? []).slice(input.skip, input.skip + input.take) }; };
  return { row, version, techniques, all, calls, read };
}
const empty: FrameworkDictionary = { revision: 'framework-reference-v1', fetchedAt: '2026-01-01T00:00:00Z', baselines: [], records: [], awaitingActivation: ['DISARM Red', 'DISARM Blue', 'ATT&CK Enterprise'] };

function memoryClient() {
  const data = new Map<string, NocodebackendRow[]>(), events: string[] = [];
  let serial = 0;
  const fail = { create: '', update: '', bulk: false };
  const list = (table: string) => { if (!data.has(table)) data.set(table, []); return data.get(table)!; };
  const base = createNocodebackendClient({ instance: 'test', dataUrl: 'https://example.invalid', secret: 'test-only' }, { fetch: async () => { throw new Error('Unstubbed request'); } });
  const client: NocodebackendClient = {
    ...base,
    async create(table, body) { events.push(`create:${table}`); if (fail.create === table) return { ok: false, reason: 'rejected' }; const id = ++serial; list(table).push({ ...body, id }); return { ok: true, id }; },
    async insert(table, body) { events.push(`insert:${table}`); if (body.record_key && list(table).some(row => row.record_key === body.record_key)) return { ok: false, reason: 'conflict', constraint: 'record_key' }; list(table).push({ ...body, id: ++serial }); return { ok: true }; },
    async insertMany(table, body) { events.push(`bulk:${table}`); for (const item of body) list(table).push({ ...item, id: ++serial }); return !fail.bulk; },
    async update(table, id, body) { events.push(`update:${table}`); if (fail.update === table) return false; const row = list(table).find(row => row.id === id); if (!row) return false; Object.assign(row, body); return true; },
    async remove() { return 'deleted'; },
    async readRows(table, filters, options = {}) {
      const matching = list(table).filter(row => Object.entries(filters).every(([key, value]) => String(row[key]) === value)).sort((a, b) => Number(a.part_index ?? 0) - Number(b.part_index ?? 0));
      const start = ((options.page ?? 1) - 1) * (options.limit ?? 100);
      return { ok: true, rows: structuredClone(matching.slice(start, start + (options.limit ?? 100))) };
    },
    async rows(table, filters, options) { const result = await client.readRows(table, filters, options); return result.ok ? result.rows : null; },
  };
  return { client, data, events, fail };
}

test('staged versions never load catalog rows or private mapping', async () => {
  const f = fixture(); f.version.fields[frameworkSchema.versions.fields.Status] = 'Staged';
  const value = await loadFrameworkDictionary(f.read);
  assert.equal(value.records.length, 0); assert.equal(value.awaitingActivation.length, 3);
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].viewId, frameworkSchema.versions.curationView);
});

test('unapproved, unverified and duplicate active registry entries fail closed', async () => {
  for (const change of ['Approved By', 'Approval Date', 'Import Verified']) {
    const f = fixture(); f.version.fields[frameworkSchema.versions.fields[change]] = null;
    await assert.rejects(loadFrameworkDictionary(f.read), /could not be verified/); assert.equal(f.calls.length, 1);
  }
  const f = fixture();
  f.all.get(frameworkSchema.versions.tableId)!.push({ ...structuredClone(f.version), id: 'recDuplicate', fields: { ...f.version.fields, [frameworkSchema.versions.fields['Approved By']]: '' } });
  await assert.rejects(loadFrameworkDictionary(f.read), /could not be verified/);
});

test('active reads paginate at 100, use active views and project only compact public standards', async () => {
  const f = fixture(); const value = await loadFrameworkDictionary(f.read);
  assert.equal(value.records.length, 102);
  assert.deepEqual(f.calls.filter(call => call.tableId === frameworkSchema.attackTechniques.tableId).map(call => call.skip), [0, 100]);
  assert.ok(f.calls.every(call => call.take === 100));
  assert.ok(f.calls.filter(call => call.tableId !== frameworkSchema.versions.tableId).every(call => call.viewId === Object.values(frameworkSchema).find(table => table.tableId === call.tableId)!.activeView));
  assert.ok(value.records.every(row => row.summary.length <= 280));
  assert.deepEqual(value.records[1].tacticIds, ['TA0001']);
  assert.doesNotMatch(JSON.stringify(value), /PRIVATE_|LONG_OFFICIAL_DESCRIPTION|Collectors|GRIDLOCK/);
});

test('duplicate pages, missing rows and wrong-version links are rejected', async () => {
  const f = fixture();
  await assert.rejects(loadFrameworkDictionary(async input => input.tableId === frameworkSchema.attackTechniques.tableId ? { records: f.techniques.slice(0, 100) } : f.read(input)), /could not be verified/);
  const missing = fixture(); missing.techniques.pop(); await assert.rejects(loadFrameworkDictionary(missing.read), /could not be verified/);
  const wrong = fixture(); wrong.techniques[0].fields[frameworkSchema.attackTechniques.fields['Framework Version']] = [{ id: 'recOtherVersion' }];
  await assert.rejects(loadFrameworkDictionary(wrong.read), /could not be verified/);
});

test('activation changes during pagination never produce a mixed snapshot', async () => {
  const f = fixture(); let registryReads = 0;
  await assert.rejects(loadFrameworkDictionary(async input => {
    if (input.tableId === frameworkSchema.versions.tableId && ++registryReads === 2) f.version.fields[frameworkSchema.versions.fields.Version] = 'newer';
    return f.read(input);
  }), /could not be verified/);
});

test('a session snapshot survives new store instances without re-reading Teable', async () => {
  const { client } = memoryClient(); let reads = 0;
  const first = await createFrameworkSessionStore(client).get('tenant:owner:session', async () => { reads++; return empty; });
  const second = await createFrameworkSessionStore(client).get('tenant:owner:session', async () => { reads++; throw new Error('Must not run'); });
  assert.deepEqual(first, second); assert.equal(reads, 1);
  await createFrameworkSessionStore(client).get('tenant:other:session', async () => { reads++; return empty; });
  await createFrameworkSessionStore(client).get('tenant:owner:new-session', async () => { reads++; return empty; });
  assert.equal(reads, 3);
});

test('concurrent session loads have only one Teable reader', async () => {
  const { client } = memoryClient(); let release!: () => void, reads = 0;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const first = createFrameworkSessionStore(client).get('same-session', async () => { reads++; await wait; return empty; });
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(createFrameworkSessionStore(client).get('same-session', async () => { reads++; return empty; }), /incomplete or still loading/);
  release(); await first; assert.equal(reads, 1);
});

test('missing journal storage sends no catalog reads and preserves the existing-data notice', async () => {
  const m = memoryClient(); let reads = 0;
  m.client.readRows = async () => ({ ok: false, status: 404, error: 'table unavailable' });
  await assert.rejects(createFrameworkSessionStore(m.client).get('missing', async () => { reads++; return empty; }), /Previously saved data was not read or deleted/);
  assert.equal(reads, 0);
});

test('a partial snapshot or failed load is retained as blocked, never silently repeated', async () => {
  const m = memoryClient(); let reads = 0; m.fail.bulk = true;
  await assert.rejects(createFrameworkSessionStore(m.client).get('failed', async () => { reads++; return empty; }));
  m.fail.bulk = false;
  await assert.rejects(createFrameworkSessionStore(m.client).get('failed', async () => { reads++; return empty; }));
  assert.equal(reads, 1);
  const good = memoryClient();
  await createFrameworkSessionStore(good.client).get('corrupted', async () => empty);
  good.data.get('runtime_journal')!.find(row => row.record_kind === 'framework-part')!.state_part = 'damaged';
  await assert.rejects(createFrameworkSessionStore(good.client).get('corrupted', async () => { throw new Error('Must not load again'); }), /incomplete/);
});

function transport(m: ReturnType<typeof memoryClient>, status = 200) {
  let sent = 0;
  const read = createFrameworkPageReader(m.client, 'owner', 'session', {
    credentials: async () => ({ baseUrl: 'https://teable.invalid', token: 'test-only' }), slot: async () => {},
    fetch: async (_url, init) => { sent++; m.events.push('fetch'); assert.equal(init?.method, 'GET'); return Response.json({ records: [] }, { status }); },
  });
  const input = { tableId: frameworkSchema.versions.tableId, viewId: frameworkSchema.versions.curationView, take: 100 as const, skip: 0 };
  return { read: () => read(input), sent: () => sent };
}

test('no Teable request is sent without a confirmed pre-dispatch receipt', async () => {
  const m = memoryClient(); m.fail.create = 'api_jobs'; const t = transport(m);
  await assert.rejects(t.read(), /Nothing was sent/); assert.equal(t.sent(), 0);
});

test('actual HTTP status and outcome are finalized after each successful page', async () => {
  const m = memoryClient(); const t = transport(m); await t.read();
  assert.equal(t.sent(), 1);
  assert.ok(m.events.indexOf('create:api_jobs') < m.events.indexOf('fetch'));
  assert.ok(m.events.indexOf('fetch') < m.events.indexOf('create:api_attempts'));
  const attempt = m.data.get('api_attempts')![0]; assert.equal(attempt.http_status, 200); assert.equal(attempt.outcome, 'succeeded');
  assert.equal(m.data.get('api_jobs')![0].state, 'succeeded');
});

test('a rate limit is recorded accurately and is not retried', async () => {
  const m = memoryClient(); const t = transport(m, 429);
  await assert.rejects(t.read(), /not repeated/); assert.equal(t.sent(), 1);
  assert.equal(m.data.get('api_attempts')![0].http_status, 429);
  assert.equal(m.data.get('api_attempts')![0].outcome, 'rate_limited');
  assert.equal(m.data.get('api_jobs')![0].state, 'failed');
});

test('unconfirmed attempt or job finalization blocks subsequent dispatch', async () => {
  for (const failure of ['attempt', 'job']) {
    const m = memoryClient(); if (failure === 'attempt') m.fail.create = 'api_attempts'; else m.fail.update = 'api_jobs';
    const t = transport(m); await assert.rejects(t.read(), /finalization/); await assert.rejects(t.read(), /finalization/); assert.equal(t.sent(), 1);
  }
});

test('mission learning and operational contradictions cannot target any framework table', async () => {
  resetContradictionsForTests();
  for (const [id, name] of Object.entries(CLOSED_FRAMEWORK_TABLES)) {
    await assert.rejects(createLearningRecord(id, {}), /administrator imports only/);
    for (const targetTable of [id, name, ` ${name.toLowerCase()} `]) stageOperationalContradiction({ targetTable, fieldKey: 'test', existingBaseline: 'old', proposedValue: 'new', sourceAgent: 'a1', taskId: 'test' });
  }
  assert.equal(pendingContradictions().length, 0);
});
