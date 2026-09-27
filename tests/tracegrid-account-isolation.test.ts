import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Identity } from '../lib/tracegrid/runtime/contracts';
import { initialWorkspace, type Commit, type Journal, type RuntimeState } from '../lib/tracegrid/runtime/persistence-types';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';

const customer: Identity = { subject: 'recCustomerCasey01', email: 'casey@example.com', role: 'user' };
const otherCustomer = 'recCustomerRiley02';
const now = '2026-09-27T00:00:00.000Z';
const later = '2099-01-01T00:00:00.000Z';
const caller = (subject: string) => ({ appId: 'tracegrid', baseId: 'tracegrid-local', subject: `tracegrid-user:${subject}` });
const run = (id: string, subject: string) => ({ caller: caller(subject), run: { id, status: 'completed', stages: [], blockers: [], updatedAt: now }, deadline: later });

function store() {
  const rows: Commit[] = [seedCommit()];
  const state = rows[0].state as RuntimeState;
  state.conductorRuns = [run('conductor_casey', customer.subject), run('conductor_riley', otherCustomer), run('conductor_admin', administrator.subject)] as unknown as RuntimeState['conductorRuns'];
  state.missions = [...state.missions, ...['conductor_casey', 'conductor_riley', 'conductor_admin'].map(id => ({ ...state.missions[0], id, name: id, authorizedSubjects: [] }))];
  state.sourceRetrievals = ['retrieval_casey', 'retrieval_riley'].map((id, index) => ({ id, caller: caller(index ? otherCustomer : customer.subject), settled: true, response: { protocol: 'stratsight-conductor-v1', requestId: id, status: 'completed', attempts: [], blockers: [] } })) as unknown as RuntimeState['sourceRetrievals'];
  state.workspaceHistory = [customer.subject, otherCustomer, administrator.subject].map(actor => ({ id: `archive-${actor}`, at: now, actor, reason: 'New mission workspace', workspace: structuredClone(initialWorkspace) }));
  state.workspaceAudits = [customer.subject, otherCustomer].map(actor => ({ id: `audit-${actor}`, type: 'workspace-reset' as const, at: now, actor, message: 'Saved draft to workspace history.' }));
  state.sessionWorkspaces = { 'riley-session': { workspace: { ...structuredClone(initialWorkspace), draft: { ...structuredClone(initialWorkspace.draft), name: 'Riley private draft' } }, updatedAt: now } };
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { rows.push(structuredClone(commit)); }, async completions() { return []; } };
  return createDurableStore(journal);
}

test('a customer sees only the runs, retrievals, and missions that belong to that account', async () => {
  const durable = store();
  const own = await durable.registry(customer);
  assert.deepEqual((own.conductorRuns ?? []).map(item => item.id), ['conductor_casey']);
  assert.deepEqual(own.missions.map(item => item.id).filter(id => id.startsWith('conductor_')), ['conductor_casey']);
  assert.equal(JSON.stringify(own.sourceRetrievals).includes('retrieval_casey'), true);
  assert.equal(JSON.stringify(own).includes('retrieval_riley') || JSON.stringify(own).includes('conductor_riley'), false);
  const everything = await durable.registry(administrator);
  assert.deepEqual((everything.conductorRuns ?? []).map(item => item.id).sort(), ['conductor_admin', 'conductor_casey', 'conductor_riley']);
  assert.equal(JSON.stringify(everything.sourceRetrievals).includes('retrieval_riley'), true);
});

test('a customer sees only that account\'s workspace history, and never another sign-in session', async () => {
  const durable = store();
  const own = await durable.workspaceHistory(customer);
  assert.deepEqual(own.archives.map(item => item.id), [`archive-${customer.subject}`]);
  assert.deepEqual(own.audits.map(item => item.id), [`audit-${customer.subject}`]);
  assert.equal(JSON.stringify(own).includes('Riley private draft'), false);
  const everything = await durable.workspaceHistory(administrator);
  assert.ok(everything.archives.some(item => JSON.stringify(item).includes('Riley private draft')));
  assert.equal(everything.archives.filter(item => item.id.startsWith('archive-')).length, 3);
});

test('configuration stays with the administrator while a customer can still prepare a mission', async () => {
  const durable = store();
  await assert.rejects(() => durable.agentConfigurations(customer), { code: 'permission_denied' });
  assert.ok((await durable.missionAgentConfigurations(customer)).length > 0);
  await assert.rejects(() => durable.missionAgentConfigurations({ ...customer, role: 'worker' }), { code: 'permission_denied' });
});
