import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import { assertOrganicAxiomRequest, ORGANIC_AXIOM_DARK, ORGANIC_AXIOM_GREENLIGHT, runOrganicAxiom } from '../lib/tracegrid/conductor/axiom-organic';
import { conductorClients } from '../lib/tracegrid/conductor/clients';
import { initialSpecification } from '../lib/tracegrid/conductor/specification-contract';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import type { CognitiveContext } from '../lib/tracegrid/conductor/service';
import { AXIOM_PROMPT_TIMEOUT_MS, boundedPromptSource, generateAxiomPrompt } from '../lib/tracegrid/intake/axiom';
import { ORGANIC_PROMPT_MAX_TOKENS, organicGenerationDeadline } from '../axiom-forge/app/api/ai/generation';
import type { Mission } from '../lib/tracegrid/intelligence-types';
import type { Qualification } from '../lib/tracegrid/intake/contracts';
import type { GenerationContext } from '../lib/tracegrid/ai';

const root = process.cwd();
const AI_BASE = 'https://ai.example.test';

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name)) out.push(path);
  }
  return out;
}

function read(path: string) {
  return readFileSync(path, 'utf8');
}

test('prompt preparation keeps a fixed model budget for any intake size', () => {
  assert.equal(organicGenerationDeadline(undefined), 90_000);
  assert.equal(organicGenerationDeadline(50_000), 50_000);
  assert.equal(organicGenerationDeadline(AXIOM_PROMPT_TIMEOUT_MS), 170_000);
  assert.equal(ORGANIC_PROMPT_MAX_TOKENS, 4_500);
  assert.equal(AXIOM_PROMPT_TIMEOUT_MS, 170_000);
  const marker = 'OMITTED_SOURCE_PASSAGE';
  const source = `${'begin '.repeat(800)}${marker}${' middle '.repeat(4000)}${' end '.repeat(800)}`;
  const bounded = boundedPromptSource(source);
  assert.ok(bounded.text.length <= 8_000);
  assert.equal(bounded.text.includes(marker), false);
  assert.match(bounded.text, /begin /);
  assert.match(bounded.text, /end /);
  assert.match(bounded.coverage, /Partial source coverage/);
  assert.equal(boundedPromptSource('short source').text, 'short source');
});

test('only the prompt and agent generators are greenlit', () => {
  assert.deepEqual(Object.keys(ORGANIC_AXIOM_GREENLIGHT).sort(), ['agent', 'prompt']);
  assert.equal(ORGANIC_AXIOM_GREENLIGHT.prompt.action, 'final');
  assert.equal(ORGANIC_AXIOM_GREENLIGHT.agent.action, 'final');
  assert.equal(ORGANIC_AXIOM_GREENLIGHT.prompt.mode, 'prompt');
  assert.equal(ORGANIC_AXIOM_GREENLIGHT.agent.mode, 'agent');
  for (const surface of ['axiom-forge/app/api/beacon/route.ts', 'axiom-forge/app/api/ai/route.ts', 'axiom-forge/app/api/agents/specifications/route.ts', 'action:section', 'action:analysis', 'action:reverse']) {
    assert.ok(ORGANIC_AXIOM_DARK.includes(surface as typeof ORGANIC_AXIOM_DARK[number]), surface);
  }
  assertOrganicAxiomRequest('final', 'prompt');
  assertOrganicAxiomRequest('final', 'agent');
  for (const [action, mode] of [['section', 'prompt'], ['analysis', 'prompt'], ['reverse', 'prompt'], ['final', 'beacon'], ['final', 'section']] as const) {
    assert.throws(() => assertOrganicAxiomRequest(action, mode), (error: unknown) => error instanceof RuntimeFailure && error.code === 'permission_denied');
  }
});

test('TraceGrid callers do not import dark Axiom Forge routes', () => {
  assert.equal(existsSync(join(root, 'axiom-forge/app/api/beacon/route.ts')), true);
  assert.equal(existsSync(join(root, 'axiom-forge/app/api/ai/route.ts')), true);
  assert.equal(existsSync(join(root, 'axiom-forge/app/api/agents/specifications/route.ts')), true);
  const callers = [
    ...walk(join(root, 'lib/tracegrid')),
    ...walk(join(root, 'components/tracegrid')),
    ...walk(join(root, 'automation')),
  ];
  const imports = callers.filter(path => /from\s+['"][^'"]*axiom-forge\//.test(read(path)));
  assert.deepEqual(imports.map(path => path.slice(root.length + 1)), ['lib/tracegrid/conductor/axiom-organic.ts','lib/tracegrid/conductor/specification-contract.ts']);
  const specificationImports=read(imports[1]).split('\n').filter(line=>/^\s*import\s/.test(line)&&line.includes('axiom-forge/')).map(line=>line.match(/from '([^']+)'/)![1]);
  assert.deepEqual(specificationImports,['../../../axiom-forge/app/axiom/store/agentState','../../../axiom-forge/app/axiom/utils/validation']);
  const importLines = read(imports[0]).split('\n').filter(line => /^\s*import\s/.test(line) && line.includes('axiom-forge/'));
  assert.deepEqual(importLines, ["import { generateAi, isAiConfigured } from '../../../axiom-forge/app/api/ai/generation';"]);
  const clients = read(join(root, 'lib/tracegrid/conductor/clients.ts'));
  const intake = read(join(root, 'lib/tracegrid/intake/axiom.ts'));
  assert.match(clients, /runOrganicAxiom\(\s*'final'\s*,\s*'agent'/);
  assert.match(intake, /runOrganicAxiom\(\s*'final'\s*,\s*'prompt'/);
  for (const source of [clients, intake]) {
    assert.doesNotMatch(source, /createAxiomTransport|axiomPromptEndpoint|AXIOMFORGE_URL|teable\.app|sandbox\.teable\.ai|\/api\/beacon|\/api\/agents\/specifications|createSafeTransport/);
  }
});

test('organic generators call Teable credit AI and not the Axiom Forge app', async () => {
  const previousBase = process.env.TEABLE_AI_API_BASE_URL;
  const previousKey = process.env.TEABLE_AI_API_KEY;
  const previousForge = process.env.AXIOMFORGE_URL;
  const previousForgeKey = process.env.AXIOM_FORGE_API_KEY;
  const previousFetch = globalThis.fetch;
  const urls: string[] = [];
  const prompts: string[] = [];
  delete process.env.TEABLE_AI_API_BASE_URL;
  delete process.env.TEABLE_AI_API_KEY;
  delete process.env.AXIOMFORGE_URL;
  delete process.env.AXIOM_FORGE_API_KEY;
  assert.deepEqual(await conductorClients.preflight?.(), ['The organic Axiom Forge prompt and agent generators need TraceGrid intelligence. No remote Axiom Forge request was made.']);
  assert.deepEqual(conductorClients.blockers(), ['TraceGrid intelligence is not configured.']);
  await assert.rejects(runOrganicAxiom('final', 'prompt', {}), (error: unknown) => error instanceof RuntimeFailure && error.code === 'not_configured');
  process.env.TEABLE_AI_API_BASE_URL = AI_BASE;
  process.env.TEABLE_AI_API_KEY = 'organic-test-key';
  assert.deepEqual(await conductorClients.preflight?.(), []);
  assert.deepEqual(conductorClients.blockers(), []);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    assert.equal(new URL(url).host, 'ai.example.test');
    if (url.endsWith('/models')) {
      return new Response(JSON.stringify({ models: [{ model: 'credit-model', isInstance: true }], defaults: { lg: 'credit-model' } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    const body = JSON.parse(String(init?.body));
    prompts.push(body.messages[0].content);
    if (String(body.messages[0].content).includes('AxiomForge prompt architecture')) assert.equal(body.max_tokens, ORGANIC_PROMPT_MAX_TOKENS);
    const mode = String(body.messages[0].content).includes('AxiomForge agent architecture') ? 'agent' : 'prompt';
    const data = mode === 'agent'
      ? { system: 'Organic system for the assigned agent.', doctrine: 'Organic doctrine for this run only.', spec: 'Organic specification for this run only.' }
      : { master: 'Organic master prompt for this mission scope.', task: 'Organic execution task for this mission scope.', rubric: 'Organic quality rubric for this mission scope.' };
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(data) }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    await assert.rejects(runOrganicAxiom('analysis', 'prompt', { keep: 'dark' }), (error: unknown) => {
      assert.ok(error instanceof RuntimeFailure);
      assert.equal(error.code, 'permission_denied');
      assert.equal(urls.length, 0);
      return true;
    });
    const agent = await runOrganicAxiom('final', 'agent', { identity: { id: 'a4' } });
    assert.equal((agent.data as { system: string }).system.startsWith('Organic system'), true);
    assert.equal(agent.model, 'credit-model');
    const prompt = await runOrganicAxiom('final', 'prompt', { intent: { objective: 'coastal logistics' } });
    assert.equal((prompt.data as { master: string }).master.includes('Organic master'), true);
    const quote = 'Examine coastal logistics for the named exercise.';
    const mission = {
      name: 'Coastal logistics',
      description: `${quote} Collect public reporting only.`,
      priority: 'Medium',
      startDate: '',
      endDate: '',
      focus: ['News'],
      confidence: 70,
    } as Mission;
    const qualification = {
      ready: true,
      count: 3,
      objective: 'Examine coastal logistics',
      objectiveQuote: quote,
      descriptors: {
        who: { value: 'coastal units', quote, origin: 'request' },
        what: { value: 'logistics', quote, origin: 'request' },
        when: { value: 'this quarter', quote, origin: 'request' },
        where: null,
        why: null,
      },
      missing: ['where', 'why'],
      clarifications: [],
      answer: 'The objective is clear and 3 of 5 details are grounded.',
    } as Qualification;
    const context = {
      review: { agentId: 'a1', reviewedAt: '2026-09-26T00:00:00.000Z', successCount: 0, failureCount: 0, repositoryDigest: 'digest', methodKey: 'method', reusedSuccessKey: null, matchedFailureKeys: [], relevantSuccesses: [], relevantFailures: [] },
      configuration: {},
      agents: [],
      evidence: [],
    } as GenerationContext;
    const artifact = await generateAxiomPrompt(mission, qualification, context);
    const foundation = `FOUNDATION_BODY_${'x'.repeat(40_000)}`;
    const omitted = 'OMITTED_SOURCE_PASSAGE';
    const longSource = `${'opening passage '.repeat(200)}${omitted}${'middle passage '.repeat(3000)}${' closing passage '.repeat(200)}`;
    const heavy = {
      ...mission,
      supportingMaterial: longSource,
      description: `${quote} Collect public reporting only.`,
    } as Mission;
    const heavyContext = {
      ...context,
      configuration: {
        runArtifacts: { system: foundation, doctrine: foundation, spec: foundation },
        lockedFoundation: { methodologyRag: foundation, documentDigests: { system: 'digest' } },
        executionGovernance: { tools: foundation },
      },
    } as GenerationContext;
    await generateAxiomPrompt(heavy, qualification, heavyContext);
    const heavyPrompt = prompts.at(-1)!;
    assert.ok(heavyPrompt.length < 80_000, `prompt request grew to ${heavyPrompt.length}`);
    assert.equal(heavyPrompt.includes(foundation), false);
    assert.equal(heavyPrompt.includes(omitted), false);
    assert.match(heavyPrompt, /opening passage/);
    assert.match(heavyPrompt, /closing passage/);
    assert.match(heavyPrompt, /Examine coastal logistics/);
    assert.match(heavyPrompt, /server-side/);
    assert.equal(artifact.model, 'credit-model');
    assert.match(artifact.master, /Organic master/);
    assert.match(artifact.task, /Organic execution/);
    assert.match(artifact.rubric, /Organic quality/);
    assert.match(prompts[0], /AxiomForge agent architecture/);
    assert.match(prompts[1], /AxiomForge prompt architecture/);
    assert.match(prompts[2], /AxiomForge prompt architecture/);
    assert.match(prompts[2], /Examine coastal logistics/);
    const selected=initialSpecification(quote);selected.identity.role='Human-selected Conductor';selected.reasoning.depth='Human-selected reasoning depth';
    const generated=await conductorClients.manualArtifacts!({phase:'define-conductor',signal:new AbortController().signal,runId:'manual-organic-test',mission,input:localMissionInput(mission),agent:{id:'a1',name:'Mission Conductor',role:'coordinator',task:'Lead the accepted mission'},agents:[],evidence:[],configuration:{privateFoundationBody:'PRIVATE_FOUNDATION_MUST_NOT_BE_COPIED'},review:context.review} as CognitiveContext,selected);
    assert.match(generated.system,/Organic system/);assert.equal(generated.model,'credit-model');const manualPrompt=prompts.at(-1)!;const manualState=JSON.parse(manualPrompt.split('STATE:\n')[1].split('\n\nReturn')[0]);for(const [key,value] of Object.entries(selected))assert.deepEqual(manualState[key],value);assert.equal(manualState.tracegridBinding.agentId,'a1');assert.equal(manualState.tracegridBinding.missionInput.missionRequest.text,mission.description);assert(manualState.tracegridBinding.intakeContextRule);assert.doesNotMatch(manualPrompt,/PRIVATE_FOUNDATION_MUST_NOT_BE_COPIED/);
    assert.equal(urls.filter(url => url.endsWith('/models')).length, 1);
    for (const url of urls) {
      assert.equal(new URL(url).host, 'ai.example.test');
      assert.doesNotMatch(url, /teable\.app|sandbox\.teable|\/api\/beacon|\/api\/agents\/specifications|\/api\/ai$/);
    }
    globalThis.fetch = (async () => new Response('super-secret-upstream-token', { status: 500 })) as typeof fetch;
    await assert.rejects(runOrganicAxiom('final', 'agent', { identity: { id: 'a4' } }), (error: unknown) => {
      assert.ok(error instanceof RuntimeFailure);
      assert.equal(error.code, 'provider_error');
      assert.doesNotMatch(error.message, /super-secret-upstream-token/);
      assert.match(error.message, /No remote Axiom Forge request was made/);
      return true;
    });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBase === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = previousBase;
    if (previousKey === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = previousKey;
    if (previousForge === undefined) delete process.env.AXIOMFORGE_URL; else process.env.AXIOMFORGE_URL = previousForge;
    if (previousForgeKey === undefined) delete process.env.AXIOM_FORGE_API_KEY; else process.env.AXIOM_FORGE_API_KEY = previousForgeKey;
  }
});
