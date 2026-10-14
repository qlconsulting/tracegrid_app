import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createSessionWorkspaceJournal, savedSessionWorkspaces, withWorkspaceSession } from '../lib/tracegrid/runtime/session-workspace';
import { initialWorkspace, workspaceSchema, type Commit, type Journal, type RuntimeState } from '../lib/tracegrid/runtime/persistence-types';
import { workspaceSessionKey, newWorkspaceSessionNonce } from '../lib/tracegrid/workspace-session';
import { activeConductorRun } from '../lib/tracegrid/conductor-surface';
import { traceGridCaller } from '../lib/tracegrid/conductor/auth';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import { createMissionHandlers } from '../lib/tracegrid/conductor/local-handler';
import { createInteractiveConductor } from '../lib/tracegrid/conductor/interactive';
import { createRecoverableJournal } from '../lib/tracegrid/runtime/reconciliation';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import { deploymentConfiguration } from '../lib/tracegrid/runtime/deployment';
import { seedCommit } from './storage-fixtures';
import type { Mission } from '../lib/tracegrid/intelligence-types';
import { administrator } from './runtime-fixtures';

const caller = traceGridCaller(administrator);
const mission: Mission = { ...structuredClone(initialWorkspace.draft), features:{evidence:true},name: 'Saved session mission', description: 'Review public records and preserve the evidence for this mission.', focus: ['Corporate'], keywords: ['public filing'], sourceScope: { mode: 'selected' as const, sources: ['web' as const], explicit: true } };
function database() {
  const rows: Commit[] = [seedCommit()]; let fail = false;
  const journal: Journal = {
    async head() { return structuredClone(rows.at(-1)!); },
    async append(commit) { if (fail || commit.version !== rows.at(-1)!.version + 1) throw new Error('Controlled append failure'); rows.push(structuredClone(commit)); },
    async completions() { return rows.flatMap(row => row.completion ? [row.completion] : []); },
  };
  return { rows, journal, store: (session: string | null) => createDurableStore(createSessionWorkspaceJournal(journal, async () => session)), get state() { return rows.at(-1)!.state; }, set fail(value: boolean) { fail = value; } };
}
async function start(store: ReturnType<ReturnType<typeof database>['store']>) {
  return store.conductorBegin(caller, randomUUID(), 'controlled-body', localMissionInput(mission), mission, (await store.workspace(administrator)).revision);
}

test('every sign-in nonce starts a distinct workspace even when native tokens are identical', () => {
  const a = newWorkspaceSessionNonce(), b = newWorkspaceSessionNonce();
  assert.notEqual(a, b);
  assert.notEqual(workspaceSessionKey('authenticated-token', a), workspaceSessionKey('authenticated-token', b));
  assert.notEqual(workspaceSessionKey('authenticated-token', a), workspaceSessionKey('different-token', a));
  assert.equal(workspaceSessionKey('authenticated-token', a), workspaceSessionKey('authenticated-token', a));
  assert.match(workspaceSessionKey('authenticated-token'), /^[a-f0-9]{64}$/);
});

test('fresh login reads are blank without archiving, resetting or cancelling the legacy mission', async () => {
  const db = database(); const legacy = db.store(null); const { record } = await start(legacy);
  const before = structuredClone(db.state), count = db.rows.length;
  const fresh = db.store('session-new');
  assert.deepEqual(await fresh.workspace(administrator), initialWorkspace);
  const registry = await fresh.registry(administrator);
  assert.equal(registry.activeMissionId, null);
  assert(registry.missions.some(item => item.id === record.run.id));
  assert.equal(activeConductorRun(registry), undefined, 'One saved mission must not become active by fallback');
  assert.deepEqual(db.state, before); assert.equal(db.rows.length, count);
  assert((await fresh.workspaceHistory(administrator)).archives.some(item => item.missionId === record.run.id));
});

test('same-session reload restores its own draft; another login stays empty and history retains the draft', async () => {
  const db = database(); const a = db.store('session-a');
  await a.saveWorkspace({ draft: { ...initialWorkspace.draft, name: 'Session A draft' } }, administrator, 0);
  assert.equal((await db.store('session-a').workspace(administrator)).draft.name, 'Session A draft');
  const b = db.store('session-b');
  assert.deepEqual(await b.workspace(administrator), initialWorkspace);
  assert((await b.workspaceHistory(administrator)).archives.some(item => item.workspace.draft.name === 'Session A draft'));
  assert.deepEqual(db.state.workspace, initialWorkspace);
  assert.equal('workspaceScope' in db.state, false, 'Request projection metadata must never enter durable storage');
});

test('simultaneous browser sessions retain independent revisions and drafts under CAS retries', async () => {
  const db = database(); const a = db.store('session-a'), b = db.store('session-b');
  await Promise.all([
    a.saveWorkspace({ draft: { ...initialWorkspace.draft, name: 'A' } }, administrator, 0),
    b.saveWorkspace({ draft: { ...initialWorkspace.draft, name: 'B' } }, administrator, 0),
  ]);
  assert.equal((await a.workspace(administrator)).draft.name, 'A');
  assert.equal((await b.workspace(administrator)).draft.name, 'B');
  await assert.rejects(() => a.saveWorkspace({ draft: mission }, administrator, 0), { code: 'task_busy' });
  assert.equal((await b.workspace(administrator)).revision, 1);
});

test('new sessions can start a distinct mission while earlier sessions keep their mission and reservations', async () => {
  const db = database(); const a = db.store('session-a'), b = db.store('session-b');
  const first = await start(a); await a.conductorClaimStep(caller, first.record.run.id, randomUUID());
  const original = structuredClone(db.state.conductorRuns![0]);
  const second = await start(b);
  assert.equal(first.record.workspaceSessionId, 'session-a');
  assert.equal(second.record.workspaceSessionId, 'session-b');
  assert.notEqual(first.record.run.id, second.record.run.id);
  assert.equal((await a.workspace(administrator)).activeMissionId, first.record.run.id);
  assert.equal((await b.workspace(administrator)).activeMissionId, second.record.run.id);
  assert.deepEqual(db.state.conductorRuns![0], original);
});

test('explicitly closing an older mission clears only its original workspace and preserves the new draft', async () => {
  const db = database(); const a = db.store('session-a'), b = db.store('session-b');
  const { record } = await start(a);
  await b.saveWorkspace({ draft: { ...initialWorkspace.draft, name: 'New-session work' } }, administrator, 0);
  const beforeB = await b.workspace(administrator);
  await withWorkspaceSession(record.workspaceSessionId!, () => b.conductorCancel(caller, record.run.id, administrator));
  assert.equal((await a.workspace(administrator)).activeMissionId, null);
  assert.deepEqual(await b.workspace(administrator), beforeB);
  assert.equal(db.state.conductorRuns![0].lifecycle?.status, 'Cancelled');
  assert(db.state.workspaceHistory?.some(item => item.missionId === record.run.id));
});

test('closing a legacy mission cannot reset a newer session workspace', async () => {
  const db = database(); const { record } = await start(db.store(null)); const fresh = db.store('session-new');
  await fresh.saveWorkspace({ draft: { ...initialWorkspace.draft, name: 'Keep this draft' } }, administrator, 0);
  await withWorkspaceSession(null, () => fresh.conductorCancel(caller, record.run.id, administrator));
  assert.equal(db.state.workspace.activeMissionId, null);
  assert.equal((await fresh.workspace(administrator)).draft.name, 'Keep this draft');
});

test('failed session persistence changes neither its draft nor another session', async () => {
  const db = database(); const a = db.store('session-a');
  await a.saveWorkspace({ draft: { ...initialWorkspace.draft, name: 'Saved' } }, administrator, 0);
  const before = structuredClone(db.state); db.fail = true;
  await assert.rejects(() => db.store('session-b').saveWorkspace({ draft: mission }, administrator, 0), { code: 'storage_unavailable' });
  assert.deepEqual(db.state, before);
  assert.equal((await a.workspace(administrator)).draft.name, 'Saved');
});

test('mission history GET uses the selected mission workspace without adopting it or writing', async () => {
  const db = database(); const a = db.store('session-a');
  await a.saveWorkspace({ draft: mission }, administrator, 0);
  const { record } = await start(a); const b = db.store('session-b');
  const service = createInteractiveConductor({ store: b, clients: {} as never, adapters: {} as never });
  const handlers = createMissionHandlers({ authenticate: async () => administrator, store: b, service });
  const count = db.rows.length;
  const response = await handlers.GET(new Request(`https://app.test/api/missions?runId=${record.run.id}`));
  assert.equal(response.status, 200);
  const viewed = await response.json();
  assert.equal(viewed.run.id, record.run.id); assert.equal(viewed.workspaceRevision, 2);
  assert.deepEqual(await b.workspace(administrator), initialWorkspace);
  assert.equal(db.rows.length, count);
  const forbidden = createMissionHandlers({ authenticate: async () => ({ ...administrator, subject: 'recForeignOwner' }), store: b, service });
  assert.equal((await forbidden.GET(new Request(`https://app.test/api/missions?runId=${record.run.id}`))).status, 404);
});

test('saved session workspaces list only sessions with real work, regardless of stored key order', () => {
  const blank = workspaceSchema.parse({ ...structuredClone(initialWorkspace), revision: 3 });
  const edited = workspaceSchema.parse({ ...structuredClone(initialWorkspace), draft: { ...structuredClone(initialWorkspace.draft), name: 'Harbor watch' } });
  const state = { sessionWorkspaces: { blank: { workspace: blank, updatedAt: '2026-10-03T19:13:02.540Z' }, edited: { workspace: edited, updatedAt: '2026-10-03T19:14:00.000Z' } } } as unknown as RuntimeState;
  assert.deepEqual(savedSessionWorkspaces(state).map(record => record.id), ['session-edited']);
});

test('a result held back during a sign-in session is saved, in that session, by its next save', async () => {
  const db = database();
  const recovery = createRecoverableJournal(db.journal, () => deploymentConfiguration({ TRACEGRID_TEABLE_MODE: 'TEABLE_CLOUD', TRACEGRID_DEGRADED_PERSISTENCE: 'retain-memory' }));
  const store = createDurableStore(createSessionWorkspaceJournal(recovery.journal, async () => 'session-a'));
  const first = await start(store);
  db.fail = true;
  await assert.rejects(() => store.conductorCancel(caller, first.record.run.id, administrator));
  assert.equal((await recovery.status()).pending.length, 1);
  db.fail = false;
  // The held cancellation is saved before the next change reads state, so a revision read before it is refused, not overwritten.
  await assert.rejects(() => start(store), { status: 409 });
  assert.equal(db.state.conductorRuns?.find(item => item.run.id === first.record.run.id)?.run.status, 'cancelled');
  assert.equal(db.state.sessionWorkspaces?.['session-a']?.workspace.activeMissionId, null);
  const second = await start(store);
  assert.equal(db.state.sessionWorkspaces?.['session-a']?.workspace.activeMissionId, second.record.run.id);
  assert.equal((await recovery.status()).pending.length, 0);
});

test('a save that storage did not answer is sent again through a sign-in session and lands once', async () => {
  for (const landed of [false, true]) {
    const rows: Commit[] = [seedCommit()], sent: Commit[] = [];
    let silent = 1;
    const journal: Journal = {
      async head() { return structuredClone(rows.at(-1)!); },
      async committed(version) { return rows.find(row => row.version === version)?.commitId ?? null; },
      async append(commit) {
        sent.push(structuredClone(commit));
        // Unanswered: either nothing was applied, or the commit landed and only its answer was lost.
        if (silent-- > 0) { if (landed) rows.push(structuredClone(commit)); throw Object.assign(new RuntimeFailure('storage_unavailable', 'NoCodeBackend journal storage rejected the request.', 503), { unanswered: true }); }
        if (commit.version !== rows.at(-1)!.version + 1) throw new Error('Controlled append failure');
        rows.push(structuredClone(commit));
      },
      async completions() { return []; },
    };
    const store = createDurableStore(createSessionWorkspaceJournal(journal, async () => 'session-a'));
    await store.saveWorkspace({ draft: { ...mission, name: 'Saved once in its session' } }, administrator);
    assert.equal(sent.length, landed ? 1 : 2, `landed ${landed}`);
    assert(sent.every(commit => commit.commitId === sent[0].commitId));
    assert.equal(rows.length, 2, `landed ${landed}`);
    assert.equal(rows[1].state.sessionWorkspaces?.['session-a']?.workspace.draft.name, 'Saved once in its session');
    assert.equal(rows[1].state.workspace.draft.name, rows[0].state.workspace.draft.name);
  }
});
