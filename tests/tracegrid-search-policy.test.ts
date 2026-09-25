import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectionSearchDecision, collectionSearchStep, NO_CREDIBLE_SOURCE, NO_FAILURE_NOTE, SEARCH_AGAIN_DIRECTIVE, SEARCH_AGAIN_LIMIT } from '../lib/tracegrid/conductor/search-policy';
import type { Evidence } from '../lib/tracegrid/runtime/contracts';

function evidence(id: string, agentId: string, publisher: string, digest = 'same'): Evidence {
  return { id, invocationId: `i-${id}`, missionId: 'm', taskId: 't', agentId, connectionId: 'c', toolId: 'tool', collectedAt: '2026-09-25T00:00:00.000Z', digest, data: { summary: 'A public item.' }, validation: 'pending', governance: { sourceWeight: 'Moderate', weightingRationale: 'The quotation appears in the collected record.', evidenceStatus: 'Received', independenceStatus: 'Unknown', validationStatus: 'Pending Validation', confidenceContribution: 'Indeterminate', publisher } };
}

test('a repeated source from another agent is sent out again and failure stays closed', () => {
  const prior = [evidence('e1', 'a3', 'Kyiv Independent')];
  const repeat = evidence('e2', 'a4', 'Kyiv Independent');
  const other = evidence('e3', 'a4', 'Reuters');
  const sameAgent = evidence('e4', 'a3', 'Kyiv Independent', 'other-digest');
  const exhausted = { ...evidence('e5', 'a4', 'Kyiv Independent'), data: { outcome: NO_CREDIBLE_SOURCE } };
  assert.equal(collectionSearchDecision(prior, repeat), 'search-again');
  assert.equal(collectionSearchDecision(prior, other), 'keep');
  assert.equal(collectionSearchDecision(prior, sameAgent), 'keep');
  assert.equal(collectionSearchDecision(prior, exhausted), 'no-credible-source');
  assert.equal(collectionSearchStep(0, 'search-again'), 'search-again');
  assert.equal(collectionSearchStep(SEARCH_AGAIN_LIMIT, 'search-again'), 'advance');
  assert.equal(collectionSearchStep(0, 'keep'), 'advance');
  assert.match(SEARCH_AGAIN_DIRECTIVE, /Search again until you find a new source/);
  assert.match(NO_FAILURE_NOTE, /No failure was recorded/);
  assert.equal(collectionSearchDecision(prior, repeat), collectionSearchDecision(prior, repeat));
});
