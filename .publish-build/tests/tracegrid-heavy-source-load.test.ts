import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { tailorAgent } from '../lib/tracegrid/agent-contracts';
import { automationMissionBounds } from '../lib/tracegrid/automation-tailoring';
import { traceGridCaller } from '../lib/tracegrid/conductor/auth';
import { featureIds, inputSchema, type ConductorInput } from '../lib/tracegrid/conductor/contracts';
import { createInteractiveConductor } from '../lib/tracegrid/conductor/interactive';
import type { ConductorClients, Phase } from '../lib/tracegrid/conductor/service';
import { applyExternalSearchDirective, isExternalCollector, pageLinks, queuePageLinks, queueSourceReplicas, retaskReplica, searchesExternal, SOURCE_REPLICA_LIMIT, type HandoffTask } from '../lib/tracegrid/conductor/source-handoff';
import { qaReplicaQueue } from '../lib/tracegrid/conductor/qa-handoff';
import { validationReplicaQueue } from '../lib/tracegrid/conductor/validation-handoff';
import { deliverableProfiles } from '../lib/tracegrid/deliverables';
import type { Mission } from '../lib/tracegrid/intelligence-types';
import { RuntimeFailure, type ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import type { SourceId } from '../lib/tracegrid/source-governance';
import { administrator } from './runtime-fixtures';
import { controlledLearning } from './learning-fixtures';
import { seedCommit } from './storage-fixtures';

process.env.NODE_TEST_CONTEXT = '1';
delete process.env.TEABLE_API_URL;
delete process.env.TEABLE_APP_TOKEN;
delete process.env.AXIOMFORGE_URL;
delete process.env.AXIOM_FORGE_API_KEY;

const counts = [1, 31, 32, 33, 64, 128, 256, 512] as const;
const caller = traceGridCaller(administrator);
const format = 'Research Summary' as const;
const publishedAt = '2026-09-20T00:00:00.000Z';

function sourceUrl(agentId: string, index: number) {
  return `https://evidence.example.org/${agentId}/item-${index}`;
}

type Parent = { agentId: string; toolId: string; sources: SourceId[]; found: string[] };

function drain(parents: Parent[], pages: Record<string, unknown> = {}) {
  let tasks: HandoffTask[] = applyExternalSearchDirective(parents.map(parent => ({
    agentId: parent.agentId,
    toolId: parent.toolId,
    task: `Search ${parent.sources.join(', ')} for Harbor Ledger.`,
    sources: parent.sources,
  })));
  const pending: Record<string, string[]> = {};
  const claimed = new Set<string>();
  const captured = new Set<string>();
  const expanded = new Set<string>();
  const fromPage = new Set<string>();
  const maxOpen: Record<string, number> = {};
  let index = 0;
  let guard = 0;
  const noteOpen = (agentId: string) => {
    const open = tasks.filter(task => task.duty === 'extract' && task.agentId === agentId).length;
    maxOpen[agentId] = Math.max(maxOpen[agentId] ?? 0, open);
  };
  while (index < tasks.length && guard < 200000) {
    guard += 1;
    const task = tasks[index];
    if (task.duty !== 'extract' && isExternalCollector(task.agentId) && searchesExternal(task.sources)) {
      const parent = parents.find(item => item.agentId === task.agentId);
      const queued = queueSourceReplicas(tasks, index, parent?.found ?? [], claimed);
      tasks = queued.tasks;
      for (const item of tasks) if (item.duty === 'extract' && item.sourceRef) claimed.add(item.sourceRef);
      noteOpen(task.agentId);
      const waiting = pending[task.agentId] ?? [];
      pending[task.agentId] = [...new Set([...waiting, ...queued.waiting])];
      index += 1;
      continue;
    }
    if (task.duty === 'extract' && task.sourceRef) {
      captured.add(task.sourceRef);
      if (!fromPage.has(task.sourceRef) && !expanded.has(task.sourceRef)) {
        expanded.add(task.sourceRef);
        const linked = pageLinks(pages[task.sourceRef]);
        if (linked.length) {
          const queued = queuePageLinks(tasks, index, linked, claimed);
          tasks = queued.tasks;
          for (const id of queued.opened) claimed.add(id);
          for (const id of [...queued.opened, ...queued.waiting]) fromPage.add(id);
          const waiting = pending[task.agentId] ?? [];
          pending[task.agentId] = [...waiting, ...queued.waiting.filter(id => !waiting.includes(id))];
          noteOpen(task.agentId);
        }
      }
      const waiting = (pending[task.agentId] ?? []).filter(id => !claimed.has(id));
      const sourceRef = waiting[0];
      if (sourceRef) {
        pending[task.agentId] = (pending[task.agentId] ?? []).filter(id => id !== sourceRef);
        claimed.add(sourceRef);
        Object.assign(tasks[index], retaskReplica(task, sourceRef, fromPage.has(sourceRef)));
        noteOpen(task.agentId);
        continue;
      }
    }
    index += 1;
  }
  return { captured, pending, maxOpen, steps: guard, stalled: index < tasks.length };
}

test('collectors capture every returned source and downstream queues keep the full set', () => {
  const started = Date.now();
  const tally = { layouts: 0, sources: 0, captured: 0, missed: 0, overOpen: 0, overlapKept: 0, academicCaptured: 0, pageLinksCaptured: 0, secondHopBlocked: 0, validationKept: 0, qaKept: 0 };
  const samples: string[] = [];
  const layouts: { name: string; parents: (count: number) => Parent[] }[] = [
    { name: 'web', parents: count => [{ agentId: 'a3', toolId: 'pages', sources: ['web'], found: Array.from({ length: count }, (_, index) => sourceUrl('a3', index)) }] },
    { name: 'web-and-social', parents: count => [{ agentId: 'a3', toolId: 'pages', sources: ['web'], found: Array.from({ length: count }, (_, index) => sourceUrl('a3', index)) }, { agentId: 'a4', toolId: 'social', sources: ['x'], found: Array.from({ length: count }, (_, index) => sourceUrl('a4', index)) }] },
    { name: 'web-entity-records', parents: count => ['a3', 'a5', 'a7'].map(agentId => ({ agentId, toolId: agentId, sources: ['web'] as SourceId[], found: Array.from({ length: count }, (_, index) => sourceUrl(agentId, index)) })) },
  ];
  for (const layout of layouts) {
    for (const count of counts) {
      const parents = layout.parents(count);
      const result = drain(parents);
      const expected = new Set(parents.flatMap(parent => parent.found));
      tally.layouts += 1;
      tally.sources += expected.size;
      tally.captured += result.captured.size;
      for (const id of expected) if (!result.captured.has(id)) {
        tally.missed += 1;
        if (samples.length < 8) samples.push(`${layout.name} ${count}: missing ${id}`);
      }
      if (Object.values(result.maxOpen).some(open => open > SOURCE_REPLICA_LIMIT) || result.stalled) {
        tally.overOpen += 1;
        if (samples.length < 8) samples.push(`${layout.name} ${count}: open ${JSON.stringify(result.maxOpen)} stalled ${result.stalled}`);
      }
      const stillWaiting = Object.values(result.pending).some(ids => ids.some(id => !result.captured.has(id)));
      if (stillWaiting && samples.length < 8) samples.push(`${layout.name} ${count}: waiting sources remained`);
      if (stillWaiting) tally.missed += 1;
    }
  }
  const shared = Array.from({ length: 40 }, (_, index) => sourceUrl('shared', index));
  const overlap = drain([
    { agentId: 'a3', toolId: 'pages', sources: ['web'], found: shared },
    { agentId: 'a5', toolId: 'entities', sources: ['web'], found: shared },
  ]);
  if (overlap.captured.size === shared.length) tally.overlapKept += 1;
  else if (samples.length < 8) samples.push(`overlap captured ${overlap.captured.size}`);
  const academicFound = Array.from({ length: 40 }, (_, index) => sourceUrl('academic', index));
  const academic = drain([{ agentId: 'a7', toolId: 'records', sources: ['academic'], found: academicFound }]);
  tally.academicCaptured = academicFound.filter(id => academic.captured.has(id)).length;
  const origin = sourceUrl('a3', 0);
  const cited = [sourceUrl('a3', 1), sourceUrl('a3', 2), sourceUrl('a3', 3)];
  const followed = drain(
    [{ agentId: 'a3', toolId: 'pages', sources: ['web'], found: [origin] }],
    { [origin]: { url: origin, text: `Harbor Ledger page ${origin}. See https://evidence.example.org/a3/item-3`, links: [cited[0], cited[1], 'http://evidence.example.org/clear', 'https://evidence.example/reserved', 'https://127.0.0.1/local'] }, [cited[0]]: { url: cited[0], links: ['https://evidence.example.org/a3/second-hop'] } },
  );
  const expectedPages = new Set([origin, ...cited]);
  tally.pageLinksCaptured = [...expectedPages].every(id => followed.captured.has(id)) ? expectedPages.size : 0;
  tally.secondHopBlocked = followed.captured.has('https://evidence.example.org/a3/second-hop') ? 0 : 1;
  for (const size of [1, 32, 33, 200, 500]) {
    const items = Array.from({ length: size }, (_, index) => index);
    if (validationReplicaQueue(items).length === size) tally.validationKept += 1;
    if (qaReplicaQueue(items).length === size) tally.qaKept += 1;
  }
  console.log(JSON.stringify({ ...tally, elapsedMs: Date.now() - started, samples }, null, 2));
  assert.equal(tally.missed, 0);
  assert.equal(tally.overOpen, 0);
  assert.equal(tally.overlapKept, 1);
  assert.equal(tally.academicCaptured, 40);
  assert.equal(tally.pageLinksCaptured, 4);
  assert.equal(tally.secondHopBlocked, 1);
  assert.equal(tally.validationKept, 5);
  assert.equal(tally.qaKept, 5);
  assert.equal(tally.captured, tally.sources);
});

type Load = {
  name: string;
  text: string;
  sources: SourceId[];
  focus: Mission['focus'];
  features: Record<string, boolean>;
  collectors: { agentId: string; source: SourceId; count: number }[];
};

const loads: Load[] = [
  { name: 'web-48', text: 'Assess public reporting for Harbor Ledger. Collect every source the search returns.', sources: ['web'], focus: ['Corporate'], features: { evidence: true }, collectors: [{ agentId: 'a3', source: 'web', count: 48 }] },
  { name: 'web-64-analysis', text: 'Assess public reporting for Harbor Ledger. Collect every source the search returns and extract the images.', sources: ['web'], focus: ['Corporate', 'Images'], features: { evidence: true, risk: true, visual: true }, collectors: [{ agentId: 'a3', source: 'web', count: 64 }] },
  { name: 'web-and-social-36', text: 'Assess public reporting for Harbor Ledger. Collect every web page and every public post the search returns.', sources: ['web', 'x'], focus: ['Corporate', 'Social Media'], features: { evidence: true }, collectors: [{ agentId: 'a3', source: 'web', count: 36 }, { agentId: 'a4', source: 'x', count: 36 }] },
];

function page(url: string) {
  return { url, publishedAt, text: `Harbor Ledger source ${url}. Source URL ${url} published 2026-09-20.` };
}

function liveEnvironment(item: Load) {
  const rows: Commit[] = [seedCommit()];
  const state = rows[0].state;
  state.tools[0].approvedForHarmlessTest = false;
  const grant = state.grants[0];
  const enabled = ['a1', 'a2', 'a6', 'a11', ...item.collectors.map(collector => collector.agentId), ...(item.features.visual ? ['a8'] : []), ...(item.features.risk ? ['a10'] : [])];
  for (const id of enabled) {
    if (state.agents.some(agent => agent.id === id)) continue;
    state.agents.push({ id, name: `Controlled ${id}`, role: id === 'a11' ? 'QA' : id === 'a8' ? 'Extraction' : 'Reasoning', enabled: true, missionIds: [], configuration: { skills: { skills: [], details: {}, builtinSkillIds: id === 'a1' ? ['refract'] : [] } } });
    if (grant && ['a3', 'a4', 'a5', 'a7'].includes(id)) state.grants.push({ ...grant, agentId: id });
  }
  state.toolAccess = state.agents.filter(agent => agent.id === 'agent-1' || ['a3', 'a4', 'a5', 'a7'].includes(agent.id)).map(agent => ({ scope: 'connection:connection-1', agentId: agent.id, enabled: true }));
  const learning = controlledLearning(state.agents.map(agent => agent.id));
  const journal: Journal = {
    async head() { return structuredClone(rows.at(-1)!); },
    async append(commit) { if (commit.version !== rows.at(-1)!.version + 1) throw Error('CAS collision'); rows.push(structuredClone(commit)); },
    async completions(id) { return structuredClone(rows.flatMap(row => row.completion && (!id || row.completion.invocation.id === id) ? [row.completion] : [])); },
  };
  const store = createDurableStore(journal, learning);
  const toolCalls: { query: string }[] = [];
  const phases: Record<string, number> = {};
  let maxAnalyzeBytes = 0;
  const expected = featureIds.filter(id => id !== 'export' && item.features[id]);
  const clients: ConductorClients = {
    blockers: () => [],
    async artifacts(context) {
      const live = tailorAgent(context.agent.id, automationMissionBounds(context.input, context.mission));
      const now = new Date().toISOString();
      return { system: `System for ${context.agent.id}. ${live.axiom}`, doctrine: live.taskBoundary, spec: `${live.axiom} ${live.taskBoundary}`, model: 'controlled', generatedAt: now, appliedAt: now };
    },
    async generate(phase: Phase, payload: any) {
      phases[phase] = (phases[phase] ?? 0) + 1;
      if (phase === 'plan') return { tasks: item.collectors.map(collector => ({ agentId: collector.agentId, toolId: state.tools[0].id, task: `Search ${collector.source} for Harbor Ledger.`, sources: [collector.source] })), gaps: [], blockers: [] };
      if (phase === 'arguments') {
        const task = payload.task;
        return { arguments: { query: task?.duty === 'extract' && task.sourceRef ? task.sourceRef : `search:${task?.agentId ?? 'a3'}` } };
      }
      if (phase === 'validate') return { passed: true, findings: payload.evidence.map((row: { id: string; text: string; sourceUrl: string }) => ({ evidenceId: row.id, relevant: true, quote: row.text, sourceUrl: row.sourceUrl, sourceCategory: row.sourceUrl.includes('/a4/') ? 'x' : 'web', publishedAt, publishedAtQuote: publishedAt, governance: { claim: row.text.slice(0, 2000), sourceWeight: 'Moderate', weightingRationale: 'The collected page is one of the sources named by the search.', evidenceStatus: 'Validated', independenceStatus: 'Unknown', validationStatus: 'Validated', confidenceContribution: 'Slightly Increases' } })), issues: [] };
      if (phase === 'analyze') {
        const rows = payload.evidence ?? (payload.originalSource ? [payload.originalSource] : []);
        const bytes = JSON.stringify(rows).length;
        if (bytes > maxAnalyzeBytes) maxAnalyzeBytes = bytes;
        return { report: 'Reviewed Harbor Ledger from the collected sources.', extractionEvidenceIds: rows.map((row: { id: string }) => row.id), artifacts: [] };
      }
      if (phase === 'consolidate') {
        const ids = payload.evidence.map((row: { id: string }) => row.id);
        const body = `Research Summary for Harbor Ledger. ${payload.evidence.length} sources were collected.`;
        return { summary: body, sections: expected.map(feature => ({ feature, title: feature, content: body, evidenceIds: ids })), gaps: [], formattedReport: { format, sections: deliverableProfiles[format].headings.map(title => ({ title, content: body, evidenceIds: ids })) } };
      }
      if (phase === 'qa') return { passed: true, issues: [], evidenceIds: [payload.source.id] };
      const ids = (payload.sources ?? payload.result?.evidence ?? []).map((row: { id: string }) => row.id).slice(0, 200);
      return { passed: true, issues: [], evidenceIds: ids };
    },
  };
  const adapter: ToolAdapter = {
    async check() { throw new RuntimeFailure('tool_unavailable', 'Discovery must not be called', 409); },
    async execute(_connection, _tool, args, permit) {
      await permit.beforeDispatch();
      const query = String((args as { query?: string }).query ?? '');
      toolCalls.push({ query });
      if (item.name === 'web-48' && query === 'https://evidence.example.org/a3/item-0') {
        return { data: { ...page(query), links: ['https://evidence.example.org/a3/item-0/cited-a', 'https://evidence.example.org/a3/item-0/cited-b', 'http://evidence.example.org/a3/cleartext', 'https://evidence.example/reserved', 'https://user:pass@evidence.example.org/secret', 'https://127.0.0.1/local'] } };
      }
      if (query.startsWith('https://evidence.example.org/a3/item-0/cited-')) return { data: { ...page(query), links: ['https://evidence.example.org/a3/second-hop'] } };
      if (query.startsWith('https://')) return { data: page(query) };
      const agentId = query.endsWith('a4') ? 'a4' : query.endsWith('a5') ? 'a5' : query.endsWith('a7') ? 'a7' : 'a3';
      const collector = item.collectors.find(entry => entry.agentId === agentId) ?? item.collectors[0];
      const signals = Array.from({ length: collector.count }, (_, index) => sourceUrl(collector.agentId, index));
      const url = `https://evidence.example.org/${collector.agentId}/search`;
      return { data: { ...page(url), signals, continueSearch: false } };
    },
  };
  const service = createInteractiveConductor({ store, clients, adapters: { mcp: adapter, api: adapter, managed: adapter } });
  const mission: Mission = { name: 'Harbor Ledger', description: item.text, priority: 'Medium', focus: item.focus, startDate: '', endDate: '', confidence: 75, features: item.features, timeZone: 'UTC', expectedDeliverable: { format, specifics: 'Keep the summary about Harbor Ledger.' }, outputLanguage: { mode: 'original', language: 'en' } };
  const draft = { missionRequest: { text: item.text, objective: 'Review Harbor Ledger from every collected source', axiomEnabled: true, expectedDeliverable: mission.expectedDeliverable, searchScope: { mode: 'selected' as const, sources: item.sources, start: '', end: '', timeZone: 'UTC', output: { mode: 'original' as const, language: 'en' as const } } }, contentSource: { name: 'Supplied page', text: 'Harbor Ledger public reporting.', kind: 'text' as const, inputPurpose: 'source-material' as const }, features: item.features };
  return { service, store, toolCalls, phases, get maxAnalyzeBytes() { return maxAnalyzeBytes; }, mission, draft };
}

test('live missions keep every collected source through validation, analysis, and QA', { timeout: 300000 }, async () => {
  const results: { name: string; status: string; toolCalls: number; expectedCalls: number; validate: number; analyze: number; qa: number; evidence: number; maxAnalyzeBytes: number; blocker?: string }[] = [];
  for (const item of loads) {
    const env = liveEnvironment(item);
    const parsed = inputSchema.safeParse(env.draft);
    assert.equal(parsed.success, true, parsed.success ? '' : parsed.error.issues[0]?.message);
    const expectedCalls = item.collectors.reduce((sum, collector) => sum + collector.count + 1, 0) + (item.name === 'web-48' ? 2 : 0);
    try {
      const { record } = await env.store.conductorBegin(caller, randomUUID(), `load-${item.name}-${randomUUID()}`, parsed.data as ConductorInput, env.mission);
      let view = await env.service.view(caller, record.run.id);
      for (let step = 0; step < 4000 && ['ready', 'plan-review'].includes(view.execution); step++) {
        if (view.execution === 'plan-review') {
          const review = view.planReview!;
          await env.store.conductorAcceptPlan(caller, view.run.id, randomUUID(), review.revision, review.digest, administrator);
          view = await env.service.view(caller, view.run.id);
        } else view = await env.service.advance(caller, view.run.id, randomUUID());
      }
      const queries = env.toolCalls.map(call => call.query);
      if (item.name === 'web-48') {
        assert.equal(queries.filter(query => query.includes('/cited-')).length, 2);
        assert.equal(queries.some(query => query.includes('second-hop') || query.includes('127.0.0.1') || query.startsWith('http://') || query.includes('reserved') || query.includes('secret')), false);
      }
      results.push({ name: item.name, status: view.run.status, toolCalls: env.toolCalls.length, expectedCalls, validate: env.phases.validate ?? 0, analyze: env.phases.analyze ?? 0, qa: env.phases.qa ?? 0, evidence: view.run.result?.evidence?.length ?? 0, maxAnalyzeBytes: env.maxAnalyzeBytes, blocker: view.run.blockers?.[0] });
    } catch (error) {
      results.push({ name: item.name, status: 'threw', toolCalls: env.toolCalls.length, expectedCalls, validate: env.phases.validate ?? 0, analyze: env.phases.analyze ?? 0, qa: env.phases.qa ?? 0, evidence: 0, maxAnalyzeBytes: env.maxAnalyzeBytes, blocker: error instanceof Error ? error.message : 'failed' });
    }
  }
  console.log(JSON.stringify(results, null, 2));
  for (const result of results) {
    assert.equal(result.status, 'completed', `${result.name} ${result.blocker ?? result.status}`);
    assert.equal(result.toolCalls, result.expectedCalls, result.name);
    assert.equal(result.evidence, result.expectedCalls, result.name);
    assert.equal(result.validate, result.expectedCalls, result.name);
    assert.equal(result.qa, result.expectedCalls, result.name);
  }
  const analyzed = results.find(result => result.name === 'web-64-analysis');
  assert.equal(analyzed?.analyze, (analyzed?.evidence ?? 0) + 1);
  assert.ok((analyzed?.maxAnalyzeBytes ?? 0) > 1000);
});
