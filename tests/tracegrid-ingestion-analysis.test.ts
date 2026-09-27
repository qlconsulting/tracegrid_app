import assert from 'node:assert/strict';
import { test } from 'node:test';
import { governIngestion, ingestionDirective } from '../lib/tracegrid/intake/ingestion-analysis';
import { groundSourceReview } from '../lib/tracegrid/intake/prefill';
import { missionDraftSchema } from '../lib/tracegrid/intelligence-types';
import { initialWorkspace } from '../lib/tracegrid/runtime/persistence-types';

const filing = 'Northwind Foods reported a recall of frozen meals after a supplier found a packaging defect. The recall covers products shipped from its Chicago plant. The company said the step protects retail customers.';

const empty = { who: null, what: null, when: null, where: null, why: null };

test('one quoted passage does not assert a subject', () => {
  const proposed = { domain: 'packaging defect', domainQuote: 'a supplier found a packaging defect', findings: { ...empty, what: { value: 'recall of frozen meals', quote: 'reported a recall of frozen meals', origin: 'source' as const } } };
  const first = governIngestion({ source: filing, request: '', proposed });
  const second = governIngestion({ source: filing, request: '', proposed });
  assert.equal(first.status, 'withheld');
  assert.equal(first.domain, 'Unresolved subject');
  assert.equal(first.domainQuote, null);
  assert.equal(first.findings.what?.value, 'recall of frozen meals');
  assert.deepEqual(second, first);
  assert.match(ingestionDirective(first), /Expertise withheld/);
  assert.equal(ingestionDirective(first).includes('military'), true);
  assert.deepEqual(first.unsupportedClaims, []);
  assert.equal(first.augmentation, 'allowed');
  assert.match(ingestionDirective(first), /Unsupported claims: none/);
});

test('two independent quotations support expertise when the mission is the same subject', () => {
  const proposed = { domain: 'packaging defect', domainQuote: 'a supplier found a packaging defect', findings: { ...empty, who: { value: 'Northwind Foods', quote: 'Northwind Foods reported a recall', origin: 'source' as const }, what: { value: 'recall of frozen meals', quote: 'reported a recall of frozen meals', origin: 'source' as const }, where: { value: 'Chicago plant', quote: 'shipped from its Chicago plant', origin: 'source' as const } } };
  const analysis = governIngestion({ source: filing, request: 'Assess the packaging defect Northwind Foods found at its Chicago plant.', proposed });
  assert.equal(analysis.status, 'supported');
  assert.equal(analysis.domain, 'packaging defect');
  assert.match(analysis.expertise, /packaging defect/);
  assert.match(ingestionDirective(analysis), /domain agnostic/);
  assert.match(ingestionDirective(analysis), /plan alignment becomes more accurate/i);
  assert.match(ingestionDirective(analysis), /separate from the information confidence scale/i);
  assert.deepEqual(analysis.unsupportedClaims, []);
  assert.equal(analysis.augmentation, 'allowed');
  assert.match(ingestionDirective(analysis), /Unsupported claims: none/);
});

test('a mission that does not share the artifact stays the scope anchor', () => {
  const proposed = { domain: 'packaging defect', domainQuote: 'a supplier found a packaging defect', findings: { ...empty, who: { value: 'Northwind Foods', quote: 'Northwind Foods reported a recall', origin: 'source' as const }, what: { value: 'recall of frozen meals', quote: 'reported a recall of frozen meals', origin: 'source' as const }, where: { value: 'Chicago plant', quote: 'shipped from its Chicago plant', origin: 'source' as const } } };
  const analysis = governIngestion({ source: filing, request: 'Write an operations order for the night shift.', proposed });
  assert.equal(analysis.status, 'withheld');
  assert.equal(analysis.domain, 'Unresolved subject');
  assert.match(analysis.expertise, /mission remains the scope anchor/);
  assert.equal(analysis.expertise.includes('operations order'), false);
  assert.equal(analysis.expertise.includes('packaging defect'), false);
  assert.match(ingestionDirective(analysis), /Plan alignment becomes more accurate/);
});

test('user text alone does not become an expertise assertion', () => {
  const analysis = governIngestion({ source: '', request: 'Compare two software vendors for the finance team.' });
  assert.equal(analysis.status, 'withheld');
  assert.equal(analysis.domain, 'Unresolved subject');
  assert.match(analysis.expertise, /withheld an expertise posture/);
});

test('source review records the governed analysis without treating an unquoted subject as expertise', () => {
  const text = 'Seattle Transit published a government report about ferry maintenance in Seattle on 2026-09-24 to protect commuter safety.';
  const mission = missionDraftSchema.parse({ ...structuredClone(initialWorkspace.draft), supportingMaterial: text, description: 'Assess the ferry report for the transport director.' });
  const review = groundSourceReview({ summary: 'The source discusses ferry maintenance.', descriptors: empty, suggestions: { name: null, description: null, startDate: null, endDate: null, focus: null, keywords: null, sourceScope: null, timeZone: null }, ingestion: { domain: 'secret program', domainQuote: 'not in the source', findings: empty } }, mission);
  assert.equal(review.analysis?.governed, true);
  assert.equal(review.analysis?.status, 'withheld');
  assert.equal(review.analysis?.domain, 'Unresolved subject');
  assert.match(review.analysis?.expertise ?? '', /withheld an expertise posture/);
});
