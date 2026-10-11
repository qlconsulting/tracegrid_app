import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRACEGRID_BASE_ID } from '../lib/tracegrid/access-policy';
import type { NocodebackendClient } from '../lib/tracegrid/runtime/nocodebackend';
import { createNocodebackendJournal } from '../lib/tracegrid/runtime/nocodebackend-journal';
import { journalFields } from '../lib/tracegrid/runtime/journal-records';

const head = `SELECT "State", "Revision" FROM "${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF" WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`;

/** 25 saved commits of two parts each. Every read answers after a short delay, so overlapping reads can be counted. */
function journalStorage(partsMissing = false) {
  let active = 0;
  let peak = 0;
  const reads: Record<string, string>[] = [];
  const commit = (revision: number, part: number) => ({
    id: revision * 10 + part, record_key: part ? `runtime:${revision}#${part}` : `runtime:${revision}`, group_key: `runtime:${revision}`, revision,
    part_index: part, part_count: 2, record_kind: 'runtime', operation: 'save', entity_key: 'entity', state_part: part ? '}' : `{"r":${revision}`,
  });
  const client = {
    async insert() { return { ok: true as const }; },
    async readRows(_table: string, filters: Record<string, string>) {
      active += 1;
      peak = Math.max(peak, active);
      reads.push(filters);
      await new Promise(resolve => setTimeout(resolve, 5));
      active -= 1;
      if (!filters.group_key) return { ok: true as const, rows: Array.from({ length: 25 }, (_, index) => commit(25 - index, 0)) };
      const revision = Number(filters.group_key.split(':')[1]);
      return { ok: true as const, rows: partsMissing ? [commit(revision, 0)] : [commit(revision, 0), commit(revision, 1)] };
    },
  };
  return { client: client as unknown as NocodebackendClient, peak: () => peak, reads };
}

test('a journal query keeps at most six NoCodeBackend reads in flight', async () => {
  const storage = journalStorage();
  const { rows } = await createNocodebackendJournal(storage.client).query(head);
  assert.equal(rows.length, 25);
  assert.equal(rows[0]?.State, '{"r":25}');
  assert.ok(storage.peak() <= 6, `peak ${storage.peak()}`);
});

test('a saved commit is read once, so a repeat query reads only the head list', async () => {
  const storage = journalStorage();
  const journal = createNocodebackendJournal(storage.client);
  await journal.query(head);
  const first = storage.reads.length;
  assert.equal(first, 26);
  const { rows } = await journal.query(head);
  assert.equal(storage.reads.length - first, 1);
  assert.equal(rows[24]?.State, '{"r":1}');
});

/** Rows keyed by record_key, as the live table's unique key keeps them. */
function uniqueRowStorage() {
  const rows: Record<string, unknown>[] = [];
  const client = {
    async insert(_table: string, record: Record<string, unknown>) {
      if (rows.some(row => row.record_key === record.record_key)) return { ok: false as const, reason: 'conflict' as const };
      rows.push({ ...record, id: rows.length + 1 });
      return { ok: true as const, id: rows.length };
    },
    async readRows(_table: string, filters: Record<string, string>, read: { limit?: number; sort?: string } = {}) {
      const matched = rows.filter(row => Object.entries(filters).every(([name, value]) => name.includes('[') || String(row[name]) === value));
      if (read.sort === 'part_index') matched.sort((left, right) => Number(left.part_index) - Number(right.part_index));
      if (read.sort === 'revision') matched.sort((left, right) => Number(right.revision) - Number(left.revision));
      return { ok: true as const, rows: matched.slice(0, read.limit ?? 100) };
    },
  };
  return client as unknown as NocodebackendClient;
}

test('an interrupted save never lends its pieces to a later save of the same revision', async () => {
  const client = uniqueRowStorage();
  const fields = (state: string) => ({ [journalFields.key]: 'runtime:7', [journalFields.revision]: 7, [journalFields.operation]: 'save', [journalFields.state]: state, [journalFields.entity]: 'runtime:7' });
  const interrupted = { ...client, insert: async (table: string, record: Record<string, unknown>) => record.part_index === 0 ? { ok: false as const, reason: 'rejected' as const } : client.insert(table, record) } as unknown as NocodebackendClient;
  await assert.rejects(createNocodebackendJournal(interrupted).create(fields('a'.repeat(240 * 3))), /rejected the request/);
  const journal = createNocodebackendJournal(client);
  const saved = 'b'.repeat(240 * 3);
  await journal.create(fields(saved));
  assert.equal((await journal.query(head)).rows[0]?.State, saved);
});

test('a commit writes its pieces at most six at a time and its head row only after every piece has landed', async () => {
  const storage = uniqueRowStorage();
  let active = 0, peak = 0;
  const landed: unknown[] = [];
  const timed = { ...storage, insert: async (table: string, record: Record<string, unknown>) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active -= 1;
    if (record.part_index === 0) assert.equal(landed.length, 20, 'every piece lands before the head row');
    else landed.push(record.record_key);
    return storage.insert(table, record);
  } } as unknown as NocodebackendClient;
  const saved = 'c'.repeat(240 * 21);
  await createNocodebackendJournal(timed).create({ [journalFields.key]: 'runtime:9', [journalFields.revision]: 9, [journalFields.operation]: 'save', [journalFields.state]: saved, [journalFields.entity]: 'runtime:9' });
  assert.ok(peak > 1 && peak <= 6, `peak ${peak}`);
  assert.equal((await createNocodebackendJournal(storage).query(head)).rows[0]?.State, saved);
});

test('a refused piece stops the commit before its head row is written', async () => {
  const storage = uniqueRowStorage();
  const headRows: unknown[] = [];
  const refusing = { ...storage, insert: async (table: string, record: Record<string, unknown>) => {
    if (record.part_index === 3) return { ok: false as const, reason: 'rejected' as const };
    if (record.part_index === 0) headRows.push(record.record_key);
    return storage.insert(table, record);
  } } as unknown as NocodebackendClient;
  await assert.rejects(createNocodebackendJournal(refusing).create({ [journalFields.key]: 'runtime:10', [journalFields.revision]: 10, [journalFields.operation]: 'save', [journalFields.state]: 'd'.repeat(240 * 8), [journalFields.entity]: 'runtime:10' }), /rejected the request/);
  assert.deepEqual(headRows, []);
  assert.deepEqual((await createNocodebackendJournal(storage).query(head)).rows, []);
});

test('an incomplete commit is never kept, so the next query checks it again', async () => {
  const storage = journalStorage(true);
  const journal = createNocodebackendJournal(storage.client);
  await assert.rejects(journal.query(head), /missing or duplicate parts/);
  const partReads = storage.reads.filter(filters => filters.group_key).length;
  await assert.rejects(journal.query(head), /missing or duplicate parts/);
  assert.ok(storage.reads.filter(filters => filters.group_key).length > partReads);
});

test('a large commit sends its pieces in bulk batches and writes its head row last', async () => {
  const storage = uniqueRowStorage();
  const calls: number[] = [];
  const batched = { ...storage, async insertMany(table: string, records: Record<string, unknown>[]) {
    calls.push(records.length);
    for (const record of records) { assert.notEqual(record.part_index, 0); await storage.insert(table, record); }
    return true;
  } } as unknown as NocodebackendClient;
  const saved = 'd'.repeat(240 * 450);
  await createNocodebackendJournal(batched).create({ [journalFields.key]: 'runtime:11', [journalFields.revision]: 11, [journalFields.operation]: 'save', [journalFields.state]: saved, [journalFields.entity]: 'runtime:11' });
  assert.deepEqual(calls, [100, 100, 100, 100, 49]);
  assert.ok(calls.every(size => size <= 100));
  assert.equal((await createNocodebackendJournal(storage).query(head)).rows[0]?.State, saved);
});

test('an unconfirmed batch is sent again row by row, and rows that already landed count as saved', async () => {
  const storage = uniqueRowStorage();
  const partial = { ...storage, async insertMany(table: string, records: Record<string, unknown>[]) {
    for (const record of records.slice(0, 3)) await storage.insert(table, record);
    return false;
  } } as unknown as NocodebackendClient;
  const saved = 'e'.repeat(240 * 30);
  await createNocodebackendJournal(partial).create({ [journalFields.key]: 'runtime:12', [journalFields.revision]: 12, [journalFields.operation]: 'save', [journalFields.state]: saved, [journalFields.entity]: 'runtime:12' });
  assert.equal((await createNocodebackendJournal(storage).query(head)).rows[0]?.State, saved);
});