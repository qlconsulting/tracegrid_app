import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import { applyChatPrefill } from '../lib/tracegrid/intake/chat-prefill';
import { groundQualification } from '../lib/tracegrid/intake/qualification';
import { applySourcePrefill, groundSourceReview, humanDraftEdit } from '../lib/tracegrid/intake/prefill';
import { stripSuggestionLabels } from '../lib/tracegrid/intake/suggestion-labels';
import { emptyMission, type Mission } from '../lib/tracegrid/intelligence-types';
import { cleanWorkspace } from '../lib/tracegrid/runtime/lifecycle';
import { initialWorkspace } from '../lib/tracegrid/runtime/persistence-types';

const source = 'Harbor Transit reports ferry maintenance in Vancouver on 2026-09-25 to improve passenger safety.';
const label = /\(\s*suggested\s+mis{1,2}ion|\(\s*mission\s+title|(?:^|\s)mission title(?:\s|$)/i;

function blankReview(text = source) {
  return {
    summary: 'The source reports a subject.',
    descriptors: { who: null, what: null, when: null, where: null, why: null },
    suggestions: { name: null, description: null, startDate: null, endDate: null, focus: null, keywords: null, sourceScope: null, timeZone: null, features: null, expectedDeliverable: null, searchTargets: null, priority: null, confidence: null, outputLanguage: null },
    ingestion: { domain: 'ferry maintenance', domainQuote: text, findings: { who: null, what: null, when: null, where: null, why: null } },
  };
}

function sourced(text: string): Mission {
  return { ...structuredClone(emptyMission), supportingMaterial: text, contentSource: { kind: 'text', name: 'Supplied source', text, inputPurpose: 'source-material' } };
}

test('a reported subject fills the mission, and a later human edit locks that field', () => {
  const mission = sourced(source);
  const review = groundSourceReview(blankReview(), mission);
  assert.equal(review.suggestions.name?.value, 'Harbor Transit — ferry maintenance');
  assert.match(review.suggestions.description?.value ?? '', /ferry maintenance/);
  assert.deepEqual(review.suggestions.keywords?.value, ['Harbor Transit', 'ferry maintenance']);
  assert.equal(review.suggestions.startDate, null);
  assert.equal(review.suggestions.outputLanguage, null);
  assert.equal(review.suggestions.priority, null);
  assert.equal(review.suggestions.name?.value.includes('(Suggested Mission)'), false);
  const filled = applySourcePrefill(mission, review, randomUUID());
  assert.equal(filled.name, 'Harbor Transit — ferry maintenance');
  assert.equal(filled.intake?.autoFields?.includes('name'), true);
  const locked = humanDraftEdit(filled, { ...filled, name: 'Operator title' });
  const again = applySourcePrefill(locked, groundSourceReview(blankReview(), locked), randomUUID());
  assert.equal(again.name, 'Operator title');
  assert.equal(again.intake?.humanFields?.includes('name'), true);
  const fresh = applySourcePrefill(sourced(source), groundSourceReview(blankReview(), sourced(source)), randomUUID());
  assert.equal(fresh.name, 'Harbor Transit — ferry maintenance');
  assert.equal(fresh.intake?.humanFields?.includes('name') ?? false, false);
  const cleared = cleanWorkspace({ ...initialWorkspace, draft: locked });
  assert.equal(cleared.draft.name, '');
  assert.equal(cleared.draft.intake, undefined);
});

test('an explicit range can be suggested while one publication date and private channels cannot', () => {
  const ranged = 'Harbor Transit reports ferry maintenance in Seattle from 2024-01-01 to 2024-12-31.';
  const rangeReview = groundSourceReview(blankReview(ranged), sourced(ranged));
  assert.equal(rangeReview.suggestions.startDate?.value, '2024-01-01');
  assert.equal(rangeReview.suggestions.endDate?.value, '2024-12-31');
  const rangedMission = applySourcePrefill(sourced(ranged), rangeReview, randomUUID());
  rangedMission.description = 'Assess ferry maintenance for Harbor Transit in Seattle.';
  rangedMission.focus = ['Documents'];
  rangedMission.intake = { ...rangedMission.intake, axiomEnabled: false, draft: rangedMission.description, autoFields: (rangedMission.intake?.autoFields ?? []).filter(field => field !== 'description') };
  assert.equal(localMissionInput(rangedMission).missionRequest.searchScope?.start, '');
  const published = groundSourceReview(blankReview(), sourced(source));
  assert.equal(published.suggestions.startDate, null);
  const privateText = 'Harbor Transit reports ferry maintenance in Seattle. Search WhatsApp for the report.';
  const privateReview = groundSourceReview(blankReview(privateText), sourced(privateText));
  assert.equal(privateReview.suggestions.sourceScope?.value.sources.includes('whatsapp') ?? false, false);
  const translatedSource = 'Harbor Transit reports ferry maintenance in Seattle and asks to translate the report to French.';
  assert.equal(groundSourceReview(blankReview(translatedSource), sourced(translatedSource)).suggestions.outputLanguage, null);
});

test('a human translation request fills language, and suggestion labels never reach execution', () => {
  const request = 'Harbor Clinic reports clinic service in Seattle. Assess the service and translate the report to French.';
  const mission: Mission = { ...emptyMission, description: request, intake: { axiomEnabled: false, draft: request } };
  const qualification = groundQualification({ descriptors: { who: null, what: null, when: null, where: null, why: null }, objective: request, objectiveQuote: request, answer: 'Confirm the request.' }, mission);
  const filled = applyChatPrefill(mission, qualification.chatUpdates);
  assert.equal(filled.name, 'Harbor Clinic — clinic service');
  assert.equal(filled.outputLanguage?.language, 'fr');
  assert.equal(filled.outputLanguage?.mode, 'translated');
  const labeled: Mission = {
    ...filled,
    name: `${filled.name} (Suggested Mision)`,
    description: `${request} (Suggested Mission Title)`,
    keywords: ['ferry maintenance', '(mission title)'],
    searchTargets: [{ kind: 'organization', value: 'Harbor Clinic (Suggested Mission)' }],
    expectedDeliverable: { format: 'Research Summary', specifics: 'clinic service (mission title)' },
    focus: ['Documents'],
  };
  const executed = localMissionInput(labeled);
  const packed = JSON.stringify({ objective: executed.missionRequest.objective, text: executed.missionRequest.text, keywords: executed.missionRequest.searchScope?.keywords, targets: executed.missionRequest.searchScope?.targets, specifics: executed.missionRequest.expectedDeliverable?.specifics });
  assert.equal(label.test(packed), false);
  assert.match(executed.missionRequest.objective, /Harbor Clinic — clinic service/);
  assert.match(executed.missionRequest.text, /clinic service/);
  assert.deepEqual(executed.missionRequest.searchScope?.keywords, ['ferry maintenance']);
  assert.equal(executed.missionRequest.searchScope?.targets?.[0]?.value, 'Harbor Clinic');
  assert.equal(stripSuggestionLabels('(Suggested Mission) Harbor Ledger (mission title)'), 'Harbor Ledger');
});
