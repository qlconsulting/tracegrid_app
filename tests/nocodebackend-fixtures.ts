import assert from 'node:assert/strict';
import { createJournalRecords } from '../lib/tracegrid/runtime/journal-records';
import { createNocodebackendClient, NOCODEBACKEND_DATA_URL, NOCODEBACKEND_INSTANCE, type NocodebackendRow } from '../lib/tracegrid/runtime/nocodebackend';
import { createNocodebackendJournal } from '../lib/tracegrid/runtime/nocodebackend-journal';
import type { Commit } from '../lib/tracegrid/runtime/persistence-types';

export const NCB_TEST_SECRET = 'controlled-journal-secret';
export const ncbTestConfig = { instance: NOCODEBACKEND_INSTANCE, dataUrl: NOCODEBACKEND_DATA_URL, secret: NCB_TEST_SECRET };

/** An in-memory `runtime_journal` table served through the NoCodeBackend data API. */
export function journalDatabase() {
  const rows: NocodebackendRow[] = [];
  const requests: string[] = [];
  let nextId = 1, missing = false, ignorePage = false;
  const matches = (row: NocodebackendRow, query: URLSearchParams) => [...query].every(([name, value]) => {
    if (['Instance', 'limit', 'page', 'sort', 'order'].includes(name)) return true;
    const parsed = /^([A-Za-z0-9_]+)(?:\[([a-z]+)\])?$/.exec(name);
    assert(parsed);
    const cell = row[parsed[1]];
    if (parsed[2] === 'lt') return Number(cell) < Number(value);
    if (parsed[2] === 'gt') return Number(cell) > Number(value);
    return String(cell) === value;
  });
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    requests.push(`${init?.method ?? 'GET'} ${url.pathname}${url.search}`);
    assert.equal(url.hostname, 'data.tracegrid.ai');
    assert.equal(url.pathname.includes('sql-query'), false);
    if (missing) return Response.json({ error: "Table '777726_tracegrid_1.runtime_journal' doesn't exist" }, { status: 500 });
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'bulk' && parts[1] === 'create' && parts[2] === 'runtime_journal') {
      const records = JSON.parse(String(init?.body)).records as Record<string, unknown>[];
      for (const record of records) assert.equal(String(record.state_part).length <= 240, true);
      const duplicate = records.find(record => rows.some(row => row.record_key === record.record_key));
      if (duplicate) return Response.json({ error: `Duplicate entry '${duplicate.record_key}' for key 'record_key'` }, { status: 500 });
      for (const record of records) rows.push({ ...record, id: nextId++ } as NocodebackendRow);
      return Response.json({ status: 'success', summary: { total: records.length, succeeded: records.length, failed: 0 } }, { status: 207 });
    }
    if (parts[0] === 'read' && parts[1] === 'runtime_journal') {
      let list = rows.filter(row => matches(row, url.searchParams));
      const sort = url.searchParams.get('sort');
      const direction = url.searchParams.get('order') === 'asc' ? 1 : -1;
      if (sort) list = list.sort((left, right) => (Number(left[sort]) - Number(right[sort])) * direction);
      const limit = Number(url.searchParams.get('limit') ?? 100);
      const page = ignorePage ? 1 : Number(url.searchParams.get('page') ?? 1);
      const start = (page - 1) * limit;
      return Response.json({ data: list.slice(start, start + limit).map(row => ({ ...row })) });
    }
    return Response.json({ error: 'unexpected' }, { status: 500 });
  };
  return { fetch, rows, requests, setMissing(value: boolean) { missing = value; }, setIgnorePage(value: boolean) { ignorePage = value; } };
}

export function openedJournal(database: ReturnType<typeof journalDatabase>) {
  const client = createNocodebackendClient(ncbTestConfig, { fetch: database.fetch });
  const journal = createNocodebackendJournal(client);
  const records = () => createJournalRecords({ query: sql => journal.query(sql), create: fields => journal.create(fields) });
  return { client, journal, records };
}

/** Saves `commit` as the journal head, the way the app writes one. */
export async function seedJournal(database: ReturnType<typeof journalDatabase>, commit: Commit) {
  await openedJournal(database).records().append(commit.version, 'initialize', JSON.stringify(commit), commit.commitId);
}
