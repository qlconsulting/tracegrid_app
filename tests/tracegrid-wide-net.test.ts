import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eligibleCollectors, widenCollectionPlan } from '../lib/tracegrid/conductor/wide-net';

const tools = [
  { id: 'pages', agentIds: ['a3'] },
  { id: 'social', agentIds: ['a4', 'a12'] },
  { id: 'entities', agentIds: ['a5'] },
  { id: 'research', agentIds: ['a7'] },
  { id: 'extract', agentIds: ['a8'] },
  { id: 'technical', agentIds: ['a10'] },
];

test('a mission activates every in-scope collector and leaves the others out', () => {
  const web = widenCollectionPlan([], [], { mode: 'selected', sources: ['web'] }, tools);
  assert.deepEqual(web.tasks.map(task => task.agentId), ['a3', 'a5', 'a7', 'a8', 'a10']);
  assert.equal(web.tasks.some(task => ['a1', 'a2', 'a4', 'a6', 'a9', 'a11', 'a12'].includes(task.agentId)), false);
  assert.equal(web.tasks.find(task => task.agentId === 'a3')?.sources.includes('us-media'), false);
  const foreign = widenCollectionPlan([], [], { mode: 'selected', sources: ['foreign-local'] }, tools);
  assert.equal(foreign.tasks.some(task => task.agentId === 'a3'), true);
  assert.match(foreign.gaps.join(' '), /Local context/);

  const social = widenCollectionPlan([{ agentId: 'a4', toolId: 'social', task: 'Search only these mediums: x.', sources: ['x'] }], [], { mode: 'selected', sources: ['x', 'reddit'] }, tools);
  assert.deepEqual(social.tasks.map(task => task.agentId), ['a4', 'a12']);
  assert.deepEqual(social.tasks[0].sources, ['x', 'reddit']);
  assert.equal(social.tasks[0].toolId, 'social');

  const open = eligibleCollectors({ mode: 'all', sources: [] });
  assert.equal(open.length, 8);
  assert.equal(open.some(agent => ['a1', 'a6', 'a11'].includes(agent.id)), false);
});
