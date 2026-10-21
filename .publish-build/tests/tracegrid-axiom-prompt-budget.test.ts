import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { ORGANIC_PROMPT_LIMITS, ORGANIC_PROMPT_MAX_TOKENS } from '../axiom-forge/app/api/ai/generation';
import { runOrganicAxiom } from '../lib/tracegrid/conductor/axiom-organic';
import { generateAxiomPrompt } from '../lib/tracegrid/intake/axiom';
import { groundQualification } from '../lib/tracegrid/intake/qualification';
import { missionWithGeneratedPrompt, proposedRefinement } from '../lib/tracegrid/intake/refinement';
import { createIntakeService } from '../lib/tracegrid/intake/service';
import { emptyMission, missionDraftSchema, type Mission } from '../lib/tracegrid/intelligence-types';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import type { GenerationContext } from '../lib/tracegrid/ai';
import type { Qualification } from '../lib/tracegrid/intake/contracts';
import { planEnvironment, owner } from './plan-review-fixtures';

const AI_BASE = 'https://ai.example.test';
const REJECTED = 'The generated mission prompt must fit the 6,000-character description. Your current intake is retained.';
const description = 'Gather the latest updates on the war in Ukraine from social and traditional media.';
const draft = () => missionDraftSchema.parse({ ...emptyMission, description, sourceScope: { mode: 'selected', sources: ['x', 'facebook', 'instagram'], explicit: true }, searchTargets: [{ kind: 'person', value: 'Volodymyr Zelenskyy' }, { kind: 'thing', value: 'war updates' }, { kind: 'place', value: 'Ukraine' }], features: { evidence: true }, intake: { axiomEnabled: true, humanFields: ['description', 'sourceScope', 'searchTargets'] } });
const raw = { descriptors: { who: null, what: null, when: null, where: null, why: null }, objective: description, objectiveQuote: description, answer: '', chatUpdates: { suggestions: {} } };
const task = 'Collect the chosen public sources, keep quotations and record each outlet and date.';
const rubric = 'Every claim names its outlet and date and is marked corroborated, unverified or conflicting.';

/** The size of the master in the blocked owner run of 2026-10-06; it ends with a requirement that trimming would drop. */
function overLongMaster(length = 6_727) {
  const lines: string[] = [];
  for (let index = 1; lines.join('\n').length < length; index += 1) lines.push(`Requirement ${index}: keep the Who, What, When, Where and Why cues and the selected channels for the Ukraine war briefing.`);
  const last = 'Final requirement: the Briefing ends with Next Steps.';
  return `${lines.join('\n').slice(0, length - last.length - 1).trimEnd()}\n${last}`.padEnd(length, '.');
}

async function withTeable(master: string, run: (prompts: string[]) => Promise<void>) {
  const previous = { base: process.env.TEABLE_AI_API_BASE_URL, key: process.env.TEABLE_AI_API_KEY, fetch: globalThis.fetch };
  const prompts: string[] = [];
  process.env.TEABLE_AI_API_BASE_URL = AI_BASE;
  process.env.TEABLE_AI_API_KEY = 'budget-test-key';
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    assert.equal(new URL(url).host, 'ai.example.test');
    if (url.endsWith('/models')) return new Response(JSON.stringify({ models: [{ model: 'credit-model', isInstance: true }], defaults: { lg: 'credit-model' } }), { status: 200, headers: { 'content-type': 'application/json' } });
    const body = JSON.parse(String(init?.body));
    prompts.push(body.messages[0].content);
    const agent = String(body.messages[0].content).includes('AxiomForge agent architecture');
    if (!agent) assert.equal(body.max_tokens, ORGANIC_PROMPT_MAX_TOKENS);
    const data = agent ? { system: 'Budget test system for the assigned agent.', doctrine: 'Budget test doctrine for this run.', spec: 'Budget test specification for this run.' } : { master, task, rubric };
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(data) }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    await run(prompts);
  } finally {
    globalThis.fetch = previous.fetch;
    if (previous.base === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = previous.base;
    if (previous.key === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = previous.key;
  }
}

const quote = description;
const qualification = {
  ready: true,
  count: 3,
  objective: 'Gather the latest updates on the war in Ukraine',
  objectiveQuote: quote,
  descriptors: { who: { value: 'Volodymyr Zelenskyy', quote, origin: 'request' }, what: { value: 'war updates', quote, origin: 'request' }, where: { value: 'Ukraine', quote, origin: 'request' }, when: null, why: null },
  missing: ['when', 'why'],
  clarifications: [],
  answer: 'The objective is clear and 3 of 5 details are grounded.',
} as Qualification;
const context = {
  review: { agentId: 'a1', reviewedAt: '2026-10-06T00:00:00.000Z', successCount: 0, failureCount: 0, repositoryDigest: 'digest', methodKey: 'method', reusedSuccessKey: null, matchedFailureKeys: [], relevantSuccesses: [], relevantFailures: [] },
  configuration: {},
  agents: [],
  evidence: [],
} as GenerationContext;
test('prompt mode gives the generator the hard 6,000-character limit, a lower target and where procedure belongs', async () => {
  assert.match(ORGANIC_PROMPT_LIMITS, /the master is 20 to 6,000 characters/);
  assert.match(ORGANIC_PROMPT_LIMITS, /write it in about 3,500 characters/);
  assert.match(ORGANIC_PROMPT_LIMITS, /only to keep a user requirement that would otherwise be lost/);
  assert.match(ORGANIC_PROMPT_LIMITS, /A longer master is rejected, never trimmed\./);
  assert.match(ORGANIC_PROMPT_LIMITS, /the objective; the Who, What, When, Where and Why cues, with unknowns labeled; every user selection in scope/);
  assert.match(ORGANIC_PROMPT_LIMITS, /constraints and exclusions; how the supplemental reference is used; and the deliverable with its required section names/);
  assert.match(ORGANIC_PROMPT_LIMITS, /Put collection and verification steps in the task and acceptance checks in the rubric, not in the master\./);
  await withTeable('Gather the latest Ukraine war updates from the selected channels for a Briefing.', async prompts => {
    const artifact = await generateAxiomPrompt(draft(), qualification, context);
    assert.equal(artifact.master, 'Gather the latest Ukraine war updates from the selected channels for a Briefing.');
    assert.ok(prompts[0].endsWith(ORGANIC_PROMPT_LIMITS));
    assert.ok(!prompts[0].includes('The master is 20 to 6,000 characters. The task and the rubric are each at most 2,000 characters.'));
    await runOrganicAxiom('final', 'agent', { identity: { id: 'a4' } });
    assert.ok(!prompts[1].includes(ORGANIC_PROMPT_LIMITS));
  });
});

test('an over-long master is rejected whole and never trimmed, and a master of exactly 6,000 characters is kept whole', async () => {
  const master = overLongMaster();
  assert.equal(master.length, 6_727);
  await withTeable(master, async () => {
    const mission = draft(), before = JSON.stringify(mission);
    const artifact = await generateAxiomPrompt(mission, qualification, context);
    assert.equal(artifact.master, master);
    assert.throws(() => missionWithGeneratedPrompt(mission, artifact), (error: unknown) => error instanceof RuntimeFailure && error.code === 'invalid_arguments' && error.message === REJECTED);
    assert.equal(JSON.stringify(mission), before);
    const exact = `${master.slice(0, 5_999)}.`;
    assert.equal(missionWithGeneratedPrompt(mission, { ...artifact, master: exact }).description, exact);
    assert.throws(() => missionWithGeneratedPrompt(mission, { ...artifact, master: `${exact}.` }), /6,000-character/);
  });
});

test('Axiom Forge optimize with an over-long master stops with the clear message and proposes nothing', async () => {
  const env = planEnvironment(), mission = draft(), before = JSON.stringify(mission);
  const service = createIntakeService(env.store, { review: async value => groundQualification(raw, value), prompt: async () => ({ master: overLongMaster(), task, rubric, model: 'controlled', generatedAt: new Date().toISOString() }) });
  const result = await service.prepare(owner, randomUUID(), 'optimize', mission);
  assert.equal(result.status, 'blocked');
  assert.equal(result.error, REJECTED);
  assert.equal(result.refinedDigest, undefined);
  assert.equal(JSON.stringify(mission), before);
  assert.throws(() => proposedRefinement(mission as Mission, result), /6,000-character/);
});
