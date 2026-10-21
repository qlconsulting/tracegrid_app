import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adoptPlannerDraft, analyticAgentsFor, decideAnalyticAgents, duplicateSources, extractionPackets, extractionRequested, extractionRequired, rescopeTaskText, scopeKickbacks, VALIDATION_REPLICA_LIMIT, validationReplicaQueue, validationRoute, validationUnits } from '../lib/tracegrid/conductor/validation-handoff';

test('validation replicas keep one source per review and route by mission need', () => {
  const units = validationUnits([
    { id: 'e1', agentId: 'a3' },
    { id: 'e2', agentId: 'a4' },
    { id: 'e3', agentId: 'a3' },
  ], item => item.id === 'e2' ? 'https://example.org/same' : item.id === 'e1' ? 'https://example.org/same' : 'https://example.org/other');
  assert.equal(units.length, 3);
  assert.deepEqual([...duplicateSources(units)], ['e2']);
  assert.deepEqual(analyticAgentsFor({ evidence: true }), []);
  assert.equal(validationRoute({ evidence: true }).destination, 'qa');
  assert.deepEqual(validationRoute({ polarization: true }).agents, ['a9', 'a12']);
  const recommended = decideAnalyticAgents({ polarization: true, risk: true });
  assert.deepEqual(recommended.recommendation, ['a9', 'a10', 'a12']);
  assert.deepEqual(recommended.assigned, ['a9', 'a10', 'a12']);
  const declined = decideAnalyticAgents({ polarization: true, risk: true }, [{ text: 'Past runs assessed a10 was not needed.' }]);
  assert.deepEqual(declined.assigned, ['a9', 'a12']);
  assert.deepEqual(declined.declined, ['a10']);
  assert.deepEqual(validationRoute({ polarization: true, risk: true }, declined.assigned).agents, ['a9', 'a12']);
  const draft = [{ agentId: 'a3', toolId: 'rtrvr' }, { agentId: 'a10', toolId: 'tech' }];
  const same = adoptPlannerDraft(draft, [{ agentId: 'a9', toolId: 'local' }], []);
  assert.deepEqual(same.tasks, draft);
  assert.deepEqual(same.added, []);
  const differed = adoptPlannerDraft(draft, [{ agentId: 'a9', toolId: 'local' }], [{ text: 'Past runs show a10 is not needed.' }, { text: 'Conductor knowledge the planner lacks: a9 is more likely to succeed.' }]);
  assert.deepEqual(differed.dropped, ['a10']);
  assert.deepEqual(differed.added, ['a9']);
  assert.deepEqual(analyticAgentsFor({ risk: true }), ['a10']);
  assert.equal(extractionRequired({ visual: true }), true);
  assert.equal(extractionRequested('Collect images, video, audio, and code from the incident.'), true);
  assert.equal(extractionRequested('Find the public professional page for Jordan Hale. Return only that page. Skip any profile image.'), false);
  assert.equal(extractionRequested('Extract the visible text from this one image. Skip any profile image.'), true);
  assert.equal(extractionRequested('Do not collect images.'), false);
  assert.equal(extractionRequested('Skip any profile image.', { visual: true }), true);
  const withArtifacts = decideAnalyticAgents({ polarization: true }, [], 'Collect images and the source code.');
  assert.deepEqual(withArtifacts.recommendation, ['a9', 'a12', 'a8']);
  assert.deepEqual(validationRoute({ polarization: true }, withArtifacts.assigned).agents, ['a9', 'a12', 'a8']);
  const packets = extractionPackets([{ id: 'source-a' }, { id: 'source-b' }], [{ summary: 'The image in source-b meets the request.', extractionEvidenceIds: ['source-b'] }]);
  assert.equal(packets.length, 1);
  assert.equal(packets[0].originalSource.id, 'source-b');
  assert.equal(packets[0].analysis.length, 1);
  assert.equal(validationRoute({ temporal: true }).destination, 'extraction');
  const kicks = scopeKickbacks([{ evidenceId: 'e3', sourceUrl: 'https://example.org/other', assessment: { sourceAccuracy: 'pass', relevance: 'pass', scope: 'out', confidence: 'Neutral' } }], new Set());
  assert.equal(kicks.length, 1);
  assert.match(rescopeTaskText(kicks[0].sourceUrl), /same source/);
  assert.equal(scopeKickbacks(kicks, new Set([kicks[0].sourceUrl])).length, 0);
  const batch = validationReplicaQueue(Array.from({ length: VALIDATION_REPLICA_LIMIT + 3 }, (_, index) => index));
  assert.equal(batch.length, VALIDATION_REPLICA_LIMIT + 3);
  assert.deepEqual(batch.slice(0, 3), [0, 1, 2]);
  assert.equal(batch.at(-1), VALIDATION_REPLICA_LIMIT + 2);
});
