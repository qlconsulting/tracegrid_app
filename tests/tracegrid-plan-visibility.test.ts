import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { collectionRefinements } from '../lib/tracegrid/conductor/gap-refinements';
import { acceptedPlan } from '../lib/tracegrid/conductor/plan-review';
import { acceptReview, beginReview, owner, ownerCaller, planEnvironment, toReview } from './plan-review-fixtures';

const ukraineGaps = [
  'Facebook, X, Bluesky, Snapchat, Pinterest, and Twitch are unassigned.',
  'LINE has no source route.',
  'Mastodon, Weibo, and VK have only broad discovery.',
  'The plan already has eight tasks.',
  'Recovery options were considered but not executed.',
];

test('each recorded coverage gap gets one catalog refinement and the eight-task proposal stays visible', () => {
  const plan = {
    tasks: [
      { agentId: 'a3', toolId: 'news', task: 'Collect the latest Ukraine war reporting from public news pages.', sources: ['us-media', 'foreign-media', 'web'] as const },
      { agentId: 'a4', toolId: 'social', task: 'Monitor public social signals on the Ukraine war.', sources: ['reddit', 'youtube'] as const },
    ],
    gaps: ukraineGaps,
    blockers: [],
  };
  const items = collectionRefinements(plan, { mode: 'selected', sources: ['us-media', 'foreign-media', 'web', 'reddit', 'youtube', 'facebook', 'x', 'bluesky', 'snapchat', 'pinterest', 'twitch', 'line', 'mastodon', 'weibo', 'vk'] });
  const text = items.map(item => `${item.gap} ${item.proposal}`).join('\n');
  assert.match(text, /Signal Monitor/);
  assert.match(text, /LINE has no source route/);
  assert.match(text, /cannot be collected/);
  assert.match(text, /broad web collector/);
  assert.match(text, /ninth task/);
  assert.match(text, /not replayed/);
  assert.equal(new Set(items.map(item => item.id)).size, items.length);
  assert.doesNotMatch(text, /https?:\/\//);
});

test('the unaccepted plan is visible and only acceptance releases collection', async () => {
  let toolId = '';
  const env = planEnvironment(phase => phase === 'plan' ? { tasks: [{ agentId: 'agent-1', toolId, task: 'Collect the latest public reporting for this mission.', sources: ['web'] }], gaps: ukraineGaps, blockers: [] } : undefined);
  toolId = env.state.tools[0].id;
  const id = await beginReview(env);
  const view = await toReview(env, id);
  assert.equal(view.execution, 'plan-review');
  assert.equal(view.planReview?.accepted, undefined);
  assert.match(view.brief?.collectionPlan ?? '', /of 8 collection tasks/);
  assert.ok(view.brief?.tasking.length);
  assert.match(view.brief?.tasking.map(task => `${task.collector} ${task.purpose} ${task.sources.join(' ')}`).join('\n') ?? '', /public reporting/);
  const shown = (view.refinements ?? []).map(item => `${item.gap} ${item.proposal}`).join('\n');
  assert.match(shown, /Signal Monitor/);
  assert.match(shown, /cannot be collected/);
  assert.match(shown, /broad web collector/);
  assert.match(shown, /ninth task/);
  assert.match(shown, /not replayed/);
  assert.equal(env.calls, 0);
  assert.equal(env.state.conductorRuns?.[0].toolGrants?.length ?? 0, 0);
  const discussed = await env.service.discuss(ownerCaller, id, randomUUID(), view.planReview!.revision, view.planReview!.digest, 'What does this plan collect?', owner);
  assert.equal(discussed.planReview?.accepted, undefined);
  assert.equal(env.calls, 0);
  await acceptReview(env, id);
  const accepted = env.state.conductorRuns![0];
  assert.equal(accepted.workflow?.step, 'assign-agents');
  assert.equal(acceptedPlan(accepted), true);
  assert.equal(accepted.workflow?.awaitingPlanApproval, false);
  assert.notEqual(accepted.workflow?.step, 'plan-review');
  await env.store.conductorIgnoreRefinements(ownerCaller, id, randomUUID(), owner);
  const ignored = env.state.conductorRuns![0];
  assert.equal(ignored.workflow?.step, 'assign-agents');
  assert.equal(acceptedPlan(ignored), true);
  assert.ok(ignored.workflow?.gapDecisions?.every(item => item.decision === 'ignored'));
  await env.store.conductorClarifyPlan(ownerCaller, id, randomUUID(), 'Only use web pages.', owner);
  const clarified = env.state.conductorRuns![0];
  assert.equal(clarified.workflow?.step, 'assign-agents');
  assert.equal(acceptedPlan(clarified), true);
  assert.equal(clarified.workflow?.awaitingPlanApproval, false);
  assert.match(clarified.workflow?.plan?.gaps.join('\n') ?? '', /Scope clarification: Only use web pages/);
  assert.equal(env.calls, 0);
});
