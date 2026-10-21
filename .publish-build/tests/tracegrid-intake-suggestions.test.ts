import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { missionDraftSchema, type Mission } from '../lib/tracegrid/intelligence-types';
import { initialWorkspace, type Commit, type Journal } from '../lib/tracegrid/runtime/persistence-types';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createIntakeService } from '../lib/tracegrid/intake/service';
import { applyChatPrefill, groundChatUpdates, requestSuggestionText } from '../lib/tracegrid/intake/chat-prefill';
import { applySourcePrefill, groundSourceReview, humanDraftEdit } from '../lib/tracegrid/intake/prefill';
import { groundQualification, intakeSnapshot, missionRequestText } from '../lib/tracegrid/intake/qualification';
import { INTAKE_REVIEW_CONTRACT_VERSION } from '../lib/tracegrid/intake/prefill-contracts';
import { digest } from '../lib/tracegrid/runtime/validation';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';
import { controlledLearning } from './learning-fixtures';
const text = 'Harbor Transit reports ferry maintenance in Vancouver on 2026-09-25 to improve passenger safety.';
const noSuggestions = () => ({ name: null, description: null, startDate: null, endDate: null, focus: null, keywords: null, sourceScope: null, timeZone: null });
const blank = (fields: Partial<Mission> = {}) => missionDraftSchema.parse({ ...structuredClone(initialWorkspace.draft), ...fields });
const cue = (value: string, origin: 'request' | 'source' = 'request') => ({ value, quote: value, origin });
const cues = (origin: 'request' | 'source' = 'request') => ({ who: cue('Harbor Transit', origin), what: cue('ferry maintenance', origin), where: cue('Vancouver', origin), when: null, why: null });
const model = (origin: 'request' | 'source' = 'request') => ({ descriptors: cues(origin), objective: null, objectiveQuote: null, answer: 'Confirm your intended outcome.' });
function database() {
  const seed = seedCommit();
  seed.state.agents.push({ id: 'a1', name: 'Mission Conductor', role: 'Orchestration', enabled: true, missionIds: [], configuration: {} });
  const rows: Commit[] = [seed];
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { rows.push(structuredClone(commit)); }, async completions() { return []; } };
  return { rows, store: createDurableStore(journal, controlledLearning()) };
}

test('source, file and extracted URL inputs fill missing core fields with contiguous quotations', () => {
  for (const kind of ['text', 'file', 'url'] as const) {
    const mission = blank({ supportingMaterial: text, contentSource: { kind, name: 'Supplied source', text, inputPurpose: 'source-material', ...(kind === 'url' ? { url: 'https://example.org/report' } : {}) } });
    const review = groundSourceReview({ summary: 'The source reports ferry maintenance.', descriptors: cues('source'), suggestions: noSuggestions() }, mission);
    const next = applySourcePrefill(mission, review, randomUUID());
    assert.equal(next.name, 'Harbor Transit — ferry maintenance');
    assert.match(next.description, /source-reported topic/);
    assert.deepEqual(next.keywords, ['Harbor Transit', 'ferry maintenance']);
    for (const field of ['name', 'description', 'keywords'] as const) assert(text.includes(review.suggestions[field]!.quote));
    assert.equal(missionRequestText(next), '');
    assert.equal(groundQualification(model('source'), next).ready, false);
    assert.equal(groundQualification(model('source'), next).objective, null);
    assert.equal(next.startDate, '');
    assert.deepEqual(next.focus, []);
    assert.equal(next.sourceScope?.explicit, false);
  }
});

test('source fallback uses grounded ingestion findings and withholds absent or invented topics', () => {
  const mission = blank({ supportingMaterial: text });
  const raw = { summary: 'The source reports maintenance.', descriptors: { who: null, what: null, when: null, where: null, why: null }, suggestions: noSuggestions(), ingestion: { domain: 'ferry maintenance', domainQuote: text, findings: cues('source') } };
  const review = groundSourceReview(raw, mission);
  assert.equal(review.suggestions.name?.value, 'Harbor Transit — ferry maintenance');
  const unsupported = groundSourceReview({ ...raw, ingestion: undefined, descriptors: { ...raw.descriptors, what: { value: 'secret military operation', quote: text, origin: 'source' } } }, mission);
  assert.equal(unsupported.suggestions.name?.value, 'Harbor Transit — ferry maintenance');
  assert.equal(unsupported.suggestions.name?.value.includes('secret'), false);
  assert.match(unsupported.suggestions.description?.value ?? '', /ferry maintenance/);
  const onlyLocation = groundSourceReview({ ...raw, ingestion: undefined, descriptors: { ...raw.descriptors, where: cue('Vancouver', 'source') } }, mission);
  assert.equal(onlyLocation.suggestions.name?.value, 'Harbor Transit — ferry maintenance');
  assert.notEqual(onlyLocation.suggestions.name?.value, 'Vancouver');
});

test('manual Who and What fill name and description without chat or adopting a guessed objective', () => {
  const mission = blank({ intake: { axiomEnabled: false, details: { who: 'Harbor Transit', what: 'ferry maintenance', where: 'Vancouver' } } });
  const qualification = groundQualification(model(), mission);
  const next = applyChatPrefill(mission, qualification.chatUpdates);
  assert.equal(next.name, 'Harbor Transit — ferry maintenance');
  assert.match(next.description, /requested topic/);
  assert.equal(qualification.count, 3);
  assert.equal(qualification.ready, false);
  assert.equal(qualification.objective, null);
  assert(!missionRequestText(next).includes(next.description));
  assert.equal(requestSuggestionText(next), requestSuggestionText(mission));
  assert.equal(next.intake?.requestSuggestions?.name?.quote, 'Harbor Transit\n\nwhat: ferry maintenance'.replace(/\s+/g, ' '));
  assert.doesNotThrow(() => missionDraftSchema.parse(next));
});

test('a manual mission name triggers cue preparation while preserving fixed human values and execution gates', async () => {
  const db = database(); let calls = 0;
  const mission = blank({ name: 'Harbor Transit ferry maintenance in Vancouver' });
  const service = createIntakeService(db.store, { review: async value => { calls++; return groundQualification(model(), value); }, prompt: async () => { throw Error('Unexpected prompt'); } });
  const result = await service.prepare(administrator, randomUUID(), 'cues', mission);
  assert.equal(result.status, 'completed', result.error);
  const next = applyChatPrefill(mission, result.qualification?.chatUpdates);
  assert.equal(next.name, mission.name);
  assert(next.description);
  assert.equal(result.qualification?.ready, false);
  assert.equal(calls, 1);
  assert.equal((await service.prepare(administrator, randomUUID(), 'cues', next)).id, result.id);
  assert.equal(calls, 1);
  await assert.rejects(() => db.store.intakeReady(administrator, { ...next, intake: { ...next.intake, qualificationId: result.id } }), /Review the current/);
  assert.equal(db.rows.at(-1)!.state.invocations.length, 0);
});

test('manual description and Direct Entry requests support suggestions without making generated text an input', () => {
  const objective = 'Assess ferry maintenance for Harbor Transit in Vancouver.';
  for (const mission of [blank({ description: objective }), blank({ intake: { axiomEnabled: false, sourceDrafts: { tab: 'text', purpose: 'mission-request', text: '', url: '', request: objective } } })]) {
    const qualification = groundQualification({ ...model(), objective, objectiveQuote: objective }, mission);
    const next = applyChatPrefill(mission, qualification.chatUpdates);
    assert.equal(next.name, 'Harbor Transit — ferry maintenance');
    assert.equal(qualification.ready, true);
    assert.equal(requestSuggestionText(next), requestSuggestionText(mission));
    if (mission.description) assert.equal(next.description, objective);
  }
  const sourceOnly = blank({ supportingMaterial: text, intake: { axiomEnabled: false, messages: [{ role: 'assistant', content: text }] } });
  assert.equal(groundChatUpdates({ suggestions: { name: { value: 'Invented user direction', quote: text } } }, sourceOnly)?.suggestions.name, undefined);
});

test('late suggestions respect edits and deliberate blanks, and superseded source provenance is removed', () => {
  const mission = blank({ intake: { axiomEnabled: false, draft: text } });
  const qualification = groundQualification(model(), mission);
  const filled = applyChatPrefill(mission, qualification.chatUpdates);
  const edited = humanDraftEdit(filled, { ...filled, name: '', description: 'My exact assessment boundary.', keywords: [] });
  const next = applyChatPrefill(edited, qualification.chatUpdates);
  assert.equal(next.name, ''); assert.equal(next.description, edited.description); assert.deepEqual(next.keywords, []);
  const changed = humanDraftEdit(mission, { ...mission, intake: { axiomEnabled: false, draft: 'Assess roads in Portland instead.' } });
  assert.equal(applyChatPrefill(changed, qualification.chatUpdates).name, '');
  const source = blank({ supportingMaterial: text });
  const reviewed = applySourcePrefill(source, groundSourceReview({ summary: 'Source context.', descriptors: cues('source'), suggestions: noSuggestions() }, source), randomUUID());
  const replacement = humanDraftEdit(reviewed, { ...reviewed, supportingMaterial: 'A different source about a different subject.' });
  assert.equal(replacement.name, ''); assert.equal(replacement.description, ''); assert.equal(replacement.intake?.sourceReview, undefined);
});

test('earlier chat remains available for descriptors while new suggestions require current support', () => {
  const mission = blank({ intake: { axiomEnabled: false, messages: [{ role: 'user', content: text }], draft: 'Prepare an assessment of the service impact.' } });
  const result = groundQualification(model(), mission);
  assert.equal(result.count, 3);
  assert.equal(result.chatUpdates?.suggestions.name, undefined);
  const specifics = blank({ expectedDeliverable: { format: 'Executive Brief', specifics: text } });
  const proposed = groundQualification(model(), specifics);
  assert.equal(applyChatPrefill(specifics, proposed.chatUpdates).name, 'Harbor Transit — ferry maintenance');
  assert.equal(proposed.ready, false);
});

test('a revised intake method retains historical outcomes and deduplicates current preparations', async () => {
  const db = database(), mission = blank({ name: 'Harbor Transit ferry maintenance in Vancouver' }), oldId = randomUUID();
  const legacy = { id: oldId, subject: administrator.subject, digest: digest(intakeSnapshot(mission)), operation: 'cues' as const, status: 'indeterminate' as const, createdAt: new Date().toISOString(), error: 'Unknown historical outcome' };
  db.rows.at(-1)!.state.intakeOperations = [structuredClone(legacy)];
  let calls = 0;
  const service = createIntakeService(db.store, { review: async value => { calls++; return groundQualification(model(), value); }, prompt: async () => { throw Error('Unexpected prompt'); } });
  assert.deepEqual(await service.prepare(administrator, oldId, 'cues', mission), legacy);
  assert.equal(calls, 0);
  const retried = await service.prepare(administrator, randomUUID(), 'cues', mission);
  assert.notEqual(retried.id, oldId); assert.equal(retried.status, 'completed', retried.error); assert.equal(retried.intakeReviewContractVersion, INTAKE_REVIEW_CONTRACT_VERSION);
  assert.equal(calls, 1, 'An explicit new attempt is a new preparation; the unknown outcome itself is never replayed');
  const changed = {...mission, name: 'Harbor Transit service assessment in Vancouver'};
  const revised = await service.prepare(administrator, randomUUID(), 'cues', changed);
  assert.equal(revised.status, 'completed', revised.error);
  assert.equal(revised.intakeReviewContractVersion, INTAKE_REVIEW_CONTRACT_VERSION);
  assert.equal((await service.prepare(administrator, randomUUID(), 'cues', changed)).id, revised.id);
  assert.equal(calls, 2);
  assert.deepEqual(await db.store.intakeRead(administrator, oldId), legacy);
});
