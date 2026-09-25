import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentContracts } from '../lib/tracegrid/agent-contracts';
import { COMBATANT_MEDIA } from '../lib/tracegrid/combatant-media';
import { conductorAssignments } from '../lib/tracegrid/conductor-surface';
import type { ConductorRun } from '../lib/tracegrid/conductor/contracts';
import { agentPosture, alertRows, coverageRows, entityGraph, formatConfidence, freshnessRows, recordsFor, reliabilityRows, requirementRows, routeConductor } from '../lib/tracegrid/conductor-routing';
import { deliverableFormats, deliverableLabel, deliverableProfiles, formattedReportSchema, type DeliverableFormat } from '../lib/tracegrid/deliverables';
import type { Evidence, Invocation } from '../lib/tracegrid/runtime/contracts';

const collectors = agentContracts.filter(contract => contract.sources.length);
const fixed = ['a1', 'a6', 'a11'];

function governance(publisher: string, contradicted: boolean) {
  return {
    sourceWeight: contradicted ? 'Low' as const : 'High' as const,
    weightingRationale: contradicted ? 'A later source contradicts the first claim.' : 'The quotation appears in the collected record.',
    evidenceStatus: contradicted ? 'Contradicted' as const : 'Validated' as const,
    independenceStatus: 'Independent' as const,
    validationStatus: contradicted ? 'Contradicted' as const : 'Validated' as const,
    confidenceContribution: contradicted ? 'Moderately Decreases' as const : 'Moderately Increases' as const,
    sourceCategory: 'foreign-media' as const,
    publisher,
  };
}

function scenario(index: number) {
  const collector = collectors[index % collectors.length];
  const outlet = COMBATANT_MEDIA[index % COMBATANT_MEDIA.length];
  const format = deliverableFormats[index % deliverableFormats.length];
  const contradicted = index % 7 === 0;
  const sameSource = index % 5 === 0;
  const variedSource = index % 5 === 1;
  const failed = index % 4 === 0;
  const missionId = `mission-${index % 20}`;
  const assessed = governance(outlet.outlet, contradicted);
  const prior = governance(outlet.outlet, false);
  const evidence: Evidence[] = [{
    id: `e-${index}`, invocationId: `i-${index}`, missionId, taskId: `t-${index}`, agentId: collector.id, connectionId: 'c1', toolId: 'tool-1',
    collectedAt: '2026-09-24T00:04:00.000Z', digest: `digest-${index}`, data: { summary: `${outlet.outlet} published a public item.` }, validation: 'pending',
    governance: assessed,
    ...(contradicted ? { governanceHistory: [{ at: '2026-09-24T00:06:00.000Z', reviewedBy: 'a1', cognitiveRunId: 'cog', previous: prior, value: assessed }] } : {}),
  }];
  if (sameSource) evidence.push({ ...evidence[0], id: `e-${index}-copy`, invocationId: `i-${index}-copy`, collectedAt: '2026-09-24T00:08:00.000Z' });
  if (variedSource) evidence.push({ ...evidence[0], id: `e-${index}-other`, invocationId: `i-${index}-other`, collectedAt: '2026-09-24T00:08:00.000Z', governance: governance(`${outlet.outlet} desk`, contradicted) });
  const invocation: Invocation = {
    id: `inv-${index}`, taskId: `t-${index}`, missionId, agentId: collector.id, connectionId: 'c1', toolId: 'tool-1',
    startedAt: '2026-09-24T00:03:00.000Z', finishedAt: '2026-09-24T00:03:02.000Z', durationMs: 2000,
    status: failed ? 'failed' : 'succeeded', externalRequestReference: null, error: failed ? { code: 'timeout', message: 'The reader timed out.' } : null,
  };
  const headings = deliverableProfiles[format].headings;
  const report = formattedReportSchema.parse({
    format,
    sections: headings.map(title => ({ title, content: `${title} cites e-${index}.`, evidenceIds: [`e-${index}`] })),
  });
  const run = {
    id: missionId, requestId: '00000000-0000-4000-8000-000000000001', status: failed ? 'blocked' : 'collecting',
    createdAt: '2026-09-24T00:00:00.000Z', updatedAt: '2026-09-24T00:05:00.000Z',
    stages: [{ id: 'planning', label: 'Planning', status: 'completed', detail: 'One collector assigned.' }, { id: 'collecting', label: 'Collection', status: failed ? 'blocked' : 'running' }],
    agents: [
      { id: 'a1', name: 'Mission Conductor', task: 'Plan authorized collection.', expertise: ['Mission Conductor'], status: 'Locked foundation applied', toolIds: [] },
      { id: collector.id, name: collector.lane, task: `Search only these mediums for ${outlet.country}.`, expertise: [collector.lane], status: 'Assigned for this mission', toolIds: ['tool-1'] },
      { id: 'a6', name: 'Validation', task: 'Validate the collected record.', expertise: ['Validation'], status: 'Evidence validated', toolIds: [] },
      { id: 'a11', name: 'QA/QC', task: 'Review the rendered output.', expertise: ['QA/QC'], status: 'QA review', toolIds: [] },
    ],
    blockers: failed ? ['The reader timed out.'] : [],
    result: {
      summary: 'Only the quoted claim is rendered.',
      sections: [{ feature: 'evidence', title: 'Evidence', content: `Cites e-${index}.`, evidenceIds: [`e-${index}`] }],
      evidence: [],
      gaps: contradicted ? ['The first claim is contradicted.'] : [],
      formattedReport: report,
      qa: { status: 'needs-review' as const, reviewedAt: '2026-09-24T00:07:00.000Z' },
      generatedAt: '2026-09-24T00:07:00.000Z',
    },
  } as ConductorRun;
  return { collector, outlet, format, contradicted, sameSource, variedSource, failed, evidence, invocation, report, run };
}

function renderedOutput(format: DeliverableFormat, report: ReturnType<typeof scenario>['report'], evidenceIds: Set<string>) {
  const profile = deliverableProfiles[format];
  const headings = report.sections.map(section => section.title);
  const citations = report.sections.flatMap(section => section.evidenceIds);
  return {
    label: deliverableLabel(format),
    headings,
    citations,
    matchesProfile: headings.join('|') === profile.headings.join('|'),
    citesOnlyCollected: citations.every(id => evidenceIds.has(id)),
  };
}

test('agent posture and rendered outputs stay identical across ten thousand snapshots', { timeout: 120000 }, () => {
  let failures = 0;
  let agentsRendered = 0;
  let outputsRendered = 0;
  let collapsed = 0;
  let varied = 0;
  let contradicted = 0;
  const samples: string[] = [];
  const seenAgents = new Set<string>();
  const seenFormats = new Set<string>();
  const note = (message: string) => { failures += 1; if (samples.length < 8) samples.push(message); };

  for (let i = 0; i < 10000; i++) {
    const case_ = scenario(i);
    const input = { run: case_.run, evidence: case_.evidence, invocations: [case_.invocation], missions: [{ id: case_.run.id, name: case_.outlet.outlet }] };
    const shuffled = { ...input, evidence: [...case_.evidence].reverse(), invocations: [case_.invocation] };
    const first = routeConductor(input);
    const second = routeConductor(input);
    const third = routeConductor(shuffled);
    if (JSON.stringify(first) !== JSON.stringify(second) || JSON.stringify(first) !== JSON.stringify(third)) note(`${i}: routed records changed`);

    const assignments = conductorAssignments(case_.run);
    const assignmentsAgain = conductorAssignments(case_.run);
    if (JSON.stringify(assignments) !== JSON.stringify(assignmentsAgain)) note(`${i}: assignments changed`);
    if (assignments.some(item => fixed.includes(item.agentId))) note(`${i}: a fixed role was rendered as a collector`);
    if (assignments.length !== 1 || assignments[0].agentId !== case_.collector.id || assignments[0].requirement !== case_.run.agents[1].task) note(`${i}: collector assignment was not rendered`);
    else agentsRendered += 1;
    seenAgents.add(case_.collector.id);

    const posture = agentPosture(first, case_.collector.id);
    const postureAgain = agentPosture(second, case_.collector.id);
    if (JSON.stringify(posture) !== JSON.stringify(postureAgain)) note(`${i}: agent posture changed`);
    if (posture.task !== case_.run.agents[1].task) note(`${i}: current task was rewritten`);
    if (agentPosture(first, 'a1').task) note(`${i}: the conductor was rendered with a collection task`);
    if (case_.failed) {
      if (posture.failures.length !== 1 || posture.failures[0].summary !== 'The reader timed out.') note(`${i}: failure was not rendered on the collecting agent`);
      if (agentPosture(first, 'a6').failures.length) note(`${i}: validation was shown as the failed collector`);
    } else if (posture.failures.length) note(`${i}: a successful task rendered a failure`);
    const confidence = formatConfidence(posture.confidence);
    if (case_.contradicted && confidence !== '25') note(`${i}: contradicted confidence rendered as ${confidence}`);
    if (!case_.contradicted && confidence !== '75') note(`${i}: validated confidence rendered as ${confidence}`);

    const coverage = coverageRows(first);
    const freshness = freshnessRows(first);
    const reliability = reliabilityRows(first);
    const alerts = alertRows(first);
    const graph = entityGraph(first);
    const requirements = requirementRows(first);
    const again = { coverage: coverageRows(second), freshness: freshnessRows(second), reliability: reliabilityRows(second), alerts: alertRows(second), graph: entityGraph(second), requirements: requirementRows(second) };
    if (JSON.stringify({ coverage, freshness, reliability, alerts, graph, requirements }) !== JSON.stringify(again)) note(`${i}: rendered rows changed`);
    if (graph.nodes.some(node => node.name === case_.outlet.outlet) !== true) note(`${i}: publisher ${case_.outlet.outlet} was not rendered`);
    if (case_.contradicted && coverage[0]?.status !== 'Gap') note(`${i}: a contradicted source was not rendered as a gap`);
    if (!case_.contradicted && coverage[0]?.status !== 'Strong') note(`${i}: a validated source was not rendered as strong`);
    const returns = recordsFor(first, 'dashboard.evidence-count');
    if (recordsFor(first, 'validation.dedup').length) note(`${i}: a same-source repeat was published as its own record`);
    if (case_.sameSource && returns.length !== 1) note(`${i}: a repeated source was rendered again`);
    if (case_.variedSource && returns.map(item => item.sourceId).join() !== `e-${i},e-${i}-other`) note(`${i}: a different source was collapsed`);
    if (case_.contradicted) contradicted += 1;
    if (case_.sameSource) collapsed += 1;
    if (case_.variedSource) varied += 1;

    const output = renderedOutput(case_.format, case_.report, new Set([`e-${i}`]));
    const outputAgain = renderedOutput(case_.format, case_.report, new Set([`e-${i}`]));
    if (JSON.stringify(output) !== JSON.stringify(outputAgain) || !output.matchesProfile || !output.citesOnlyCollected) note(`${i}: report render drifted`);
    else outputsRendered += 1;
    seenFormats.add(case_.format);
    const forged = formattedReportSchema.parse({ format: case_.format, sections: [{ title: 'Invented heading', content: 'Cites a record that was not collected.', evidenceIds: ['not-collected'] }] });
    const rejected = renderedOutput(case_.format, forged, new Set([`e-${i}`]));
    if (rejected.matchesProfile || rejected.citesOnlyCollected) note(`${i}: an invented report section was rendered`);
  }

  assert.equal(failures, 0, samples.join('\n'));
  assert.equal(agentsRendered, 10000);
  assert.equal(outputsRendered, 10000);
  assert.equal(seenAgents.size, collectors.length);
  assert.equal(seenFormats.size, deliverableFormats.length);
  console.log(JSON.stringify({ runs: 10000, agentsRendered, outputsRendered, agents: seenAgents.size, formats: seenFormats.size, contradicted, collapsed, varied, failures }));
});
