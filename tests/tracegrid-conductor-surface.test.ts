import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conductorAssignments, conductorFeed } from '../lib/tracegrid/conductor-surface';
import type { ConductorRun } from '../lib/tracegrid/conductor/contracts';
import type { Evidence } from '../lib/tracegrid/runtime/contracts';

const run = { id: 'mission-1', requestId: '00000000-0000-4000-8000-000000000001', status: 'collecting', createdAt: '2026-09-24T00:00:00.000Z', updatedAt: '2026-09-24T00:05:00.000Z', stages: [{ id: 'planning', label: 'Planning', status: 'completed', detail: 'Two collection tasks assigned.' }, { id: 'collecting', label: 'Collection', status: 'running' }], agents: [{ id: 'a1', name: 'Mission Conductor', task: 'Plan', expertise: [], status: 'Locked foundation applied', toolIds: [] }, { id: 'a3', name: 'Browser Collector', task: 'Read the named public outlet.', expertise: ['Collection'], status: 'Assigned for this mission', toolIds: ['tool-1'] }], blockers: [] } as ConductorRun;

test('only the Mission Conductor publishes assignments and feed corrections', () => {
  const assignments = conductorAssignments(run);
  assert.deepEqual(assignments.map(item => item.agentId), ['a3']);
  const evidence = [{ id: 'e1', invocationId: 'i1', missionId: 'mission-1', taskId: 't1', agentId: 'a3', connectionId: 'c1', toolId: 'tool-1', collectedAt: '2026-09-24T00:04:00.000Z', digest: 'd', data: { summary: 'Outlet is active' }, validation: 'pending', governanceHistory: [{ at: '2026-09-24T00:06:00.000Z', reviewedBy: 'a1', cognitiveRunId: 'cog', previous: { validationStatus: 'Pending Validation', weightingRationale: 'Awaiting claim-specific review by the validation workflow.' }, value: { validationStatus: 'Contradicted', weightingRationale: 'A later source contradicts the first claim.' } }] }] as unknown as Evidence[];
  const feed = conductorFeed(run, evidence, [{ id: 'a3', name: 'Browser Collector' }]);
  assert.equal(feed.some(item => item.kind === 'return' && item.agentName.includes('Mission Conductor')), true);
  assert.equal(feed.some(item => item.kind === 'correction' && item.summary.includes('Contradicted')), true);
  assert.equal(feed.some(item => item.agentName === 'Browser Collector'), false);
});
