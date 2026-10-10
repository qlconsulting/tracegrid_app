import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { continuableLapse, projectedRun } from '../lib/tracegrid/conductor/store';
import { DRIVE_START_WINDOW_MS, DRIVE_STEP_LIMIT, backgroundEligible, driveSteps, preparationEligible } from '../lib/tracegrid/conductor/background-runner';
import { preApprovalCollectionStatus } from '../lib/tracegrid/collection-status';
import { STEP_WINDOW_RENEWALS } from '../lib/tracegrid/conductor/contracts';
import { beginReview, owner, ownerCaller, planEnvironment } from './plan-review-fixtures';

async function claimedRun() {
  const env = planEnvironment();
  const id = await beginReview(env);
  const claimed = await env.store.conductorClaimStep(ownerCaller, id, randomUUID());
  assert.equal(claimed.acquired, true);
  return { env, id, claimed: claimed.record };
}
const record = (env: ReturnType<typeof planEnvironment>, id: string) => env.state.conductorRuns!.find(item => item.run.id === id)!;

test('a claimed step gets fresh windows before a model call, at most the bounded number of times', async () => {
  const { env, id, claimed } = await claimedRun();
  const first = Date.parse(claimed.deadline);
  for (let index = 0; index < STEP_WINDOW_RENEWALS; index += 1) {
    const renewed = await env.store.conductorRenewStep(ownerCaller, id, claimed.token, claimed.run);
    assert.ok(renewed && Date.parse(renewed.deadline) >= first);
  }
  assert.equal(await env.store.conductorRenewStep(ownerCaller, id, claimed.token, claimed.run), undefined);
  assert.equal(record(env, id).workflow!.activeCommand!.renewals, STEP_WINDOW_RENEWALS);
  await assert.rejects(env.store.conductorRenewStep(ownerCaller, id, randomUUID(), claimed.run), /reservation changed/);
});

test('a lapsed step continues only when it started no work and nothing is running', async () => {
  const { env, id } = await claimedRun();
  const saved = record(env, id), after = Date.parse(saved.deadline) + 16000;
  assert.equal(continuableLapse(env.state, saved, Date.parse(saved.deadline) + 1000), false, 'a late process still has its grace period');
  assert.equal(continuableLapse(env.state, saved, after), true);
  const started = { ...env.state, cognitiveRuns: [{ id: 'c1', subject: 's', agentId: 'a1', missionId: id, status: 'failed', startedAt: new Date(Date.parse(saved.deadline) - 5000).toISOString(), method: {}, review: {} } as never] };
  assert.equal(continuableLapse(started, saved, after), false, 'work that started in the lapsed window is never repeated');
  const running = { ...env.state, cognitiveRuns: [{ id: 'c2', subject: 's', agentId: 'a1', missionId: id, status: 'running', startedAt: '2000-01-01T00:00:00.000Z', method: {}, review: {} } as never] };
  assert.equal(continuableLapse(running, saved, after), false);
  assert.equal(continuableLapse(env.state, { ...saved, cancellation: { at: 'now' } as never }, after), false);
});

test('a continuing step reads as continuing, never as an expired lease awaiting reconciliation', async () => {
  const { env, id } = await claimedRun();
  const saved = structuredClone(record(env, id));
  saved.deadline = new Date(Date.now() - 20000).toISOString();
  saved.run.stages = saved.run.stages.map(stage => stage.id === 'planning' ? { ...stage, status: 'running' } : stage);
  const continuing = projectedRun(saved, env.state);
  assert.notEqual(continuing.status, 'indeterminate');
  assert.equal(continuing.stages.find(stage => stage.id === 'planning')!.detail, 'Continuing in a new step window.');
  assert.ok(!continuing.blockers.some(item => item.includes('lease') || item.includes('reconciled')));
  assert.equal(projectedRun(saved).status, 'indeterminate', 'without saved operation state the projection stays conservative');
});

test('the server continues preparation only for the owner after Mission Conductor curation, and never past plan approval', async () => {
  const env = planEnvironment();
  const id = await beginReview(env);
  const saved = record(env, id);
  assert.equal(saved.conductorSpecification?.status, 'accepted');
  assert.equal(preparationEligible(saved), true);
  assert.equal(backgroundEligible(saved), false);
  assert.equal(preparationEligible({ ...saved, conductorSpecification: { ...saved.conductorSpecification!, status: 'choice' } as never }), false);
  assert.equal(preparationEligible({ ...saved, run: { ...saved.run, status: 'blocked' } }), false, 'a blocked step is never retried by the runner');
  assert.equal(preparationEligible({ ...saved, workflow: { ...saved.workflow!, step: 'plan-review' } }), false, 'plan approval stays a human stop');
  assert.equal(preparationEligible({ ...saved, workflow: { ...saved.workflow!, activeCommand: { id: 'x', until: saved.deadline } } }), false);
});

test('collection shows the saved planning phase instead of empty counts before approval', () => {
  const stages = [{ id: 'planning', label: 'Planning', status: 'running' }] as never;
  const run = (patch: object) => ({ id: 'conductor_1', requestId: 'r', status: 'planning', createdAt: '', updatedAt: '', stages, agents: [], blockers: [], ...patch }) as never;
  assert.deepEqual(preApprovalCollectionStatus(run({}), 0), { requirements: 'Plan in preparation', assets: 'Assigned after you approve the plan' });
  assert.equal(preApprovalCollectionStatus(run({ agents: [{ id: 'a2', name: 'Planning Agent', task: '', expertise: [], status: 'Draft saved for Conductor review', toolIds: [] }] }), 0)?.requirements, 'Draft plan under Mission Conductor review');
  assert.equal(preApprovalCollectionStatus(run({ stages: [{ id: 'planning', label: 'Planning', status: 'pending', detail: 'Waiting for explicit owner plan acceptance on Collection.' }] }), 0)?.requirements, 'Plan ready for your approval');
  assert.equal(preApprovalCollectionStatus(run({}), 2), undefined, 'real assignments are shown as saved');
  assert.equal(preApprovalCollectionStatus(run({ status: 'failed' }), 0), undefined);
});

test('a records view of several missions does not throw or set a mission outcome to Blocked', async () => {
  const env = planEnvironment();
  const id = await beginReview(env);
  const current = record(env, id);
  const lapsed = structuredClone(current);
  lapsed.run = { ...lapsed.run, id: 'conductor_older', requestId: 'older-request', status: 'planning' };
  lapsed.deadline = new Date(Date.now() - 20000).toISOString();
  lapsed.lifecycle = undefined;
  lapsed.workflow = { ...lapsed.workflow!, step: 'define-conductor', activeCommand: { id: 'lapsed-command', until: lapsed.deadline } };
  env.state.conductorRuns!.unshift(lapsed);
  const before = env.state.conductorRuns!.map(item => ({ id: item.run.id, status: item.run.status, lifecycle: item.lifecycle?.status ?? null }));
  const registry = await env.store.registry(owner);
  const after = env.state.conductorRuns!.map(item => ({ id: item.run.id, status: item.run.status, lifecycle: item.lifecycle?.status ?? null }));
  assert.deepEqual(after, before);
  assert.ok(after.every(item => item.lifecycle !== 'Blocked'));
  assert.equal(registry.conductorRuns?.length, 2);
  assert.ok(registry.conductorRuns?.some(run => run.id === 'conductor_older' && run.status !== 'blocked'));
});

test('a drive runs steps back to back, stops when the run needs nothing, and starts no step that could outlast the cron', async () => {
  let clock = 0, calls = 0;
  assert.equal(await driveSteps(async () => ++calls < 3, () => clock), 3);
  calls = 0; assert.equal(await driveSteps(async () => { calls++; clock += 200000; return true; }, () => clock), 3);
  assert.ok(DRIVE_START_WINDOW_MS + 330000 + 60000 < 900000);
  clock = 0; assert.equal(await driveSteps(async () => true, () => clock), DRIVE_STEP_LIMIT);
  const ids = new Set<string>(); await driveSteps(async id => { ids.add(id); return ids.size < 5; }, () => 0); assert.equal(ids.size, 5);
});