import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createAgentRuntime } from '../lib/tracegrid/runtime/engine';
import { createCompletionHistory, type CompletionRow } from '../lib/tracegrid/runtime/completion-history';
import { createJournalRecords } from '../lib/tracegrid/runtime/journal-records';
import { LEARNING_DEFERRAL } from '../lib/tracegrid/runtime/learning';
import type { Invocation, TaskContext, ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import type { Commit, Completion, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { randomUUID } from 'node:crypto';
import { withConductorScope } from '../lib/tracegrid/conductor/scope';
import { traceGridCaller } from '../lib/tracegrid/conductor/auth';
import { teableJournal } from '../lib/tracegrid/runtime/teable-journal';
import { administrator } from './runtime-fixtures';
import { journalDatabase, NCB_TEST_SECRET, openedJournal, seedJournal } from './nocodebackend-fixtures';
import { seedCommit } from './storage-fixtures';
import { controlledLearning } from './learning-fixtures';

/** A journal that keeps every commit and the operation that saved it. `beforeAppend` can hold a save in place. */
function recordingJournal(seed: Commit = seedCommit()) {
  const rows: Commit[] = [seed];
  const operations: string[] = [];
  const hooks: { beforeAppend?: (operation: string) => Promise<void>; afterAppend?: (operation: string) => void } = {};
  const journal: Journal = {
    async head() { return structuredClone(rows.at(-1)!); },
    async append(commit, operation) {
      await hooks.beforeAppend?.(operation);
      if (commit.version !== rows.at(-1)!.version + 1) throw new Error('Unique key conflict');
      rows.push(structuredClone(commit)); operations.push(operation);
      hooks.afterAppend?.(operation);
    },
    async completions(id) { return [...rows].reverse().flatMap(row => row.completion && (!id || row.completion.invocation.id === id) ? [structuredClone(row.completion)] : []); },
  };
  return { journal, rows, operations, hooks };
}
function withConductor(commit: Commit) {
  commit.state.agents.push({ id: 'a1', name: 'Mission Conductor', role: 'Conductor', enabled: true, missionIds: [], configuration: {} });
  return commit;
}
function runtimeFor(store: ReturnType<typeof createDurableStore>, adapter: ToolAdapter) {
  return createAgentRuntime({ store, identity: { authenticate: async () => administrator }, adapters: { mcp: adapter, api: adapter, managed: adapter } });
}

test('a call saves its learning receipt with its reservation, so it commits twice', async () => {
  const db = recordingJournal(withConductor(seedCommit()));
  let savedAtDispatch: Invocation | undefined;
  const adapter: ToolAdapter = {
    check: async (_connection, tools) => ({ tools }),
    async execute(_connection, _tool, _args, permit) {
      await permit.beforeDispatch();
      savedAtDispatch = (await db.journal.head()).state.invocations[0];
      assert.equal(permit.learning?.deferred, LEARNING_DEFERRAL, 'the call carries its deferred receipt');
      return { data: { source: 'controlled response' } };
    },
  };
  const learning = controlledLearning(['agent-1', 'a1']);
  const record = await runtimeFor(createDurableStore(db.journal, learning), adapter).execute('task-1');
  assert.equal(record.status, 'succeeded');
  // This mission has no Conductor run, so its outcomes are saved as soon as the call finishes.
  assert.deepEqual(db.operations, ['reserve-invocation', 'finish-invocation', 'learning-recorded'], 'no separate learning commit before dispatch');
  assert.equal(savedAtDispatch?.status, 'running');
  assert.equal(savedAtDispatch?.learningReview?.deferred, LEARNING_DEFERRAL, 'the receipt was saved before the call was sent');
  assert.equal(savedAtDispatch?.methodology?.family, record.methodology?.family);
  assert.equal(savedAtDispatch?.conductorReview?.deferred, LEARNING_DEFERRAL, "the Conductor's oversight receipt is saved with it");
  assert.match(savedAtDispatch?.conductorMethodology?.family ?? '', /^assignment:agent-1:/);
  const finish = db.rows.find(row => row.completion)!;
  assert.equal(finish.completion?.invocation.learningReview?.deferred, LEARNING_DEFERRAL, 'the finished call still carries its receipt');
  assert.equal(finish.completion?.invocation.conductorReview?.deferred, LEARNING_DEFERRAL);
  assert.deepEqual(learning.entries.map(entry => entry.agentId).sort(), ['a1', 'agent-1'], "the agent's and the Conductor's outcomes are both saved");
});

test('a call stopped by its re-read before dispatch saves no learning outcome, as before', async () => {
  const db = recordingJournal();
  db.hooks.afterAppend = operation => {
    if (operation !== 'reserve-invocation') return;
    // Another instance changes the agent's configuration between the reservation and the call's re-read.
    const next = structuredClone(db.rows.at(-1)!); next.version += 1; next.commitId = `${next.commitId}-changed`;
    next.state.agents[0].configuration = { prompt: 'Changed after the reservation' };
    db.rows.push(next);
  };
  let sent = 0;
  const adapter: ToolAdapter = { check: async (_connection, tools) => ({ tools }), async execute(_c, _t, _a, permit) { await permit.beforeDispatch(); sent++; return { data: {} }; } };
  const learning = controlledLearning();
  const record = await runtimeFor(createDurableStore(db.journal, learning), adapter).execute('task-1');
  assert.equal(sent, 0, 'nothing was sent');
  assert.equal(record.status, 'blocked');
  assert.equal(record.learningReview, undefined);
  const saved = db.rows.at(-1)!.state;
  assert.equal(saved.invocations[0].status, 'blocked');
  assert.equal(saved.invocations[0].learningReview, undefined, 'the finished record keeps no receipt it never used');
  assert.deepEqual(saved.pendingLearning ?? [], [], 'no learning outcome is queued');
  assert.deepEqual(learning.entries, [], 'no learning outcome is saved');
  assert(!db.operations.includes('learning-recorded'));
});

test('the grant check adds no pass to the commit queue, still applies saves queued before it, and writes a missing row once', async () => {
  // A save already queued in this store is applied before the call reads its task, as before.
  const db = recordingJournal();
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  db.hooks.beforeAppend = async operation => { if (operation === 'save-agent-configuration') await held; };
  const store = createDurableStore(db.journal, controlledLearning());
  let sent = 0;
  const adapter: ToolAdapter = { check: async (_connection, tools) => ({ tools }), async execute(_c, _t, _a, permit) { await permit.beforeDispatch(); sent++; return { data: { source: 'controlled response' } }; } };
  const saving = store.saveAgentConfiguration('agent-1', 'prompt', 'Saved while the call starts', administrator);
  await new Promise(resolve => setTimeout(resolve, 10));
  const call = runtimeFor(store, adapter).execute('task-1');
  await new Promise(resolve => setTimeout(resolve, 20));
  release(); await saving;
  assert.equal((await call).status, 'succeeded', 'the call runs on the configuration saved before it');
  assert.equal(sent, 1);
  assert.deepEqual(db.operations, ['save-agent-configuration', 'reserve-invocation', 'finish-invocation', 'learning-recorded']);

  // With its row in place, the check reads the saved head once and runs no commit pass (a pass always reads the head itself).
  const quiet = recordingJournal();
  const head = quiet.journal.head;
  let heads = 0;
  quiet.journal.head = async () => { heads++; return head(); };
  const context = await createDurableStore(quiet.journal, controlledLearning()).ensureCallGrant('task-1', administrator);
  assert.equal(context?.task.id, 'task-1');
  assert.equal(heads, 1, 'one read of the saved head, no commit pass');
  assert.deepEqual(quiet.operations, []);

  const missing = recordingJournal();
  missing.rows[0].state.grants = [];
  const grantStore = createDurableStore(missing.journal, controlledLearning());
  assert.equal((await grantStore.ensureCallGrant('task-1', administrator))?.grant?.enabled, true);
  assert.equal((await grantStore.ensureCallGrant('task-1', administrator))?.grant?.enabled, true);
  assert.deepEqual(missing.operations, ['grant-called-tool'], 'the missing row is written once');
  assert.equal(missing.rows.at(-1)!.state.grants.length, 1);
});

function completion(id: string, missionId: string): Completion {
  return { invocation: { id, taskId: `task-${id}`, missionId, agentId: 'agent-1', connectionId: 'connection-1', toolId: 'tool-1', startedAt: '', finishedAt: '', durationMs: 0, status: 'succeeded', externalRequestReference: null, error: null }, evidence: [], handoff: { invocationId: id, missionId, taskId: `task-${id}`, stage: 'validation', outcome: 'collected', evidenceIds: [], error: null } };
}

test('the evidence history is read in full once, then only rows saved since are read', async () => {
  const stored: CompletionRow[] = [];
  let head = 0, clock = 0, lag = 0;
  const reads: (number | undefined)[] = [], single: string[] = [];
  const save = (id: string, missionId: string) => { head += 1; stored.unshift({ revision: head, completion: completion(id, missionId) }); };
  const history = createCompletionHistory({
    headVersion: async () => head - lag,
    rows: async after => { reads.push(after); return structuredClone(stored.filter(row => after === undefined || row.revision > after).sort((left, right) => right.revision - left.revision)); },
    one: async id => { single.push(id); return structuredClone(stored.filter(row => row.completion.invocation.id === id).map(row => row.completion)); },
    now: () => clock, reuseMs: 1000,
  });
  const ids = (items: Completion[]) => items.map(item => item.invocation.id);
  save('a', 'm1'); save('b', 'm2');
  assert.deepEqual(ids(await history.completions()), ['b', 'a'], 'newest first, as a full read returns them');
  assert.deepEqual(reads, [undefined]);
  await history.completions();
  assert.deepEqual(reads, [undefined], 'no commit since: nothing is read');
  head += 1;
  await history.completions();
  assert.deepEqual(reads, [undefined, 2], 'a commit without a completion: only the rows above the last head are read');
  save('c', 'm1');
  assert.deepEqual(ids(await history.completions(undefined, { missionId: 'm1' })), ['c', 'a'], "one mission's completions, in order");
  assert.deepEqual(reads, [undefined, 2, 3]);
  assert.deepEqual(ids(await history.completions('a')), ['a']);
  assert.deepEqual(single, [], 'a completion already read is not fetched again');
  await history.completions('unknown');
  assert.deepEqual(single, ['unknown'], 'one not yet read comes from storage');
  const copy = await history.completions();
  copy[0].evidence.push({ id: 'changed' } as never);
  assert.equal((await history.completions())[0].evidence.length, 0, 'callers get copies');

  // Two readers at once fetch the new rows once.
  save('d', 'm1');
  const before = reads.length;
  const [first, second] = await Promise.all([history.completions(), history.completions()]);
  assert.deepEqual(ids(first), ['d', 'c', 'b', 'a']); assert.deepEqual(ids(second), ids(first));
  assert.equal(reads.length - before, 1);

  clock = 1000;
  await history.completions();
  assert.equal(reads.at(-1), undefined, 'the history is read in full again after its reuse window');

  // A head read that lags behind storage only makes the next read overlap. Nothing is listed twice.
  const fresh = createCompletionHistory({ headVersion: async () => head - lag, rows: async after => structuredClone(stored.filter(row => after === undefined || row.revision > after)), one: async () => [] });
  lag = 1;
  assert.deepEqual(ids(await fresh.completions()), ['d', 'c', 'b', 'a']);
  lag = 0;
  assert.deepEqual(ids(await fresh.completions()), ['d', 'c', 'b', 'a']);

  // A head that moves backwards (a restored journal) is read in full again.
  const fullReads = () => reads.filter(after => after === undefined).length;
  let full = fullReads();
  stored.splice(0, 1); head -= 1;
  assert.deepEqual(ids(await history.completions()), ['c', 'b', 'a']);
  assert.equal(fullReads(), full + 1);

  // A saved completion the caller expects but the history lacks is read in full once, then remembered as absent.
  stored.unshift({ revision: head - 1, completion: completion('late', 'm1') });
  full = fullReads();
  assert.deepEqual(ids(await history.completions(undefined, { missionId: 'm1', invocationIds: ['late', 'c', 'a'] })), ['c', 'late', 'a']);
  assert.equal(fullReads(), full + 1, 'the row a read missed is found by one full read');
  full = fullReads();
  await history.completions(undefined, { missionId: 'm1', invocationIds: ['never-saved'] });
  await history.completions(undefined, { missionId: 'm1', invocationIds: ['never-saved'] });
  assert.equal(fullReads(), full + 1, 'one still missing after a full read does not force another');
});

test('completion rows saved above a revision are read with their revisions, page by page', async () => {
  const queries: string[] = [];
  const records = createJournalRecords({
    query: async sql => {
      queries.push(sql);
      const page = queries.length === 1 ? Array.from({ length: 100 }, (_, index) => 400 - index) : [300];
      return { rows: page.map(revision => ({ Revision: revision, State: JSON.stringify({ completion: { invocation: { id: `inv-${revision}`, missionId: 'm1' }, evidence: [], handoff: { invocationId: `inv-${revision}` } } }) })) };
    },
    create: async () => { throw new Error('A read must not write'); },
  });
  const rows = await records.completionRows(150);
  assert.equal(rows.length, 101);
  assert.deepEqual(rows.slice(0, 2).map(row => row.revision), [400, 399]);
  assert.equal(JSON.parse(rows[0].value).invocation.id, 'inv-400');
  assert.match(queries[0], /"Operation" IN \('finish-invocation', 'rejected-attempt'\) AND "Revision" > 150 ORDER BY "Revision" DESC LIMIT 100$/);
  assert.match(queries[1], /AND "Revision" > 150 AND "Revision" < 301 ORDER BY/);
  await assert.rejects(() => records.completionRows(Number.NaN), { code: 'invalid_arguments' });
});

test('the incremental completion read runs through the NoCodeBackend adapter', async () => {
  const database = journalDatabase();
  const { records } = openedJournal(database);
  const writer = records();
  const commit = (version: number, id?: string) => { const saved = seedCommit(); saved.version = version; if (id) saved.completion = completion(id, 'm1'); return JSON.stringify(saved); };
  await writer.append(1, 'finish-invocation', commit(1, 'inv-1'), 'inv-1');
  await writer.append(2, 'save-workspace', commit(2), 'workspace');
  await writer.append(3, 'finish-invocation', commit(3, 'inv-3'), 'inv-3');
  await writer.append(4, 'rejected-attempt', commit(4, 'inv-4'), 'inv-4');
  const reader = records();
  assert.deepEqual((await reader.completionRows()).map(row => row.revision), [4, 3, 1]);
  database.requests.length = 0;
  assert.deepEqual((await reader.completionRows(1)).map(row => row.revision), [4, 3]);
  assert.deepEqual((await reader.completionRows(3)).map(row => JSON.parse(row.value).invocation.id), ['inv-4']);
  const reads = database.requests.filter(request => request.includes('/read/runtime_journal') && request.includes('operation='));
  assert(reads.length > 0 && reads.every(request => /revision%5Bgt%5D=\d+|revision\[gt\]=\d+/.test(request)), 'each completion read asks only for rows above the revision');
});

test('the production journal reads a new completion after a commit without reading the whole history again', async () => {
  const keys = ['TEABLE_API_URL', 'TEABLE_APP_TOKEN', 'NOCODEBACKEND_API_KEY', 'NCB_SECRET_KEY', 'NCB_INSTANCE', 'NCB_DATA_API_URL'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, { TEABLE_API_URL: 'https://teable.example.invalid', TEABLE_APP_TOKEN: 'controlled-native-token', NOCODEBACKEND_API_KEY: NCB_TEST_SECRET });
  const database = journalDatabase();
  await seedJournal(database, seedCommit());
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (new URL(String(url)).hostname === 'data.tracegrid.ai') return database.fetch(url, init); throw new Error(`Unexpected request to ${new URL(String(url)).hostname}`); };
  try {
    await withConductorScope(traceGridCaller(administrator), async () => {
      assert.deepEqual(await teableJournal.completions(), []);
      const head = await teableJournal.head();
      await teableJournal.append({ ...head, version: head.version + 1, commitId: randomUUID(), completion: completion('inv-new', 'mission-1') }, 'finish-invocation', 'inv-new');
      database.requests.length = 0;
      const read = await teableJournal.completions(undefined, { missionId: 'mission-1', invocationIds: ['inv-new'] });
      assert.deepEqual(read.map(item => item.invocation.id), ['inv-new']);
      const completionReads = database.requests.filter(request => request.includes('/read/runtime_journal') && request.includes('operation='));
      assert(completionReads.length > 0 && completionReads.every(request => /revision%5Bgt%5D=\d+|revision\[gt\]=\d+/.test(request)), 'only rows saved since the last read are fetched');
      assert.deepEqual((await teableJournal.completions('inv-new')).map(item => item.invocation.id), ['inv-new']);
    });
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
