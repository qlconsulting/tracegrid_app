import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { TRACEGRID_BASE_ID } from '../lib/tracegrid/access-policy';
import { JOURNAL_BINDING, JOURNAL_DATABASE_ID, createD1HttpDatabase, createJournalClient, d1HttpCredentials, openJournalDatabase, setJournalDatabaseForTests } from '../lib/tracegrid/runtime/journal-db';
import { createJournalRecords, journalFields } from '../lib/tracegrid/runtime/journal-records';
import { createRuntimeJournal, splitJournalCell } from '../lib/tracegrid/runtime/journal-store';
import { openJournalSqlite } from './journal-sqlite';
import { seedCommit } from './storage-fixtures';

const tableSql = `"${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF"`;
const headSql = `SELECT "State", "Revision" FROM ${tableSql} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`;

function openDatabase() {
  return openJournalSqlite();
}

const job = {
  job_id: 'invocation-1', idempotency_key: 'invocation:invocation-1', mission_id: 'mission-1', task_id: 'task-1',
  owner_id: 'ab'.repeat(16), workspace_session_id: null, provider_id: 'example-provider', connection_id: 'connection-1',
  connection_revision: '1', tool_digest: 'digest-1', approval_ref: null, state: 'dispatched', priority: 0,
  enqueued_at: '2026-10-17 20:00:00', changed_at: '2026-10-17 20:00:00',
};

test('D1 migrations match the journal and api_jobs columns the app already stores', () => {
  const { db } = openDatabase();
  const columns = (table: string) => db.prepare(`PRAGMA table_info(${table})`).all().map(row => String(row.name));
  assert.deepEqual(columns('runtime_journal'), ['id', 'record_key', 'group_key', 'revision', 'operation', 'entity_key', 'part_index', 'part_count', 'state_part', 'record_kind']);
  assert.deepEqual(columns('api_jobs'), ['id', 'job_id', 'idempotency_key', 'mission_id', 'task_id', 'owner_id', 'workspace_session_id', 'provider_id', 'connection_id', 'connection_revision', 'tool_digest', 'approval_ref', 'state', 'priority', 'next_eligible_at', 'lease_owner', 'lease_expires_at', 'result_ref', 'enqueued_at', 'changed_at']);
  const indexes = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all().map(row => String(row.name));
  for (const name of ['uq_runtime_journal_record_key', 'ix_runtime_journal_head', 'ix_runtime_journal_group', 'ix_runtime_journal_completions', 'uq_api_jobs_job_id', 'uq_api_jobs_idempotency', 'uq_dispatch_leases_slot', 'uq_report_fingerprints_fingerprint']) {
    assert.equal(indexes.includes(name), true, name);
  }
  db.close();
});

test('a D1 journal commit matches the stored record shape and the journal interface', async () => {
  const { db, adapter } = openDatabase();
  const d1 = createRuntimeJournal(createJournalClient(adapter));
  const state = `${'q'.repeat(239)}🙂${'z'.repeat(300)}`;
  const fields = { [journalFields.key]: 'runtime:4', [journalFields.revision]: 4, [journalFields.operation]: 'initialize', [journalFields.state]: state, [journalFields.entity]: 'commit-4' };
  await d1.create(fields);
  const pieces = splitJournalCell(state);
  const stored = db.prepare(`SELECT record_key, group_key, revision, operation, entity_key, part_index, part_count, state_part, record_kind FROM runtime_journal ORDER BY part_index`).all();
  assert.equal(stored.length, pieces.length);
  assert.deepEqual(stored.map(row => row.state_part), pieces);
  assert.equal(stored[0].record_key, 'runtime:4');
  assert.equal(stored[0].record_kind, 'runtime');
  assert.equal(stored.every(row => row.part_count === pieces.length && row.revision === 4 && row.operation === 'initialize' && row.entity_key === 'commit-4'), true);
  assert.equal(stored.slice(1).every(row => row.record_kind === 'part' && String(row.state_part).length <= 240), true);
  const d1Head = await d1.query(headSql);
  assert.equal(d1Head.rows[0]?.State, state);
  await assert.rejects(d1.query('SELECT 1'), /not supported/);
  await assert.rejects(d1.create({ ...fields, [journalFields.state]: 'different' }), /did not keep this runtime commit/);
  db.close();
  const fresh = openDatabase();
  const journal = createRuntimeJournal(createJournalClient(fresh.adapter));
  const records = createJournalRecords({ query: sql => journal.query(sql), create: input => journal.create(input) });
  const commit = seedCommit();
  const raw = JSON.stringify(commit);
  await records.append(commit.version, 'initialize', raw, commit.commitId);
  assert.equal(await records.head(), raw);
  fresh.db.close();
});

test('api_jobs records a digest and refuses a second or unshaped call without storing it', async () => {
  const { db, adapter } = openDatabase();
  const client = createJournalClient(adapter);
  const recorded = await client.create('api_jobs', job);
  assert.equal(recorded.ok, true);
  assert.equal(recorded.id > 0, true);
  const row = db.prepare(`SELECT job_id, idempotency_key, owner_id, state FROM api_jobs WHERE id = ?`).get(recorded.id) as { job_id: string; owner_id: string; state: string };
  assert.equal(row.job_id, 'invocation-1');
  assert.equal(row.owner_id, job.owner_id);
  assert.equal(row.state, 'dispatched');
  const duplicate = await client.create('api_jobs', job);
  assert.equal(duplicate.ok, false);
  assert.equal(JSON.stringify(duplicate).includes(job.idempotency_key), false);
  const refused = await client.create('api_jobs', { ...job, job_id: 'invocation-2', idempotency_key: 'invocation:invocation-2', owner_id: 'person@example.com', api_key: 'do-not-store' });
  assert.equal(refused.ok, false);
  assert.equal(JSON.stringify(refused).includes('person@example.com'), false);
  assert.equal(JSON.stringify(refused).includes('do-not-store'), false);
  assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM api_jobs`).get().n, 1);
  db.prepare(`INSERT INTO report_fingerprints (fingerprint, document_id, surface, signed, byte_length, issued_at, issued_by) VALUES (?, ?, ?, ?, ?, ?, ?)`).run('ab'.repeat(32), 'TG-TEST-TEST-TEST', 'mission-report', 1, 128, '2026-10-17 20:00:00', 'cd'.repeat(32));
  assert.throws(() => db.prepare(`INSERT INTO report_fingerprints (fingerprint, document_id, surface, signed, byte_length, issued_at, issued_by) VALUES (?, ?, ?, ?, ?, ?, ?)`).run('ef'.repeat(32), 'TG-TEST-TEST-TEST', 'not-a-surface', 1, 128, '2026-10-17 20:00:00', 'cd'.repeat(32)));
  db.close();
});

test('the live journal path uses Trace Grid DB and the Pages config has no D1 binding', () => {
  assert.equal(JOURNAL_BINDING, 'JOURNAL');
  assert.equal(JOURNAL_DATABASE_ID, 'ac60bb3a-535a-41d6-8466-dbb8c2c2e55a');
  for (const file of ['lib/tracegrid/runtime/teable-io.ts', 'lib/tracegrid/runtime/bootstrap.ts', 'lib/tracegrid/runtime/dispatch-coordination.ts']) {
    const source = readFileSync(file, 'utf8');
    assert.equal(source.includes('nocodebackend'), false, file);
    assert.equal(source.includes('NOCODEBACKEND_API_KEY'), false, file);
    assert.equal(source.includes('data.tracegrid.ai'), false, file);
  }
  const pages = readFileSync('wrangler.toml', 'utf8');
  const worker = readFileSync('wrangler.worker.toml', 'utf8');
  assert.equal(pages.includes('main = '), false);
  assert.equal(pages.includes('d1_databases'), false);
  assert.equal(pages.includes('pages_build_output_dir'), true);
  assert.match(worker, /binding = "JOURNAL"/);
  assert.match(worker, /database_id = "ac60bb3a-535a-41d6-8466-dbb8c2c2e55a"/);
  assert.equal(worker.includes('tracegrid-journal'), false);
});

test('D1 HTTP credentials resolve from the account token names Netlify stores', () => {
  assert.equal(d1HttpCredentials({} as NodeJS.ProcessEnv), null);
  assert.equal(d1HttpCredentials({ CLOUDFLARE_ACCOUNT_ID: 'acct', CLOUDFLARE_API_TOKEN: 'tok' } as NodeJS.ProcessEnv)?.databaseId, JOURNAL_DATABASE_ID);
  assert.equal(d1HttpCredentials({ CLOUDFLARE_ACCOUNT_ID: 'acct', CLOUDFLARE_API_KEY: 'tok' } as NodeJS.ProcessEnv)?.token, 'tok');
  assert.equal(d1HttpCredentials({ CLOUDFLARE_ACCOUNT_ID: 'acct', CLOUDFLARE_D1_API_TOKEN: 'd1', CLOUDFLARE_API_TOKEN: 'other' } as NodeJS.ProcessEnv)?.token, 'd1');
  assert.equal(d1HttpCredentials({ CLOUDFLARE_ACCOUNT_ID: 'acct', CLOUDFLARE_API_TOKEN: 'has space' } as NodeJS.ProcessEnv), null);
});

test('D1 HTTP journal speaks the Worker binding shape against Cloudflare query', async () => {
  const calls: { url: string; body: string }[] = [];
  const db = createD1HttpDatabase(
    { accountId: 'account-1', token: 'token-1', databaseId: JOURNAL_DATABASE_ID },
    async (input, init) => {
      const url = String(input);
      const body = String(init?.body ?? '');
      calls.push({ url, body });
      assert.match(url, new RegExp(`/accounts/account-1/d1/database/${JOURNAL_DATABASE_ID}/query$`));
      assert.equal((init?.headers as Record<string, string>).authorization, 'Bearer token-1');
      const payload = JSON.parse(body) as { sql: string; params: unknown[] };
      if (payload.sql.startsWith('SELECT')) {
        return Response.json({ success: true, result: [{ success: true, results: [{ id: 1, record_key: 'runtime:1' }], meta: { changes: 0, last_row_id: 0 } }] });
      }
      return Response.json({ success: true, result: [{ success: true, results: [], meta: { changes: 1, last_row_id: 9 } }] });
    },
  );
  const rows = await db.prepare('SELECT id, record_key FROM runtime_journal WHERE id = ?').bind(1).all<{ id: number; record_key: string }>();
  assert.deepEqual(rows.results, [{ id: 1, record_key: 'runtime:1' }]);
  const wrote = await db.prepare('INSERT INTO runtime_journal (record_key) VALUES (?)').bind('runtime:2').run();
  assert.equal(wrote.meta?.last_row_id, 9);
  assert.equal(calls.length, 2);
  const client = createJournalClient(db);
  const created = await client.create('api_jobs', {
    job_id: 'invocation-http', idempotency_key: 'invocation:invocation-http', mission_id: 'mission-1', task_id: 'task-1',
    owner_id: 'ab'.repeat(16), workspace_session_id: null, provider_id: 'example-provider', connection_id: 'connection-1',
    connection_revision: '1', tool_digest: 'digest-1', approval_ref: null, state: 'dispatched', priority: 0,
    enqueued_at: '2026-10-17 20:00:00', changed_at: '2026-10-17 20:00:00',
  });
  assert.equal(created.ok, true);
  assert.equal(created.id, 9);
});

test('openJournalDatabase fails closed without a Worker binding or D1 HTTP credentials', () => {
  setJournalDatabaseForTests(undefined);
  const saved = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
    CLOUDFLARE_API_KEY: process.env.CLOUDFLARE_API_KEY,
    CLOUDFLARE_D1_API_TOKEN: process.env.CLOUDFLARE_D1_API_TOKEN,
  };
  try {
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_API_KEY;
    delete process.env.CLOUDFLARE_D1_API_TOKEN;
    setJournalDatabaseForTests(undefined);
    assert.equal(openJournalDatabase(), null);
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    setJournalDatabaseForTests(undefined);
  }
});
