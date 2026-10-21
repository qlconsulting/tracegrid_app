import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { featureIds, type ConductorInput } from '../lib/tracegrid/conductor/contracts';
import { type ConductorClients, type Phase } from '../lib/tracegrid/conductor/service';
import { deliverableProfiles } from '../lib/tracegrid/deliverables';
import { RuntimeFailure, type ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { controlledLearning } from './learning-fixtures';
import { seedCommit } from './storage-fixtures';

import {createInteractiveConductor} from '../lib/tracegrid/conductor/interactive';
import {traceGridCaller} from '../lib/tracegrid/conductor/auth';
import {administrator} from './runtime-fixtures';
const caller = traceGridCaller(administrator);
const source = { url: 'https://evidence.example.org/report', publishedAt: '2026-09-20T00:00:00Z', text: 'The public research program launched in September.' };
const runs = Number(process.env.WORKFLOW_RUNS ?? 1000);

function missionAt(index: number): ConductorInput {
  const kind = index % 3;
  const deliverable = index % 5 === 0 ? { format: 'Executive Brief' as const, specifics: '' } : undefined;
  const text = kind === 2 ? 'Assess public research findings and include images from the original sources.' : 'Assess public research findings to inform the team decision.';
  const features = kind === 1
    ? { evidence: true, polarization: true, bias: true, export: true }
    : kind === 2
      ? { evidence: true, visual: true, export: true }
      : { evidence: true, risk: false, export: true };
  return { missionRequest: { text, objective: 'Assess public research findings', axiomEnabled: false, searchScope: { mode: 'selected', sources: ['web'], start: '', end: '', timeZone: 'America/Los_Angeles', output: { mode: 'original', language: 'en' } }, ...(deliverable ? { expectedDeliverable: deliverable } : {}) }, contentSource: { name: 'Supplied briefing', text: 'Input material is context, not completed independent collection.', kind: 'text', inputPurpose: 'source-material' }, features };
}

function environment(mission: ConductorInput) {
  const rows: Commit[] = [seedCommit()];
  const state = rows[0].state;
  state.tools[0].approvedForHarmlessTest = false;
  const support = ['a1', 'a2', 'a6', 'a8', 'a9', 'a10', 'a11', 'a12'];
  for (const id of support) state.agents.push({ id, name: `Controlled ${id}`, role: id === 'a11' ? 'QA' : 'Reasoning', enabled: true, missionIds: [], configuration: { skills: { skills: [], details: {}, builtinSkillIds: id === 'a1' ? ['refract'] : [] } } });
  state.toolAccess = [{ scope: 'connection:connection-1', agentId: 'agent-1', enabled: true }];
  const learning = controlledLearning(state.agents.map(agent => agent.id));
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { if (commit.version !== rows.at(-1)!.version + 1) throw Error('CAS collision'); rows.push(structuredClone(commit)); }, async completions(id) { return structuredClone(rows.flatMap(row => row.completion && (!id || row.completion.invocation.id === id) ? [row.completion] : [])); } };
  const store = createDurableStore(journal, learning);
  const generations: { phase: string; agentId: string }[] = [];
  const expected = featureIds.filter(id => id !== 'export' && mission.features[id]);
  const clients: ConductorClients = {
    blockers: () => [],
    async artifacts(context) {
      generations.push({ phase: 'specify', agentId: context.agent.id });
      const now = new Date().toISOString();
      return { system: `System for ${context.agent.id}`, doctrine: `Doctrine for ${context.agent.id}`, spec: `Spec for ${context.agent.id}`, model: 'controlled', generatedAt: now, appliedAt: now };
    },
    async generate(phase: Phase, payload: any) {
      generations.push({ phase, agentId: 'generate' });
      if (phase === 'plan') return { tasks: [{ agentId: 'agent-1', toolId: state.tools[0].id, task: 'Collect the scoped public report for source-backed assessment.', sources: ['web'] }], gaps: [], blockers: [] };
      if (phase === 'arguments') return { arguments: { query: mission.missionRequest.objective } };
      if (phase === 'validate') return { passed: true, findings: payload.evidence.map((item: { id: string }) => ({ evidenceId: item.id, relevant: true, quote: source.text, sourceUrl: source.url, sourceCategory: 'web', publishedAt: source.publishedAt, publishedAtQuote: source.publishedAt, governance: { claim: source.text, sourceWeight: 'Moderate', weightingRationale: 'The original report directly documents its own program announcement.', evidenceStatus: 'Validated', independenceStatus: 'Unknown', validationStatus: 'Validated', confidenceContribution: 'Slightly Increases' } })), issues: [] };
      if (phase === 'analyze') return { extractionEvidenceIds: (payload.evidence ?? [payload.originalSource]).filter(Boolean).map((item: { id: string }) => item.id), note: 'The source meets the mission request.' };
      if (phase === 'consolidate') {
        const formattedReport = mission.missionRequest.expectedDeliverable ? { format: mission.missionRequest.expectedDeliverable.format, sections: deliverableProfiles[mission.missionRequest.expectedDeliverable.format].headings.map(title => ({ title, content: source.text, evidenceIds: payload.evidence.map((item: { id: string }) => item.id) })) } : undefined;
        return { summary: 'A scoped finding based on collected evidence.', sections: expected.map(feature => ({ feature, title: feature, content: source.text, evidenceIds: payload.evidence.map((item: { id: string }) => item.id) })), gaps: [], ...(formattedReport ? { formattedReport } : {}) };
      }
      return { passed: true, issues: [], evidenceIds: payload.result.evidence.map((item: { id: string }) => item.id) };
    },
  };
  const adapter: ToolAdapter = { async check() { throw new RuntimeFailure('tool_unavailable', 'Discovery must not be called', 409); }, async execute(_connection, _tool, _args, permit) { await permit.beforeDispatch(); return { data: source }; } };
  const service = createInteractiveConductor({ store, clients, adapters: { mcp: adapter, api: adapter, managed: adapter } });
  return { service, store, generations };
}

test('the owner-reviewed mission workflow completes the configured replay count', { timeout: 1800000 }, async () => {
  const started = Date.now();
  let failures = 0;
  let completed = 0;
  let analyzed = 0;
  let extracted = 0;
  let packaged = 0;
  let conductorReviews = 0;
  const samples: string[] = [];
  const durations: number[] = [];
  for (let index = 0; index < runs; index++) {
    const missionStarted = Date.now();
    const mission = missionAt(index);
    const env = environment(mission);
    try {
      const {record}=await env.store.conductorBegin(caller,randomUUID(),`workflow-${index}`,mission,{name:'Controlled reviewed mission',description:mission.missionRequest.text,priority:'High',focus:[],startDate:'',endDate:'',confidence:85,features:mission.features});
      await env.store.conductorConfigure(caller,record.run.id,randomUUID(),0,{action:'choose-conductor',mode:'standard'},administrator);
      let view=await env.service.view(caller,record.run.id);
      for(let step=0;step<60&&['ready','plan-review'].includes(view.execution);step++){
        if(view.execution==='plan-review'){
          assert.equal(view.assignments.length,0);assert.equal(view.collection.length,0);
          const review=view.planReview!;await env.store.conductorAcceptPlan(caller,view.run.id,randomUUID(),review.revision,review.digest,administrator);view=await env.service.view(caller,view.run.id);
        }else view=await env.service.advance(caller,view.run.id,randomUUID());
      }
      const run=view.run;
      if (run.status !== 'completed' || run.result?.qa.status !== 'passed') {
        failures += 1;
        if (samples.length < 8) samples.push(`${index}: ${run.status} ${run.blockers.join(' ')}`.slice(0, 300));
        continue;
      }
      const phases = env.generations.map(item => item.phase);
      const order = ['plan', 'arguments', 'validate', 'consolidate', 'qa', 'report'];
      let cursor = -1;
      for (const phase of order) {
        const at = phases.indexOf(phase, cursor + 1);
        if (at < 0) { failures += 1; if (samples.length < 8) samples.push(`${index}: missing ${phase}`); break; }
        cursor = at;
      }
      if (phases.includes('analyze')) analyzed += 1;
      if (mission.features.visual && !phases.includes('analyze')) { failures += 1; if (samples.length < 8) samples.push(`${index}: extraction did not run`); }
      if (mission.features.visual) extracted += 1;
      if (mission.missionRequest.expectedDeliverable) {
        if (run.result?.formattedReport?.format !== 'Executive Brief') { failures += 1; if (samples.length < 8) samples.push(`${index}: deliverable was not packaged`); }
        else packaged += 1;
      }
      if (phases.filter(phase => phase === 'report').length !== 1) { failures += 1; if (samples.length < 8) samples.push(`${index}: conductor review ${phases.filter(phase => phase === 'report').length}`); }
      else conductorReviews += 1;
      completed += 1;
    } catch (error) {
      failures += 1;
      if (samples.length < 8) samples.push(`${index}: ${error instanceof Error ? error.message : 'failed'}`.slice(0, 300));
    }
    durations.push(Date.now() - missionStarted);
  }
  const elapsedMs = Date.now() - started;
  const sorted = [...durations].sort((left, right) => left - right);
  const summary = { runs, completed, failures, analyzed, extracted, packaged, conductorReviews, elapsedMs, meanMs: Math.round(elapsedMs / runs), p50Ms: sorted[Math.floor(runs / 2)] ?? 0, p95Ms: sorted[Math.floor(runs * 0.95)] ?? 0, maxMs: sorted.at(-1) ?? 0, samples };
  console.log(JSON.stringify(summary));
  assert.equal(failures, 0, samples.join('\n'));
  assert.equal(completed, runs);
  assert.equal(conductorReviews, runs);
  assert.ok(analyzed > 0);
  assert.ok(extracted > 0);
  assert.ok(packaged > 0);
});
