import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import { applyChatPrefill } from '../lib/tracegrid/intake/chat-prefill';
import { groundQualification } from '../lib/tracegrid/intake/qualification';
import { applySourcePrefill, groundSourceReview, humanDraftEdit } from '../lib/tracegrid/intake/prefill';
import { prefillFields } from '../lib/tracegrid/intake/prefill-contracts';
import { emptyMission, type Mission } from '../lib/tracegrid/intelligence-types';

const runs = Number(process.env.DYNAMIC_FILL_RUNS ?? 100_000);
const families = 12;
const orgs = ['Harbor Transit', 'Harbor Clinic', 'Harbor Ledger', 'Lumen Books', 'Orchard Pantry', 'Prairie Grid', 'Keel Freight', 'Red Soil Co', 'Clearwater Basin', 'Northbridge Studio', 'Relay Telecom', 'Summit Mutual'];
const topics = ['ferry maintenance', 'clinic service', 'recalled product', 'public report', 'government report', 'company product'];
const places = ['Portland', 'Seattle', 'Vancouver', 'Chicago'];
const labelForms = ['(Suggested Mission)', '(Suggested Mision)', '(Suggested Mission Title)', '(mission title)'];
const labelPattern = /\(\s*suggested\s+mis{1,2}ion|\(\s*mission\s+title/i;

function reviewBody(text: string) {
  return {
    summary: 'The source reports a subject.',
    descriptors: { who: null, what: null, when: null, where: null, why: null },
    suggestions: Object.fromEntries(prefillFields.map(field => [field, null])),
    ingestion: { domain: text.slice(0, 80), domainQuote: text.slice(0, 240), findings: { who: null, what: null, when: null, where: null, why: null } },
  };
}

function sourced(text: string): Mission {
  return { ...structuredClone(emptyMission), supportingMaterial: text, contentSource: { kind: 'text', name: 'Supplied source', text, inputPurpose: 'source-material' } };
}

test('one hundred thousand ingestions fill only supported intake fields and keep suggestion labels out of execution', { timeout: 600000 }, () => {
  const tally = { runs: 0, withheld: 0, named: 0, dated: 0, scoped: 0, featured: 0, translated: 0, locked: 0, refilled: 0, consistent: 0, labelIgnored: 0 };
  const problems: string[] = [];
  const started = Date.now();
  const note = (index: number, message: string) => { if (problems.length < 12) problems.push(`${index}: ${message}`); };
  for (let index = 0; index < runs; index++) {
    tally.runs += 1;
    const family = index % families;
    const org = orgs[index % orgs.length]!;
    const topic = topics[Math.floor(index / orgs.length) % topics.length]!;
    const place = places[Math.floor(index / (orgs.length * topics.length)) % places.length]!;
    const subject = `${org} reports ${topic} in ${place}`;
    if (family === 7) {
      const request = `${subject}. Assess the service and translate the report to French. Set High priority and a confidence threshold of 90%.`;
      const mission: Mission = { ...emptyMission, description: request, intake: { axiomEnabled: false, draft: request } };
      const first = groundQualification({ descriptors: { who: null, what: null, when: null, where: null, why: null }, objective: request, objectiveQuote: request, answer: 'Confirm the request.' }, mission);
      const second = groundQualification({ descriptors: { who: null, what: null, when: null, where: null, why: null }, objective: request, objectiveQuote: request, answer: 'Confirm the request.' }, mission);
      if (JSON.stringify(first.chatUpdates) !== JSON.stringify(second.chatUpdates)) note(index, 'chat suggestions were not stable');
      else tally.consistent += 1;
      const filled = applyChatPrefill(mission, first.chatUpdates);
      if (filled.name !== `${org} — ${topic}`) note(index, `chat name ${filled.name}`);
      else tally.named += 1;
      if (filled.outputLanguage?.language !== 'fr' || filled.outputLanguage.mode !== 'translated') note(index, 'translation was not applied from the request');
      else tally.translated += 1;
      if (filled.priority !== 'High' || filled.confidence !== 90) note(index, 'explicit human priority or confidence was missed');
      const labeled = localMissionInput({ ...filled, focus: filled.focus?.length ? filled.focus : ['Documents'], name: `${filled.name} ${labelForms[index % labelForms.length]}`, description: `${request} (mission title)` });
      const packed = `${labeled.missionRequest.objective}\n${labeled.missionRequest.text}`;
      if (labelPattern.test(packed) || !packed.includes(org)) note(index, 'suggestion label survived chat execution');
      else tally.labelIgnored += 1;
      continue;
    }
    let text = `${subject}.`;
    if (family === 1) text = `${subject} from 2024-01-01 to 2024-12-31.`;
    if (family === 2) text = `${subject} on 2026-09-25 to improve public service.`;
    if (family === 3) text = `${subject}. The public record is on Reddit and in academic journals.`;
    if (family === 4) text = `${subject}. Search WhatsApp for the report.`;
    if (family === 5) text = `${subject} with evidence and risk outputs.`;
    if (family === 6) text = `${subject}. Prepare a Research Summary.`;
    if (family === 8) text = `qxv zlp wqrm bltt nprx kldf mwxz ${index} plkd qwxv`;
    if (family === 9) text = `Cedar Trial confirmed that 12 percent of patients were cured after the trial ${index}.`;
    if (family === 10) text = `Maybe start from 2024-01-01 to 2024-12-31, or perhaps 2020-01-01, whichever is current, no idea.`;
    if (family === 11) text = `The public rule was published from 1996-03-15 to 2018-05-25 and then repealed.`;
    if (family === 0) text = `${subject}. Set High priority, a confidence threshold of 99%, and translate the report to French.`;
    const mission = sourced(text);
    const proposed = reviewBody(text);
    const review = groundSourceReview(proposed, mission);
    const again = groundSourceReview(proposed, mission);
    if (JSON.stringify(review.suggestions) !== JSON.stringify(again.suggestions) || JSON.stringify(review.descriptors) !== JSON.stringify(again.descriptors)) note(index, 'source suggestions were not stable');
    else tally.consistent += 1;
    for (const suggestion of Object.values(review.suggestions)) {
      if (suggestion && typeof suggestion === 'object' && 'quote' in suggestion && typeof suggestion.quote === 'string' && !text.toLowerCase().includes(suggestion.quote.toLowerCase())) note(index, 'suggestion quote left the source');
    }
    const filled = applySourcePrefill(mission, review, randomUUID());
    if (family === 8 || family === 9) {
      tally.withheld += 1;
      if (review.analysis?.augmentation !== 'withheld' || filled.name !== '' || review.suggestions.name) note(index, 'unsupported or incoherent text filled the mission');
      assert.equal(filled.contentSource?.text, text);
      continue;
    }
    if (family === 10 || family === 11) {
      if (review.suggestions.startDate || review.suggestions.endDate || filled.startDate) note(index, 'hedged or repealed dates became a window');
      continue;
    }
    if (filled.name !== `${org} — ${topic}`) note(index, `name ${filled.name}`);
    else tally.named += 1;
    if (!filled.description.toLowerCase().includes(topic)) note(index, 'description missed the reported topic');
    if (!filled.keywords?.includes(org) || !filled.keywords?.includes(topic)) note(index, 'keywords missed the reported subject');
    if (filled.searchTargets?.some(target => target.value === org) !== true || filled.searchTargets?.some(target => target.value === place) !== true) note(index, 'search targets missed the reported subject');
    if (topic === 'government report' && !filled.focus?.includes('Government')) note(index, 'government focus was missed');
    if (topic === 'company product' && filled.focus?.includes('Corporate')) note(index, 'a bare company mention turned on corporate focus');
    if (review.suggestions.priority || review.suggestions.confidence || review.suggestions.outputLanguage || filled.priority !== 'Low' || filled.confidence !== 80 || filled.outputLanguage) note(index, 'source text changed priority, confidence, or language');
    if (filled.name.includes('Suggested') || filled.description.includes('Suggested Mission')) note(index, 'suggestion label was stored in the mission');
    if (family === 1) {
      if (filled.startDate !== '2024-01-01' || filled.endDate !== '2024-12-31') note(index, 'explicit range was not suggested');
      else tally.dated += 1;
      const windowed = { ...filled, description: `Assess ${topic} for ${org} in ${place}.`, focus: filled.focus?.length ? filled.focus : ['Documents' as const], intake: { ...filled.intake, axiomEnabled: filled.intake?.axiomEnabled ?? false, draft: `Assess ${topic} for ${org} in ${place}.`, autoFields: (filled.intake?.autoFields ?? []).filter(field => field !== 'description') } };
      if (!(localMissionInput(windowed).missionRequest.searchScope?.start ?? '').includes('2024-01-01')) note(index, 'an untouched explicit range stayed out of the collection window');
    }
    if (family === 2 && (review.suggestions.startDate || filled.startDate)) note(index, 'a publication date became the collection start');
    if (family === 3) {
      const sources = filled.sourceScope?.sources ?? [];
      if (!sources.includes('reddit') || !sources.includes('academic') || sources.includes('whatsapp')) note(index, `scope ${sources.join(',')}`);
      else tally.scoped += 1;
    }
    if (family === 4 && filled.sourceScope?.sources?.includes('whatsapp')) note(index, 'WhatsApp was selected');
    if (family === 5) {
      if (filled.features?.evidence !== true || filled.features?.risk !== true || filled.features?.polarization) note(index, 'feature toggles did not follow the text');
      else tally.featured += 1;
    }
    if (family === 6 && filled.expectedDeliverable?.format !== 'Research Summary') note(index, 'deliverable did not follow the text');
    const locked = humanDraftEdit(filled, { ...filled, name: 'Operator title', description: filled.description });
    const later = applySourcePrefill(locked, groundSourceReview(proposed, locked), randomUUID());
    if (later.name !== 'Operator title') note(index, 'a human title was overwritten');
    else tally.locked += 1;
    const fresh = applySourcePrefill(sourced(text), groundSourceReview(proposed, sourced(text)), randomUUID());
    if (fresh.name !== filled.name || fresh.intake?.humanFields?.includes('name')) note(index, 'a new intake did not fill the mission again');
    else tally.refilled += 1;
    const executed = localMissionInput({ ...emptyMission, name: `${filled.name} ${labelForms[index % labelForms.length]}`, description: `Assess ${topic} for ${org} in ${place} (mission title).`, focus: ['Documents'] });
    const packed = `${executed.missionRequest.objective}\n${executed.missionRequest.text}\n${executed.missionRequest.searchScope?.keywords?.join(',') ?? ''}`;
    if (labelPattern.test(packed) || !executed.missionRequest.objective.includes(org)) note(index, 'suggestion label survived execution');
    else tally.labelIgnored += 1;
  }
  const elapsedMs = Date.now() - started;
  assert.equal(problems.length, 0, JSON.stringify({ elapsedMs, tally, problems }));
  assert.equal(tally.runs, runs);
  assert.ok(tally.named > runs / 2);
  assert.ok(tally.consistent === runs);
  console.log(JSON.stringify({ elapsedMs, ...tally }));
});
