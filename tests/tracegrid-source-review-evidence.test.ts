import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sourceReviewEvidence } from '../lib/tracegrid/intake/source-review-evidence';
import { applySourcePrefill, displayedDescriptors, groundSourceReview, humanDraftEdit } from '../lib/tracegrid/intake/prefill';
import { governIngestion } from '../lib/tracegrid/intake/ingestion-analysis';
import { noCues, reviewedSource, sourceCue, sourceText } from './source-review-evidence-fixtures';

// These fixtures exercise the real grounding function, not invented display counts.
test('reproduces five source descriptors with zero expertise findings and preserves both meanings', () => {
  const mission = reviewedSource();
  const review = mission.intake!.sourceReview!;
  assert.equal(review.count, 5);
  assert.equal(Object.values(review.analysis!.findings).filter(Boolean).length, 0);
  assert.equal(review.analysis!.status, 'withheld');
  const before = structuredClone(mission);
  const evidence = sourceReviewEvidence(mission)!;
  assert.equal(evidence.count, 5);
  assert.equal(evidence.unmatchedCount, 0);
  assert.deepEqual(evidence.cues.map(item => item.cue?.value), ['Seattle Transit', 'ferry maintenance', '2026-09-24', 'Seattle', 'protect commuter safety']);
  assert.deepEqual(mission, before, 'Presentation must never rewrite the review or promote expertise');
});

test('expertise findings can reject paraphrased values while descriptor excerpts still match', () => {
  const mission = reviewedSource();
  mission.intake!.sourceReview!.analysis = governIngestion({ source: sourceText, request: '', proposed: {
    domain: 'ferry maintenance', domainQuote: 'a report about ferry maintenance',
    findings: { ...noCues, what: sourceCue('maintenance of ferries', 'ferry maintenance') },
  } });
  assert.equal(mission.intake!.sourceReview!.analysis!.findings.what, null);
  assert.equal(sourceReviewEvidence(mission)!.count, 5);
  assert.equal(sourceReviewEvidence(mission)!.review.analysis!.status, 'withheld');
});

test('recomputes from displayed excerpts instead of trusting an inflated or deflated saved count', () => {
  const mission = reviewedSource(), review = mission.intake!.sourceReview!;
  review.count = 0;
  assert.equal(sourceReviewEvidence(mission)!.count, 5);
  review.descriptors.when = null;
  review.descriptors.where = null;
  review.descriptors.why = null;
  review.count = 5;
  const evidence = sourceReviewEvidence(mission)!;
  assert.equal(evidence.count, 2);
  assert.deepEqual(evidence.cues.filter(item => !item.cue).map(item => item.key), ['when', 'where', 'why']);
  assert.equal(evidence.unmatchedCount, 0, 'Absent cues are not fabricated or described as corrupted');
});

test('counts only matching body excerpts, excluding quotes found only in titles or human requests', () => {
  const mission = reviewedSource();
  mission.name = 'Invented carrier';
  mission.description = 'Investigate an invented launch in Portland.';
  mission.intake!.sourceReview!.descriptors.who = sourceCue('Invented carrier');
  mission.intake!.sourceReview!.descriptors.where = sourceCue('Portland');
  const evidence = sourceReviewEvidence(mission)!;
  assert.equal(evidence.count, 3);
  assert.equal(evidence.unmatchedCount, 2);
  assert.equal(evidence.cues.find(item => item.key === 'who')!.cue, null);
});

test('a quote must be contiguous, with the existing case and whitespace normalization', () => {
  const mission = reviewedSource(), review = mission.intake!.sourceReview!;
  review.descriptors.who = sourceCue('Seattle Transit', 'seattle\n TRANSIT');
  review.descriptors.what = sourceCue('ferry maintenance', 'ferry ... maintenance');
  review.descriptors.where = sourceCue('Seattle', ' ');
  const evidence = sourceReviewEvidence(mission)!;
  assert.equal(evidence.count, 3);
  assert.equal(evidence.unmatchedCount, 2);
  assert.equal(evidence.cues[0].cue?.value, 'Seattle Transit');
});

test('never promotes source cues into expertise or expertise findings into source counts', () => {
  const mission = reviewedSource(), review = mission.intake!.sourceReview!;
  review.analysis = governIngestion({ source: sourceText, request: '', proposed: {
    domain: 'ferry maintenance', domainQuote: 'a report about ferry maintenance',
    findings: { ...noCues, who: sourceCue('Seattle Transit'), what: sourceCue('ferry maintenance') },
  } });
  assert.equal(review.analysis.status, 'supported');
  review.descriptors = { ...noCues };
  assert.equal(sourceReviewEvidence(mission)!.count, 0);
  assert.equal(sourceReviewEvidence(mission)!.review.analysis!.status, 'supported');
});

test('a withheld expertise result still preserves an individually supported finding', () => {
  const mission = reviewedSource(), review = mission.intake!.sourceReview!;
  review.analysis = governIngestion({ source: sourceText, request: '', proposed: {
    domain: 'ferry maintenance', domainQuote: 'a report about ferry maintenance',
    findings: { ...noCues, who: sourceCue('Seattle Transit') },
  } });
  assert.equal(review.analysis.status, 'withheld');
  assert.equal(review.analysis.findings.who?.value, 'Seattle Transit');
  assert.equal(sourceReviewEvidence(mission)!.count, 5);
});

test('stale, removed and request-only sources cannot display a completed source review', () => {
  for (const text of ['', 'Unreadable', sourceText.replaceAll('Seattle', 'Portland')]) {
    const mission = reviewedSource();
    mission.supportingMaterial = text;
    assert.equal(sourceReviewEvidence(mission), null);
  }
  const mission = reviewedSource();
  mission.contentSource = { name: 'Human request', text: sourceText, kind: 'text', inputPurpose: 'mission-request' };
  assert.equal(sourceReviewEvidence(mission), null);
});

test('uses extracted content rather than a divergent supporting-material field', () => {
  const mission = reviewedSource();
  mission.contentSource = { name: 'Supplied text', text: sourceText, kind: 'text', inputPurpose: 'source-material' };
  const raw = mission.intake!.sourceReview!;
  const { summary, descriptors, suggestions, ingestion } = raw;
  mission.intake!.sourceReview = groundSourceReview({ summary, descriptors, suggestions, ingestion }, mission);
  mission.supportingMaterial = 'A different body mentions Portland.';
  mission.intake!.sourceReview!.descriptors.where = sourceCue('Portland');
  assert.equal(sourceReviewEvidence(mission)!.count, 4);
  assert.equal(sourceReviewEvidence(mission)!.unmatchedCount, 1);
});

test('saved reviews with no expertise analysis remain inspectable without inventing an expertise result', () => {
  const mission = reviewedSource();
  delete mission.intake!.sourceReview!.analysis;
  const evidence = sourceReviewEvidence(mission)!;
  assert.equal(evidence.count, 5);
  assert.equal(evidence.review.analysis, undefined);
});

test('human edits and deliberate clears remain separate from the original source reading', () => {
  const mission = reviewedSource(), review = mission.intake!.sourceReview!;
  const filled = applySourcePrefill(mission, review, 'source-review-test');
  const edited = humanDraftEdit(filled, { ...filled, name: 'My chosen name', intake: { ...filled.intake!, details: { who: '', where: 'Portland' } } });
  const evidence = sourceReviewEvidence(edited)!;
  assert.equal(evidence.count, 5, 'The card counts original source cues, not edited form completeness');
  assert.equal(evidence.cues.find(item => item.key === 'where')!.cue!.value, 'Seattle');
  assert.equal(displayedDescriptors(edited).who, null);
  assert.equal(displayedDescriptors(edited).where!.value, 'Portland');
  assert.equal(edited.name, 'My chosen name');
  const again = applySourcePrefill(edited, review, 'source-review-test-late');
  assert.equal(again.name, 'My chosen name');
  assert.equal(displayedDescriptors(again).who, null);
  assert.equal(again.intake?.qualificationId, undefined);
});
