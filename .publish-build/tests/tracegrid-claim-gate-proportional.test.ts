import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractDirectText } from '../lib/tracegrid/intake/source-extraction';
import { emptyMission } from '../lib/tracegrid/intelligence-types';
import { groundSourceReview, applySourcePrefill } from '../lib/tracegrid/intake/prefill';
import { claimsAreIsolated, dynamicIntakeDirective, mayAugmentIntake } from '../lib/tracegrid/intake/intake-gates';
import { governIngestion } from '../lib/tracegrid/intake/ingestion-analysis';
import { unsupportedClaims } from '../lib/tracegrid/intake/unsupported-claims';

const claim = 'Last month, the minister said the estimated total cost of the two wars could exceed $27 billion.';
const report = (index: number) => `Update ${index}: Seattle Transit described ferry maintenance at Colman Dock and asked commuters to plan alternate routes during the repairs.`;
const long = (claims: number, total = 40) => Array.from({ length: total }, (_, index) => index < claims ? claim.replace('$27', `$${27 + index}`) : report(index)).join(' ');
const mission = (text: string) => { const source = extractDirectText(text); return { ...emptyMission, contentSource: source, supportingMaterial: source.text, intake: { axiomEnabled: false } }; };
const cue = (value: string, quote = value) => ({ value, quote, origin: 'source' });
const empty = { focus: null, keywords: null, sourceScope: null, name: null, description: null };

test('a long coherent source with one isolated claim may fill intake, but never from the claim sentence', () => {
  const text = long(1);
  assert.ok(text.length >= 2000);
  assert.equal(unsupportedClaims(text).length, 1);
  assert.equal(claimsAreIsolated(text), true);
  assert.equal(mayAugmentIntake(text), true);
  assert.equal(governIngestion({ source: text, request: '' }).augmentation, 'allowed');
  const current = mission(text);
  const review = groundSourceReview({ summary: 'Seattle Transit describes ferry maintenance.', descriptors: { who: cue('Seattle Transit'), what: cue('ferry maintenance'), when: null, where: cue('Colman Dock'), why: cue('the two wars', claim) }, suggestions: { ...empty, description: { value: 'Assess ferry maintenance at Colman Dock.', quote: 'Seattle Transit described ferry maintenance at Colman Dock' }, keywords: { value: ['wars'], quote: claim } } }, current);
  assert.equal(review.descriptors.who?.value, 'Seattle Transit');
  assert.equal(review.descriptors.why, null);
  assert.equal(review.suggestions.keywords, null);
  assert.match(review.suggestions.description?.value ?? '', /ferry maintenance/);
  const filled = applySourcePrefill(current, review, crypto.randomUUID());
  assert.match(filled.description, /ferry maintenance/);
  const { contentSource: _source, supportingMaterial: _material, intake: _intake, ...form } = filled;
  assert.doesNotMatch(JSON.stringify(form), /billion|wars/);
  assert.equal(filled.supportingMaterial, current.supportingMaterial);
});

test('short or claim-dense sources still fill nothing and stay attached for validation', () => {
  const dense = long(5);
  assert.equal(claimsAreIsolated(dense), false);
  assert.equal(mayAugmentIntake(dense), false);
  const short = `${claim} ${report(1)}`;
  assert.ok(short.length < 2000);
  assert.equal(mayAugmentIntake(short), false);
  for (const text of [dense, short]) {
    const review = groundSourceReview({ summary: 'Seattle Transit describes ferry maintenance.', descriptors: { who: cue('Seattle Transit'), what: cue('ferry maintenance'), when: null, where: cue('Colman Dock'), why: null }, suggestions: { ...empty, description: { value: 'Assess ferry maintenance at Colman Dock.', quote: 'Seattle Transit described ferry maintenance at Colman Dock' } } }, mission(text));
    assert.equal(review.count, 0);
    assert.equal(review.suggestions.description, null);
    assert.match(dynamicIntakeDirective(text), /Do not fill intake from this text/);
  }
});

test('the received-information directive keeps isolated claims out of intake and unestablished', () => {
  const directive = dynamicIntakeDirective(long(1));
  assert.match(directive, /Keep this reference for validation/);
  assert.match(directive, /Unsupported claims: 1\./);
  assert.match(directive, /isolated in a longer coherent text/);
  assert.match(directive, /Do not fill intake from them or quote them as support/);
  assert.match(directive, /do not treat them as established/);
  assert.doesNotMatch(directive, /Do not fill intake from this text/);
});
