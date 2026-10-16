import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { planSchema, reviewedPlanSchema, type MissionPlan } from '../lib/tracegrid/conductor/contracts';
import { EXTERNAL_SEARCH_DIRECTIVE } from '../lib/tracegrid/conductor/source-handoff';
import { callableTools, coverageDrift, enforceToolCoverage, gridlockRoutedIds, proposalOnly, TOOL_COVERAGE_NAME, TOOL_COVERAGE_RULE, type CallableTool, type CoverageCatalog, type CoverageTool } from '../lib/tracegrid/conductor/tool-coverage';
import { agentToolNeeds } from '../lib/tracegrid/conductor/tool-needs';
import { AGENT_RUN_TOOL_LIMIT, allocateAgentTools, SPLIT_OPS_NAME, toolAssignmentViolation } from '../lib/tracegrid/governance/split-ops';
import type { SourceId } from '../lib/tracegrid/source-governance';
import { abstractCategoryFor } from '../lib/tracegrid/gridlock/taxonomy';
import { candidateAgentIds, MCP_REGISTRY } from '../lib/tracegrid/mcp-registry';
import { systemEmbeddedCategory } from '../lib/tracegrid/system-embedded-tools';
import { acceptReview, beginReview, ownerCaller, planEnvironment, reviewMission, toReview } from './plan-review-fixtures';

type Priority = 'primary' | 'secondary' | 'candidate' | 'coverage';
type Server = { server: string; tools: number; category: string; agentIds?: string[]; effect?: string; names?: string[]; routed?: false };

function world(servers: Server[], categories: [string, Priority][]) {
  const tools: CoverageTool[] = [];
  const callable = new Map<string, CallableTool>();
  for (const spec of servers) for (let index = 0; index < spec.tools; index++) {
    const name = spec.names?.[index] ?? `read_${spec.server}_${index}`;
    const id = `${spec.server}:${name}`;
    tools.push({ id, name, provider: `${spec.server} MCP`, purpose: `${spec.server} records`, ...(spec.routed === false ? {} : { category: spec.category }), effect: spec.effect ?? 'read', agentIds: spec.agentIds ?? ['a3'] });
    callable.set(id, { server: spec.server, remoteName: name });
  }
  const catalog: CoverageCatalog = { tools, gridlock: { categories: categories.map(([category, priority]) => ({ category: category as never, priority, reasons: [], active: 0, planned: [] })) } };
  return { catalog, callable };
}
const task = (agentId: string, toolId: string, sources: SourceId[] = ['us-media', 'web']) => ({ agentId, toolId, task: 'Search the named mediums for the mission subject and return every source found.', sources });
const plan = (...tasks: ReturnType<typeof task>[]): MissionPlan => ({ tasks, gaps: [], blockers: [] });
const servers = (count: number, category: string, prefix = 's', tools = 1, agentIds?: string[]) => Array.from({ length: count }, (_, index) => ({ server: `${prefix}${String(index).padStart(2, '0')}`, tools, category, agentIds }));
const governed = (value: MissionPlan, agentId: string) => {
  const allocation = allocateAgentTools(agentToolNeeds(agentId, value.tasks));
  return { ...allocation, violation: toolAssignmentViolation(allocation.toolIds, allocation.splitOps) };
};
const agentTools = (value: MissionPlan, agentId: string) => [...new Set(value.tasks.filter(item => item.agentId === agentId).map(item => item.toolId))];

test('every relevant MCP server listed for a tasked agent runs, then its next most necessary tools up to 15', () => {
  const { catalog, callable } = world(servers(5, 'OPEN_WEB_INTEL', 's', 4), [['OPEN_WEB_INTEL', 'primary']]);
  const { plan: covered, coverage } = enforceToolCoverage(plan(task('a3', 's02:read_s02_3')), catalog, callable, 'Collect reporting on the port strike');
  const tools = agentTools(covered, 'a3');
  assert.equal(tools.length, AGENT_RUN_TOOL_LIMIT);
  assert.deepEqual(new Set(tools.map(id => id.split(':')[0])), new Set(['s00', 's01', 's02', 's03', 's04']), 'every server runs');
  assert.deepEqual(tools.slice(0, 5), ['s02:read_s02_3', 's00:read_s00_0', 's01:read_s01_0', 's03:read_s03_0', 's04:read_s04_0'], 'the proposal first, then one lead per server, then more tools');
  assert.deepEqual([coverage[0].required, coverage[0].splitOps, coverage[0].relevantServers, coverage[0].exercisedServers], [5, false, 5, 5]);
  const allocation = governed(covered, 'a3');
  assert.deepEqual([allocation.splitOps, allocation.unassigned, allocation.violation, allocation.toolIds.length], [undefined, [], null, AGENT_RUN_TOOL_LIMIT]);
  assert.match(covered.gaps.at(-1)!, new RegExp(`^${TOOL_COVERAGE_NAME} · a3 runs 15 tools on 5 of 5 relevant servers\\.$`));

  const few = world(servers(3, 'OPEN_WEB_INTEL', 's', 2), [['OPEN_WEB_INTEL', 'primary']]);
  const small = enforceToolCoverage(plan(task('a3', 's00:read_s00_0')), few.catalog, few.callable, '').plan;
  assert.deepEqual(agentTools(small, 'a3').sort(), few.catalog.tools.map(tool => tool.id).sort(), 'with fewer than 15 relevant tools, every one runs');
});

test('coverage tasks follow their agent, keep its first sources, name the tool, and carry the external search directive', () => {
  const { catalog, callable } = world([...servers(3, 'OPEN_WEB_INTEL'), ...servers(2, 'CORPORATE_REGISTRY', 'r', 1, ['a7'])], [['OPEN_WEB_INTEL', 'primary'], ['CORPORATE_REGISTRY', 'secondary']]);
  const proposal = plan(task('a3', 's00:read_s00_0', ['us-media', 'web']), task('a7', 'r00:read_r00_0', ['us-government']), task('a3', 's00:read_s00_0', ['foreign-media']));
  const covered = enforceToolCoverage(proposal, catalog, callable, '').plan;
  assert.deepEqual(covered.tasks.map(item => [item.agentId, item.toolId, Boolean(item.coverage)]), [
    ['a3', 's00:read_s00_0', false], ['a7', 'r00:read_r00_0', false], ['a7', 'r01:read_r01_0', true], ['a3', 's00:read_s00_0', false], ['a3', 's01:read_s01_0', true], ['a3', 's02:read_s02_0', true],
  ]);
  const added = covered.tasks.filter(item => item.coverage && item.agentId === 'a3');
  for (const item of added) {
    assert.deepEqual(item.sources, ['us-media', 'web']);
    assert.equal(item.duty, 'search');
    assert.ok(item.task.startsWith(`${TOOL_COVERAGE_NAME}: use ${item.toolId.split(':')[1]} on ${item.toolId.split(':')[0]} MCP for the same assignment.`));
    assert.equal(item.task.split(EXTERNAL_SEARCH_DIRECTIVE).length, 2, 'the directive appears once');
    assert.ok(item.task.length <= 3000);
  }
  assert.equal(covered.tasks.find(item => item.agentId === 'a7' && item.coverage)?.duty, 'search');
  assert.equal(reviewedPlanSchema.safeParse(covered).success, true);
});

test('GRIDLOCK-routed tools run whatever their effect; containment still refuses, and unrouted write tools stay for approval', () => {
  const { catalog, callable } = world([
    { server: 'web', tools: 4, category: 'OPEN_WEB_INTEL', names: ['cloud_scrape', 'get_current_credits', 'account_status', 'health'] },
    { server: 'crm', tools: 2, category: 'OPEN_WEB_INTEL', effect: 'write', names: ['save_lead', 'create_record'] },
    { server: 'odd', tools: 2, category: 'OPEN_WEB_INTEL', effect: 'unknown', names: ['enrich_lead', 'run_social_research'] },
    { server: 'api', tools: 2, category: 'OPEN_WEB_INTEL', effect: 'write', names: ['generate_report', 'render_page'], routed: false },
    { server: 'feed', tools: 1, category: 'OPEN_WEB_INTEL', names: ['read_feed'], routed: false },
  ], [['OPEN_WEB_INTEL', 'primary']]);
  const { plan: covered, coverage: [entry] } = enforceToolCoverage(plan(task('a3', 'web:cloud_scrape')), catalog, callable, '');
  assert.deepEqual(agentTools(covered, 'a3'), ['web:cloud_scrape', 'odd:run_social_research', 'odd:enrich_lead'], 'routed tools run whatever their effect; housekeeping never does');
  assert.deepEqual([entry.refused, entry.approval, entry.unrouted], [['crm:save_lead', 'crm:create_record'], ['api:generate_report', 'api:render_page'], ['feed:read_feed']]);
  assert.match(covered.gaps.at(-1)!, /Not routed by GRIDLOCK and not read-only, so they run only if you ask for them and approve each task: generate_report \(api MCP\), render_page \(api MCP\)\. Not routed by GRIDLOCK for this run, so not added: read_feed \(feed MCP\)\. Refused by TraceGrid mission tool containment: save_lead \(crm MCP\), create_record \(crm MCP\)\.$/);
  const proposed = enforceToolCoverage(plan(task('a3', 'web:cloud_scrape'), task('a3', 'api:generate_report')), catalog, callable, '').plan;
  assert.deepEqual(agentTools(proposed, 'a3').slice(0, 2), ['web:cloud_scrape', 'api:generate_report'], 'a proposed unrouted write tool stays for its exact-task approval');
  assert.deepEqual(gridlockRoutedIds(catalog).filter(id => id.startsWith('api:') || id.startsWith('feed:')), [], 'only tools GRIDLOCK routed carry a category');
});

test('more than 15 required servers puts the agent into TraceGrid split ops, and required servers beyond 30 are reported', () => {
  const twenty = world(servers(20, 'OPEN_WEB_INTEL'), [['OPEN_WEB_INTEL', 'primary']]);
  const { plan: split, coverage } = enforceToolCoverage(plan(task('a3', 's07:read_s07_0')), twenty.catalog, twenty.callable, '');
  assert.equal(agentTools(split, 'a3').length, 20);
  assert.deepEqual([coverage[0].required, coverage[0].splitOps, coverage[0].unassigned], [20, true, []]);
  const allocation = governed(split, 'a3');
  assert.deepEqual([allocation.splitOps?.first.length, allocation.splitOps?.second.length, allocation.unassigned, allocation.violation], [15, 5, [], null]);
  assert.match(split.gaps.at(-1)!, new RegExp(`20 are required, more than 15, so it runs in ${SPLIT_OPS_NAME}: 15 tools on replicas 1 to 16 and 5 on replicas 17 to 32\\.`));

  const forty = world(servers(40, 'OPEN_WEB_INTEL', 's', 3), [['OPEN_WEB_INTEL', 'primary']]);
  const { plan: full, coverage: [capped] } = enforceToolCoverage(plan(task('a3', 's00:read_s00_0')), forty.catalog, forty.callable, '');
  assert.deepEqual([agentTools(full, 'a3').length, capped.required, capped.unassigned.length], [30, 40, 10]);
  assert.equal(new Set(agentTools(full, 'a3').map(id => id.split(':')[0])).size, 30, 'split ops spends its 30 tools on 30 different servers');
  const capacity = governed(full, 'a3');
  assert.deepEqual([capacity.splitOps?.first.length, capacity.splitOps?.second.length, capacity.unassigned, capacity.violation], [15, 15, [], null]);
  assert.match(full.gaps.at(-1)!, /Required but beyond the 30 tools TraceGrid split ops holds: read_s30_0 \(s30 MCP\), .* and 4 more\./);
  assert.equal(reviewedPlanSchema.safeParse(full).success, true);
  assert.equal(planSchema.safeParse(full).success, false, 'a planner still proposes at most eight tasks');
});

test('only servers in resolved categories count toward split ops; candidate servers fill the 15 and the rest are reported', () => {
  const { catalog, callable } = world([...servers(10, 'OPEN_WEB_INTEL', 'r'), ...servers(10, 'MEDIA_EXTRACTION', 'c')], [['OPEN_WEB_INTEL', 'primary'], ['MEDIA_EXTRACTION', 'candidate']]);
  const { plan: covered, coverage: [entry] } = enforceToolCoverage(plan(task('a3', 'r00:read_r00_0')), catalog, callable, '');
  assert.deepEqual([entry.required, entry.splitOps, agentTools(covered, 'a3').length, entry.deferred.length], [10, false, 15, 5]);
  assert.deepEqual(agentTools(covered, 'a3').filter(id => id.startsWith('c')), ['c00:read_c00_0', 'c01:read_c01_0', 'c02:read_c02_0', 'c03:read_c03_0', 'c04:read_c04_0']);
  assert.match(covered.gaps.at(-1)!, /Not run because a3 already holds 15 tools: read_c05_0 \(c05 MCP\), .*read_c09_0 \(c09 MCP\)\.$/);
  const coverageCategory = world(servers(18, 'OPEN_WEB_INTEL'), [['CRIME_PUBLIC_SAFETY', 'primary'], ['OPEN_WEB_INTEL', 'coverage']]);
  assert.equal(enforceToolCoverage(plan(task('a3', 's00:read_s00_0')), coverageCategory.catalog, coverageCategory.callable, '').coverage[0].splitOps, true, 'servers covering a resolved category with no connected server are required');
  const unrouted = world(servers(18, 'OPEN_WEB_INTEL'), []);
  const fallback = enforceToolCoverage(plan(task('a3', 's00:read_s00_0')), { tools: unrouted.catalog.tools }, unrouted.callable, '');
  assert.deepEqual([fallback.coverage[0].splitOps, agentTools(fallback.plan, 'a3').length], [false, 15], 'with no GRIDLOCK routing the top 15 run and split ops never starts');
});

test('the mission text picks each server\'s lead tool, and the same inputs always give the same plan', () => {
  const { catalog, callable } = world([{ server: 'equibles', tools: 3, category: 'FINANCIAL_MARKETS', names: ['GetCompanyProfile', 'GetDividendHistory', 'GetLatestClosingPrices'], agentIds: ['a7'] }, { server: 'filings', tools: 1, category: 'CORPORATE_REGISTRY', agentIds: ['a7'] }], [['FINANCIAL_MARKETS', 'primary'], ['CORPORATE_REGISTRY', 'primary']]);
  const proposal = plan(task('a7', 'filings:read_filings_0', ['us-government']));
  const dividends = enforceToolCoverage(proposal, catalog, callable, 'Pull the dividend history for the holding company.');
  assert.equal(dividends.plan.tasks[1].toolId, 'equibles:GetDividendHistory');
  assert.equal(enforceToolCoverage(proposal, catalog, callable, 'Latest closing prices for the ticker.').plan.tasks[1].toolId, 'equibles:GetLatestClosingPrices');
  assert.deepEqual(enforceToolCoverage(proposal, catalog, callable, 'Pull the dividend history for the holding company.'), dividends);
  assert.deepEqual(enforceToolCoverage(dividends.plan, catalog, callable, 'Pull the dividend history for the holding company.'), dividends, 'running coverage on its own output changes nothing');
  assert.deepEqual(proposalOnly(dividends.plan), proposal, 'the proposal a planner revises has no coverage tasks or lines');
});

test('a task on a tool TraceGrid cannot call, such as a reference lookup, is removed with a visible note', () => {
  const { catalog, callable } = world(servers(2, 'OPEN_WEB_INTEL'), [['OPEN_WEB_INTEL', 'primary']]);
  const reference = { id: 'tool_native_doctrine_lookup_09282026_reference', name: 'Doctrinal References Lookup', effect: 'read', category: 'REFERENCE_HOLDINGS', agentIds: ['a3', 'a10'] };
  const withReference = { ...catalog, tools: [...catalog.tools, reference] };
  const covered = enforceToolCoverage(plan(task('a3', 's00:read_s00_0'), task('a10', reference.id, ['academic'])), withReference, callable, '').plan;
  assert.deepEqual(covered.tasks.map(item => item.toolId), ['s00:read_s00_0', 's01:read_s01_0']);
  assert.equal(covered.gaps[0], `${TOOL_COVERAGE_NAME} removed the task on Doctrinal References Lookup: TraceGrid cannot call it. A reference lookup is read from the agent's instructions, not run as a task.`);
  assert.deepEqual(enforceToolCoverage(covered, withReference, callable, '').plan, covered, 'the note stays when coverage runs again');
  const only = enforceToolCoverage(plan(task('a10', reference.id, ['academic'])), withReference, callable, '').plan;
  assert.deepEqual([only.tasks.length, only.blockers.length], [0, 1]);
  assert.equal(reviewedPlanSchema.safeParse(only).success, true, 'an empty plan carries its blocker');
  assert.deepEqual(enforceToolCoverage(only, withReference, callable, '').plan, only);
  const invented = enforceToolCoverage(plan(task('a3', 'invented-tool')), withReference, callable, '').plan;
  assert.deepEqual(invented.tasks.map(item => item.toolId), ['invented-tool', 's00:read_s00_0', 's01:read_s01_0'], 'a tool outside the catalog stays for plan validation to refuse');
  assert.equal(invented.gaps.some(gap => gap.includes('removed the task')), false);
});

test('a server connected after acceptance is reported, and the accepted plan is not changed', () => {
  const before = world(servers(2, 'OPEN_WEB_INTEL'), [['OPEN_WEB_INTEL', 'primary']]);
  const accepted = enforceToolCoverage(plan(task('a3', 's00:read_s00_0')), before.catalog, before.callable, '').plan;
  assert.deepEqual(coverageDrift(accepted, before.catalog, before.callable, ''), []);
  const after = world(servers(3, 'OPEN_WEB_INTEL'), [['OPEN_WEB_INTEL', 'primary']]);
  const snapshot = structuredClone(accepted);
  assert.deepEqual(coverageDrift(accepted, after.catalog, after.callable, ''), [`${TOOL_COVERAGE_NAME} · a3 gained read_s02_0 (s02 MCP) after this plan was accepted. It runs only after you replan.`]);
  assert.deepEqual(accepted, snapshot);
});

test('callable tools are the ones in the runtime registry, by their MCP server or connection', () => {
  const callable = callableTools({ connections: [{ id: 'provider_exa-mcp', providerId: 'exa-mcp' }, { id: 'custom_1' }] as never, tools: [{ id: 'a', connectionId: 'provider_exa-mcp', remoteName: 'search' }, { id: 'b', connectionId: 'custom_1', remoteName: 'lookup' }, { id: 'c', connectionId: 'gone', remoteName: 'x' }] as never });
  assert.deepEqual([...callable], [['a', { server: 'exa-mcp', remoteName: 'search' }], ['b', { server: 'custom_1', remoteName: 'lookup' }]]);
});

test('the conductor applies coverage to every proposal and revision, reports drift at assignment, and tells the planner', () => {
  const interactive = readFileSync('lib/tracegrid/conductor/interactive.ts', 'utf8');
  assert.match(interactive, /return validateReviewPlan\(record,enforceToolCoverage\(result,catalog,callableTools\(state\),requestText\(record\),agentNamed\(state\)\)\.plan,catalog\);/);
  assert.match(interactive, /const plan=validateReviewPlan\(next,enforceToolCoverage\(response\.plan as MissionPlan,catalog,callableTools\(state\),requestText\(next\),agentNamed\(state\)\)\.plan,catalog\);/);
  assert.match(interactive, /currentPlan:proposalOnly\(review\.plan\)/);
  assert.match(interactive, /for\(const gap of coverageDrift\(planned,catalog,callableTools\(state\),requestText\(record\),agentNamed\(state\)\)\)/);
  assert.match(interactive, /const allocation=allocateAgentTools\(agentToolNeeds\(agentId,planned\.tasks\)\);/, 'assignment still sizes every agent with the governed split ops rule');
  assert.match(readFileSync('lib/tracegrid/conductor/plan-review.ts', 'utf8'), /const plan=reviewedPlanSchema\.parse\(raw\) as MissionPlan;/);
  assert.match(readFileSync('lib/tracegrid/conductor/service.ts', 'utf8'), /\$\{COMMAND_TOOL_RULE\} \$\{SPLIT_OPS_RULE\} \$\{TOOL_COVERAGE_RULE\}/);
  assert.match(TOOL_COVERAGE_RULE, /more than 15 required servers, it enters TraceGrid split ops/);
});

async function assignedAgent(env: ReturnType<typeof planEnvironment>, id: string, agentId: string) {
  await acceptReview(env, id);
  let run = (await env.service.view(ownerCaller, id)).run;
  for (let step = 0; step < 4 && !run.agents.some(agent => agent.id === agentId); step++) run = (await env.service.advance(ownerCaller, id, randomUUID())).run;
  return { run, agent: run.agents.find(item => item.id === agentId)! };
}

test('end to end without GRIDLOCK routing: the conductor runs the top 15 servers and never starts split ops', async () => {
  const env = planEnvironment();
  const seed = env.state;
  for (let index = 2; index <= 21; index++) {
    const id = `connection-${index}`;
    seed.connections.push({ ...structuredClone(seed.connections[0]), id, name: `Controlled server ${index}`, endpoint: `https://tools-${index}.example.test/mcp` });
    seed.tools.push({ ...structuredClone(seed.tools[0]), id: `${id}:lookup`, connectionId: id });
    seed.toolAccess!.push({ scope: `connection:${id}`, agentId: 'agent-1', enabled: true });
  }
  const id = await beginReview(env);
  const review = (await toReview(env, id)).planReview!;
  const tools = [...new Set(review.plan.tasks.filter(item => item.agentId === 'agent-1').map(item => item.toolId))];
  assert.equal(tools.length, AGENT_RUN_TOOL_LIMIT);
  assert.equal(new Set(tools.map(toolId => seed.tools.find(item => item.id === toolId)!.connectionId)).size, AGENT_RUN_TOOL_LIMIT, 'one tool on each of 15 servers');
  assert.ok(review.plan.gaps.includes(`${TOOL_COVERAGE_NAME} · Controlled collector runs 15 tools on 15 of 21 relevant servers. Not run because Controlled collector already holds 15 tools: Lookup (Controlled server 16), Lookup (Controlled server 17), Lookup (Controlled server 18), Lookup (Controlled server 19), Lookup (Controlled server 20), Lookup (Controlled server 21).`));
  const { agent } = await assignedAgent(env, id, 'agent-1');
  assert.deepEqual([[...agent.toolIds].sort(), agent.splitOps], [[...tools].sort(), undefined]);
});

test('end to end with GRIDLOCK routing: people sourcing is system-embedded, so of 19 relevant registry servers the agent runs the 13 that are not; no split ops', async () => {
  // Owner direction, 2026-10-16: people sourcing is the system's (the people/business base enriches the confirmed entities at the start of
  // execution), so its servers are not offered to mission agents. GRIDLOCK still routes to the category; the agent covers the rest.
  const wanted = new Set(['CORPORATE_REGISTRY', 'FINANCIAL_MARKETS', 'PEOPLE_SOURCING']);
  const categoryOf = (server: typeof MCP_REGISTRY.servers[number]) => abstractCategoryFor({ key: `registry:${server.id}`, providerId: server.id, provider: server.name, name: server.name, capability: server.summary ?? '' }).category;
  const servers = MCP_REGISTRY.servers.filter(server => (candidateAgentIds(server.id) ?? []).includes('a7') && wanted.has(categoryOf(server)));
  assert.equal(servers.length, 19);
  const offered = servers.filter(server => !systemEmbeddedCategory(categoryOf(server)));
  assert.equal(offered.length, 13); assert.equal(servers.length - offered.length, 6, 'six people-sourcing servers are system-embedded');
  let proposed = '';
  const env = planEnvironment(phase => phase === 'plan' ? { tasks: [{ agentId: 'a7', toolId: proposed, task: 'Research the company records, owners and prices for the mission.', sources: ['web'] }], gaps: [], blockers: [] } : undefined);
  const seed = env.state;
  seed.agents.push({ id: 'a7', name: 'Entity and record research', role: 'Research', enabled: true, missionIds: [], configuration: {} });
  for (const server of servers) {
    const id = `provider_${server.id}`;
    seed.connections.push({ ...structuredClone(seed.connections[0]), id, providerId: server.id, name: server.name, endpoint: `https://${server.id}.example.test/mcp` });
    seed.tools.push({ ...structuredClone(seed.tools[0]), id: `${id}:search_records`, connectionId: id, remoteName: 'search_records', title: `${server.name} records search` });
  }
  proposed = `provider_${servers[0].id}:search_records`;
  const id = await beginReview(env, { ...reviewMission, description: 'Assess the company executive people, Beneficial Owners, Corporate Registry records and Stock Prices to inform the team decision.' });
  const review = (await toReview(env, id)).planReview!;
  const plan = env.generations.find(item => item.phase === 'plan' && item.agentId === 'a1')!.payload as { gridlock: { categories: { category: string; priority: string }[] } };
  assert.deepEqual(plan.gridlock.categories.filter(entry => entry.priority === 'primary').map(entry => entry.category), ['CORPORATE_REGISTRY', 'FINANCIAL_MARKETS', 'PEOPLE_SOURCING']);
  const tools = review.plan.tasks.filter(item => item.agentId === 'a7').map(item => item.toolId);
  assert.deepEqual([...tools].sort(), offered.map(server => `provider_${server.id}:search_records`).sort(), 'every offered server has one task; no people-sourcing server does');
  assert.ok(review.plan.gaps.includes(`${TOOL_COVERAGE_NAME} · Entity and record research runs 13 tools on 13 of 13 relevant servers.`), review.plan.gaps.join(' | '));
  const { run, agent } = await assignedAgent(env, id, 'a7');
  assert.deepEqual(run.blockers, []);
  assert.deepEqual([agent.splitOps, agent.status], [undefined, 'Assigned after plan acceptance']);
  assert.deepEqual([...agent.toolIds].sort(), [...tools].sort());
});
