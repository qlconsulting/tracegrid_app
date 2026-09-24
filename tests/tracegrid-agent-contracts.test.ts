import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertAgentAssignments, contractReferenceSeed, handoffDestinationsStayInRouting, referenceSources, tailorAgent, uncoveredGap, type MissionBounds } from '../lib/tracegrid/agent-contracts';

const bounds: MissionBounds = { sources: ['x', 'us-media', 'whatsapp'], focus: ['Social Media', 'News'], features: ['signals', 'evidence', 'validation'], confidence: 80, deliverable: 'Executive Brief' };

test('tailoring keeps each agent inside the mediums and features it is designed to return', () => {
  const monitor = tailorAgent('a4', bounds);
  const collector = tailorAgent('a3', bounds);
  assert.deepEqual(monitor.sources, ['x']);
  assert.deepEqual(monitor.features, ['signals']);
  assert.equal(monitor.expertise[0], 'Public social monitoring');
  assert.equal(collector.sources.includes('us-media'), true);
  assert.equal(collector.sources.includes('x'), false);
  assert.equal(collector.sources.includes('whatsapp'), false);
  assert.match(monitor.axiom, /Axiom Forge/);
  assert.match(monitor.confidenceRule, /80/);
  assert.equal(monitor.deliverable, 'Executive Brief');
  assert.deepEqual(tailorAgent('a4', bounds), monitor);
  assert.equal(handoffDestinationsStayInRouting(), true);
});

test('an edited contract reference supplies capabilities and suggested tools without widening unknown mediums', () => {
  const edited = contractReferenceSeed([{ name: 'Search1API MCP', description: 'Hosted web search.', agentIds: ['a7'] }]).map(row => row.agentId === 'a3' ? { ...row, sources: referenceSources('us-media, not-a-source'), capabilities: 'Edited capability.', suggestedTools: 'Edited tool.' } : row);
  const collector = edited.find(row => row.agentId === 'a3')!;
  assert.deepEqual(collector.sources, ['us-media']);
  const tailored = tailorAgent('a3', { ...bounds, sources: [] }, collector);
  assert.equal(tailored.capabilities, 'Edited capability.');
  assert.equal(tailored.suggestedTools, 'Edited tool.');
  assert.deepEqual(tailored.sources, ['us-media']);
  assert.throws(() => assertAgentAssignments([{ agentId: 'a3', sources: ['web'] }], [], { mode: 'selected', sources: ['us-media'] }, edited), /not designed to search web/);
});
test('a plan cannot assign a medium the agent is not designed to search', () => {
  assert.throws(() => assertAgentAssignments([{ agentId: 'a3', sources: ['x'] }], [], { mode: 'selected', sources: ['x'] }), /not designed to search x/);
  assert.throws(() => assertAgentAssignments([{ agentId: 'a4', sources: ['x'] }], [], { mode: 'selected', sources: ['x', 'whatsapp'] }), /whatsapp/);
  assert.doesNotThrow(() => assertAgentAssignments([{ agentId: 'a4', sources: ['x'] }, { agentId: 'a3', sources: ['us-media'] }], [uncoveredGap('whatsapp')], { mode: 'selected', sources: ['x', 'us-media', 'whatsapp'] }));
});
