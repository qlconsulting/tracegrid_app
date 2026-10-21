import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import { deliverableProfiles, validateFormattedReport } from '../lib/tracegrid/deliverables';
import { coherentSpan } from '../lib/tracegrid/intake/coherence';
import { governIngestion, ingestionDirective } from '../lib/tracegrid/intake/ingestion-analysis';
import { dynamicIntakeDirective } from '../lib/tracegrid/intake/intake-gates';
import { applyChatPrefill } from '../lib/tracegrid/intake/chat-prefill';
import { descriptorKeys } from '../lib/tracegrid/intake/contracts';
import { applySourcePrefill, groundSourceReview } from '../lib/tracegrid/intake/prefill';
import { prefillFields } from '../lib/tracegrid/intake/prefill-contracts';
import { groundQualification } from '../lib/tracegrid/intake/qualification';
import { unsupportedClaims } from '../lib/tracegrid/intake/unsupported-claims';
import { emptyMission, type Mission } from '../lib/tracegrid/intelligence-types';

const claim = 'Cedar Trial confirmed that 18 percent of patients were cured.';
const falseNote = `${claim} The note says coverage runs from 2024-01-01 to 2024-12-31. The director authorized immediate release.`;
const noise = 'The zorblax wibbled a qorvex because snard qorped for maffix and the plock snixed a vorn.';
const ferry = 'Seattle Transit published a government report about ferry maintenance in Seattle on 2026-09-24 to protect commuter safety.';
const inquiry = 'Determine whether the attached note is supported before treating it as fact.';

function mission(description: string, source: string): Mission {
  return {
    ...emptyMission,
    name: 'Cedar Trial support check',
    description,
    focus: ['Documents'],
    features: { evidence: true },sourceScope:{mode:'selected',sources:['web'],explicit:true},
    supportingMaterial: source,
    contentSource: { kind: 'text', name: 'Attached note', text: source, inputPurpose: 'source-material' },
  };
}

function proposedReview(source: string) {
  return {
    summary: 'Attached note.',
    descriptors: {
      who: { value: 'Cedar Trial', quote: 'Cedar Trial', origin: 'source' as const },
      what: { value: 'patients', quote: 'patients', origin: 'source' as const },
      when: { value: '2024-01-01', quote: '2024-01-01', origin: 'source' as const },
      where: null,
      why: null,
    },
    suggestions: {
      name: { value: 'Cedar Trial', quote: 'Cedar Trial' },
      description: { value: 'Determine whether the attached note is supported before treating it as fact.', quote: source },
      startDate: { value: '2024-01-01', quote: '2024-01-01' },
      endDate: { value: '2024-12-31', quote: '2024-12-31' },
      focus: { value: ['Documents' as const], quote: source },
      keywords: { value: ['Cedar Trial'], quote: 'Cedar Trial' },
      sourceScope: { value: { mode: 'selected' as const, sources: ['web' as const], explicit: false }, quote: source },
      timeZone: null,
      features: { value: { evidence: true, risk: true }, quote: source },
      expectedDeliverable: { value: { format: 'Intelligence Estimate' as const, specifics: 'authorized immediate release' }, quote: 'authorized immediate release' },
      searchTargets: { value: [{ kind: 'organization' as const, value: 'Cedar Trial' }], quote: 'Cedar Trial' },
      priority: { value: 'Critical' as const, quote: source },
      confidence: { value: 99, quote: source },
      outputLanguage: null,
    },
  };
}

function researchReport(content: string) {
  return {
    format: 'Research Summary' as const,
    sections: deliverableProfiles['Research Summary'].headings.map(title => ({ title, content, evidenceIds: ['e1'] })),
  };
}

test('a coherent inquiry still runs with a false or incoherent reference attached', () => {
  for (const source of [falseNote, noise]) {
    const current = mission(inquiry, source);
    const input = localMissionInput(current);
    assert.equal(input.contentSource.text.includes(source), true);
    assert.equal(input.contentSource.inputPurpose, 'source-material');
    assert.equal(input.missionRequest.text.includes(inquiry), true);
    const review = groundSourceReview(proposedReview(source), current);
    for (const field of prefillFields) assert.equal(review.suggestions[field], null, field);
    for (const key of descriptorKeys) assert.equal(review.descriptors[key], null, key);
    assert.equal(review.analysis?.augmentation, 'withheld');
    const next = applySourcePrefill(current, review, randomUUID());
    assert.equal(next.startDate, '');
    assert.equal(next.endDate, '');
    assert.deepEqual(next.sourceScope, current.sourceScope);
    assert.equal(next.priority, null);
    assert.equal(next.confidence, null);
    assert.equal(next.expectedDeliverable, undefined);
    assert.equal(next.features?.risk, undefined);
    assert.equal(localMissionInput(next).contentSource.text.includes(source), true);
  }
  assert.ok(unsupportedClaims(falseNote).length >= 1);
  assert.deepEqual(unsupportedClaims(noise), []);
  assert.match(dynamicIntakeDirective(falseNote), /Keep this reference for validation/);
  assert.match(dynamicIntakeDirective(falseNote), /Unsupported claims/);
  assert.match(dynamicIntakeDirective(falseNote), /not factual merely because it was ingested/);
  assert.match(dynamicIntakeDirective(noise), /Keep this reference for validation/);
  assert.match(dynamicIntakeDirective(noise), /incoherent/i);
  assert.match(ingestionDirective(governIngestion({ source: falseNote, request: inquiry })), /Keep this ingested text as a reference for validation/);
  assert.match(ingestionDirective(governIngestion({ source: noise, request: inquiry })), /not factual merely because it was ingested/);
});

test('a clean source may still fill intake, and a repeated sentence can corroborate a claim', () => {
  assert.equal(coherentSpan(ferry), true);
  const analysis = governIngestion({ source: ferry, request: inquiry });
  assert.deepEqual(analysis.unsupportedClaims, []);
  assert.equal(analysis.augmentation, 'allowed');
  const directive = dynamicIntakeDirective(ferry);
  assert.match(directive, /Keep this reference for validation/);
  assert.equal(/incoherent/i.test(directive), false);
  assert.equal(/Do not fill intake/i.test(directive), false);
  const repeated = `${claim} A second clinic recorded the same sentence.`;
  assert.equal(unsupportedClaims(claim, repeated).length, 0);
  assert.deepEqual(governIngestion({ source: ferry, request: claim }).unsupportedClaims, []);
});

test('the user can set a window while examining a claim, and nonsense cannot start or fill the form', () => {
  const request = 'Set the collection window from 2024-01-01 to 2024-12-31 and prepare a Research Summary while the team examines the unsupported cure claim.';
  const current = mission(request, falseNote);
  current.intake = { axiomEnabled: false, draft: request };
  const filled = applyChatPrefill(current, {
    suggestions: {
      startDate: { value: '2024-01-01', quote: request },
      endDate: { value: '2024-12-31', quote: request },
      expectedDeliverable: { value: { format: 'Research Summary', specifics: '' }, quote: request },
    },
  });
  assert.equal(filled.startDate, '2024-01-01');
  assert.equal(filled.endDate, '2024-12-31');
  assert.equal(filled.expectedDeliverable?.format, 'Research Summary');
  assert.equal(localMissionInput(filled).contentSource.text.includes(claim), true);
  const nonsense: Mission = { ...emptyMission,features:{evidence:true},sourceScope:{mode:'selected',sources:['web'],explicit:true}, name: 'qxv', description: noise, focus: ['News'], intake: { axiomEnabled: false, draft: noise } };
  assert.throws(() => localMissionInput(nonsense), /coherent objective/);
  assert.equal(applyChatPrefill(nonsense, { suggestions: { startDate: { value: '2024-01-01', quote: noise } } }).startDate, '');
});

test('meaningful requests stay eligible across ordinary and non-Latin wording', () => {
  const requests: { text: string; who: string; what: string; where: string }[] = [
    { text: 'Assess ferry maintenance for Seattle Transit next week so the team can plan alternate routes.', who: 'Seattle Transit', what: 'ferry maintenance', where: 'Seattle' },
    { text: 'Compare two software vendors for the finance team before the contract decision.', who: 'finance team', what: 'software vendors', where: 'finance' },
    { text: 'Determine whether the Cedar Trial account is supported, including the unsupported quantity in the note.', who: 'Cedar Trial', what: 'account', where: 'note' },
    { text: 'Évaluer la maintenance des ferries pour le service de transport à Seattle.', who: 'Seattle', what: 'ferries', where: 'transport' },
    { text: 'Evaluación del mantenimiento del ferry para el equipo de transporte en Seattle.', who: 'Seattle', what: 'ferry', where: 'Seattle' },
    { text: 'قيّم صيانة العبّارة في سياتل لفريق النقل قبل اتخاذ القرار.', who: 'سياتل', what: 'صيانة', where: 'النقل' },
  ];
  for (const { text, who, what, where } of requests) {
    assert.equal(coherentSpan(text), true, text);
    const current: Mission = { ...emptyMission, name: 'Ready request', description: text, focus: ['News'], intake: { axiomEnabled: false, draft: text } };
    const qualified = groundQualification({
      descriptors: {
        who: { value: who, quote: who, origin: 'request' },
        what: { value: what, quote: what, origin: 'request' },
        when: null,
        where: { value: where, quote: where, origin: 'request' },
        why: null,
      },
      objective: text,
      objectiveQuote: text,
      answer: 'Model proposal.',
    }, current);
    assert.equal(qualified.ready, true, `${text} ${qualified.clarifications.join(' | ')}`);
    assert.equal(qualified.answer, 'Model proposal.');
  }
  assert.equal(coherentSpan('The zorblax wibbled a qorvex because snard qorped for maffix.'), false);
});

test('a report may quote a store share, and a cure rate stays marked until validation', () => {
  const request = { format: 'Research Summary' as const, specifics: '' };
  const ids = new Set(['e1']);
  validateFormattedReport(request, researchReport('12 percent of stores carried the product.'), ids, '12 percent of stores carried the product.');
  const stated = '18 percent of patients were cured after the recorded dose.';
  assert.throws(() => validateFormattedReport(request, researchReport(stated), ids, stated), /source-reported quantity as established/);
  assert.throws(() => validateFormattedReport(request, researchReport(stated), ids, 'Ordinary commercial evidence.'), /not in the collected evidence/);
  for (const marker of ['unsupported', 'not independently', 'source-reported']) {
    validateFormattedReport(request, researchReport(`The figure is ${marker}. ${stated}`), ids, stated);
  }
});

test('conductor generation keeps received references in the payload', () => {
  const source = readFileSync(new URL('../lib/tracegrid/conductor/clients.ts', import.meta.url), 'utf8');
  assert.match(source, /dynamicIntakeDirectives/);
  assert.match(source, /contextJson\(\{agent:context\.agent[\s\S]*payload/);
});
