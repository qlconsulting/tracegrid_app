import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { planEnvironment, beginReview, toReview, acceptReview, owner, ownerCaller } from './plan-review-fixtures';
import { agentMissionDetails, createAgentMissionDetailsHandler } from '../lib/tracegrid/agent-mission-details';
import { captureMissionAgentKnowledge } from '../lib/tracegrid/mission-agent-knowledge';
import { foundationPackage } from '../lib/tracegrid/governance/foundation';
import { digest } from '../lib/tracegrid/runtime/validation';

async function prepared() {
  const env = planEnvironment();
  env.state.agents.find(agent => agent.id === 'a2')!.configuration.rag = { document: 'Original mission planning reference.', attachments: [{ name: 'Mission reference', content: 'Original attachment evidence.' }] };
  const id = await beginReview(env);
  await toReview(env, id);
  return { env, id };
}

test('preparation records RAG and exact specification against the mission, not mutable defaults', async () => {
  const { env, id } = await prepared();
  const view = agentMissionDetails(env.state, ownerCaller, id, 'a2');
  assert.equal(view.knowledge?.document, 'Original mission planning reference.');
  assert.equal(view.knowledge?.attachments[0].content, 'Original attachment evidence.');
  assert.equal(view.specification?.outputs.system, 'System a2');
  assert(view.tasks.some(task => task.description === 'Prepare agent specification'));
  env.state.agents.find(agent => agent.id === 'a2')!.configuration.rag = { document: 'Later global reference.' };
  assert.deepEqual(agentMissionDetails(env.state, ownerCaller, id, 'a2'), view);
  assert.equal(env.calls, 0);
});

test('mission detail reads do not advance, dispatch, write, or consult another mission', async () => {
  const { env, id } = await prepared();
  const handler = createAgentMissionDetailsHandler({ authenticate: async () => ({ ...owner, role: 'user' }), store: env.store });
  const before = digest(env.state), generations = env.generations.length;
  for (let index = 0; index < 3; index++) {
    const response = await handler(new Request(`https://tracegrid.test/api/agent-mission-details?missionId=${id}&agentId=a2`));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control')!, /no-store/);
    const body = await response.json();
    assert.equal(body.knowledge.document, 'Original mission planning reference.');
    assert.equal(body.mission.id, id);
  }
  assert.equal(digest(env.state), before);
  assert.equal(env.generations.length, generations);
  assert.equal(env.calls, 0);
  await env.store.conductorCancel(ownerCaller, id, owner);
  const historical = agentMissionDetails(env.state, ownerCaller, id, 'a2');
  assert.equal(historical.mission.ended, true);
  assert.equal(historical.knowledge?.document, 'Original mission planning reference.');
  const second = await beginReview(env);
  assert.equal(agentMissionDetails(env.state, ownerCaller, second, 'a2').specification, null);
  assert.equal(agentMissionDetails(env.state, ownerCaller, second, 'a2').knowledge, null);
  assert.deepEqual(agentMissionDetails(env.state, ownerCaller, second, 'a2').tasks, []);
  assert.deepEqual(agentMissionDetails(env.state, ownerCaller, id, 'a2'), historical);
});

test('unassigned agents and legacy missions never inherit live global RAG or unrelated task history', async () => {
  const { env, id } = await prepared();
  const unassigned = agentMissionDetails(env.state, ownerCaller, id, 'a12');
  assert.equal(unassigned.agent.assigned, false);
  assert.equal(unassigned.knowledge, null);
  assert.equal(unassigned.specification, null);
  assert.deepEqual(unassigned.tasks, []);
  for (const run of env.state.cognitiveRuns ?? []) delete run.knowledge;
  assert.equal(agentMissionDetails(env.state, ownerCaller, id, 'a2').knowledge, null);
  assert.throws(() => agentMissionDetails(env.state, { ...ownerCaller, subject: 'tracegrid-user-other' }, id, 'a2'), { status: 403 });
});

test('detail endpoint requires authentication and mission ownership, including administrators', async () => {
  const { env, id } = await prepared();
  const request = new Request(`https://tracegrid.test/api/agent-mission-details?missionId=${id}&agentId=a2`);
  assert.equal((await createAgentMissionDetailsHandler({ authenticate: async () => null, store: env.store })(request)).status, 401);
  assert.equal((await createAgentMissionDetailsHandler({ authenticate: async () => ({ ...owner, subject: 'other-owner' }), store: env.store })(request)).status, 404);
  const handler = createAgentMissionDetailsHandler({ authenticate: async () => owner, store: env.store });
  assert.equal((await handler(new Request('https://tracegrid.test/api/agent-mission-details'))).status, 400);
  assert.equal((await handler(new Request(`https://tracegrid.test/api/agent-mission-details?missionId=${id}&agentId=missing`))).status, 404);
});

test('foundation RAG exposes only the versioned reference and never protected bodies', async () => {
  const { env, id } = await prepared();
  const view = agentMissionDetails(env.state, ownerCaller, id, 'a1');
  assert.equal(view.knowledge?.protectedReference?.version, '1');
  assert.equal(view.knowledge?.document, '');
  for (const document of foundationPackage().documents) assert(!JSON.stringify(view).includes(document.text.slice(0, 180)));
  const captured = captureMissionAgentKnowledge('a1', { rag: { document: 'Private old foundation' }, lockedFoundation: { version: '1', methodologyRag: 'Private current foundation', documentDigests: { axiom_forge_methodology_rag: 'digest' } } }, new Date().toISOString());
  assert.equal(captured.protectedReference?.sha256, 'digest');
  assert(!JSON.stringify(captured).includes('Private'));
});

test('collection task status and historical configuration survive mission completion', async () => {
  const { env, id } = await prepared();
  await acceptReview(env, id);
  let view = await env.service.view(ownerCaller, id);
  for (let index = 0; index < 45 && view.execution === 'ready'; index++) view = await env.service.advance(ownerCaller, id, randomUUID());
  assert.equal(view.run.status, 'completed');
  const details = agentMissionDetails(env.state, ownerCaller, id, 'agent-1');
  assert.equal(details.mission.ended, true);
  assert(details.tasks.some(task => task.description.includes('Collect the selected public research report') && task.status === 'succeeded'));
  assert.equal(details.specification?.outputs.system, 'System agent-1');
  assert(details.knowledge);
  assert.equal(env.state.workspace.activeMissionId, null);
});
