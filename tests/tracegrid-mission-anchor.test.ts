import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { verifyCollectedEvidence } from '../lib/tracegrid/conductor/service';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import { governIngestion, ingestionDirective } from '../lib/tracegrid/intake/ingestion-analysis';
import { completenessStatus } from '../lib/tracegrid/intake/completeness';
import { applyChatPrefill } from '../lib/tracegrid/intake/chat-prefill';
import { missionReadinessErrors } from '../lib/tracegrid/intake/draft';
import { applySourcePrefill, displayedDescriptors, groundSourceReview, humanDraftEdit, preserveHumanLocks } from '../lib/tracegrid/intake/prefill';
import { groundQualification, meetsThreeOfFive } from '../lib/tracegrid/intake/qualification';
import { emptyMission, type Mission } from '../lib/tracegrid/intelligence-types';
import type { Evidence } from '../lib/tracegrid/runtime/contracts';

const ferry = 'Seattle Transit published a government report about ferry maintenance in Seattle. Jordan Hale asked the team to review the ferry maintenance and determine the result. Coverage from 2024-03-02 to 2024-03-20. The announced time zone is America/Los_Angeles.';
const meals = 'Northwind Labs published a company report about frozen meals in Chicago. Casey Nguyen asked the team to review the frozen meals and determine the result. The note cited intelligence reports. Coverage from 2024-06-02 to 2024-06-20. The announced time zone is America/Los_Angeles.';

function blank(text: string, proposed?: { domain: string; quote: string; who: string; what: string; where: string }) {
  return {
    summary: 'Source review.',
    descriptors: { who: null, what: null, when: null, where: null, why: null },
    suggestions: {
      name: null, description: null, startDate: null, endDate: null, focus: null, keywords: null, sourceScope: null, timeZone: null,
      features: null, expectedDeliverable: null, searchTargets: null, priority: null, confidence: null, outputLanguage: null,
    },
    ...(proposed ? {
      ingestion: {
        domain: proposed.domain,
        domainQuote: proposed.quote,
        findings: {
          who: { value: proposed.who, quote: proposed.who, origin: 'source' as const },
          what: { value: proposed.what, quote: proposed.what, origin: 'source' as const },
          when: null,
          where: { value: proposed.where, quote: proposed.where, origin: 'source' as const },
          why: null,
        },
      },
    } : {}),
  };
}

function sourced(text: string, request = ''): Mission {
  return {
    ...emptyMission,
    name: '',
    description: request,
    supportingMaterial: text,
    contentSource: { kind: 'text', name: 'Ingested artifact', text, inputPurpose: 'source-material' },
  };
}

test('two unrelated artifacts do not merge into one plan, and a stated mission stays the scope', () => {
  const combined = `${ferry} ${meals}`;
  const open = applySourcePrefill(sourced(combined), groundSourceReview(blank(combined), sourced(combined)), randomUUID());
  assert.match(open.name, /Seattle Transit/);
  assert.equal(open.name.toLowerCase().includes('northwind'), false);
  assert.equal(open.sourceScope?.sources.includes('intelligence'), false);
  assert.equal((open.focus ?? []).includes('Corporate'), false);
  assert.equal(open.startDate, '2024-03-02');
  assert.equal(open.contentSource?.text?.includes('Northwind Labs'), true);

  const request = 'Assess the ferry maintenance for Seattle Transit and determine the result in Seattle.';
  const mission: Mission = { ...sourced(meals, request), name: 'Seattle Transit ferry maintenance', focus: ['Government'] };
  const reviewed = applySourcePrefill(mission, groundSourceReview(blank(meals, {
    domain: 'frozen meals',
    quote: 'Northwind Labs published a company report about frozen meals in Chicago.',
    who: 'Northwind Labs',
    what: 'frozen meals',
    where: 'Chicago',
  }), mission), randomUUID());
  assert.equal(reviewed.name, mission.name);
  assert.equal(reviewed.description, request);
  assert.equal(reviewed.startDate, '');
  assert.equal(reviewed.endDate, '');
  assert.equal(reviewed.timeZone, undefined);
  assert.equal(reviewed.sourceScope?.sources.includes('intelligence'), false);
  assert.deepEqual(reviewed.focus, ['Government']);
  assert.deepEqual(reviewed.keywords ?? [], []);
  assert.equal(reviewed.confidence, 80);
  const analysis = reviewed.intake?.sourceReview?.analysis;
  assert.equal(analysis?.status, 'withheld');
  assert.match(analysis?.expertise ?? '', /mission remains the scope anchor/);
  assert.match(ingestionDirective(analysis!), /separate from the information confidence scale/);
  const conductor = localMissionInput(reviewed);
  assert.match(conductor.missionRequest.objective ?? '', /Seattle Transit/);
  assert.equal(conductor.contentSource.text.includes('frozen meals'), true);

  const aligned = applySourcePrefill(sourced(ferry, request), groundSourceReview(blank(ferry, {
    domain: 'ferry maintenance',
    quote: 'Seattle Transit published a government report about ferry maintenance in Seattle.',
    who: 'Seattle Transit',
    what: 'ferry maintenance',
    where: 'Seattle',
  }), { ...sourced(ferry, request), name: 'Seattle Transit ferry maintenance' }), randomUUID());
  assert.equal(aligned.intake?.sourceReview?.analysis?.status, 'supported');
  assert.equal(aligned.intake?.sourceReview?.analysis?.domain, 'ferry maintenance');
  assert.equal(aligned.startDate, '2024-03-02');
});

test('plan alignment accuracy is not the information confidence scale', () => {
  assert.match(completenessStatus(3, ['where', 'why']), /plan alignment more accurate/);
  assert.equal(completenessStatus(3, ['where', 'why']).toLowerCase().includes('confidence scale'), false);
  assert.match(completenessStatus(5, []), /most accurate plan alignment/);
  const mission: Mission = {
    ...emptyMission,
    name: 'Seattle Transit ferry maintenance',
    description: 'Assess the ferry maintenance for Seattle Transit and determine the result in Seattle.',
    intake: { axiomEnabled: false, details: { who: 'Seattle Transit', what: 'ferry maintenance', where: 'Seattle' } },
  };
  const qualified = groundQualification({
    descriptors: {
      who: { value: 'Seattle Transit', quote: 'Seattle Transit', origin: 'request' },
      what: { value: 'ferry maintenance', quote: 'ferry maintenance', origin: 'request' },
      when: null,
      where: { value: 'Seattle', quote: 'Seattle', origin: 'request' },
      why: null,
    },
    objective: mission.description,
    objectiveQuote: mission.description,
    answer: 'Confirm the request.',
  }, mission);
  assert.equal(qualified.ready, true);
  assert.equal(qualified.count, 3);
  assert.match(qualified.answer, /separate from the information confidence scale/);
  assert.equal(mission.confidence, 80);
});

test('collected evidence that does not share the mission subject is not accepted', () => {
  const input = localMissionInput({
    ...emptyMission,
    name: 'Seattle Transit ferry maintenance',
    description: 'Assess the ferry maintenance for Seattle Transit and determine the result in Seattle.',
    focus: ['Government'],
    features: { evidence: true },
  });
  const url = 'https://evidence.example.org/meals';
  const publishedAt = '2024-06-02T15:00:00.000Z';
  const quote = 'Northwind Labs published a company report about frozen meals';
  const body = `${meals} Source URL ${url} published ${publishedAt}.`;
  const row = { id: 'ev-1', invocationId: 'inv-1', missionId: 'm-1', taskId: 't-1', agentId: 'a3', connectionId: 'c-1', toolId: 'tool-1', collectedAt: '2026-09-26T00:00:00.000Z', digest: 'digest', validation: 'pending' as const, data: { url, text: body, publishedAt } } satisfies Evidence;
  const finding = { evidenceId: 'ev-1', relevant: true, quote, sourceUrl: url, sourceCategory: 'web' as const, publishedAt, publishedAtQuote: publishedAt, governance: { claim: quote, sourceWeight: 'Moderate' as const, weightingRationale: 'The page quotes the company report directly.', evidenceStatus: 'Validated' as const, independenceStatus: 'Unknown' as const, validationStatus: 'Validated' as const, confidenceContribution: 'Neutral' as const } };
  assert.throws(() => verifyCollectedEvidence(input, [row], { passed: true, findings: [finding], issues: [] }, true), /relevance/);
  const ferryUrl = 'https://evidence.example.org/ferry';
  const ferryQuote = 'Seattle Transit published a government report about ferry maintenance';
  const ferryBody = `${ferry} Source URL ${ferryUrl} published ${publishedAt}.`;
  const ferryRow = { ...row, data: { url: ferryUrl, text: ferryBody, publishedAt } };
  assert.doesNotThrow(() => verifyCollectedEvidence(input, [ferryRow], { passed: true, findings: [{ ...finding, quote: ferryQuote, sourceUrl: ferryUrl }], issues: [] }, true));
  const generic = governIngestion({ source: meals, request: '' });
  assert.equal(generic.status, 'withheld');
});

test('a human untoggle or deletion stays locked, and three of five cues can still run', () => {
  const request = 'Assess the ferry maintenance for Seattle Transit and determine the result in Seattle.';
  const base: Mission = {
    ...emptyMission,
    name: 'Seattle Transit ferry maintenance',
    description: request,
    focus: ['Government'],
    features: { evidence: true },
    intake: { axiomEnabled: false, details: { who: 'Seattle Transit', what: 'ferry maintenance', where: 'Seattle' } },
  };
  const locked = humanDraftEdit(base, { ...base, focus: [], features: {} });
  assert.equal(locked.intake?.humanFields?.includes('focus'), true);
  assert.equal(locked.intake?.humanFields?.includes('features'), true);
  assert.equal(meetsThreeOfFive(locked), true);
  assert.equal(missionReadinessErrors(locked).some(issue => /collection focus|analytical output/.test(issue)), false);
  const sourced: Mission = { ...locked, supportingMaterial: ferry, contentSource: { kind: 'text', name: 'Ingested artifact', text: ferry, inputPurpose: 'source-material' } };
  const reviewed = applySourcePrefill(sourced, groundSourceReview(blank(ferry, {
    domain: 'ferry maintenance',
    quote: 'Seattle Transit published a government report about ferry maintenance in Seattle.',
    who: 'Seattle Transit',
    what: 'ferry maintenance',
    where: 'Seattle',
  }), sourced), randomUUID());
  assert.deepEqual(reviewed.focus, []);
  assert.deepEqual(reviewed.features, {});
  const refilled = applyChatPrefill(reviewed, { suggestions: { focus: { value: ['News'], quote: 'Seattle Transit' } } });
  assert.deepEqual(refilled.focus, []);
  const cleared = humanDraftEdit(refilled, { ...refilled, intake: { ...refilled.intake, axiomEnabled: false, details: { who: 'Seattle Transit', what: 'ferry maintenance', where: '' } } });
  assert.equal(cleared.intake?.humanCues?.includes('where'), true);
  assert.equal(displayedDescriptors(cleared).where, null);
  assert.equal(displayedDescriptors(cleared).who?.value, 'Seattle Transit');
  const restored = preserveHumanLocks(cleared, { ...cleared, focus: ['Corporate'], intake: { axiomEnabled: false } });
  assert.deepEqual(restored.focus, []);
  assert.equal(restored.intake?.humanFields?.includes('focus'), true);
  const input = localMissionInput(locked);
  assert.deepEqual(input.features, {});
  assert.match(input.missionRequest.text, /Seattle Transit/);
});
