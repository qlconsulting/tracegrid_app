import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { continuableLapse, INTERRUPTED_EXECUTION, projectedRun } from '../lib/tracegrid/conductor/store';
import { DRIVE_START_WINDOW_MS, DRIVE_STEP_LIMIT, backgroundEligible, discussionReleaseEligible, driveSteps, preparationEligible, specificationReleaseEligible } from '../lib/tracegrid/conductor/background-runner';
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
  assert.equal(continuableLapse(started, saved, after), true, 'a settled operation does not block a new execution');
  const running = { ...env.state, cognitiveRuns: [{ id: 'c2', subject: 's', agentId: 'a1', missionId: id, status: 'running', startedAt: '2000-01-01T00:00:00.000Z', method: {}, review: {} } as never] };
  assert.equal(continuableLapse(running, saved, after), false, 'a running reservation stays unsettled until it is saved as interrupted');
  const uncertain = { ...env.state, invocations: [{ id: 'i1', missionId: id, status: 'indeterminate', startedAt: '2000-01-01T00:00:00.000Z' } as never] };
  assert.equal(continuableLapse(uncertain, saved, after), false, 'an uncertain provider outcome is never treated as settled');
  assert.equal(continuableLapse(env.state, { ...saved, cancellation: { at: 'now' } as never }, after), false);
});

test('an expired execution lease becomes a settled interrupted outcome and a new execution can be reserved without replaying it', async () => {
  const { env, id } = await claimedRun();
  const saved = record(env, id);
  const expiredCommand = saved.workflow!.activeCommand!.id;
  const cognitiveId = randomUUID();
  const startedAt = new Date().toISOString();
  saved.deadline = new Date(Date.now() - 20000).toISOString();
  saved.workflow!.activeCommand = { ...saved.workflow!.activeCommand!, until: saved.deadline };
  saved.run.agents = [{ id: 'a1', name: 'Mission Conductor', task: 'Prepare the mission', expertise: [], status: 'Generating AxiomForge specification', toolIds: [] }];
  env.state.cognitiveRuns = [{ id: cognitiveId, subject: ownerCaller.subject, agentId: 'a1', missionId: id, status: 'running', startedAt, method: { family: 'conductor:specify' }, review: {} } as never];
  assert.equal(preparationEligible(saved, env.state), true);
  // The next claim settles the running reservation and continues, so the lapsed step is shown as continuing, not as needing reconciliation.
  const projected = projectedRun(saved, env.state);
  assert.equal(projected.status, saved.run.status);
  assert.ok(!projected.blockers.some(item => item.includes('reconciled')));
  const claimed = await env.store.conductorClaimStep(ownerCaller, id, randomUUID());
  assert.equal(claimed.acquired, true);
  const settled = env.state.cognitiveRuns!.find(item => item.id === cognitiveId)!;
  assert.equal(settled.status, 'failed');
  assert.equal(settled.error, INTERRUPTED_EXECUTION);
  assert.equal(env.state.cognitiveRuns!.filter(item => item.id === cognitiveId).length, 1);
  const next = record(env, id);
  assert.notEqual(next.workflow!.activeCommand!.id, expiredCommand);
  assert.equal(next.workflow!.lapsedCommands?.some(item => item.id === expiredCommand), true);
  assert.equal(next.run.agents.find(agent => agent.id === 'a1')?.status, 'Interrupted before a result was saved');
  assert.equal(projectedRun(next, env.state).status, next.run.status);
  assert.ok(!projectedRun(next, env.state).blockers.some(item => item.includes('reconciled')));
  const replay = await env.store.conductorClaimStep(ownerCaller, id, randomUUID());
  assert.equal(replay.acquired, false);
  assert.equal(env.state.cognitiveRuns!.length, 1);
  assert.equal(env.state.cognitiveRuns![0].status, 'failed');
});

test('an uncertain provider reservation is not settled or replayed when the execution lease expires', async () => {
  const { env, id } = await claimedRun();
  const saved = record(env, id);
  const commandId = saved.workflow!.activeCommand!.id;
  saved.deadline = new Date(Date.now() - 20000).toISOString();
  saved.workflow!.activeCommand = { ...saved.workflow!.activeCommand!, until: saved.deadline };
  const invocation = { id: 'provider-call', missionId: id, taskId: 'task-1', status: 'indeterminate', startedAt: new Date().toISOString(), error: { code: 'timeout', message: 'The provider outcome is unknown.' } } as never;
  env.state.invocations.push(invocation);
  assert.equal(preparationEligible(saved, env.state), false);
  const claimed = await env.store.conductorClaimStep(ownerCaller, id, randomUUID());
  assert.equal(claimed.acquired, false);
  assert.equal(env.state.invocations[0].status, 'indeterminate');
  assert.equal(env.state.invocations.length, 1);
  assert.equal(record(env, id).workflow!.activeCommand!.id, commandId);
});

test('an expired plan discussion is saved as not applied and does not accept the plan', async () => {
  const { env, id } = await claimedRun();
  const saved = record(env, id);
  const commandId = saved.workflow!.activeCommand!.id;
  saved.deadline = new Date(Date.now() - 20000).toISOString();
  saved.workflow = { ...saved.workflow!, step: 'plan-review', activeCommand: { ...saved.workflow!.activeCommand!, until: saved.deadline }, review: { revision: 1, digest: 'd', scopeDigest: 's', createdAt: saved.run.createdAt, plan: { tasks: [], gaps: [], blockers: [] }, analyticAssignment: [], toolBindings: [], messages: [{ commandId, role: 'user', text: 'Narrow the sources', at: saved.run.createdAt, revision: 1 }] } as never };
  assert.equal(discussionReleaseEligible(saved, env.state), true);
  assert.equal(preparationEligible(saved, env.state), false);
  assert.equal(backgroundEligible(saved, env.state), false);
  const claimed = await env.store.conductorClaimStep(ownerCaller, id, randomUUID());
  assert.equal(claimed.acquired, false);
  const next = record(env, id);
  assert.equal(next.workflow!.activeCommand, undefined);
  assert.equal(next.workflow!.step, 'plan-review');
  assert.equal(next.workflow!.review?.accepted, undefined);
  assert.equal(next.workflow!.review?.pending?.kind, 'generation-failed');
  assert.match(next.workflow!.review?.messages.at(-1)?.text ?? '', /not applied/);
  assert.equal(next.run.status, 'planning');
});

test('an expired specification reservation is closed as interrupted and is not generated again', async () => {
  const { env, id } = await claimedRun();
  const saved = record(env, id);
  const cognitiveId = randomUUID();
  saved.deadline = new Date(Date.now() - 20000).toISOString();
  saved.workflow!.activeCommand = { ...saved.workflow!.activeCommand!, until: saved.deadline };
  saved.conductorSpecification = { ...saved.conductorSpecification!, status: 'generating' };
  env.state.cognitiveRuns = [{ id: cognitiveId, subject: ownerCaller.subject, agentId: 'a1', missionId: id, status: 'running', startedAt: new Date().toISOString(), method: { family: 'conductor:generate' }, review: {} } as never];
  assert.equal(specificationReleaseEligible(saved, env.state), true);
  const claimed = await env.store.conductorClaimStep(ownerCaller, id, randomUUID());
  assert.equal(claimed.acquired, false);
  const next = record(env, id);
  assert.equal(next.conductorSpecification?.status, 'failed');
  assert.equal(next.conductorSpecification?.error, INTERRUPTED_EXECUTION);
  assert.equal(next.workflow!.activeCommand, undefined);
  assert.equal(next.workflow!.step, 'define-conductor');
  assert.equal(env.state.cognitiveRuns!.length, 1);
  assert.equal(env.state.cognitiveRuns![0].id, cognitiveId);
  assert.equal(env.state.cognitiveRuns![0].status, 'failed');
});

test('the 15 seconds after a deadline still show the live step, and that step can save its result but cannot start another call', async () => {
  const { env, id } = await claimedRun();
  const saved = record(env, id);
  saved.deadline = new Date(Date.now() - 5000).toISOString();
  saved.workflow!.activeCommand = { ...saved.workflow!.activeCommand!, until: saved.deadline };
  const within = projectedRun(saved, env.state);
  assert.notEqual(within.status, 'indeterminate');
  assert.ok(!within.blockers.some(item => item.includes('exceeded its bound')));
  const kept = await env.store.conductorSave(ownerCaller, id, saved.token, structuredClone(saved.run));
  assert.equal(kept.status, saved.run.status);
  await assert.rejects(() => env.store.conductorRenewStep(ownerCaller, id, saved.token, kept), /bounded submission has ended/);
  await assert.rejects(() => env.store.conductorTask(ownerCaller, id, saved.token, 'a3', 'tool', {}), /bounded submission has ended/);
  record(env, id).deadline = new Date(Date.now() - 20000).toISOString();
  await assert.rejects(() => env.store.conductorSave(ownerCaller, id, saved.token, kept), /bounded submission has ended/);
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