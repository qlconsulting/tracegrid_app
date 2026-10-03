import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCountryPmesii } from '../lib/tracegrid/country-pmesii';
import { contradictionCriteriaLabel, contradictionCriterion, contradictionRecencyView, contradictionReviewChoices, contradictionTenantHash, pendingContradictions, resetContradictionsForTests, stageOperationalContradiction } from '../lib/tracegrid/intelligence/contradictions';
import { contradictionMethodNote } from '../lib/tracegrid/intelligence/contradiction-learning';
import { OFFICIAL_DOCUMENTATION_CRITERIA, doctrinalEntryFromFields, planDoctrinalPromotions, stageNewerOfficialDocument } from '../lib/tracegrid/intelligence/doctrinal-directory';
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

test('learning records keep the method and drop user-supplied results', async () => {
  const entry = learningEntry({ agentId: 'a3', method: toolMethod(taskContext()), runId: 'run', taskId: 'task', missionId: 'mission', status: 'succeeded', result: 'The owner asked for a private name and a quote.' });
  const stored = await userAgnosticLearningRecord(entry);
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
  assert.equal(maps.doctrinalMap.AFG, undefined);
  const first = invertSnapshot(snapshot, dictionary);
  const second = invertSnapshot(snapshot, dictionary);
  assert.equal(first, second);
  assert.equal(first.intelligence?.references[0].toolName, 'Browser Collector');
  assert.equal(first.intelligence?.references[0].countryName, 'Afghanistan');
  assert.equal(invertSnapshot(snapshot, null), snapshot);
  assert.equal(first.intelligence?.references[0].doctrine, null);
});

test('a newer official document is staged and the cached doctrinal map stays the baseline', () => {
  process.env.NODE_TEST_CONTEXT = '1';
  resetContradictionsForTests();
  resetInversionForTests();
  const doctrine = { countryCode: 'AFG', countryName: 'Afghanistan', title: 'Cached law', link: 'https://old.example/law', authority: 'Ministry', publishedOn: '2020-01-01' };
  const dictionary: IntelligenceDictionary = { revision: 'pmesii-pt-baseline', fetchedAt: '2026-10-02T00:00:00.000Z', tools: [], countries: [{ name: 'Afghanistan', variables: [] }], doctrine: [doctrine] };
  const maps = intelligenceHashMaps(dictionary);
  assert.equal(maps.doctrinalMap.AFG, doctrine);
  assert.equal(maps.doctrinalMap.AFG.link, 'https://old.example/law');
  const joined = invertSnapshot({ refs: [{ toolId: 'tool-3', country: 'Afghanistan', alert: '' }] }, dictionary);
  assert.equal(joined.intelligence?.references[0].doctrine?.link, 'https://old.example/law');
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => { calls.push(String(url)); return new Response('{}'); }) as typeof fetch;
  try {
    stageNewerOfficialDocument({ countryCode: 'af', existingLink: doctrine.link, proposedLink: 'https://new.example/law', title: '2026 statute', sourceAgent: 'a6', taskId: 'validation', missionId: 'run-9', observedAt: '2026-10-02T12:00:00.000Z' });
    stageNewerOfficialDocument({ countryCode: 'AF', existingLink: doctrine.link, proposedLink: doctrine.link, title: 'same', sourceAgent: 'a6', taskId: 'validation', missionId: 'run-9' });
    stageNewerOfficialDocument({ countryCode: 'AF', existingLink: doctrine.link, proposedLink: 'not-a-url', sourceAgent: 'a6', taskId: 'validation', missionId: 'run-9' });
  } finally { globalThis.fetch = original; }
  assert.deepEqual(calls, []);
  const [row] = pendingContradictions();
  assert.equal(pendingContradictions().length, 1);
  assert.equal(row.targetTable, 'Doctrinal Reference Directory');
  assert.equal(row.fieldKey, 'AFG');
  assert.equal(row.reviewStatus, 'Pending Review');
  assert.equal(row.criterion, 'official-documentation');
  assert.equal(row.criteriaLabel, OFFICIAL_DOCUMENTATION_CRITERIA);
  assert.equal(contradictionCriteriaLabel('official-documentation'), OFFICIAL_DOCUMENTATION_CRITERIA);
  assert.equal(row.existingBaseline, doctrine.link);
  assert.match(row.proposedValue, /https:\/\/new\.example\/law/);
  assert.match(row.proposedValue, /2026 statute/);
  assert.equal(maps.doctrinalMap.AFG.link, doctrine.link);
  const plan = planDoctrinalPromotions([
    row,
    { targetTable: row.targetTable, fieldKey: 'AF', proposedValue: row.proposedValue, reviewStatus: 'Approved Override', observedAt: '2026-10-02T13:00:00.000Z' },
    { targetTable: 'Country PMESII-PT', fieldKey: 'AF', proposedValue: 'https://other.example/law', reviewStatus: 'Approved Override', observedAt: '2026-10-02T14:00:00.000Z' },
    { targetTable: row.targetTable, fieldKey: 'AF', proposedValue: 'https://older.example/law', reviewStatus: 'Approved Override', observedAt: '2026-10-02T11:00:00.000Z' },
  ]);
  assert.deepEqual(plan, [{ countryCode: 'AFG', link: 'https://new.example/law', title: '2026 statute' }]);
  const note = contradictionMethodNote(pendingContradictions(), 'run-9', 'tracegrid');
  assert.match(note, /recorded 1 pending baseline contradictions/);
  assert.match(note, /New\/More Recent Official Documentation Identified/);
  assert.match(note, /doctrinal directory were not changed/);
  assert.equal(note.includes('2026 statute'), false);
  assert.equal(note.includes('https://new.example/law'), false);
  assert.match(contradictionMethodNote(pendingContradictions(), 'run-9', 'other-tenant'), /recorded 0 pending baseline contradictions/);
  assert.match(contradictionMethodNote(pendingContradictions(), 'other-mission', 'tracegrid'), /recorded 0 pending baseline contradictions/);
  resetContradictionsForTests();
});

test('the doctrinal directory read accepts the live Teable column names', () => {
  const entry = doctrinalEntryFromFields({
    'Country Code': 'af',
    'Document Title': '2024 law',
    'Reference URL / Source Link': 'See https://law.example/af',
    'Publication Date': '2024-06-01',
  });
  assert.deepEqual(entry, {
    countryCode: 'AFG',
    countryName: '',
    title: '2024 law',
    link: 'https://law.example/af',
    authority: '',
    publishedOn: '2024-06-01',
  });
  assert.equal(doctrinalEntryFromFields({ Country_Code: 'US', Document_Link: 'http://insecure.example' }), null);
});
