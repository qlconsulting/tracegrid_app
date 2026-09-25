import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentContracts, assertAgentAssignments, designedAgents, tailorAgent, uncoveredGap, type MissionBounds } from '../lib/tracegrid/agent-contracts';
import { featureIds, type ConductorInput } from '../lib/tracegrid/conductor/contracts';
import { qaSchema, validationSchema, verifyCollectedEvidence, verifyConsolidation } from '../lib/tracegrid/conductor/service';
import type { Evidence } from '../lib/tracegrid/runtime/contracts';
import { sourceIds, type SourceId } from '../lib/tracegrid/source-governance';

const collectors = agentContracts.filter(contract => contract.sources.length).map(contract => contract.id);
const fixedRoles = { plan: 'a1', validate: 'a6', qa: 'a11' } as const;

function scopeAt(index: number): SourceId[] {
  const width = 1 + (index % 6);
  const start = index % sourceIds.length;
  return [...new Set(Array.from({ length: width }, (_, offset) => sourceIds[(start + offset * 3) % sourceIds.length]))];
}

function featuresAt(index: number) {
  const picked = featureIds.filter(id => id !== 'export').filter((_, offset) => (index + offset) % 4 !== 0).slice(0, 3);
  return picked.length ? picked : (['evidence'] as const);
}

function planFor(sources: SourceId[], turn: number) {
  const buckets = new Map<string, SourceId[]>();
  const gaps: string[] = [];
  for (const source of sources) {
    const agents = designedAgents(source);
    if (!agents.length) { gaps.push(uncoveredGap(source)); continue; }
    const agentId = agents[turn % agents.length];
    buckets.set(agentId, [...(buckets.get(agentId) ?? []), source]);
  }
  const tasks = [...buckets].map(([agentId, assigned]) => ({ agentId, sources: assigned, task: `Search only these mediums: ${assigned.join(', ')}.` }));
  return { tasks, gaps };
}

function boundsFor(sources: SourceId[], features: readonly string[]): MissionBounds {
  return { sources, focus: [], features: [...features] as MissionBounds['features'], confidence: null, deliverable: null };
}

function inputFor(sources: SourceId[], features: readonly string[], window?: { start: string; end: string }): ConductorInput {
  return {
    missionRequest: { searchScope: { mode: 'selected', sources, start: window?.start ?? '', end: window?.end ?? '', timeZone: 'UTC', output: { mode: 'original', language: 'en' } } },
    features: Object.fromEntries(featureIds.map(id => [id, features.includes(id)])),
  } as ConductorInput;
}

function evidenceFor(id: string, source: SourceId, quote: string, url: string, agentId: string, publishedAt?: string): Evidence {
  const text = publishedAt ? `${quote} Published ${publishedAt.slice(0, 10)} at ${url}` : `${quote} Source ${url}`;
  return { id, invocationId: `inv-${id}`, missionId: 'sim', taskId: `task-${id}`, agentId, connectionId: 'c1', toolId: 'tool-1', collectedAt: '2026-09-25T00:00:00.000Z', digest: id, validation: 'pending', data: { text, url } };
}

function reviewFor(records: Evidence[], sources: SourceId[], quotes: string[], urls: string[], publishedAt?: string) {
  return validationSchema.parse({
    passed: true,
    issues: [],
    findings: records.map((record, index) => ({
      evidenceId: record.id,
      relevant: true,
      quote: quotes[index],
      sourceUrl: urls[index],
      sourceCategory: sources[index],
      publishedAt: publishedAt ?? null,
      publishedAtQuote: publishedAt ? `Published ${publishedAt.slice(0, 10)}` : null,
      governance: { claim: quotes[index], sourceWeight: 'Moderate', weightingRationale: 'The quotation appears in the collected record.', evidenceStatus: 'Validated', independenceStatus: 'Independent', validationStatus: 'Validated', confidenceContribution: 'Neutral' },
    })),
  });
}

function outcome(run: () => unknown) {
  try { run(); return 'accepted'; } catch (error) { return error instanceof Error ? error.message : 'rejected'; }
}

test('agent tasking and validation stay identical across ten thousand scopes', { timeout: 120000 }, () => {
  let failures = 0;
  let withEvidence = 0;
  let tasked = 0;
  let gaps = 0;
  let validated = 0;
  let validationRejected = 0;
  let consolidated = 0;
  let qaPassed = 0;
  let illegalRejected = 0;
  const samples: string[] = [];
  const seenAgents = new Set<string>();
  const seenSources = new Set<string>();
  const note = (message: string) => { failures += 1; if (samples.length < 8) samples.push(message); };

  for (let i = 0; i < 10000; i++) {
    const sources = scopeAt(i);
    const features = featuresAt(i);
    const bounds = boundsFor(sources, features);
    const plan = planFor(sources, i);
    const again = planFor(sources, i);
    if (JSON.stringify(plan) !== JSON.stringify(again)) note(`${i}: task plan changed on replay`);
    const scope = { mode: 'selected' as const, sources };
    const legal = outcome(() => assertAgentAssignments(plan.tasks, plan.gaps, scope));
    const legalAgain = outcome(() => assertAgentAssignments(plan.tasks, plan.gaps, scope));
    if (legal !== 'accepted' || legalAgain !== legal) note(`${i}: legal plan ${legal}`);
    else tasked += plan.tasks.length;
    gaps += plan.gaps.length;

    for (const task of plan.tasks) {
      seenAgents.add(task.agentId);
      const tailored = tailorAgent(task.agentId, bounds);
      const replay = tailorAgent(task.agentId, bounds);
      if (JSON.stringify(tailored) !== JSON.stringify(replay)) note(`${i} ${task.agentId}: tailoring changed`);
      if (task.sources.some(id => !tailored.sources.includes(id))) note(`${i} ${task.agentId}: tasked outside the tailored mediums`);
      if (['a1', 'a2', 'a6', 'a11'].includes(task.agentId)) note(`${i}: ${task.agentId} was given a search task`);
      for (const source of task.sources) seenSources.add(source);
    }
    for (const source of sources) {
      if (!designedAgents(source).length && !plan.gaps.some(gap => gap.includes(source))) note(`${i}: ${source} was neither assigned nor recorded as a gap`);
    }
    if (tailorAgent(fixedRoles.validate, bounds).sources.length || tailorAgent(fixedRoles.qa, bounds).sources.length || tailorAgent(fixedRoles.plan, bounds).sources.length) note(`${i}: a fixed role was given a search medium`);

    const stray = sources.find(source => designedAgents(source).length) ?? 'web';
    const wrongAgent = collectors.find(id => !agentContracts.find(contract => contract.id === id)!.sources.includes(stray)) ?? 'a6';
    const illegalTask = outcome(() => assertAgentAssignments([{ agentId: wrongAgent, sources: [stray] }], [], scope));
    const illegalReplay = outcome(() => assertAgentAssignments([{ agentId: wrongAgent, sources: [stray] }], [], scope));
    if (illegalTask === 'accepted' || illegalTask !== illegalReplay) note(`${i}: illegal tasking ${illegalTask}`);
    else illegalRejected += 1;
    const dropped = sources.find(source => designedAgents(source).length);
    if (dropped) {
      const partial = outcome(() => assertAgentAssignments([], plan.gaps, scope));
      const partialAgain = outcome(() => assertAgentAssignments([], plan.gaps, scope));
      if (partial === 'accepted' || partial !== partialAgain) note(`${i}: a designed source was treated as complete`);
      else illegalRejected += 1;
    }

    const assigned = plan.tasks.flatMap(task => task.sources.map(source => ({ source, agentId: task.agentId })));
    const covered = assigned.length ? assigned.slice(0, 2) : [];
    if (!covered.length) continue;
    withEvidence += 1;
    const quotes = covered.map((item, index) => `Quoted claim ${i}-${index} about ${item.source}.`);
    const urls = covered.map((item, index) => `https://example.org/${item.source}/${i}-${index}`);
    const dated = i % 5 === 0;
    const publishedAt = dated ? '2026-03-02T00:00:00.000Z' : undefined;
    const records = covered.map((item, index) => evidenceFor(`e${index}`, item.source, quotes[index], urls[index], item.agentId, publishedAt));
    const input = inputFor(covered.map(item => item.source), features, dated ? { start: '2026-03-01T00:00:00.000Z', end: '2026-03-18T00:00:00.000Z' } : undefined);
    const review = reviewFor(records, covered.map(item => item.source), quotes, urls, publishedAt);
    const checked = outcome(() => verifyCollectedEvidence(input, records, review, true));
    const checkedAgain = outcome(() => verifyCollectedEvidence(input, records, review, true));
    if (checked !== 'accepted' || checkedAgain !== checked) note(`${i}: validation ${checked}`);
    else validated += 1;

    const invented = validationSchema.parse({ ...review, findings: review.findings.map((finding, index) => index === 0 ? { ...finding, quote: 'A sentence that was never collected.' } : finding) });
    const rejected = outcome(() => verifyCollectedEvidence(input, records, invented, true));
    const rejectedAgain = outcome(() => verifyCollectedEvidence(input, records, invented, true));
    if (rejected === 'accepted' || rejected !== rejectedAgain) note(`${i}: invented quote was accepted`);
    else validationRejected += 1;

    const raw = { summary: 'Only the quoted claims are consolidated.', sections: features.map(feature => ({ feature, title: feature, content: `The ${feature} section cites ${records[0].id}.`, evidenceIds: [records[0].id] })), gaps: plan.gaps.slice(0, 20) };
    const consolidatedResult = outcome(() => verifyConsolidation(input, records, raw));
    const consolidatedAgain = outcome(() => verifyConsolidation(input, records, raw));
    if (consolidatedResult !== 'accepted' || consolidatedAgain !== consolidatedResult) note(`${i}: consolidation ${consolidatedResult}`);
    else consolidated += 1;
    const extra = outcome(() => verifyConsolidation(input, records, { ...raw, sections: [...raw.sections, { feature: 'export', title: 'Export', content: 'Unrequested export.', evidenceIds: ['missing-evidence'] }] }));
    if (extra === 'accepted') note(`${i}: consolidation accepted an unrequested feature`);

    const qa = qaSchema.parse({ passed: true, issues: [], evidenceIds: records.map(record => record.id) });
    const qaBad = qaSchema.parse({ passed: false, issues: ['A cited claim is not in the collected record.'], evidenceIds: records.map(record => record.id) });
    if (!qa.passed || qa.issues.length || qa.evidenceIds.some(id => !records.some(record => record.id === id))) note(`${i}: QA accepted an incomplete review`);
    else qaPassed += 1;
    if (qaBad.passed && !qaBad.issues.length) note(`${i}: a failed QA review was treated as passed`);
    if (JSON.stringify(qa) !== JSON.stringify(qaSchema.parse(qa))) note(`${i}: QA review changed on replay`);
  }

  assert.equal(failures, 0, samples.join('\n'));
  assert.equal(seenAgents.size, collectors.length);
  assert.equal(seenSources.size, sourceIds.filter(id => designedAgents(id).length).length);
  assert.equal(withEvidence > 0, true);
  assert.equal(validated, withEvidence);
  assert.equal(validationRejected, withEvidence);
  assert.equal(consolidated, withEvidence);
  assert.equal(qaPassed, withEvidence);
  console.log(JSON.stringify({ runs: 10000, withEvidence, tasked, gaps, illegalRejected, validated, validationRejected, consolidated, qaPassed, agents: seenAgents.size, sources: seenSources.size, failures }));
});
