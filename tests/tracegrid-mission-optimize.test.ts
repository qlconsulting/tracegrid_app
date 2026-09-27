import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentContract, unauthorizedSources } from '../lib/tracegrid/agent-contracts';
import { agentLoop } from '../lib/tracegrid/governance/execution';
import { coherentSpan } from '../lib/tracegrid/intake/coherence';
import { humanDraftEdit } from '../lib/tracegrid/intake/prefill';
import { OPTIMIZATION_LOOP, OPTIMIZATION_MARK, optimizeMission, primaryMcpTool } from '../lib/tracegrid/intake/mission-optimize';
import { missionDraftSchema, type Mission } from '../lib/tracegrid/intelligence-types';
import { distinctive } from '../lib/tracegrid/intake/mission-anchor';

const mission = missionDraftSchema.parse({
  name: 'Northwind Labs',
  description: 'Assess the ferry maintenance report for Northwind Labs in Seattle so Jordan Hale can plan the route.',
  priority: 'Medium',
  startDate: '2024-03-02',
  endDate: '2024-03-20',
  focus: ['Corporate'],
  confidence: 80,
  supportingMaterial: 'Context note from Northwind Labs about the public report.',
  sourceScope: { mode: 'selected', sources: ['web', 'telegram'], explicit: true },
  intake: { axiomEnabled: false, details: { who: 'Jordan Hale', what: 'ferry maintenance', where: 'Seattle', why: 'plan the route' }, humanFields: ['focus'], humanCues: ['where'] },
}) as Mission;

test('Axiom Forge optimize keeps intent, context, and locked intake while naming one listed tool', () => {
  const optimized = optimizeMission(mission);
  const again = optimizeMission(optimized);
  assert.equal(optimized.intake?.optimization?.intent, mission.description);
  assert.equal(again.intake?.optimization?.intent, mission.description);
  assert.equal(again.description, optimized.description);
  assert.equal(optimized.description.startsWith(mission.description), true);
  assert.equal(optimized.description.includes(OPTIMIZATION_MARK), true);
  assert.equal(optimized.supportingMaterial, mission.supportingMaterial);
  assert.equal(optimized.confidence, 80);
  assert.deepEqual(optimized.focus, ['Corporate']);
  assert.equal(optimized.startDate, '2024-03-02');
  assert.equal(optimized.intake?.details?.where, 'Seattle');
  assert.deepEqual(optimized.intake?.humanCues, ['where']);
  assert.equal(optimized.sourceScope?.sources.includes('telegram'), true);
  assert.equal(optimized.description.includes('telegram'), false);
  for (const channel of unauthorizedSources) assert.equal(optimized.intake?.optimization?.brief.includes(channel), false);
  assert.match(optimized.description, /Use rtrvr MCP once\. Use Notte MCP only after rtrvr fails\./);
  assert.match(optimized.description, /Curate the Mission Conductor and the Planning Agent/);
  assert.match(optimized.description, /Apply GRIDICON/);
  assert.equal(coherentSpan(optimized.description), true);
  for (const mark of distinctive(mission.description)) assert.equal(optimized.description.toLowerCase().includes(mark), true);
  const web = agentContract('a3');
  assert.equal(primaryMcpTool(web.id)?.name, 'rtrvr MCP');
  assert.deepEqual([...OPTIMIZATION_LOOP], [...agentLoop]);
  assert.match(optimized.description, new RegExp(agentLoop[0]));
  assert.match(optimized.description, /Curate Planning Agent on/);
  const locked = humanDraftEdit(mission, optimized);
  assert.equal(locked.intake?.humanFields?.includes('description'), true);
  assert.equal(locked.intake?.humanFields?.includes('focus'), true);
  assert.equal(missionDraftSchema.safeParse(locked).success, true);
});

test('a specialist without a catalog MCP tool is curated inside its contract', () => {
  const news = missionDraftSchema.parse({
    ...mission,
    focus: ['News'],
    sourceScope: { mode: 'all', sources: [], explicit: false },
  }) as Mission;
  const optimized = optimizeMission(news);
  assert.match(optimized.description, /Curate Local context on/);
  assert.match(optimized.description, /Local context does not run a separate search\./);
  assert.equal(optimized.description.includes('foreign-media'), true);
  assert.equal(optimized.description.includes('telegram'), false);
  assert.equal(coherentSpan(optimized.description), true);
});

test('a mission without an intent is left unchanged', () => {
  const empty = missionDraftSchema.parse({ ...mission, description: 'Too short', intake: { axiomEnabled: false } }) as Mission;
  assert.equal(optimizeMission(empty), empty);
});
