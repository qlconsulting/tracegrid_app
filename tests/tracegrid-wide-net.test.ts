import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alternateCollectorTool, eligibleCollectors, narrowCollectionRequested, widenCollectionPlan } from '../lib/tracegrid/conductor/wide-net';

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
  assert.deepEqual(web.tasks.map(task => task.agentId), ['a3', 'a5', 'a7']);
  assert.equal(web.tasks.some(task => ['a1', 'a2', 'a4', 'a6', 'a8', 'a9', 'a10', 'a11', 'a12'].includes(task.agentId)), false);
  assert.equal(web.tasks.find(task => task.agentId === 'a3')?.sources.includes('us-media'), false);
  const foreign = widenCollectionPlan([], [], { mode: 'selected', sources: ['foreign-local'] }, tools);
  assert.equal(foreign.tasks.some(task => task.agentId === 'a3'), true);
  assert.equal(foreign.tasks.some(task => task.agentId === 'a9'), false);

  const social = widenCollectionPlan([{ agentId: 'a4', toolId: 'social', task: 'Search only these mediums: x.', sources: ['x'] }], [], { mode: 'selected', sources: ['x', 'reddit'] }, tools);
  assert.deepEqual(social.tasks.map(task => task.agentId), ['a4']);
  assert.deepEqual(social.tasks[0].sources, ['x', 'reddit']);
  assert.equal(social.tasks[0].toolId, 'social');

  const browsers = [
    { id: 'rtrvr-mcp', providerId: 'rtrvr-mcp', agentIds: ['a3'] },
    { id: 'notte-mcp', providerId: 'notte-mcp', agentIds: ['a3'] },
  ];
  const normal = widenCollectionPlan([], [], { mode: 'selected', sources: ['web'] }, browsers);
  assert.equal(normal.tasks.find(task => task.agentId === 'a3')?.toolId, 'rtrvr-mcp');
  const hard = widenCollectionPlan([{ agentId: 'a3', toolId: 'rtrvr-mcp', task: 'This sensitive site needs a proxy and is harder to navigate.', sources: ['web'] }], [], { mode: 'selected', sources: ['web'] }, browsers);
  assert.equal(hard.tasks[0].toolId, 'notte-mcp');
  const cloudFirst = [
    { id: 'agent-api', providerId: 'rtrvr-api', agentIds: ['a3'] },
    { id: 'cloud', providerId: 'rtrvr-mcp', name: 'Cloud scrape', agentIds: ['a3'] },
    { id: 'notte-mcp', providerId: 'notte-mcp', agentIds: ['a3'] },
  ];
  const cloud = widenCollectionPlan([], [], { mode: 'selected', sources: ['web'] }, cloudFirst);
  assert.equal(cloud.tasks.find(task => task.agentId === 'a3')?.toolId, 'cloud');
  const sites = widenCollectionPlan([{ agentId: 'a3', toolId: 'cloud', task: 'Open these sensitive sites.', sources: ['web'] }], [], { mode: 'selected', sources: ['web'] }, cloudFirst);
  assert.equal(sites.tasks[0].toolId, 'notte-mcp');
  const failed = alternateCollectorTool([
    { id: 'rtrvr-mcp', providerId: 'rtrvr-mcp', agentIds: ['a3'] },
    { id: 'notte-mcp', providerId: 'notte-mcp', agentIds: ['a3'] },
    { id: 'customjs-api', providerId: 'customjs-api', agentIds: ['a3'] },
    { id: 'social', agentIds: ['a4'] },
  ], 'a3', 'rtrvr-mcp');
  assert.equal(failed?.id, 'notte-mcp');
  assert.equal(alternateCollectorTool([{ id: 'only', agentIds: ['a4'] }], 'a4', 'only'), undefined);
  assert.equal(alternateCollectorTool([{ id: 'first', agentIds: ['a4'] }, { id: 'second', agentIds: ['a4'] }], 'a4', 'first')?.id, 'second');
  const open = eligibleCollectors({ mode: 'all', sources: [] });
  assert.equal(open.length, 4);
  assert.equal(open.some(agent => ['a1', 'a6', 'a11'].includes(agent.id)), false);

  const single = 'Identify the public company record for Northwind Labs. Return only that company record.';
  assert.equal(narrowCollectionRequested(single), true);
  assert.equal(narrowCollectionRequested('Assess Northwind Labs pricing across public sources.'), false);
  const narrowed = widenCollectionPlan([{ agentId: 'a5', toolId: 'entities', task: 'Search only the requested web page.', sources: ['web'] }], [], { mode: 'selected', sources: ['web'] }, tools, single);
  assert.deepEqual(narrowed.tasks.map(task => task.agentId), ['a5']);
  const broad = widenCollectionPlan([{ agentId: 'a5', toolId: 'entities', task: 'Search the public web.', sources: ['web'] }], [], { mode: 'selected', sources: ['web'] }, tools, 'Assess Northwind Labs pricing across public sources.');
  assert.deepEqual(broad.tasks.map(task => task.agentId), ['a5', 'a3', 'a7']);
});
