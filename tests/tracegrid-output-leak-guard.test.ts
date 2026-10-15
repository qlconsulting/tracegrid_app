import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foundationPackage } from '../lib/tracegrid/governance/foundation';
import {
  protectedFoundationShingles,
  findFoundationLeak,
  assertNoFoundationLeak,
  FoundationLeakError,
} from '../lib/tracegrid/governance/output-leak-guard';

const firstFoundationText = () => foundationPackage('1').documents[0].text;

test('catches a verbatim run copied from the foundation', () => {
  const words = firstFoundationText().split(/\s+/).filter(Boolean).slice(0, 20).join(' ');
  const shingles = protectedFoundationShingles('1');
  assert.ok(findFoundationLeak(words, shingles), 'a 20-word verbatim run should be detected');
  assert.throws(() => assertNoFoundationLeak({ answer: `Here you go: ${words}` }, shingles), FoundationLeakError);
});

test('catches case/whitespace/punctuation variation of a foundation run', () => {
  const words = firstFoundationText().split(/\s+/).filter(Boolean).slice(0, 12).join(' ');
  const mangled = words.toUpperCase().replace(/ /g, '  —  ');
  assert.ok(findFoundationLeak(mangled, protectedFoundationShingles('1')), 'normalization should defeat spacing/case tricks');
});

test('does not fire on legitimate analytic output (no false positive)', () => {
  const briefing = {
    title: 'Regional media posture — weekly assessment',
    summary: 'Open-source reporting indicates increased coordination among three outlets. Confidence is moderate; two claims remain uncorroborated and are flagged for follow-up collection.',
    findings: [
      { claim: 'Outlet A amplified Outlet B within 24 hours on three occasions.', evidenceIds: ['e1', 'e2'], assessment: 'Supported' },
    ],
    gaps: ['No primary-source confirmation of ownership links.'],
  };
  assert.doesNotThrow(() => assertNoFoundationLeak(briefing, protectedFoundationShingles('1')));
});

test('walks nested arrays and objects', () => {
  const words = firstFoundationText().split(/\s+/).filter(Boolean).slice(0, 10).join(' ');
  const shingles = protectedFoundationShingles('1');
  assert.throws(() => assertNoFoundationLeak({ a: [{ b: [`prefix ${words} suffix`] }] }, shingles), FoundationLeakError);
});

test('short snippets below the shingle size pass', () => {
  assert.equal(findFoundationLeak('only five words here now', protectedFoundationShingles('1')), null);
});
