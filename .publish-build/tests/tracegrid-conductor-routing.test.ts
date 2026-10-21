import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentPosture, coverageRows, entityGraph, meanField, recordsFor, routeConductor, routes } from '../lib/tracegrid/conductor-routing';
import type { ConductorRun } from '../lib/tracegrid/conductor/contracts';
import type { Evidence, Invocation } from '../lib/tracegrid/runtime/contracts';

const pending: NonNullable<Evidence['governance']> = { sourceWeight: 'High', weightingRationale: 'Awaiting claim-specific review by the validation workflow.', evidenceStatus: 'Received', independenceStatus: 'Independent', validationStatus: 'Pending Validation', confidenceContribution: 'Moderately Increases', sourceCategory: 'foreign-media', publisher: 'Kyiv Independent' };
const contradicted: NonNullable<Evidence['governance']> = { ...pending, validationStatus: 'Contradicted', confidenceContribution: 'Moderately Decreases', weightingRationale: 'A later source contradicts the first claim.' };
const run = { id: 'mission-1', requestId: '00000000-0000-4000-8000-000000000001', status: 'collecting', createdAt: '2026-09-24T00:00:00.000Z', updatedAt: '2026-09-24T00:05:00.000Z', stages: [{ id: 'planning', label: 'Planning', status: 'completed', detail: 'One collector assigned.' }, { id: 'collecting', label: 'Collection', status: 'running' }], agents: [{ id: 'a1', name: 'Mission Conductor', task: 'Plan', expertise: [], status: 'Locked foundation applied', toolIds: [] }, { id: 'a3', name: 'Browser Collector', task: 'Read the named public outlet.', expertise: ['Collection'], status: 'Assigned for this mission', toolIds: ['tool-1'] }], blockers: ['No second source.'], result: { summary: 'Partial.', sections: [], evidence: [], gaps: ['The first claim is unresolved.'], qa: { status: 'needs-review', reviewedAt: '2026-09-24T00:07:00.000Z' }, generatedAt: '2026-09-24T00:07:00.000Z' } } as ConductorRun;
const evidence = [
  { id: 'e1', invocationId: 'i1', missionId: 'mission-1', taskId: 't1', agentId: 'a3', connectionId: 'c1', toolId: 'tool-1', collectedAt: '2026-09-24T00:04:00.000Z', digest: 'same', data: { summary: 'Outlet is active' }, validation: 'pending', governance: contradicted, governanceHistory: [{ at: '2026-09-24T00:06:00.000Z', reviewedBy: 'a1', cognitiveRunId: 'cog', previous: pending, value: contradicted }] },
  { id: 'e2', invocationId: 'i2', missionId: 'mission-1', taskId: 't1', agentId: 'a3', connectionId: 'c1', toolId: 'tool-1', collectedAt: '2026-09-24T00:08:00.000Z', digest: 'same', data: { summary: 'Outlet is active' }, validation: 'pending' },
] as unknown as Evidence[];
const invocations = [{ id: 'i9', taskId: 't9', missionId: 'mission-1', agentId: 'a3', connectionId: 'c1', toolId: 'tool-1', startedAt: '2026-09-24T00:03:00.000Z', finishedAt: '2026-09-24T00:03:02.000Z', durationMs: 2000, status: 'failed', externalRequestReference: null, error: { code: 'timeout', message: 'The reader timed out.' } }] as Invocation[];

test('the same snapshot always routes to the same destinations', () => {
  const first = routeConductor({ run, evidence, invocations });
  const second = routeConductor({ run, evidence, invocations });
  assert.deepEqual(second, first);
  const assignment = first.find(item => item.kind === 'assignment');
  assert.deepEqual(assignment?.destinations, routes.assignment);
  assert.equal(recordsFor(first, 'agents.current-task')[0]?.summary, 'Read the named public outlet.');
  assert.equal(recordsFor(first, 'collection.assignments').some(item => item.agentId === 'a1'), false);
  assert.equal(recordsFor(first, 'dashboard.evidence-count').map(item => item.sourceId).join(), 'e1');
  assert.equal(recordsFor(first, 'validation.dedup').length, 0);
  assert.equal(recordsFor(first, 'dashboard.evidence-count').length, 1);
  const otherSource = { ...evidence[1], id: 'e3', digest: 'same', governance: { ...pending, publisher: 'Reuters' } };
  const varied = routeConductor({ run, evidence: [...evidence, otherSource], invocations });
  assert.equal(recordsFor(varied, 'dashboard.evidence-count').map(item => item.sourceId).join(), 'e1,e3');
  assert.equal(recordsFor(varied, 'validation.dedup').length, 0);
  assert.equal(recordsFor(first, 'live-feed').some(item => item.kind === 'contradiction'), true);
  assert.equal(recordsFor(first, 'live-feed').some(item => item.agentId === 'a3' && item.kind === 'collection-return'), true);
  assert.equal(recordsFor(first, 'agents.failures')[0]?.summary, 'The reader timed out.');
  assert.equal(entityGraph(first).nodes.some(node => node.name === 'Kyiv Independent'), true);
  const hosted = routeConductor({ run, evidence: [{ ...evidence[1], id: 'e4', digest: 'page', data: { web: { results: [{ title: 'Desk', url: 'https://kyivindependent.com/story', profile: { name: 'The Kyiv Independent' } }] } } }], invocations: [] });
  assert.equal(entityGraph(hosted).nodes.some(node => node.name === 'The Kyiv Independent'), true);
  assert.equal(coverageRows(first)[0]?.status, 'Gap');
  assert.equal(meanField(recordsFor(first, 'dashboard.confidence'), 'confidence'), 25);
  assert.equal(agentPosture(first, 'a3').task, 'Read the named public outlet.');
  assert.equal(agentPosture(first, 'a3').confidence, 25);
});
