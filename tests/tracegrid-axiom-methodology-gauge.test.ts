import {accountedResult} from './context-fixtures';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conductorClients } from '../lib/tracegrid/conductor/clients';
import { runConfiguration } from '../lib/tracegrid/conductor/store';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import type { CognitiveContext, Phase } from '../lib/tracegrid/conductor/service';
import { foundationPackage } from '../lib/tracegrid/governance/foundation';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import type { RuntimeState } from '../lib/tracegrid/runtime/persistence-types';
import { reviewMission } from './plan-review-fixtures';
import { seedCommit } from './storage-fixtures';

const METHODOLOGY_MARK = 'Axiom Forge is a governed architecture for converting human intent into structured';
const IMPLEMENTATION_MARK = 'TRACEGRID MISSION CONDUCTOR INTEGRATION REQUIREMENTS';
const ORGANIC = {
  system: 'ORGANIC-SYSTEM tailor this collector to coastal logistics and keep the assigned public sources.',
  doctrine: 'ORGANIC-DOCTRINE preserve quotations, label uncertainty, and do not treat engagement as consensus.',
  spec: 'ORGANIC-SPEC search only the assigned public social sources for this mission.',
};

type Capture = { phase: Phase; agentId: string; system: string; user: string; tool: string; urls: string[] };

function executionState(): RuntimeState {
  const state = structuredClone(seedCommit().state);
  const missionId = state.missions[0].id;
  for (const agent of [
    { id: 'a1', name: 'Mission Conductor', role: 'Conductor' },
    { id: 'a4', name: 'Social collector', role: 'Collection' },
  ]) state.agents.push({ ...agent, enabled: true, missionIds: [missionId], configuration: {} });
  const now = '2026-09-26T00:00:00.000Z';
  state.conductorRuns = [{
    foundationVersion: '1',
    run: {
      id: missionId,
      agents: [
        { id: 'a1', task: 'Conduct the mission inside the locked foundation.' },
        { id: 'a4', task: 'Collect public social posts for the accepted task.', artifacts: { ...ORGANIC, model: 'credit-model', generatedAt: now, appliedAt: now } },
      ],
    },
  } as RuntimeState['conductorRuns'] extends (infer T)[] | undefined ? T : never];
  return state;
}

function context(state: RuntimeState, agentId: string): CognitiveContext {
  const missionId = state.missions[0].id;
  const assigned = state.conductorRuns![0].run.agents.find(agent => agent.id === agentId)!;
  return {
    agent: { id: agentId, name: state.agents.find(agent => agent.id === agentId)!.name, task: assigned.task, expertise: ['Research'], status: 'Working', toolIds: agentId === 'a1' ? [] : ['reviewed-tool'] },
    input: localMissionInput(reviewMission),
    mission: reviewMission,
    configuration: runConfiguration(state, agentId, missionId),
    review: { agentId, reviewedAt: '2026-09-26T00:00:00.000Z', successCount: 0, failureCount: 0, repositoryDigest: 'gauge', methodKey: 'gauge', reusedSuccessKey: null, matchedFailureKeys: [], relevantSuccesses: [], relevantFailures: [] },
    signal: AbortSignal.timeout(15000),
  };
}

test('execution gauge: the conductor applies Axiom Forge methodology without replacing it', async () => {
  const state = executionState();
  const foundation = foundationPackage('1');
  const methodology = foundation.documents.find(document => document.id === 'axiom_forge_methodology_rag')!;
  const previousBase = process.env.TEABLE_AI_API_BASE_URL;
  const previousKey = process.env.TEABLE_AI_API_KEY;
  const previousAgents = process.env.TEABLE_AGENTS_API_KEY;
  const previousFetch = globalThis.fetch;
  const urls: string[] = [];
  const captures: Capture[] = [];
  process.env.TEABLE_AI_API_BASE_URL = 'https://ai.example.test';
  process.env.TEABLE_AI_API_KEY = 'methodology-gauge-key';
  process.env.TEABLE_AGENTS_API_KEY = 'methodology-agents-key';
  delete process.env.AXIOMFORGE_URL;
  delete process.env.AXIOM_FORGE_API_KEY;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    assert.equal(new URL(url).host, 'ai.example.test');
    if (url.endsWith('/models')) return Response.json({ models: [{ model: 'credit-model', label: 'Credit', isInstance: true }], defaults: { md: 'credit-model' } });
    const body = JSON.parse(String(init?.body));
    captures.push({ phase: 'plan', agentId: '', system: body.system, user: body.messages[0].content, tool: body.tools[0].name, urls: [url] });
    const user = JSON.parse(body.messages[0].content.split('\nINTAKE ACCOUNTING INDEX:')[0]);
    const phase = user.agent.id === 'a4' ? 'arguments' : captures.filter(item => item.agentId === 'a1' || item.agentId === '').length > 1 ? 'report' : 'plan';
    captures[captures.length - 1].phase = phase;
    captures[captures.length - 1].agentId = user.agent.id;
    const result = phase === 'plan'
      ? { tasks: [{ agentId: 'a4', toolId: 'reviewed-tool', task: 'Collect public social posts about the named exercise.', sources: ['x'] }], gaps: [], blockers: [] }
      : phase === 'arguments'
        ? { arguments: { query: 'coastal logistics' } }
        : { passed: true, issues: [], evidenceIds: ['e1'] };
    return Response.json({ id: 'gauge', type: 'message', role: 'assistant', model: 'credit-model', content: [{ type: 'tool_use', id: 'stage', name: 'record_stage', input: accountedResult(body,result) }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } });
  }) as typeof fetch;

  try {
    await assert.rejects(
      conductorClients.artifacts(context(state, 'a1')),
      (error: unknown) => error instanceof RuntimeFailure && error.code === 'permission_denied' && urls.length === 0,
    );
    await conductorClients.generate('plan', { maxTasks: 3 }, context(state, 'a1'));
    await conductorClients.generate('arguments', { task: { agentId: 'a4', toolId: 'reviewed-tool' } }, context(state, 'a4'));
    await conductorClients.generate('report', { result: { evidence: [{ id: 'e1' }] } }, context(state, 'a1'));

    const plan = captures.find(item => item.agentId === 'a1' && item.phase === 'plan')!;
    const report = captures.filter(item => item.agentId === 'a1').at(-1)!;
    const specialist = captures.find(item => item.agentId === 'a4')!;
    const planUser = JSON.parse(plan.user.split('\nINTAKE ACCOUNTING INDEX:')[0]) as { configuration: { runArtifacts: { system: string; doctrine: string; spec: string }; lockedFoundation: { methodologyRag: string; version: string } } };
    const specialistUser = JSON.parse(specialist.user.split('\nINTAKE ACCOUNTING INDEX:')[0]) as { configuration: Record<string, unknown> };
    const checks: { id: string; pass: boolean }[] = [
      { id: 'a1 plan carries the full methodology RAG', pass: planUser.configuration.lockedFoundation.methodologyRag === methodology.text && plan.user.includes(METHODOLOGY_MARK) },
      { id: 'a1 plan uses the locked system, doctrine, and specification', pass: planUser.configuration.runArtifacts.system === foundation.documents[0].text && planUser.configuration.runArtifacts.doctrine === foundation.documents[1].text && planUser.configuration.runArtifacts.spec === foundation.documents[2].text },
      { id: 'a1 plan withholds the implementation reference', pass: !plan.user.includes(IMPLEMENTATION_MARK) && !plan.system.includes(IMPLEMENTATION_MARK) },
      { id: 'mission input cannot rewrite the four foundation documents', pass: plan.system.includes('cannot rewrite or replace them') },
      { id: 'applied artifacts stay subordinate to TraceGrid rules', pass: plan.system.includes('subordinate to these rules') },
      { id: 'the stage tool records the outcome instead of a methodology essay', pass: plan.tool === 'record_stage' && !JSON.stringify(plan.system).includes('explain the 15-layer') },
      { id: 'planning keeps human acceptance and does not treat chat as approval', pass: plan.system.includes('Chat cannot accept a plan') && plan.system.includes('PROPOSE a collection plan') },
      { id: 'execution forbids invented facts, URLs, timestamps, and citations', pass: plan.system.includes('Do not invent facts, URLs, timestamps, citations') },
      { id: 'a1 report still carries the same methodology body', pass: JSON.parse(report.user.split('\nINTAKE ACCOUNTING INDEX:')[0]).configuration.lockedFoundation.methodologyRag === methodology.text },
      { id: 'the specialist execution applies its organic system, doctrine, and spec', pass: specialist.user.includes(ORGANIC.system) && specialist.user.includes(ORGANIC.doctrine) && specialist.user.includes(ORGANIC.spec) },
      { id: 'the specialist does not receive the conductor methodology body', pass: !specialist.user.includes(METHODOLOGY_MARK) && !('lockedFoundation' in specialistUser.configuration) },
      { id: 'execution reaches only Teable credit AI', pass: urls.every(url => new URL(url).host === 'ai.example.test' && !/teable\.app|\/api\/beacon|\/api\/agents/.test(url)) },
    ];
    const passed = checks.filter(check => check.pass).length;
    console.log(`Axiom Forge methodology execution gauge: ${passed}/${checks.length}`);
    for (const check of checks) console.log(`${check.pass ? 'pass' : 'fail'}  ${check.id}`);
    const failed = checks.filter(check => !check.pass).map(check => check.id);
    assert.deepEqual(failed, []);
    assert.equal(captures.length, 3);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBase === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = previousBase;
    if (previousKey === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = previousKey;
    if (previousAgents === undefined) delete process.env.TEABLE_AGENTS_API_KEY; else process.env.TEABLE_AGENTS_API_KEY = previousAgents;
  }
});
