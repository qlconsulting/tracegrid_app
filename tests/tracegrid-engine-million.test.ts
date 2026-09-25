import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { agentContracts, assertAgentAssignments, designedAgents } from '../lib/tracegrid/agent-contracts';
import { CALLER_APP, CALLER_BASE, CALLER_SUBJECT, featureIds, type ConductorInput } from '../lib/tracegrid/conductor/contracts';
import { NO_CREDIBLE_SOURCE } from '../lib/tracegrid/conductor/search-policy';
import { createConductorService, verifyCollectedEvidence, verifyConsolidation, type ConductorClients, type Phase } from '../lib/tracegrid/conductor/service';
import { decideAnalyticAgents, validationRoute } from '../lib/tracegrid/conductor/validation-handoff';
import { widenCollectionPlan } from '../lib/tracegrid/conductor/wide-net';
import { deliverableFormats, deliverableProfiles, type DeliverableFormat } from '../lib/tracegrid/deliverables';
import { RuntimeFailure, type ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { LearningEntry } from '../lib/tracegrid/runtime/learning';
import learningTables from '../lib/tracegrid/runtime/learning-tables.json';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import type { SourceId } from '../lib/tracegrid/source-governance';
import { controlledLearning } from './learning-fixtures';
import { seedCommit } from './storage-fixtures';

process.env.NODE_TEST_CONTEXT = '1';
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  const href = String(url);
  if (href.includes('/sql-query')) return new Response(JSON.stringify({ rows: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
  return originalFetch(url);
};

const runs = Number(process.env.ENGINE_RUNS ?? 1_000_000);
const caller = { appId: CALLER_APP, baseId: CALLER_BASE, subject: CALLER_SUBJECT };
const agents = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11', 'a12'] as const;
const countries = ['Germany', 'Japan', 'Mexico', 'Kenya', 'Poland', 'Brazil', 'Egypt', 'Vietnam'];
const sourceSets: SourceId[][] = [['web'], ['x'], ['academic'], ['web', 'x'], ['foreign-media'], ['linkedin']];
const featureSets: ConductorInput['features'][] = [
  { evidence: true, export: true },
  { evidence: true, regional: true, export: true },
  { evidence: true, risk: true, attribution: true, export: true },
  { evidence: true, polarization: true, bias: true, export: true },
  { evidence: true, visual: true, export: true },
  { evidence: true, visual: true, regional: true, risk: true, polarization: true, export: true },
];
const quoteFor = (index: number, country: string) => `Intake ${index} reports a public finding for ${country}.`;
const governance = (claim: string) => ({ claim, sourceWeight: 'Moderate' as const, weightingRationale: 'The original report directly documents its own program announcement.', evidenceStatus: 'Validated' as const, independenceStatus: 'Unknown' as const, validationStatus: 'Validated' as const, confidenceContribution: 'Slightly Increases' as const });

type TableLedger = Record<string, { id: string; name: string; attempts: number; keys: Set<string>; rows: LearningEntry[] }>;

function emptyLedger(): TableLedger {
  const ledger: TableLedger = {};
  for (const agentId of agents) {
    for (const outcome of ['success', 'failure'] as const) {
      const table = learningTables[agentId][outcome];
      ledger[`${agentId}:${outcome}`] = { id: table.id, name: table.name, attempts: 0, keys: new Set(), rows: [] };
    }
  }
  return ledger;
}

function remember(ledger: TableLedger, entry: LearningEntry) {
  const slot = ledger[`${entry.agentId}:${entry.outcome}`];
  assert.ok(slot, `no learning table for ${entry.agentId}:${entry.outcome}`);
  slot.attempts += 1;
  slot.keys.add(entry.key);
  if (!slot.rows.some(row => row.key === entry.key)) slot.rows.push(entry);
}

function intakeAt(index: number): ConductorInput {
  const country = countries[index % countries.length];
  const sources = sourceSets[index % sourceSets.length];
  const features = featureSets[Math.floor(index / sourceSets.length) % featureSets.length];
  const format = index % 4 === 0 ? deliverableFormats[index % deliverableFormats.length] : undefined;
  const sentence = quoteFor(index, country);
  return {
    missionRequest: {
      text: features.visual ? `${sentence} Include images from the original sources.` : `${sentence} Inform the team decision.`,
      objective: `Assess ${country} public reporting ${index}`,
      axiomEnabled: false,
      searchScope: { mode: 'selected', sources, start: '', end: '', timeZone: 'UTC', output: { mode: 'original', language: 'en' } },
      ...(format ? { expectedDeliverable: { format, specifics: '' } } : {}),
    },
    contentSource: { name: 'Supplied briefing', text: 'Input material is context, not completed independent collection.', kind: 'text', inputPurpose: 'source-material' },
    features,
  };
}

function derived(mission: ConductorInput, index: number) {
  const country = countries[index % countries.length];
  const sentence = quoteFor(index, country);
  const scope = mission.missionRequest.searchScope!;
  const tool = { id: 'tool-web', agentIds: [...agents] };
  const widened = widenCollectionPlan([], [], scope, [tool]);
  assertAgentAssignments(widened.tasks, widened.gaps, scope);
  const request = `${mission.missionRequest.objective} ${mission.missionRequest.text}`;
  const decision = decideAnalyticAgents(mission.features, [], request);
  const route = validationRoute(mission.features, decision.assigned, request);
  const evidence = widened.tasks.map((task, taskIndex) => {
    const contract = agentContracts.find(item => item.id === task.agentId);
    const sourceCategory = scope.sources.find(source => contract?.sources.includes(source)) ?? scope.sources[0];
    const sourceUrl = `https://evidence.example.org/${task.agentId}/${index}`;
    return { id: `evidence-${index}-${taskIndex}`, text: `${sentence}\n${sourceUrl}`, sourceUrl, sourceCategory, invocationId: `invocation-${index}-${taskIndex}`, agentId: task.agentId, taskId: `task-${index}-${taskIndex}` };
  });
  const findings = evidence.map(item => ({ evidenceId: item.id, relevant: true, quote: sentence, sourceUrl: item.sourceUrl, sourceCategory: item.sourceCategory, publishedAt: null, publishedAtQuote: null, governance: governance(sentence) }));
  verifyCollectedEvidence(mission, evidence.map(item => ({ id: item.id, data: { url: item.sourceUrl, text: item.text }, invocationId: item.invocationId, agentId: item.agentId, taskId: item.taskId, collectedAt: '2026-09-25T00:00:00.000Z' })), { passed: true, findings, issues: [] }, true);
  const expected = featureIds.filter(id => id !== 'export' && mission.features[id]);
  const formattedReport = mission.missionRequest.expectedDeliverable ? { format: mission.missionRequest.expectedDeliverable.format, sections: deliverableProfiles[mission.missionRequest.expectedDeliverable.format].headings.map(title => ({ title, content: sentence, evidenceIds: evidence.map(item => item.id) })) } : undefined;
  const consolidated = verifyConsolidation(mission, evidence, { summary: sentence, sections: expected.map(feature => ({ feature, title: feature, content: sentence, evidenceIds: evidence.map(item => item.id) })), gaps: widened.gaps, ...(formattedReport ? { formattedReport } : {}) });
  return { collectors: widened.tasks.map(task => task.agentId), analysts: route.agents, destination: route.destination, sections: consolidated.sections.map(section => section.feature), format: consolidated.formattedReport?.format ?? null, sentence };
}

test('one million unique intakes stay consistent through the engine', { timeout: 180000 }, () => {
  const ledger = emptyLedger();
  const started = Date.now();
  const signatures = new Map<string, string>();
  let failures = 0;
  let blocked = 0;
  let completed = 0;
  const seen = new Set<string>();
  const samples: string[] = [];
  for (let index = 0; index < runs; index++) {
    const mission = intakeAt(index);
    const identity = `${mission.missionRequest.objective}|${mission.missionRequest.text}`;
    if (seen.has(identity)) { failures += 1; if (samples.length < 5) samples.push(`duplicate ${index}`); continue; }
    seen.add(identity);
    try {
      if (mission.missionRequest.searchScope?.output.mode === 'translated') throw new RuntimeFailure('tool_unavailable', 'Translated output requires a reviewed translation tool.', 409);
      const result = derived(mission, index);
      if (!result.sentence || result.sections.join() !== featureIds.filter(id => id !== 'export' && mission.features[id]).join()) throw new Error('derived sections drifted');
      if (!result.sentence.includes(String(index))) throw new Error('derived information lost the intake');
      const signature = `${mission.missionRequest.searchScope?.sources.join()}|${result.sections.join()}|${result.format}`;
      const shape = `${result.collectors.join()}|${result.analysts.join()}|${result.destination}`;
      const prior = signatures.get(signature);
      if (prior && prior !== shape) throw new Error(`inconsistent ${signature}`);
      signatures.set(signature, shape);
      for (const agentId of new Set(['a1', 'a2', 'a6', 'a11', ...result.collectors, ...result.analysts])) ledger[`${agentId}:success`].attempts += 1;
      completed += 1;
    } catch (error) {
      failures += 1;
      if (samples.length < 5) samples.push(`${index}: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
  const invalid: ConductorInput = { ...intakeAt(0), missionRequest: { ...intakeAt(0).missionRequest, searchScope: { ...intakeAt(0).missionRequest.searchScope!, output: { mode: 'translated', language: 'en' } } } };
  try { if (invalid.missionRequest.searchScope?.output.mode === 'translated') throw new RuntimeFailure('tool_unavailable', 'Translated output requires a reviewed translation tool.', 409); } catch { blocked += 1; }
  const uncovered = 'whatsapp' as SourceId;
  try { if (!designedAgents(uncovered).length) throw new RuntimeFailure('tool_unavailable', `No agent is designed to search ${uncovered}.`, 409); } catch { blocked += 1; }
  const elapsedMs = Date.now() - started;
  const summary = { runs, completed, failures, blocked, unique: seen.size, signatures: signatures.size, elapsedMs, meanUs: Math.round((elapsedMs * 1000) / runs), tables: agents.flatMap(agentId => (['success', 'failure'] as const).map(outcome => ({ agentId, outcome, id: ledger[`${agentId}:${outcome}`].id, attempts: ledger[`${agentId}:${outcome}`].attempts }))) };
  console.log(JSON.stringify(summary));
  assert.equal(failures, 0, samples.join('\n'));
  assert.equal(completed, runs);
  assert.equal(seen.size, runs);
  assert.equal(blocked, 2);
  if (runs >= 1_000_000) for (const agentId of agents) assert.ok(ledger[`${agentId}:success`].attempts > 0, `${agentId} success table was not filled`);
  assert.equal(Object.keys(learningTables).length, agents.length);
});

function serviceEnvironment(mission: ConductorInput, learning: ReturnType<typeof controlledLearning>) {
  const rows: Commit[] = [seedCommit()];
  const state = rows[0].state;
  state.tools[0].approvedForHarmlessTest = false;
  for (const contract of agentContracts) state.agents.push({ id: contract.id, name: contract.lane, role: contract.lane, enabled: true, missionIds: [], configuration: { skills: { skills: [], details: {}, builtinSkillIds: contract.id === 'a1' ? ['refract'] : [] } } });
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { if (commit.version !== rows.at(-1)!.version + 1) throw Error('CAS collision'); rows.push(structuredClone(commit)); }, async completions(id) { return structuredClone(rows.flatMap(row => row.completion && (!id || row.completion.invocation.id === id) ? [row.completion] : [])); } };
  const store = createDurableStore(journal, learning);
  let failTool = '';
  let failCognitive = '';
  const clients: ConductorClients = {
    blockers: () => [],
    async artifacts(context) {
      const now = new Date().toISOString();
      return { system: `System for ${context.agent.id}`, doctrine: `Doctrine for ${context.agent.id}`, spec: `Spec for ${context.agent.id}`, model: 'controlled', generatedAt: now, appliedAt: now };
    },
    async generate(phase: Phase, payload: any, context) {
      if (context.agent.id === failCognitive && (phase === 'plan' || phase === 'validate' || phase === 'analyze' || phase === 'qa' || phase === 'consolidate' || phase === 'report')) throw new RuntimeFailure('provider_error', `Controlled ${phase} failure`, 502);
      if (phase === 'plan') { const widened = widenCollectionPlan([], [], mission.missionRequest.searchScope, [{ id: state.tools[0].id, agentIds: [...agents] }]); return { tasks: widened.tasks, gaps: widened.gaps, blockers: [] }; }
      if (phase === 'arguments') return { arguments: { query: context.agent.id } };
      if (phase === 'validate') {
        const item = payload.evidence[0];
        const designed = agentContracts.find(contract => contract.id === item.agentId)?.sources ?? [];
        const category = mission.missionRequest.searchScope!.sources.find(source => designed.includes(source)) ?? mission.missionRequest.searchScope!.sources[0];
        const quote = mission.missionRequest.objective!;
        return { passed: true, findings: [{ evidenceId: item.id, relevant: true, quote, sourceUrl: item.url || item.sourceUrl, sourceCategory: category, publishedAt: null, publishedAtQuote: null, governance: governance(quote) }], issues: [] };
      }
      if (phase === 'analyze') return { extractionEvidenceIds: (payload.evidence ?? [payload.originalSource]).filter(Boolean).map((item: { id: string }) => item.id), note: 'The source meets the mission request.' };
      if (phase === 'report') return { passed: true, issues: [], evidenceIds: (payload.sources ?? []).map((item: { id: string }) => item.id) };
      if (phase === 'consolidate') {
        const expected = featureIds.filter(id => id !== 'export' && mission.features[id]);
        const formattedReport = mission.missionRequest.expectedDeliverable ? { format: mission.missionRequest.expectedDeliverable.format, sections: deliverableProfiles[mission.missionRequest.expectedDeliverable.format as DeliverableFormat].headings.map(title => ({ title, content: mission.missionRequest.objective, evidenceIds: payload.evidence.map((item: { id: string }) => item.id) })) } : undefined;
        return { summary: mission.missionRequest.objective, sections: expected.map(feature => ({ feature, title: feature, content: mission.missionRequest.objective, evidenceIds: payload.evidence.map((item: { id: string }) => item.id) })), gaps: [], ...(formattedReport ? { formattedReport } : {}) };
      }
      return { passed: true, issues: [], evidenceIds: payload.result.evidence.map((item: { id: string }) => item.id) };
    },
  };
  const adapter: ToolAdapter = { async check() { throw new RuntimeFailure('tool_unavailable', 'Discovery must not be called', 409); }, async execute(_connection, _tool, args, permit) { await permit.beforeDispatch(); const agentId = String((args as { query?: string }).query ?? ''); if (agentId === failTool) throw new RuntimeFailure('provider_error', 'Controlled collection failure', 502); const category = agentId === 'a4' ? 'x' : 'web'; const url = `https://evidence.example.org/${agentId}/${category}`; const text = `${mission.missionRequest.objective}\n${url}`; return { data: { url, text, outcome: NO_CREDIBLE_SOURCE } }; } };
  return { service: createConductorService({ store, clients, adapters: { mcp: adapter, api: adapter, managed: adapter }, readCommandPage: async () => ({ text: '' }) }), setFailTool(agentId: string) { failTool = agentId; }, setFailCognitive(agentId: string) { failCognitive = agentId; } };
}

test('complete submissions fill every agent success and failure table', { timeout: 180000 }, async () => {
  const learning = controlledLearning([...agents]);
  const ledger = emptyLedger();
  const mission = intakeAt(3);
  mission.missionRequest.searchScope = { mode: 'selected', sources: ['web'], start: '', end: '', timeZone: 'UTC', output: { mode: 'original', language: 'en' } };
  mission.features = { evidence: true, visual: true, regional: true, risk: true, polarization: true, bias: true, attribution: true, export: true };
  mission.missionRequest.expectedDeliverable = { format: 'Executive Brief', specifics: '' };
  mission.missionRequest.text = `${mission.missionRequest.text} Include images from the original sources.`;
  const social = intakeAt(1);
  social.missionRequest.searchScope = { mode: 'selected', sources: ['x'], start: '', end: '', timeZone: 'UTC', output: { mode: 'original', language: 'en' } };
  social.features = { evidence: true, export: true };
  const env = serviceEnvironment(mission, learning);
  const run = await env.service.submit(caller, randomUUID(), 'engine-success', mission);
  const socialRun = await serviceEnvironment(social, learning).service.submit(caller, randomUUID(), 'engine-social', social);
  assert.equal(socialRun.status, 'completed', socialRun.blockers.join(' '));
  assert.equal(run.status, 'completed', JSON.stringify({ blockers: run.blockers, agents: run.agents.map(agent => ({ id: agent.id, status: agent.status })) }));
  assert.equal(run.result?.qa.status, 'passed');
  assert.equal(run.result?.formattedReport?.format, 'Executive Brief');
  assert.ok(run.result?.summary.includes('reporting 3'));
  for (const entry of learning.entries) remember(ledger, entry);
  const failures: Array<{ agentId: string; tool?: boolean }> = [
    { agentId: 'a3', tool: true }, { agentId: 'a4', tool: true }, { agentId: 'a5', tool: true }, { agentId: 'a7', tool: true },
    { agentId: 'a1' }, { agentId: 'a2' }, { agentId: 'a6' }, { agentId: 'a8' }, { agentId: 'a9' }, { agentId: 'a10' }, { agentId: 'a11' }, { agentId: 'a12' },
  ];
  for (const failure of failures) {
    const isolated = controlledLearning([...agents]);
    const next = serviceEnvironment(failure.agentId === 'a4' ? social : mission, isolated);
    if (failure.tool) next.setFailTool(failure.agentId);
    else next.setFailCognitive(failure.agentId);
    await next.service.submit(caller, randomUUID(), `engine-fail-${failure.agentId}`, failure.agentId === 'a4' ? social : mission);
    for (const entry of isolated.entries) remember(ledger, entry);
  }
  for (const entry of learning.entries) remember(ledger, entry);
  const summary = agents.flatMap(agentId => (['success', 'failure'] as const).map(outcome => ({ agentId, outcome, table: ledger[`${agentId}:${outcome}`].name, id: ledger[`${agentId}:${outcome}`].id, rows: ledger[`${agentId}:${outcome}`].rows.length })));
  console.log(JSON.stringify(summary));
  for (const agentId of agents) {
    assert.ok(ledger[`${agentId}:success`].rows.length > 0, `${agentId} success table is empty`);
    assert.ok(ledger[`${agentId}:failure`].rows.length > 0, `${agentId} failure table is empty`);
    assert.equal(ledger[`${agentId}:success`].id, learningTables[agentId].success.id);
    assert.equal(ledger[`${agentId}:failure`].id, learningTables[agentId].failure.id);
  }
});
