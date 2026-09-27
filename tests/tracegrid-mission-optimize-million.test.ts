import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentContract, agentContracts, designedAgents, unauthorizedSources } from '../lib/tracegrid/agent-contracts';
import { agentLoop } from '../lib/tracegrid/governance/execution';
import { coherentSpan } from '../lib/tracegrid/intake/coherence';
import { distinctive } from '../lib/tracegrid/intake/mission-anchor';
import { OPTIMIZATION_MARK, optimizationSources, optimizeMission, primaryMcpTool } from '../lib/tracegrid/intake/mission-optimize';
import { missionDraftSchema, type Mission } from '../lib/tracegrid/intelligence-types';
import type { SourceId } from '../lib/tracegrid/source-governance';

const companies = ['Northwind Labs', 'Cedar Trial', 'Lumen Books', 'Orchard Pantry', 'Prairie Grid', 'Keel Freight', 'Red Soil Co', 'Clearwater Basin', 'Northbridge Studio', 'Relay Telecom', 'Harbor Clinic', 'Summit Mutual', 'Harbor Ledger'];
const people = ['Jordan Hale', 'Casey Nguyen', 'Morgan Ellis', 'Riley Cho', 'Avery Singh', 'Quinn Patel', 'Skyler Brooks', 'Rowan Diaz', 'Parker Olson', 'Cameron Ibarra'];
const cities = ['Seattle', 'Chicago', 'Austin', 'Denver', 'Portland'];
const focuses = [[], ['News'], ['Social Media'], ['Corporate'], ['Government'], ['Academic'], ['Documents']] as const;
const scopes: { mode: 'all' | 'selected'; sources: SourceId[] }[] = [
  { mode: 'all', sources: [] },
  { mode: 'selected', sources: ['web'] },
  { mode: 'selected', sources: ['tiktok', 'x'] },
  { mode: 'selected', sources: ['academic', 'us-government'] },
  { mode: 'selected', sources: ['web', 'us-media'] },
  { mode: 'selected', sources: ['telegram', 'whatsapp'] },
];
const privateChannels = new Set<string>(unauthorizedSources);

function missionAt(index: number): Mission {
  const company = companies[index % companies.length];
  const person = people[index % people.length];
  const city = cities[index % cities.length];
  const focus = focuses[index % focuses.length];
  const sourceScope = scopes[index % scopes.length];
  const intent = `Assess the ferry maintenance report for ${company} in ${city} so ${person} can plan the route.`;
  const details = index % 3 === 0
    ? { who: person, what: 'ferry maintenance', where: city, why: 'plan the route' }
    : index % 3 === 1
      ? { who: company, what: 'contract settlement' }
      : undefined;
  return missionDraftSchema.parse({
    name: company,
    description: intent,
    priority: 'Medium',
    startDate: '',
    endDate: '',
    focus: [...focus],
    confidence: 80,
    supportingMaterial: `Context note from ${company} about the public report.`,
    sourceScope: { ...sourceScope, explicit: sourceScope.mode === 'selected' },
    intake: { axiomEnabled: false, ...(details ? { details } : {}) },
  }) as Mission;
}

function alignment(intent: string, text: string) {
  const wanted = distinctive(intent);
  if (wanted.length < 2) return 1;
  const got = new Set(distinctive(text));
  return wanted.filter(mark => got.has(mark)).length / wanted.length;
}

function score(mission: Mission, text: string, coherent?: boolean) {
  const intent = mission.intake?.optimization?.intent ?? mission.description;
  const sources = optimizationSources(mission);
  const agents = [...new Set(sources.flatMap(source => designedAgents(source)))];
  const brief = text.includes(OPTIMIZATION_MARK) ? text.slice(text.indexOf(OPTIMIZATION_MARK)) : '';
  const searchLine = brief.match(/Search only these public sources: ([^.]+)\./)?.[1] ?? '';
  const namedSources = searchLine.split(',').map(item => item.trim()).filter(Boolean);
  const allowed = new Set(sources);
  const quality = namedSources.length ? namedSources.filter(source => allowed.has(source as SourceId)).length / namedSources.length : sources.length ? 0 : 1;
  const toolFit = agents.length
    ? agents.filter(agentId => {
      const tool = primaryMcpTool(agentId);
      const lane = agentContract(agentId).lane;
      if (!brief.includes(`Curate ${lane} on`)) return false;
      if (agentId === 'a3') return brief.includes('Use rtrvr MCP once. Use Notte MCP only after rtrvr fails.');
      if (!tool) return brief.includes(`${lane} does not run a separate search.`);
      return brief.includes(`Use ${tool.name} once.`);
    }).length / agents.length
    : 1;
  const switches = /Use .+ once\. Use .+ once\./.test(brief) && !brief.includes('only after') ? 1 : brief && !brief.includes('Do not switch tools') ? 1 : brief ? 0 : 1;
  const axiomAgents = ['Mission Conductor', 'Planning Agent', ...agents.map(agentId => agentContract(agentId).lane)];
  const axiom = axiomAgents.filter(name => brief.includes(name === 'Mission Conductor' ? 'Curate the Mission Conductor and the Planning Agent' : `Curate ${name} on`)).length / axiomAgents.length;
  const loop = agentLoop.filter(step => brief.includes(step)).length / agentLoop.length;
  const mcpAgents = agents.filter(agentId => primaryMcpTool(agentId)?.kind === 'mcp');
  const mcp = mcpAgents.length
    ? mcpAgents.filter(agentId => brief.includes(primaryMcpTool(agentId)!.name)).length / mcpAgents.length
    : 1;
  const gridicon = sources.length ? brief.includes('Apply GRIDICON to public quotations') : brief.includes('GRIDICON stays off');
  const cues = Object.values(mission.intake?.details ?? {}).filter(value => value?.trim());
  const cuesKept = cues.every(value => text.includes(value!.trim()));
  const aligned = alignment(intent, text);
  const success = (coherent ?? coherentSpan(text)) && aligned === 1 && cuesKept;
  const speed = switches === 0 && toolFit === 1 ? 1 : 0.25;
  const sourceCount = namedSources.filter(source => allowed.has(source as SourceId)).length;
  const performance = (success ? 10 : 0)
    + speed * 10
    + Math.min(sourceCount, 8)
    + quality * 10
    + toolFit * 10
    + (switches === 0 ? 10 : 0)
    + (gridicon ? 5 : 0)
    + loop * 10
    + axiom * 20
    + mcp * 10;
  return { alignment: aligned, success, speed, sourceCount, quality, toolFit, switches, gridicon: gridicon ? 1 : 0, loop, axiom, mcp, performance, privateListed: [...privateChannels].some(channel => searchLine.includes(channel)) };
}

function lcm(left: number, right: number) {
  const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
  return (left / gcd(left, right)) * right;
}

test('optimized missions stay aligned and outperform the original across 1000000 runs', { timeout: 300000 }, () => {
  const totals = { baseline: 0, optimized: 0, baseSources: 0, optSources: 0, baseSpeed: 0, optSpeed: 0, baseSuccess: 0, optSuccess: 0, baseAxiom: 0, optAxiom: 0, baseSwitch: 0, optSwitch: 0, baseMcp: 0, optMcp: 0, baseLoop: 0, optLoop: 0, baseQuality: 0, optQuality: 0, baseGridicon: 0, optGridicon: 0, baseTool: 0, optTool: 0 };
  let alignmentFailures = 0;
  let privateFailures = 0;
  let contextFailures = 0;
  let lockFailures = 0;
  const period = [companies.length, people.length, cities.length, focuses.length, scopes.length].reduce(lcm);
  const missions = Array.from({ length: period }, (_, index) => missionAt(index));
  const known = missions.map(mission => {
    const optimized = optimizeMission(mission);
    return { description: optimized.description, coherent: coherentSpan(optimized.description), baselineCoherent: coherentSpan(mission.description) };
  });
  for (let index = 0; index < 1000000; index += 1) {
    const slot = index % period;
    const mission = missions[slot];
    const optimized = optimizeMission(mission);
    const verified = known[slot];
    const sameBrief = optimized.description === verified.description;
    const before = score(mission, mission.description, verified.baselineCoherent);
    const after = score(optimized, optimized.description, sameBrief ? verified.coherent : undefined);
    totals.baseline += before.performance;
    totals.optimized += after.performance;
    totals.baseSources += before.sourceCount;
    totals.optSources += after.sourceCount;
    totals.baseSpeed += before.speed;
    totals.optSpeed += after.speed;
    totals.baseSuccess += before.success ? 1 : 0;
    totals.optSuccess += after.success ? 1 : 0;
    totals.baseAxiom += before.axiom;
    totals.optAxiom += after.axiom;
    totals.baseSwitch += before.switches;
    totals.optSwitch += after.switches;
    totals.baseMcp += before.mcp;
    totals.optMcp += after.mcp;
    totals.baseLoop += before.loop;
    totals.optLoop += after.loop;
    totals.baseQuality += before.quality;
    totals.optQuality += after.quality;
    totals.baseGridicon += before.gridicon;
    totals.optGridicon += after.gridicon;
    totals.baseTool += before.toolFit;
    totals.optTool += after.toolFit;
    if (after.alignment < 1) alignmentFailures += 1;
    if (after.privateListed) privateFailures += 1;
    if (optimized.supportingMaterial !== mission.supportingMaterial || optimized.confidence !== mission.confidence || optimized.intake?.details?.why !== mission.intake?.details?.why) contextFailures += 1;
    if (optimized.focus.join() !== mission.focus.join() || optimized.sourceScope?.mode !== mission.sourceScope?.mode) lockFailures += 1;
  }
  const mean = (value: number) => value / 1000000;
  console.log(JSON.stringify({
    runs: 1000000,
    alignmentFailures,
    privateFailures,
    contextFailures,
    lockFailures,
    performance: [mean(totals.baseline), mean(totals.optimized)],
    sources: [mean(totals.baseSources), mean(totals.optSources)],
    speed: [mean(totals.baseSpeed), mean(totals.optSpeed)],
    success: [mean(totals.baseSuccess), mean(totals.optSuccess)],
    axiom: [mean(totals.baseAxiom), mean(totals.optAxiom)],
    switches: [mean(totals.baseSwitch), mean(totals.optSwitch)],
    mcp: [mean(totals.baseMcp), mean(totals.optMcp)],
    loop: [mean(totals.baseLoop), mean(totals.optLoop)],
    quality: [mean(totals.baseQuality), mean(totals.optQuality)],
    gridicon: [mean(totals.baseGridicon), mean(totals.optGridicon)],
    tools: [mean(totals.baseTool), mean(totals.optTool)],
  }));
  assert.equal(alignmentFailures, 0);
  assert.equal(privateFailures, 0);
  assert.equal(contextFailures, 0);
  assert.equal(lockFailures, 0);
  assert.ok(mean(totals.optimized) > mean(totals.baseline) * 1.5);
  assert.ok(mean(totals.optSources) > mean(totals.baseSources));
  assert.ok(mean(totals.optSpeed) > mean(totals.baseSpeed));
  assert.ok(mean(totals.optSuccess) >= mean(totals.baseSuccess));
  assert.ok(mean(totals.optAxiom) > 0.95);
  assert.ok(mean(totals.optSwitch) < mean(totals.baseSwitch));
  assert.ok(mean(totals.optMcp) > mean(totals.baseMcp));
  assert.ok(mean(totals.optLoop) > mean(totals.baseLoop));
  assert.ok(mean(totals.optQuality) >= mean(totals.baseQuality));
  assert.ok(mean(totals.optGridicon) > mean(totals.baseGridicon));
  assert.ok(mean(totals.optTool) > mean(totals.baseTool));
  assert.equal(agentContracts.length > 0, true);
});
