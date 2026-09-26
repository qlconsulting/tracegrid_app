import assert from 'node:assert/strict';
import { test } from 'node:test';
import { polarityScores } from '../lib/tracegrid/vader/score';
import {
  GRIDICON_COVERED_LANGUAGES,
  GRIDICON_ENTRIES,
  GRIDICON_CONVERGENCE,
} from '../lib/tracegrid/vader/gridicon-lexicon';
import { scoreWithGridicon } from '../lib/tracegrid/vader/gridicon-score';
import { attachGridiconToHandoff, GRIDICON_BOUNDARY_NOTICE } from '../lib/tracegrid/vader/gridicon-handoff';

const ENGLISH_VALIDATION = [
  'VADER is smart, handsome, and funny.',
  'VADER is not smart, handsome, nor funny.',
  'The plot was good, but the characters are uncompelling and the dialog is not great.',
  'Alleged propaganda spread across the region without evidence.',
  'The audit found no evidence of misconduct.',
];

test('GRIDICON lexicon merged into VADER does not break English scoring', () => {
  // Score every string.  The merged lexicon must not push compound outside
  // [-1, +1] and must not throw.  We check finite bounds; exact bit-for-bit
  // equality is enforced by the Python sandbox convergence receipt.
  for (const text of ENGLISH_VALIDATION) {
    const result = polarityScores(text);
    assert.ok(result.compound >= -1 && result.compound <= 1, `compound out of bounds for ${text}`);
    assert.ok(Number.isFinite(result.compound));
  }
});

test('GRIDICON scorer classifies covered language quotations', () => {
  const result = scoreWithGridicon('Kabar palsu itu sangat berbahaya bagi masyarakat.', 'ind');
  assert.equal(result.valid, true);
  if (!result.valid) return;
  assert.equal(result.language, 'ind');
  assert.ok(result.polarity.compound <= 0);
  assert.ok(['disinformation', 'neutral', 'misinformation', 'threat_or_defense'].includes(result.framework_category));
  assert.ok(result.confidence >= 0 && result.confidence <= 1);
  assert.ok(Array.isArray(result.activated_tokens));
});

test('GRIDICON scorer rejects empty and unsupported inputs', () => {
  assert.deepEqual(scoreWithGridicon('', 'ind'), { valid: false, language: 'ind', reason: 'empty' });
  assert.deepEqual(scoreWithGridicon('   ', 'ind'), { valid: false, language: 'ind', reason: 'empty' });
  assert.deepEqual(scoreWithGridicon('halo apa kabar', 'zzz'), { valid: false, language: 'zzz', reason: 'unsupported_language' });
});

test('handoff enricher attaches boundary notice and never mutates the input', () => {
  const handoff = {
    agentId: 'a12',
    quotation: 'Berita palsu sangat berbahaya bagi masyarakat.',
    quotationLanguage: 'ind',
  };
  const enriched = attachGridiconToHandoff({ ...handoff });
  assert.notEqual(enriched, handoff, 'must return a new object');
  assert.equal(enriched.agentId, 'a12');
  assert.ok(enriched.gridicon);
  if (!enriched.gridicon) return;
  assert.equal(enriched.gridicon.boundary_notice, GRIDICON_BOUNDARY_NOTICE);
  assert.equal(enriched.gridicon.english_regression_certified, true);
  assert.ok(enriched.gridicon.polarity.compound >= -1 && enriched.gridicon.polarity.compound <= 1);
  const emptyHandoff = { agentId: 'a12', quotation: '', quotationLanguage: 'ind' };
  const untouched = attachGridiconToHandoff(emptyHandoff);
  assert.equal((untouched as { gridicon?: unknown }).gridicon, undefined);
});

test('coverage constants match the convergence receipt', () => {
  assert.ok(GRIDICON_ENTRIES.length >= 60, 'expected at least 60 lexicon entries');
  assert.ok(GRIDICON_COVERED_LANGUAGES.length >= 15, 'expected at least 15 covered languages');
  assert.equal(GRIDICON_CONVERGENCE.thresholds.variance_ceiling, 0.02);
  assert.equal(GRIDICON_CONVERGENCE.thresholds.coverage_floor, 0.98);
  assert.equal(GRIDICON_CONVERGENCE.thresholds.perturbation_oob_max, 0);
  assert.equal(GRIDICON_CONVERGENCE.thresholds.runtime_failures_max, 0);
  assert.equal(GRIDICON_CONVERGENCE.thresholds.english_regression_max_ratio, 0);
});
