import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRACEGRID_BASE_ID } from '../lib/tracegrid/access-policy';
import { journalFields } from '../lib/tracegrid/runtime/journal-records';
import { JOURNAL_UNAVAILABLE, setJournalDatabaseForTests, type JournalClient } from '../lib/tracegrid/runtime/journal-db';
import { createRuntimeJournal, splitJournalCell } from '../lib/tracegrid/runtime/journal-store';
import { resetNativeStorageForTests } from '../lib/tracegrid/runtime/native-data';
import { seedCommit } from './storage-fixtures';
import { journalDatabase, openedJournal, seedJournal } from './nocodebackend-fixtures';
import { administrator } from './runtime-fixtures';

const tableSql = `"${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF"`;
const opened = openedJournal;

test('a journal commit round-trips through Trace Grid DB in pieces and never calls Teable', async () => {
  const database = journalDatabase();
  const { journal, records } = opened(database);
  const commit = seedCommit();
  commit.state.agents[0].configuration = { verification: '🙂' + 'q'.repeat(239) + Array.from({ length: 80 }, (_, index) => String(index).padStart(4, '0')).join('') };
  const raw = JSON.stringify(commit);
  const writer = records();
  await writer.append(commit.version, 'initialize', raw, commit.commitId);
  const head = await records().head();
  assert.equal(head, raw);
  const visible = database.rows.filter(row => row.record_kind === 'runtime');
  assert.equal(visible.length, 1);
  assert.equal(Number(visible[0].part_count) > 1, true);
  for (const row of database.rows) {
    const piece = String(row.state_part);
    assert.equal(piece.length <= 240, true);
    assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(piece), false);
  }
  assert.equal(database.requests.some(request => request.includes('sql-query')), false);
  assert.equal(database.requests.some(request => request.includes('INSERT INTO runtime_journal')), true);
  const again = await journal.create({ [journalFields.key]: 'runtime:1', [journalFields.revision]: 1, [journalFields.operation]: 'initialize', [journalFields.state]: database.rows.find(row => row.record_key === 'runtime:1') ? String((await journal.query(`SELECT "State", "Revision" FROM ${tableSql} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`)).rows[0].State) : '', [journalFields.entity]: commit.commitId });
  assert.equal((again as { records: { fields: Record<string, unknown> }[] }).records[0].fields[journalFields.state], (await journal.query(`SELECT "State", "Revision" FROM ${tableSql} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`)).rows[0].State);
});

test('completion history reads only finish and rejection rows', async () => {
  const database = journalDatabase();
  const { records } = opened(database);
  const writer = records();
  const completion = (id: string) => ({ invocation: { id, missionId: 'history-mission' }, evidence: [], handoff: { invocationId: id } });
  const saved = (version: number, id: string) => { const commit = seedCommit(); commit.version = version; commit.completion = completion(id); return JSON.stringify(commit); };
  await writer.append(1, 'finish-invocation', saved(1, 'inv-1'), 'inv-1');
  await writer.append(2, 'note', saved(2, 'inv-2'), 'inv-2');
  await writer.append(3, 'rejected-attempt', saved(3, 'inv-3'), 'inv-3');
  const reader = records();
  const all = await reader.completions();
  assert.equal(all.length, 2);
  assert.equal(all.some(row => row.includes('inv-2')), false);
  assert.deepEqual((await reader.completions('inv-1')).map(row => JSON.parse(row).invocation.id), ['inv-1']);
});

test('a missing journal table fails closed and a different stored cell is not treated as saved', async () => {
  const database = journalDatabase();
  const { journal } = opened(database);
  database.setMissing(true);
  await assert.rejects(journal.query(`SELECT "State", "Revision" FROM ${tableSql} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`), { message: JOURNAL_UNAVAILABLE });
  await assert.rejects(journal.create({ [journalFields.key]: 'runtime:1', [journalFields.revision]: 1, [journalFields.operation]: 'initialize', [journalFields.state]: 'saved', [journalFields.entity]: 'runtime:1' }), { message: JOURNAL_UNAVAILABLE });
  assert.equal(database.requests.some(request => request.includes('sql-query')), false);
  database.setMissing(false);
  await journal.create({ [journalFields.key]: 'runtime:4', [journalFields.revision]: 4, [journalFields.operation]: 'initialize', [journalFields.state]: 'aa', [journalFields.entity]: 'runtime:4' });
  await assert.rejects(journal.create({ [journalFields.key]: 'runtime:4', [journalFields.revision]: 4, [journalFields.operation]: 'initialize', [journalFields.state]: 'bb', [journalFields.entity]: 'runtime:4' }), /did not keep this runtime commit/);
  await assert.rejects(journal.query('SELECT 1'), /not supported/);
});

test('an ignored page does not invent a complete journal cell', async () => {
  const database = journalDatabase();
  const { journal } = opened(database);
  const state = 'z'.repeat(501 * 240);
  await journal.create({ [journalFields.key]: 'runtime:8', [journalFields.revision]: 8, [journalFields.operation]: 'initialize', [journalFields.state]: state, [journalFields.entity]: 'runtime:8' });
  const { rows } = await journal.query(`SELECT "State", "Revision" FROM ${tableSql} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`);
  assert.equal(rows[0]?.State, state);
  database.setIgnorePage(true);
  // A fresh journal: a commit's assembled state is kept once it has been read completely.
  await assert.rejects(opened(database).journal.query(`SELECT "State", "Revision" FROM ${tableSql} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`), /missing or duplicate parts/);
  assert.equal(splitJournalCell('a'.repeat(239) + '🙂' + 'b'.repeat(10)).some(piece => /[\uD800-\uDBFF]$/.test(piece)), false);
});

test('the workspace journal uses Trace Grid DB and copies an empty head from Teable once', async () => {
  resetNativeStorageForTests();
  const database = journalDatabase({ bind: false });
  const previous = { TEABLE_API_URL: process.env.TEABLE_API_URL, TEABLE_APP_TOKEN: process.env.TEABLE_APP_TOKEN, TRACEGRID_JOURNAL_STORE: process.env.TRACEGRID_JOURNAL_STORE };
  process.env.TEABLE_API_URL = 'https://teable.example.test';
  process.env.TEABLE_APP_TOKEN = 'controlled-test-token';
  process.env.TRACEGRID_JOURNAL_STORE = 'teable';
  const original = globalThis.fetch;
  let teableHits = 0;
  let teableStatus = 500;
  const intact = seedCommit();
  intact.version = 4;
  intact.state.workspace.draft.name = 'Intact workspace';
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'data.tracegrid.ai') throw new Error('NoCodeBackend must not be called');
    if (url.hostname === 'teable.example.test') {
      teableHits += 1;
      assert.equal(url.pathname.includes('sql-query'), true);
      if (teableStatus !== 200) return new Response('unavailable', { status: teableStatus });
      return Response.json({ rows: [{ State: null, Revision: 5 }, { State: JSON.stringify(intact), Revision: 4 }] });
    }
    throw new Error(`Unexpected request to ${url.hostname}`);
  };
  try {
    const { readHeadRow, appendCommitRow } = await import('../lib/tracegrid/runtime/teable-io');
    const { parseCommit } = await import('../lib/tracegrid/runtime/journal-format');
    const { withConductorScope } = await import('../lib/tracegrid/conductor/scope');
    const { traceGridCaller } = await import('../lib/tracegrid/conductor/auth');
    const caller = traceGridCaller(administrator);
    setJournalDatabaseForTests(null);
    await assert.rejects(withConductorScope(caller, () => readHeadRow()), { message: JOURNAL_UNAVAILABLE });
    await assert.rejects(withConductorScope(caller, () => appendCommitRow(1, 'initialize', JSON.stringify(intact), 'runtime:1')), { message: JOURNAL_UNAVAILABLE });
    assert.equal(teableHits, 0);
    assert.equal(database.requests.length, 0);
    setJournalDatabaseForTests(database.adapter);
    database.setMissing(true);
    await assert.rejects(withConductorScope(caller, () => readHeadRow()), { message: JOURNAL_UNAVAILABLE });
    assert.equal(teableHits, 0);
    database.setMissing(false);
    await assert.rejects(withConductorScope(caller, () => readHeadRow()), /Teable storage rejected the request \(HTTP 500\)/);
    assert.equal(teableHits, 1);
    teableStatus = 200;
    const commit = parseCommit(await withConductorScope(caller, () => readHeadRow()));
    assert.equal(commit.state.workspace.draft.name, 'Intact workspace');
    assert.equal(commit.version, 4);
    const restarted = createRuntimeJournal(database.client);
    const marker = await restarted.query(`SELECT "State" FROM ${tableSql} WHERE "Commit_Key" = 'journal-format:ncb-copy-complete' LIMIT 2`);
    assert.deepEqual(marker.rows, [{ State: 'legacy-journal-copy-v1' }], 'the copy receipt survives a new journal client');
    const afterCopy = teableHits;
    await withConductorScope(caller, () => readHeadRow());
    assert.equal(teableHits, afterCopy);
  } finally {
    setJournalDatabaseForTests(undefined);
    globalThis.fetch = original;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

/** The fixture's table behind a gate that decides each request's fate: answered, a status instead, or applied with its answer lost. */
function gated(database: ReturnType<typeof journalDatabase>, fate: (request: { method: string; records: Record<string, unknown>[] }) => 'answer' | 'lose' | number) {
  const base = database.client;
  const decide = async (method: 'read' | 'write', records: Record<string, unknown>[]) => {
    const decided = fate({ method, records });
    if (decided === 'lose') throw new TypeError('The connection closed before the answer arrived.');
    return decided;
  };
  const lost = async <T>(method: 'read' | 'write', records: Record<string, unknown>[], run: () => Promise<T>, empty: T): Promise<T> => {
    try { return await run(); } catch (error) { if (error instanceof TypeError) return empty; throw error; }
  };
  const client: JournalClient = {
    ...base,
    async readRows(table, filters, read) {
      return lost('read', [], async () => {
        const decided = await decide('read', []);
        if (typeof decided === 'number') return { ok: false, status: decided, error: '' };
        return base.readRows(table, filters, read);
      }, { ok: false, status: 0, error: '' });
    },
    async insert(table, record) {
      return lost('write', [record], async () => {
        const decided = await decide('write', [record]);
        if (typeof decided === 'number') return { ok: false, reason: 'unavailable', status: decided };
        return base.insert(table, record);
      }, { ok: false, reason: 'unavailable', status: 0 });
    },
    async insertMany(table, records) {
      const decided = await decide('write', [...records]);
      if (typeof decided === 'number') return false;
      return base.insertMany(table, records);
    },
  };
  return createRuntimeJournal(client, { retryPauseMs: 1 });
}
const headSql = `SELECT "State", "Revision" FROM ${tableSql} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`;
const headRow = (request: { records: Record<string, unknown>[] }) => request.records.length === 1 && request.records[0].part_index === 0;
const saving = (state: string) => ({ [journalFields.key]: 'runtime:3', [journalFields.revision]: 3, [journalFields.operation]: 'save', [journalFields.state]: state, [journalFields.entity]: 'runtime:3' });

test('a journal read that storage did not answer is asked again, twice at most', async () => {
  const database = journalDatabase();
  await opened(database).journal.create(saving('saved'));
  let reads = 0;
  const flaky = gated(database, request => request.method === 'read' && ++reads <= 2 ? (reads === 1 ? 503 : 'lose') : 'answer');
  assert.equal((await flaky.query(headSql)).rows[0]?.State, 'saved');
  assert.equal(reads, 3);
  let silent = 0;
  await assert.rejects(gated(database, request => request.method === 'read' && ++silent ? 502 : 'answer').query(headSql), (error: { message: string; unanswered?: boolean }) => /rejected the request/.test(error.message) && error.unanswered === true);
  assert.equal(silent, 3);
});

test('a missing table and a refused read are not asked again', async () => {
  const database = journalDatabase();
  database.setMissing(true);
  await assert.rejects(gated(database, () => 'answer').query(headSql), { message: JOURNAL_UNAVAILABLE });
  assert.equal(database.requests.length, 1);
  database.setMissing(false);
  let reads = 0;
  await assert.rejects(gated(database, () => { reads++; return 400; }).query(headSql), (error: { message: string; unanswered?: boolean }) => /rejected the request/.test(error.message) && error.unanswered === undefined);
  assert.equal(reads, 1);
});

test('a refused row stays a refusal when the read that follows it gets no answer', async () => {
  const database = journalDatabase();
  let heads = 0;
  const journal = gated(database, request => headRow(request) ? (heads++, 400) : request.method === 'read' ? 502 : 'answer');
  await assert.rejects(journal.create(saving('kept')), (error: { message: string; unanswered?: boolean }) => /rejected the request/.test(error.message) && error.unanswered === undefined);
  assert.equal(heads, 1);
});

test('a request is sent again only within its retry window, so a timed-out request is not sent a third time', async () => {
  const database = journalDatabase();
  let reads = 0;
  const slow: JournalClient = { ...database.client, async readRows() { reads++; await new Promise(resolve => setTimeout(resolve, 40)); return { ok: false, status: 504, error: '' }; } };
  const journal = createRuntimeJournal(slow, { retryPauseMs: 1, retryWindowMs: 60 });
  await assert.rejects(journal.query(headSql), /rejected the request/);
  assert.equal(reads, 2);
  assert.equal(database.requests.length, 0);
});

test('the commit saved at one revision is read from the row of that revision', async () => {
  const database = journalDatabase();
  const first = seedCommit();
  await seedJournal(database, first);
  const second = { ...structuredClone(first), version: first.version + 1, commitId: 'second-commit' };
  await openedJournal(database).records().append(second.version, 'save', JSON.stringify(second), second.commitId);
  const reader = openedJournal(database).records();
  assert.equal(await reader.committedAt(first.version), first.commitId);
  assert.equal(await reader.committedAt(second.version), 'second-commit');
  assert.equal(await reader.committedAt(second.version + 1), null);
  await assert.rejects(openedJournal(database).journal.query(`SELECT "State" FROM ${tableSql} WHERE "Commit_Key" = 'runtime:x' LIMIT 2`), /not supported/);
});

test('a head row whose answer was lost is sent again, answers as a conflict and is saved once', async () => {
  const database = journalDatabase();
  const state = 'p'.repeat(240 * 3);
  let heads = 0;
  const journal = gated(database, request => headRow(request) && ++heads === 1 ? 'lose' : 'answer');
  await journal.create(saving(state));
  assert.equal(heads, 2);
  assert.equal(database.rows.filter(row => row.record_key === 'runtime:3').length, 1);
  assert.equal((await opened(database).journal.query(headSql)).rows[0]?.State, state);
});

test('a row refused by storage is not sent again; a gateway error or rate limit is, twice at most', async () => {
  for (const [status, sends, saved] of [[400, 1, false], [500, 1, false], [429, 2, true], [503, 2, true], [502, 3, false]] as const) {
    const database = journalDatabase();
    let heads = 0;
    const journal = gated(database, request => headRow(request) && (++heads === 1 || status === 502) ? status : 'answer');
    if (saved) await journal.create(saving('kept'));
    // Only storage that never answered marks the failure, so a caller may send the same commit again.
    else await assert.rejects(journal.create(saving('kept')), (error: { message: string; unanswered?: boolean }) => /rejected the request/.test(error.message) && error.unanswered === (status === 502 ? true : undefined));
    assert.equal(heads, sends, `HTTP ${status}`);
    assert.equal(database.rows.some(row => row.record_key === 'runtime:3'), saved, `HTTP ${status}`);
  }
});
