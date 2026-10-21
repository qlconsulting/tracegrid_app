import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { polarizationDistinctions, preparePolarization } from '../lib/tracegrid/vader/polarization';
import { scoreValidatedQuotation } from '../lib/tracegrid/vader/quotation';

const opposed = [
  { source: 'x' as const, quotation: 'VADER is smart, handsome, and funny.' },
  { source: 'us-media' as const, quotation: 'VADER is not smart, handsome, nor funny.' },
];

test('opposed quotations stay separate and do not become a polarization score', () => {
  const review = preparePolarization(opposed);
  assert.equal(review.ready, true);
  if (!review.ready) return;
  assert.equal(review.quotations.length, 2);
  for (const [index, item] of review.quotations.entries()) {
    const scored = scoreValidatedQuotation(opposed[index]!.quotation);
    assert.equal(scored.scored, true);
    if (!scored.scored) continue;
    assert.equal(item.source, opposed[index]!.source);
    assert.deepEqual({ neg: item.neg, neu: item.neu, pos: item.pos, compound: item.compound }, { neg: scored.neg, neu: scored.neu, pos: scored.pos, compound: scored.compound });
  }
  assert.notEqual(review.quotations[0]!.compound, review.quotations[1]!.compound);
  assert.deepEqual(review.distinctions, {
    disagreement: null,
    'competing-narratives': null,
    'ideological-division': null,
    'coordinated-influence': null,
    'emotional-intensity': null,
    'polarized-engagement': null,
    'social-or-political-polarization': null,
  });
  assert.deepEqual([...polarizationDistinctions], Object.keys(review.distinctions));
  assert.equal('polarization' in review, false);
  assert.equal('compound' in review, false);
  assert.equal('engagement' in review, false);
});

test('one quotation and a blank set are not polarization', () => {
  assert.deepEqual(preparePolarization([]), { ready: false, reason: 'empty' });
  assert.deepEqual(preparePolarization([{ source: 'reddit', quotation: '  ' }]), { ready: false, reason: 'empty' });
  assert.deepEqual(preparePolarization([{ source: 'foreign-media', quotation: 'Today SUX!' }]), { ready: false, reason: 'isolated' });
  const kept = preparePolarization([
    { source: 'us-local', quotation: '   ' },
    { source: 'tiktok', quotation: 'Today SUX!' },
  ]);
  assert.deepEqual(kept, { ready: false, reason: 'isolated' });
});

test('mission execution does not call polarization review yet', () => {
  for (const path of ['lib/tracegrid/conductor/interactive.ts', 'lib/tracegrid/conductor/service.ts', 'lib/tracegrid/agent-contracts.ts', 'lib/tracegrid/provider-catalog.ts', 'lib/tracegrid/conductor/validation-handoff.ts']) {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.equal(source.includes('preparePolarization'), false, path);
  }
});
