import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCountryPmesii } from '../lib/tracegrid/country-pmesii';
import { contradictionCriterion, contradictionRecencyView, contradictionReviewChoices, contradictionTenantHash, pendingContradictions, resetContradictionsForTests, stageOperationalContradiction } from '../lib/tracegrid/intelligence/contradictions';
import { claimContradictionRetries, pendingDeadLetters, resetDeadLettersForTests, retainFailedContradictionBatch, stageTelemetryDeadLetter } from '../lib/tracegrid/intelligence/dead-letter';
import { intelligenceHashMaps, invertSnapshot, resetInversionForTests } from '../lib/tracegrid/intelligence/invert';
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
  stageOperationalContradiction({ targetTable: 'Country PMESII-PT', fieldKey: 'Afghanistan:Military:Capabilities', existingBaseline: 'Cached assessment', proposedValue: 'Newer official figure', sourceAgent: 'a6', taskId: 'validation', sourceUrl: 'https://www.state.gov/example', missionId: 'run-1', observedAt: '2026-10-02T12:00:00.000Z' });
  stageOperationalContradiction({ targetTable: 'Mission Tool Map', fieldKey: 'tool-3', existingBaseline: 'Cached tool', proposedValue: 'Different tool note', sourceAgent: 'a2', taskId: 'collection', missionId: 'run-1', observedAt: '2026-10-02T11:00:00.000Z' });
  const [row, older] = pendingContradictions();
  assert.equal(row.reviewStatus, 'Pending Review');
  assert.equal(row.criterion, 'official-documentation');
  assert.equal(row.missionId, 'run-1');
  assert.equal(row.tenantId, 'tracegrid');
  assert.equal(row.organizationId, 'tracegrid');
  assert.equal(row.observedAt, '2026-10-02T12:00:00.000Z');
  assert.equal(older.observedAt < row.observedAt, true);
  assert.match(row.tenantHash, /^[a-f0-9]{64}$/);
  assert.notEqual(contradictionTenantHash({ tenantId: 'other-tenant', missionId: row.missionId, documentVersion: row.documentVersion }), row.tenantHash);
  assert.notEqual(contradictionTenantHash({ tenantId: row.tenantId, missionId: row.missionId, documentVersion: row.documentVersion }, 'secret'), contradictionTenantHash({ tenantId: row.tenantId, missionId: row.missionId, documentVersion: row.documentVersion }, ''));
  assert.match(row.proposedValue, /https:\/\/www\.state\.gov\/example/);
  const view = contradictionRecencyView({ 'Date and Time': 'fldDate', 'Review Status': 'fldStatus' });
  assert.equal(view.sort?.sortObjs[0].fieldId, 'fldDate');
  assert.equal(view.sort?.sortObjs[0].order, 'desc');
  assert.equal(view.options?.colorConfig.fieldId, 'fldStatus');
  assert.equal(contradictionReviewChoices()[0].color, 'redBright');
  resetDeadLettersForTests();
  retainFailedContradictionBatch([row]);
  stageTelemetryDeadLetter({ recordKey: 'runtime:1', tenantId: 'tracegrid', operation: 'append', record: { record_key: 'runtime:1' } });
  assert.equal(pendingDeadLetters().some(item => item.kind === 'contradiction' && item.id === row.id), true);
  assert.equal(pendingDeadLetters().some(item => item.kind === 'telemetry' && item.id === 'telemetry\0tracegrid\0runtime:1'), true);
  assert.equal(claimContradictionRetries(10)[0]?.payload.id, row.id);
  resetDeadLettersForTests();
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
  const maps = intelligenceHashMaps(dictionary);
  assert.equal(maps, intelligenceHashMaps(dictionary));
  assert.equal(maps.tools['tool-3'], 'Browser Collector');
  assert.equal(maps.countries.afghanistan, 'Afghanistan');
  assert.equal('find' in maps.tools, false);
  const first = invertSnapshot(snapshot, dictionary);
  const second = invertSnapshot(snapshot, dictionary);
  assert.equal(first, second);
  assert.equal(first.intelligence?.references[0].toolName, 'Browser Collector');
  assert.equal(first.intelligence?.references[0].countryName, 'Afghanistan');
  assert.equal(invertSnapshot(snapshot, null), snapshot);
});
