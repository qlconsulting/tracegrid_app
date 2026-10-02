import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCountryPmesii } from '../lib/tracegrid/country-pmesii';
import { contradictionCriterion, pendingContradictions, resetContradictionsForTests, stageOperationalContradiction } from '../lib/tracegrid/intelligence/contradictions';
import { invertSnapshot, resetInversionForTests } from '../lib/tracegrid/intelligence/invert';
import type { IntelligenceDictionary } from '../lib/tracegrid/intelligence/dictionary-types';
import { publishMissionRepository } from '../lib/tracegrid/mission-repository-table';
import { userAgnosticLearningRecord } from '../lib/tracegrid/runtime/learning-io';
import { learningEntry, toolMethod } from '../lib/tracegrid/runtime/learning';
import { taskContext } from './runtime-fixtures';

test('baseline conflicts are staged for review and do not rewrite Teable', async () => {
  process.env.NODE_TEST_CONTEXT = '1';
  resetContradictionsForTests();
  assert.equal(contradictionCriterion({ targetTable: 'Mission Tool Map' }), 'base-mismatch');
  assert.equal(contradictionCriterion({ targetTable: 'Country PMESII-PT' }), 'pmesii-pt');
  assert.equal(contradictionCriterion({ targetTable: 'Country PMESII-PT', sourceUrl: 'https://www.state.gov/example' }), 'official-documentation');
  stageOperationalContradiction({ targetTable: 'Country PMESII-PT', fieldKey: 'Afghanistan:Military:Capabilities', existingBaseline: 'Cached assessment', proposedValue: 'Newer official figure', sourceAgent: 'a6', taskId: 'validation', sourceUrl: 'https://www.state.gov/example' });
  const [row] = pendingContradictions();
  assert.equal(row.reviewStatus, 'Pending Review');
  assert.equal(row.criterion, 'official-documentation');
  assert.match(row.proposedValue, /https:\/\/www\.state\.gov\/example/);
  assert.deepEqual(await applyCountryPmesii('Unrelated note', []), { updated: 0, country: '' });
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => { calls.push(String(url)); return new Response('{}'); }) as typeof fetch;
  try {
    await publishMissionRepository({ missionId: 'run-1', recordedAt: '2026-10-02T00:00:00.000Z', status: 'completed', objective: 'Owner objective', sources: '', features: '', gathered: 'Collected text', gaps: '', outcome: 'Reported' });
  } finally { globalThis.fetch = original; }
  assert.deepEqual(calls, []);
  resetContradictionsForTests();
});

test('learning records keep the method and drop user-supplied results', () => {
  const entry = learningEntry({ agentId: 'a3', method: toolMethod(taskContext()), runId: 'run', taskId: 'task', missionId: 'mission', status: 'succeeded', result: 'The owner asked for a private name and a quote.' });
  const stored = userAgnosticLearningRecord(entry);
  assert.equal(stored.key, entry.key);
  assert.equal(stored.result, 'success');
  assert.equal(stored.lesson.includes('private name'), false);
});

test('the client joins journal references to the cached dictionary once', () => {
  resetInversionForTests();
  const dictionary: IntelligenceDictionary = { revision: 'pmesii-pt-baseline', fetchedAt: '2026-10-02T00:00:00.000Z', tools: [{ toolId: 'tool-3', name: 'Browser Collector' }], countries: [{ name: 'Afghanistan', variables: [] }] };
  const snapshot = { revision: 4, refs: [{ toolId: 'tool-3', country: 'Afghanistan', alert: 'failed' }] };
  const first = invertSnapshot(snapshot, dictionary);
  const second = invertSnapshot(snapshot, dictionary);
  assert.equal(first, second);
  assert.equal(first.intelligence?.references[0].toolName, 'Browser Collector');
  assert.equal(first.intelligence?.references[0].countryName, 'Afghanistan');
  assert.equal(invertSnapshot(snapshot, null), snapshot);
});
