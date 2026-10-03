import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRACEGRID_BASE_ID } from '../lib/tracegrid/access-policy';
import { journalFields } from '../lib/tracegrid/runtime/journal-records';
import { createNocodebackendClient } from '../lib/tracegrid/runtime/nocodebackend';
import { createNocodebackendJournal, NCB_JOURNAL_UNAVAILABLE, splitJournalCell } from '../lib/tracegrid/runtime/nocodebackend-journal';
import { resetNativeStorageForTests } from '../lib/tracegrid/runtime/native-data';
import { seedCommit } from './storage-fixtures';
import { journalDatabase, NCB_TEST_SECRET, ncbTestConfig, openedJournal } from './nocodebackend-fixtures';
import { administrator } from './runtime-fixtures';

const SECRET = NCB_TEST_SECRET;
const config = ncbTestConfig;
const tableSql = `"${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF"`;
const opened = openedJournal;

test('a journal commit round-trips through NoCodeBackend in pieces and never calls Teable', async () => {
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
  assert.equal(database.requests.some(request => request.includes('/bulk/create/runtime_journal')), true);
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
  await assert.rejects(journal.query(`SELECT "State", "Revision" FROM ${tableSql} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`), { message: NCB_JOURNAL_UNAVAILABLE });
  await assert.rejects(journal.create({ [journalFields.key]: 'runtime:1', [journalFields.revision]: 1, [journalFields.operation]: 'initialize', [journalFields.state]: 'saved', [journalFields.entity]: 'runtime:1' }), { message: NCB_JOURNAL_UNAVAILABLE });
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

test('the workspace journal uses NoCodeBackend and copies an empty head from Teable once', async () => {
  resetNativeStorageForTests();
  const database = journalDatabase();
  const previous = { TEABLE_API_URL: process.env.TEABLE_API_URL, TEABLE_APP_TOKEN: process.env.TEABLE_APP_TOKEN, TRACEGRID_JOURNAL_STORE: process.env.TRACEGRID_JOURNAL_STORE, NOCODEBACKEND_API_KEY: process.env.NOCODEBACKEND_API_KEY, NCB_SECRET_KEY: process.env.NCB_SECRET_KEY };
  process.env.TEABLE_API_URL = 'https://teable.example.test';
  process.env.TEABLE_APP_TOKEN = 'controlled-test-token';
  process.env.NOCODEBACKEND_API_KEY = SECRET;
  // The retired setting must never restore Teable journal traffic.
  process.env.TRACEGRID_JOURNAL_STORE = 'teable';
  const original = globalThis.fetch;
  let teableHits = 0;
  let teableStatus = 500;
  const intact = seedCommit();
  intact.version = 4;
  intact.state.workspace.draft.name = 'Intact workspace';
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'teable.example.test') {
      teableHits += 1;
      assert.equal(url.pathname.includes('sql-query'), true);
      if (teableStatus !== 200) return new Response('unavailable', { status: teableStatus });
      return Response.json({ rows: [{ State: null, Revision: 5 }, { State: JSON.stringify(intact), Revision: 4 }] });
    }
    return database.fetch(input, init);
  };
  try {
    const { readHeadRow, appendCommitRow } = await import('../lib/tracegrid/runtime/teable-io');
    const { parseCommit } = await import('../lib/tracegrid/runtime/journal-format');
    const { withConductorScope } = await import('../lib/tracegrid/conductor/scope');
    const { traceGridCaller } = await import('../lib/tracegrid/conductor/auth');
    const caller = traceGridCaller(administrator);
    delete process.env.NOCODEBACKEND_API_KEY;
    delete process.env.NCB_SECRET_KEY;
    await assert.rejects(withConductorScope(caller, () => readHeadRow()), { message: NCB_JOURNAL_UNAVAILABLE });
    await assert.rejects(withConductorScope(caller, () => appendCommitRow(1, 'initialize', JSON.stringify(intact), 'runtime:1')), { message: NCB_JOURNAL_UNAVAILABLE });
    assert.equal(teableHits, 0);
    assert.equal(database.requests.length, 0);
    process.env.NOCODEBACKEND_API_KEY = SECRET;
    database.setMissing(true);
    await assert.rejects(withConductorScope(caller, () => readHeadRow()), { message: NCB_JOURNAL_UNAVAILABLE });
    assert.equal(teableHits, 0);
    database.setMissing(false);
    await assert.rejects(withConductorScope(caller, () => readHeadRow()), /Teable storage rejected the request \(HTTP 500\)/);
    assert.equal(teableHits, 1);
    teableStatus = 200;
    const commit = parseCommit(await withConductorScope(caller, () => readHeadRow()));
    assert.equal(commit.state.workspace.draft.name, 'Intact workspace');
    assert.equal(commit.version, 4);
    const restarted = createNocodebackendJournal(createNocodebackendClient(config, { fetch: database.fetch }));
    const marker = await restarted.query(`SELECT "State" FROM ${tableSql} WHERE "Commit_Key" = 'journal-format:ncb-copy-complete' LIMIT 2`);
    assert.deepEqual(marker.rows, [{ State: 'legacy-journal-copy-v1' }], 'the copy receipt survives a new journal client');
    const afterCopy = teableHits;
    await withConductorScope(caller, () => readHeadRow());
    assert.equal(teableHits, afterCopy);
  } finally {
    globalThis.fetch = original;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
