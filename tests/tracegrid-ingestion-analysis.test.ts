import assert from 'node:assert/strict';
import { test } from 'node:test';
import { governIngestion, ingestionDirective } from '../lib/tracegrid/intake/ingestion-analysis';
import { groundSourceReview } from '../lib/tracegrid/intake/prefill';
import { missionDraftSchema } from '../lib/tracegrid/intelligence-types';
import { initialWorkspace } from '../lib/tracegrid/runtime/persistence-types';

const opord = `1. Situation\nThe ferry terminal in Seattle is closed.\n2. Mission\nSeattle Transit will restore ferry service.\n3. Execution\nCrews repair the ramp in phases.\n4. Sustainment\nSpare parts remain at the depot.\n5. Command and Signal\nThe duty officer is the point of contact.`;

test('one quoted passage and heading words do not yet assert an order or an expertise', () => {
  const proposed = { domain: 'restore ferry service', domainQuote: 'Seattle Transit will restore ferry service.', slots: { situation: { value: 'ferry terminal in Seattle is closed', quote: 'The ferry terminal in Seattle is closed.', origin: 'source' as const }, mission: { value: 'invented task', quote: 'This sentence is not in the order.', origin: 'source' as const }, execution: null, sustainment: null, command: null } };
  const first = governIngestion({ source: opord, request: '', proposed });
  const second = governIngestion({ source: opord, request: '', proposed });
  assert.equal(first.form, 'unresolved');
  assert.equal(first.domain, 'Unresolved subject');
  assert.equal(first.domainQuote, null);
  assert.equal(first.slots.situation?.value, 'ferry terminal in Seattle is closed');
  assert.equal(first.slots.mission, null);
  assert.deepEqual(second, first);
  assert.match(ingestionDirective(first), /Expertise withheld/);
});

test('expertise is recorded only after two independent quoted passages support the subject', () => {
  const proposed = { domain: 'restore ferry service', domainQuote: 'Seattle Transit will restore ferry service.', slots: { situation: { value: 'ferry terminal in Seattle is closed', quote: 'The ferry terminal in Seattle is closed.', origin: 'source' as const }, mission: { value: 'restore ferry service', quote: 'Seattle Transit will restore ferry service.', origin: 'source' as const }, execution: { value: 'repair the ramp in phases', quote: 'Crews repair the ramp in phases.', origin: 'source' as const }, sustainment: null, command: null } };
  const analysis = governIngestion({ source: opord, request: 'Assess port congestion at the Port of Tacoma.', proposed });
  assert.equal(analysis.form, 'opord');
  assert.equal(analysis.domain, 'restore ferry service');
  assert.match(analysis.expertise, /restore ferry service/);
  assert.equal(analysis.expertise.includes('Port of Tacoma'), false);
  assert.match(ingestionDirective(analysis), /not evidence/);
});

test('user text alone does not become an expertise assertion', () => {
  const analysis = governIngestion({ source: '', request: 'Assess port congestion at the Port of Tacoma.' });
  assert.equal(analysis.form, 'unresolved');
  assert.equal(analysis.domain, 'Unresolved subject');
  assert.equal(analysis.domainQuote, null);
  assert.match(analysis.expertise, /withheld an expertise posture/);
});

test('source review records the governed analysis without treating an unquoted subject as expertise', () => {
  const text = 'Seattle Transit published a government report about ferry maintenance in Seattle on 2026-09-24 to protect commuter safety.';
  const mission = missionDraftSchema.parse({ ...structuredClone(initialWorkspace.draft), supportingMaterial: text, description: 'Assess the ferry report for the transport director.' });
  const review = groundSourceReview({ summary: 'The source discusses ferry maintenance.', descriptors: { who: null, what: null, when: null, where: null, why: null }, suggestions: { name: null, description: null, startDate: null, endDate: null, focus: null, keywords: null, sourceScope: null, timeZone: null }, ingestion: { domain: 'secret program', domainQuote: 'not in the source', slots: { situation: null, mission: null, execution: null, sustainment: null, command: null } } }, mission);
  assert.equal(review.analysis?.governed, true);
  assert.equal(review.analysis?.form, 'unresolved');
  assert.equal(review.analysis?.domain, 'Unresolved subject');
  assert.match(review.analysis?.expertise ?? '', /withheld an expertise posture/);
});
