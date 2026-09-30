import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { agentContract, agentContracts } from '../lib/tracegrid/agent-contracts';
import { reviewedPlanSchema, type MissionPlan, type StoredRun } from '../lib/tracegrid/conductor/contracts';
import { validateReviewPlan } from '../lib/tracegrid/conductor/plan-review';
import { planningCatalog } from '../lib/tracegrid/conductor/service';
import { applyExternalSearchDirective, isExternalCollector } from '../lib/tracegrid/conductor/source-handoff';
import { callableTools, enforceToolCoverage, gridlockRoutedIds, proposalOnly, SOURCE_COVERAGE_NAME, TOOL_COVERAGE_NAME, type AgentCoverage } from '../lib/tracegrid/conductor/tool-coverage';
import { missionToolContainmentViolation } from '../lib/tracegrid/governance/mission-tool-containment';
import { agentToolNeeds } from '../lib/tracegrid/conductor/tool-needs';
import { eligibleCollectors, widenCollectionPlan } from '../lib/tracegrid/conductor/wide-net';
import { AGENT_RUN_TOOL_LIMIT, allocateAgentTools, toolAssignmentViolation } from '../lib/tracegrid/governance/split-ops';
import { housekeeping, memoryToolMap, type CategoryToolRow } from '../lib/tracegrid/gridlock/binding';
import { abstractMcpCategories, type AbstractMcpCategory } from '../lib/tracegrid/gridlock/categories';
import { benchmarkIntake, type BenchmarkRow } from '../lib/tracegrid/gridlock/evaluation';
import type { IntakeState, WorkspaceMission } from '../lib/tracegrid/gridlock/gateway';
import { routeMission } from '../lib/tracegrid/gridlock/planner';
import { runSimulation, SIMULATION_CASES, snapshotToolMap } from '../lib/tracegrid/gridlock/simulation';
import { abstractCategoryFor } from '../lib/tracegrid/gridlock/taxonomy';
import { providerDefinition } from '../lib/tracegrid/provider-catalog';
import { sourceScopeFor, VAGUE_SOURCES, type SourceReach } from '../lib/tracegrid/gridlock/source-scope';
import taxonomy from '../lib/tracegrid/gridlock/tool-taxonomy.json';
import type { RuntimeState } from '../lib/tracegrid/runtime/persistence-types';
import { sourceIds, type SourceId } from '../lib/tracegrid/source-governance';

/**
 * GRIDLOCK tool coverage at scale. Each mission routes a real intake (the 21 doctrinal cases and the frozen 2,000-intake
 * gold set) through GRIDLOCK on one of five Mission Tool Maps: the production snapshot, the snapshot with catalog servers
 * connected, and moderate, dense and saturated synthetic registries that push agents past 15 and 30 required servers. Every
 * registry also holds the eight API providers as Mission Tool Map rows, so GRIDLOCK assesses them like MCP tools.
 * The planning catalog, the wide net, coverage, the conductor's plan validation and the governed split ops allocation are
 * the production functions; only the planner's proposal is simulated. Every invariant is recomputed here, independently
 * of the coverage report.
 */
const RUNS = Number(process.env.COVERAGE_RUNS ?? 10_000);
const REPORT = process.env.COVERAGE_REPORT ?? '/tmp/gridlock-tool-coverage-10k.json';
const REQUIRED = new Set(['primary', 'secondary', 'coverage']);
const VARIANTS = ['snapshot', 'snapshot+catalog', 'moderate', 'dense', 'saturated'] as const;
type Variant = typeof VARIANTS[number];
type Row = CategoryToolRow & { effect?: string };

function prng(seed: number) {
  let state = seed >>> 0;
  return () => { state = (state + 0x6d2b79f5) >>> 0; let value = state; value = Math.imul(value ^ (value >>> 15), value | 1); value ^= value + Math.imul(value ^ (value >>> 7), value | 61); return ((value ^ (value >>> 14)) >>> 0) / 4294967296; };
}
const between = (random: () => number, low: number, high: number) => low + Math.floor(random() * (high - low + 1));
const pick = <T,>(random: () => number, items: readonly T[]) => items[Math.floor(random() * items.length)];
const subset = <T,>(random: () => number, items: readonly T[], chance = 0.5) => { const chosen = items.filter(() => random() < chance); return chosen.length ? chosen : [pick(random, items)]; };

const raw = JSON.parse(readFileSync('data/routing/app-providers.json', 'utf8'));
const providers = (Array.isArray(raw) ? raw : raw.providers) as { id: string; name: string; kind: string; agentIds?: string[]; tools?: { name: string; title?: string; effect: string; available?: boolean }[] }[];
const apiProviders = providers.filter(provider => provider.kind === 'api');
const apiIds = new Set(apiProviders.map(provider => provider.id));
/** The Mission Tool Map rows the sync writes for the app's API tools; the production snapshot already holds them. */
const apiRows = (): Row[] => apiProviders.flatMap(provider => (provider.tools ?? []).filter(tool => tool.available !== false).map(tool => {
  const key = `provider_${provider.id}:${tool.name}`, name = tool.title ?? tool.name, capability = providerDefinition(provider.id)?.description ?? '';
  return { key, toolId: key, name, provider: provider.name, renderable: true, agentIds: [...(provider.agentIds ?? [])], capability, effect: tool.effect, category: abstractCategoryFor({ key, providerId: provider.id, provider: provider.name, name, capability }).category };
}));
const effects = new Map<string, string>(providers.flatMap(provider => (provider.tools ?? []).map(tool => [`provider_${provider.id}:${tool.name}`, tool.effect] as const)));
const describe = new Map((taxonomy as { categories: { id: string; description: string }[] }).categories.map(entry => [entry.id, entry.description]));

const AGENT_SETS: Record<AbstractMcpCategory, string[]> = {
  GEOPOLITICAL_RISK: ['a7', 'a9', 'a10'], OPEN_WEB_INTEL: ['a3', 'a5', 'a7', 'a8'], REALTIME_MONITORING: ['a3', 'a4', 'a9', 'a12'], CORPORATE_REGISTRY: ['a5', 'a7'],
  PEOPLE_SOURCING: ['a4', 'a5', 'a7', 'a12'], POLICY_RESEARCH: ['a7', 'a8', 'a10'], BOOKS_WIKI: ['a7', 'a8'], FINANCIAL_MARKETS: ['a7', 'a10'], CRIME_PUBLIC_SAFETY: ['a7', 'a9'],
  INFORMATION_INTEGRITY: ['a3', 'a6', 'a8'], MEDIA_EXTRACTION: ['a3', 'a8', 'a12'], REFERENCE_HOLDINGS: ['a10'],
};
const VERBS = ['search', 'lookup', 'read', 'fetch', 'query', 'get', 'list', 'extract', 'profile', 'scan'];
const OPEN_WEB = sourceScopeFor({ key: 'provider_rtrvr-mcp:cloud_scrape' }).sources;
/** Source Scope values synthetic servers take from their category, so dense and saturated maps exercise the source pass too. */
const SYNTHETIC_SOURCES: Partial<Record<AbstractMcpCategory, { sources: SourceId[]; reach: SourceReach }>> = {
  OPEN_WEB_INTEL: { sources: OPEN_WEB, reach: 'broad' }, REALTIME_MONITORING: { sources: ['x', 'reddit', 'us-media', 'foreign-media', 'us-local', 'foreign-local'], reach: 'direct' },
  MEDIA_EXTRACTION: { sources: ['instagram', 'tiktok', 'youtube'], reach: 'direct' }, PEOPLE_SOURCING: { sources: ['linkedin'], reach: 'direct' },
  POLICY_RESEARCH: { sources: ['academic', 'think-tanks'], reach: 'direct' }, GEOPOLITICAL_RISK: { sources: ['intelligence', 'foreign-government'], reach: 'direct' },
  CRIME_PUBLIC_SAFETY: { sources: ['us-government'], reach: 'direct' },
};
/** A snapshot row's Source Scope, computed by the production mapping from its key, name and capability. */
const withSources = (row: Row): Row => { const mapping = sourceScopeFor({ key: row.key, name: row.name, capability: row.capability }); return { ...row, sources: mapping.sources, ...(mapping.reach ? { reach: mapping.reach } : {}) }; };
const HOUSEKEEPING = ['get_current_credits', 'account_status', 'health_check', 'usage_report'];

function syntheticMap(random: () => number, profile: 'moderate' | 'dense' | 'saturated'): Row[] {
  const rows: Row[] = [];
  const categories = abstractMcpCategories.filter(category => category !== 'REFERENCE_HOLDINGS');
  const heavy = new Set(profile === 'saturated' ? subset(random, categories, 0.15).slice(0, 2) : []);
  for (const category of categories) {
    const servers = heavy.has(category) ? between(random, 25, 45) : profile === 'dense' ? between(random, 2, 14) : between(random, 0, 6);
    const words = (describe.get(category) ?? category).toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(word => word.length > 3);
    for (let server = 0; server < servers; server++) {
      const provider = `sim-${category.toLowerCase().replace(/_/g, '-')}-${server}`;
      const agentIds = [...subset(random, AGENT_SETS[category]), 'a1'];
      for (let index = 0, count = between(random, 1, profile === 'moderate' ? 5 : 4); index < count; index++) {
        const name = random() < 0.08 ? `${pick(random, HOUSEKEEPING)}_${index}` : `${pick(random, VERBS)}_${pick(random, words.length ? words : ['records'])}_${index}`;
        const roll = random();
        const scoped = SYNTHETIC_SOURCES[category] && random() < 0.6 ? SYNTHETIC_SOURCES[category] : undefined;
        rows.push({ key: `provider_${provider}:${name}`, toolId: `provider_${provider}:${name}`, name, provider: `Sim ${category} ${server}`, category, renderable: true, agentIds, capability: describe.get(category), effect: roll < 0.75 ? 'read' : roll < 0.9 ? 'write' : 'unknown', ...(scoped && !HOUSEKEEPING.some(word => name.startsWith(word)) ? { sources: subset(random, scoped.sources, 0.5), reach: scoped.reach } : { sources: [] }) });
      }
    }
  }
  return rows;
}

const AGENTS = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11', 'a12'].map(id => ({ id, name: `Agent ${id}`, role: 'Role', enabled: true, missionIds: [], configuration: {} }));

/** The runtime registry those Mission Tool Map rows describe: one connection per server, with the listed agents granted. */
function stateFor(rows: readonly Row[]): RuntimeState {
  const connections = new Map<string, unknown>();
  const tools: unknown[] = [];
  const access = new Map<string, { scope: string; agentId: string; enabled: boolean }>();
  for (const row of rows) {
    if (!row.renderable || row.key.startsWith('native:technical') || row.key.startsWith('native:doctrinal')) continue;
    const native = row.key === 'native:google_fact_check';
    const connectionId = native ? 'provider_google-fact-check-api' : row.toolId.slice(0, row.toolId.indexOf(':'));
    const providerId = connectionId.replace(/^provider_/, '');
    const api = native || apiIds.has(providerId);
    if (!connections.has(connectionId)) connections.set(connectionId, { id: connectionId, providerId, name: row.provider, kind: api ? 'api' : 'mcp', transport: api ? 'https-json' : 'streamable-http', endpoint: `https://${providerId}.example.test/mcp`, enabled: true, credential: { kind: 'none' }, revision: 1, health: 'Connected', lastCheckedAt: '2026-09-28T00:00:00.000Z', error: null });
    tools.push({ id: row.toolId, connectionId, connectionRevision: 1, remoteName: native ? 'fact_check:search_claims' : row.toolId.slice(row.toolId.indexOf(':') + 1), title: row.name, inputSchema: { type: 'object', properties: { query: { type: 'string' } } }, effect: row.effect ?? effects.get(row.toolId) ?? 'read', approvedForHarmlessTest: false, available: true, source: 'mcp-discovery', schemaDigest: row.toolId });
    for (const agentId of row.agentIds) access.set(`${providerId} ${agentId}`, { scope: providerId, agentId, enabled: true });
  }
  return { agents: AGENTS, connections: [...connections.values()], tools, grants: [], toolAccess: [...access.values()] } as unknown as RuntimeState;
}

type Mission = { intake: IntakeState; history: WorkspaceMission[] };
const gold = readFileSync('data/routing/eval/gold-simulated.jsonl', 'utf8').split('\n').filter(Boolean).map(line => ({ intake: benchmarkIntake(JSON.parse(line) as BenchmarkRow), history: [] as WorkspaceMission[] }));
const pool: Mission[] = [...SIMULATION_CASES.map(item => ({ intake: item.intake, history: [] as WorkspaceMission[] })), ...gold];
const openSources = sourceIds.filter(id => !['whatsapp', 'signal', 'discord', 'telegram', 'wechat'].includes(id));

type Catalog = ReturnType<typeof planningCatalog>;
/** A planner proposal within the eight-task limit: collectors are often but not always named, and the wide net adds the rest. */
function proposal(random: () => number, catalog: Catalog, scope: { mode: 'all' | 'selected'; sources: SourceId[] }): MissionPlan {
  const allowed = (agentId: string) => agentContract(agentId).sources.filter(id => scope.mode === 'all' || scope.sources.includes(id)) as SourceId[];
  const listed = (agentId: string) => catalog.tools.filter(tool => tool.agentIds.includes(agentId));
  const collectors = eligibleCollectors(scope).map(agent => agent.id).filter(id => listed(id).length && allowed(id).length);
  const support = ['a8', 'a9', 'a10', 'a12'].filter(id => listed(id).length && allowed(id).length);
  const tasks: MissionPlan['tasks'] = [];
  for (const agentId of collectors) if (random() < 0.7) tasks.push({ agentId, toolId: pick(random, listed(agentId)).id, task: `Collect sources on the mission subject for ${agentId}.`, sources: allowed(agentId) });
  const room = 8 - collectors.length;
  for (const agentId of support) if (tasks.length < 8 && tasks.filter(item => !isExternalCollector(item.agentId)).length < room && random() < 0.45) tasks.push({ agentId, toolId: pick(random, listed(agentId)).id, task: `Analyze sources on the mission subject for ${agentId}.`, sources: subset(random, allowed(agentId), 0.6) });
  const repeat = tasks.find(item => isExternalCollector(item.agentId));
  if (repeat && tasks.length < 8 && tasks.filter(item => !isExternalCollector(item.agentId)).length < room && random() < 0.2) tasks.push({ ...repeat, toolId: pick(random, listed(repeat.agentId)).id, task: `Search again with another tool for ${repeat.agentId}.` });
  return tasks.length ? { tasks, gaps: [], blockers: [] } : { tasks: [], gaps: [], blockers: ['No collector can search the selected sources.'] };
}

type Totals = Record<string, number>;
const add = (totals: Totals, key: string, value = 1) => { totals[key] = (totals[key] ?? 0) + value; };
const bucket = (count: number) => count <= 1 ? '1' : count < 6 ? '2-5' : count < 15 ? '6-14' : count === 15 ? '15' : count < 30 ? '16-29' : '30';

function checkPlan(mission: number, planned: MissionPlan, covered: MissionPlan, coverage: AgentCoverage[], catalog: Catalog, routingIds: Set<string>, callable: ReturnType<typeof callableTools>, priority: Map<string, string>, scope: { mode: 'all' | 'selected'; sources: SourceId[] }, fail: (rule: string) => void, totals: Totals) {
  if (!reviewedPlanSchema.safeParse(covered).success) fail('the covered plan fits the reviewed plan schema');
  const record = { input: { missionRequest: { text: 'simulated', searchScope: scope } } } as unknown as StoredRun;
  try { validateReviewPlan(record, structuredClone(covered), catalog); } catch (error) { fail(`the conductor's plan validation accepts the covered plan (${(error as Error).message.slice(0, 80)})`); }
  if (covered.tasks.some(item => !callable.has(item.toolId))) fail('no task uses a tool TraceGrid cannot call');
  const serverOf = (id: string) => callable.get(id)!.server;
  const requiredCategory = (category?: string) => REQUIRED.has(priority.get(category ?? '') ?? '');
  // Source Scope: every selected input a designed collector can reach with a usable listed tool is collected, a vague one also broadly.
  const toolOf = (id: string) => catalog.tools.find(tool => tool.id === id);
  const containmentRefuses = (tool: Catalog['tools'][number]) => missionToolContainmentViolation('worker', { providerId: tool.providerId, remoteName: callable.get(tool.id)!.remoteName, title: tool.name, effect: tool.effect }) !== null;
  const selectedInputs = scope.mode === 'selected' ? scope.sources.filter(id => openSources.includes(id)) : [];
  if ((catalog.gridlock?.sources ?? []).map(entry => entry.source).join() !== selectedInputs.join()) fail('GRIDLOCK reports every selected input TraceGrid collects');
  for (const item of covered.tasks.filter(task => task.task.startsWith(SOURCE_COVERAGE_NAME))) {
    const tool = toolOf(item.toolId);
    if (!item.coverage || !isExternalCollector(item.agentId)) fail('a source task is a coverage task for an external collector');
    if (!tool || !routingIds.has(item.toolId) || !tool.agentIds.includes(item.agentId) || housekeeping(tool.name ?? '')) fail('source coverage uses only routed collection tools listed for the agent');
    else if (containmentRefuses(tool)) fail('source coverage never uses a tool containment refuses');
    if (item.sources.some(id => !selectedInputs.includes(id) || !tool?.sources?.includes(id) || !agentContract(item.agentId).sources.includes(id))) fail('a source task collects only selected inputs its tool lists and its agent searches');
    if (isExternalCollector(item.agentId) && item.duty !== 'search') fail('external collectors search on every source task');
    add(totals, 'sourceTasks');
  }
  for (const source of selectedInputs) {
    const designed = agentContracts.filter(contract => isExternalCollector(contract.id) && contract.sources.includes(source)).map(contract => contract.id);
    if (!designed.length) continue;
    add(totals, 'selectedInputs');
    const usable = catalog.tools.filter(tool => tool.sources?.includes(source) && callable.has(tool.id) && tool.category !== undefined && !housekeeping(tool.name ?? '') && !housekeeping(callable.get(tool.id)!.remoteName) && !containmentRefuses(tool) && tool.agentIds.some(id => designed.includes(id)));
    const collects = (reach?: string) => covered.tasks.some(item => item.sources.includes(source) && Boolean(toolOf(item.toolId)?.sources?.includes(source)) && (!reach || (toolOf(item.toolId)?.reach ?? 'direct') === reach));
    if (!usable.length) { add(totals, 'inputsWithoutTool'); continue; }
    if (!collects()) fail('every selected input a designed collector can reach is collected by a tool that lists it');
    else add(totals, 'inputsCollected');
    if (VAGUE_SOURCES.includes(source) && usable.some(tool => tool.reach === 'broad') && !collects('broad')) fail('a vague input also runs a broad web collector');
  }
  const tasked = [...new Set(covered.tasks.map(item => item.agentId))];
  if (tasked.join() !== coverage.map(entry => entry.agentId).join()) fail('every tasked agent has a coverage report');
  for (const entry of coverage) {
    const { agentId } = entry;
    const own = covered.tasks.filter(item => item.agentId === agentId);
    const tools = [...new Set(own.map(item => item.toolId))];
    if (tools.join() !== entry.toolIds.join()) fail('the report lists exactly the plan\'s tools');
    const bySource = own.filter(item => item.coverage && item.task.startsWith(SOURCE_COVERAGE_NAME));
    const plannedTools = [...new Set([...planned.tasks.filter(item => item.agentId === agentId && callable.has(item.toolId)).map(item => item.toolId), ...bySource.map(item => item.toolId)])];
    const collection = catalog.tools.filter(tool => tool.agentIds.includes(agentId) && callable.has(tool.id) && !housekeeping(tool.name ?? '') && !housekeeping(callable.get(tool.id)!.remoteName));
    const refusedByContainment = (tool: Catalog['tools'][number]) => missionToolContainmentViolation('worker', { providerId: tool.providerId, remoteName: callable.get(tool.id)!.remoteName, title: tool.name, effect: tool.effect }) !== null;
    const allowed = collection.filter(tool => !refusedByContainment(tool));
    const relevant = allowed.filter(tool => tool.category !== undefined);
    const exercised = new Set(tools.map(serverOf));
    const plannedServers = new Set(plannedTools.map(serverOf));
    const relevantServers = new Set(relevant.map(tool => serverOf(tool.id)));
    const requiredServers = new Set(relevant.filter(tool => requiredCategory(tool.category)).map(tool => serverOf(tool.id)));
    const required = plannedTools.length + [...requiredServers].filter(server => !plannedServers.has(server)).length;
    const split = required > AGENT_RUN_TOOL_LIMIT;
    if (entry.required !== required) fail('required = the proposal\'s tools + one per other server in a resolved category');
    if (entry.splitOps !== split) fail('split ops starts exactly when more than 15 are required');
    if (tools.length > (split ? 2 * AGENT_RUN_TOOL_LIMIT : AGENT_RUN_TOOL_LIMIT)) fail('no agent holds more than 15 tools outside split ops, or more than 30 in it');
    const added = tools.filter(id => !plannedTools.includes(id));
    for (const id of added) {
      const tool = catalog.tools.find(item => item.id === id);
      if (!tool || !tool.agentIds.includes(agentId) || housekeeping(tool.name ?? '') || housekeeping(callable.get(id)!.remoteName)) fail('coverage adds only listed collection tools');
      else if (tool.category === undefined || !routingIds.has(id)) fail('coverage adds only tools GRIDLOCK routed for this mission');
      else if (refusedByContainment(tool)) fail('coverage never adds a tool mission tool containment refuses');
    }
    if (!split) {
      for (const server of requiredServers) if (!exercised.has(server)) fail('every required server runs when 15 or fewer are required');
      const left = [...relevantServers].filter(server => !exercised.has(server));
      if (left.length && tools.length !== AGENT_RUN_TOOL_LIMIT) fail('a relevant server is left out only when the agent already holds 15');
      if (left.some(server => !entry.deferred.some(id => serverOf(id) === server))) fail('every relevant server left out is reported');
      if (tools.length !== Math.min(AGENT_RUN_TOOL_LIMIT, plannedTools.length + relevant.filter(tool => !plannedTools.includes(tool.id)).length)) fail('the agent holds 15 tools, or every relevant tool');
    } else {
      if (tools.length !== Math.min(required, 2 * AGENT_RUN_TOOL_LIMIT)) fail('split ops holds the required tools up to 30');
      if (added.some(id => !requiredServers.has(serverOf(id))) || new Set(added.map(serverOf)).size !== added.length) fail('split ops adds one tool on each required server and nothing else');
      const beyond = [...requiredServers].filter(server => !exercised.has(server));
      if (beyond.length !== entry.unassigned.length || beyond.some(server => !entry.unassigned.some(id => serverOf(id) === server))) fail('required servers beyond 30 are reported');
      if ([...relevantServers].filter(server => !requiredServers.has(server) && !exercised.has(server)).some(server => !entry.deferred.some(id => serverOf(id) === server))) fail('under split ops every relevant server that is not required is reported');
      add(totals, 'splitAgents');
      if (tools.length === 2 * AGENT_RUN_TOOL_LIMIT) add(totals, 'cappedAt30');
      add(totals, 'unassignedServers', entry.unassigned.length);
    }
    const others = collection.filter(tool => !plannedTools.includes(tool.id));
    if (others.filter(tool => !refusedByContainment(tool) && tool.category === undefined && tool.effect !== 'read').map(tool => tool.id).join() !== entry.approval.join()) fail('every unrouted tool that is not read-only is reported for approval');
    if (others.filter(tool => !refusedByContainment(tool) && tool.category === undefined && tool.effect === 'read').map(tool => tool.id).join() !== entry.unrouted.join()) fail('every unrouted read-only tool is reported and not added');
    if (others.filter(refusedByContainment).map(tool => tool.id).join() !== entry.refused.join()) fail('every tool containment refuses is reported and not added');
    // What the conductor asks the owner to approve: only tasks on non-read tools GRIDLOCK did not route, and only ones the planner proposed.
    const routedIds = new Set(gridlockRoutedIds(catalog));
    for (const toolId of tools) {
      const tool = catalog.tools.find(item => item.id === toolId);
      const needsApproval = Boolean(tool && tool.effect !== 'read' && !routedIds.has(toolId));
      if (needsApproval && own.some(item => item.toolId === toolId && item.coverage)) fail('coverage never adds a task that would wait for approval');
      if (needsApproval) add(totals, 'approvalPrompts');
      else if (tool && tool.effect !== 'read') add(totals, 'approvalFreeNonRead');
    }
    const allocation = allocateAgentTools(agentToolNeeds(agentId, covered.tasks));
    if (allocation.unassigned.length) fail('the governed allocation keeps every tool the owner accepted');
    if (Boolean(allocation.splitOps) !== split) fail('the governed allocation starts split ops exactly when coverage does');
    if (toolAssignmentViolation(allocation.toolIds, allocation.splitOps)) fail('every assignment passes the split ops lock');
    const firstSources = (planned.tasks.find(item => item.agentId === agentId && callable.has(item.toolId)) ?? bySource[0])?.sources.join();
    const searches = new Set(agentContract(agentId).sources);
    for (const item of own.filter(task => task.coverage && !task.task.startsWith(SOURCE_COVERAGE_NAME))) {
      const listed = (catalog.tools.find(tool => tool.id === item.toolId)?.sources ?? []).filter(id => searches.has(id) && (scope.mode === 'all' || scope.sources.includes(id)));
      if (item.sources.join() !== (listed.length ? listed.join() : firstSources)) fail('coverage tasks take the inputs their tool collects, or the agent\'s first sources');
      if (scope.mode === 'selected' && item.sources.some(id => !scope.sources.includes(id))) fail('coverage tasks stay within the selected sources');
      if (isExternalCollector(agentId) && item.duty !== 'search') fail('external collectors search on every coverage task');
    }
    const line = covered.gaps.find(gap => gap.startsWith(`${TOOL_COVERAGE_NAME} · Agent ${agentId} runs `));
    if (!line) fail('the owner sees a coverage line for every tasked agent');
    else if (split !== line.includes('so it runs in TraceGrid split ops') || Boolean(entry.unassigned.length) !== line.includes('Required but beyond the 30 tools') || Boolean(entry.deferred.length) !== line.includes('Not run because') || Boolean(entry.approval.length) !== line.includes('Not routed by GRIDLOCK and not read-only') || Boolean(entry.unrouted.length) !== line.includes('Not routed by GRIDLOCK for this run, so not added') || Boolean(entry.refused.length) !== line.includes('Refused by TraceGrid mission tool containment')) fail('the coverage line states split ops, overflow, deferred servers and approval-only tools exactly when they apply');
    add(totals, 'taskedAgents'); add(totals, `tools:${bucket(tools.length)}`); add(totals, 'toolsAssigned', tools.length); add(totals, 'coverageTasks', own.filter(task => task.coverage).length);
    add(totals, 'relevantServers', relevantServers.size); add(totals, 'exercisedServers', [...relevantServers].filter(server => exercised.has(server)).length); add(totals, 'deferredServers', entry.deferred.length); add(totals, 'approvalTools', entry.approval.length);
    if (!split && [...requiredServers].every(server => exercised.has(server))) add(totals, 'allRequiredServersRan');
  }
  void mission;
}

test(`GRIDLOCK still meets its recorded standard, and tool coverage holds every invariant across ${RUNS.toLocaleString('en-US')} simulated missions`, { timeout: 3 * 3_600_000 }, async () => {
  const started = Date.now();
  const snapshot = snapshotToolMap(), connected = snapshotToolMap({ connectCatalog: true });
  const activation = (outcomes: Awaited<ReturnType<typeof runSimulation>>) => ['PASS', 'PARTIAL', 'FAIL'].map(status => outcomes.filter(outcome => outcome.binding.status === status).length);
  const baseline = await runSimulation(memoryToolMap(snapshot), snapshot), once = await runSimulation(memoryToolMap(connected), connected);
  const standard = { routed: baseline.filter(outcome => !outcome.failures.length).length, activation: activation(baseline), routedConnected: once.filter(outcome => !outcome.failures.length).length, activationConnected: activation(once) };
  assert.deepEqual(standard, { routed: 21, activation: [15, 5, 1], routedConnected: 21, activationConnected: [21, 0, 0] }, 'the 21-case GRIDLOCK matrix is unchanged');

  const fixed: Record<string, { rows: Row[]; state: RuntimeState }> = {
    snapshot: { rows: snapshot.map(row => withSources({ ...row, effect: effects.get(row.toolId) })), state: stateFor(snapshot.map(row => ({ ...row, effect: effects.get(row.toolId) }))) },
    'snapshot+catalog': { rows: connected.map(row => withSources({ ...row, effect: effects.get(row.toolId) })), state: stateFor(connected.map(row => ({ ...row, effect: effects.get(row.toolId) }))) },
  };
  const totals: Totals = {};
  const violations = new Map<string, { count: number; first: number }>();
  const perVariant: Record<string, Totals> = {};
  for (let mission = 0; mission < RUNS; mission++) {
    const random = prng(20260928 + mission * 7919);
    const variant: Variant = VARIANTS[mission % VARIANTS.length];
    const source = pool[Math.floor(mission / VARIANTS.length) % pool.length];
    const world = variant === 'snapshot' || variant === 'snapshot+catalog' ? fixed[variant] : (() => { const rows = [...syntheticMap(random, variant), ...apiRows()]; return { rows, state: stateFor(rows) }; })();
    const fail = (rule: string) => { const seen = violations.get(rule); if (seen) seen.count += 1; else violations.set(rule, { count: 1, first: mission }); };
    const tally = (perVariant[variant] ??= {});
    add(totals, 'missions'); add(tally, 'missions');
    const scope = random() < 0.6 ? { mode: 'all' as const, sources: [] as SourceId[] } : { mode: 'selected' as const, sources: subset(random, openSources, 0.35) as SourceId[] };
    const intake = scope.mode === 'selected' ? { ...source.intake, ui_source_scope: [...scope.sources] } : source.intake;
    const routing = await routeMission(intake, source.history, memoryToolMap(world.rows), 'simulation');
    const catalog = planningCatalog(world.state, 8, routing);
    if (catalog.tools.some(tool => tool.category === undefined || !routing.rows.some(row => row.toolId === tool.id))) fail('in a routed run the planner sees only tools GRIDLOCK routed');
    const callable = callableTools(world.state);
    const proposed = proposal(random, catalog, scope);
    if (proposed.blockers.length) { add(totals, 'noViablePlan'); add(tally, 'noViablePlan'); continue; }
    const widened = widenCollectionPlan(proposed.tasks, proposed.gaps, scope, catalog.tools, source.intake.raw_text_prompt);
    const planned: MissionPlan = { tasks: applyExternalSearchDirective(widened.tasks), gaps: widened.gaps, blockers: [] };
    const priority = new Map(routing.gridlock.categories.map(entry => [entry.category as string, entry.priority]));
    const routingIds = new Set(routing.rows.map(row => row.toolId));
    const name = (agentId: string) => `Agent ${agentId}`;
    const result = enforceToolCoverage(planned, catalog, callable, source.intake.raw_text_prompt, name);
    if (JSON.stringify(enforceToolCoverage(planned, catalog, callable, source.intake.raw_text_prompt, name)) !== JSON.stringify(result)) fail('the same inputs always give the same plan');
    if (JSON.stringify(enforceToolCoverage(result.plan, catalog, callable, source.intake.raw_text_prompt, name)) !== JSON.stringify(result)) fail('coverage on its own output changes nothing');
    const removed = planned.tasks.filter(item => !callable.has(item.toolId)).length;
    if (removed) add(totals, 'referenceTasksRemoved', removed);
    if (!result.plan.tasks.length) { if (!result.plan.blockers.length) fail('an empty plan carries a blocker'); add(totals, 'onlyUncallable'); continue; }
    add(totals, 'plans'); add(tally, 'plans');
    checkPlan(mission, planned, result.plan, result.coverage, catalog, routingIds, callable, priority, scope, fail, totals);
    for (const entry of result.coverage) { if (entry.splitOps) add(tally, 'splitAgents'); add(tally, 'taskedAgents'); add(tally, 'toolsAssigned', entry.toolIds.length); }
    if (result.coverage.some(entry => entry.splitOps)) add(totals, 'missionsWithSplitOps');
    if (random() < 0.1) {
      // An owner revision: the planner returns the proposal without coverage and drops a support task; coverage is applied again.
      const revised = proposalOnly(result.plan);
      const dropped = revised.tasks.findIndex(item => !isExternalCollector(item.agentId));
      if (dropped >= 0 && revised.tasks.length > 1) revised.tasks.splice(dropped, 1);
      const again = enforceToolCoverage(revised, catalog, callable, source.intake.raw_text_prompt, name);
      if (again.plan.tasks.length) { add(totals, 'revisions'); checkPlan(mission, revised, again.plan, again.coverage, catalog, routingIds, callable, priority, scope, fail, {}); }
    }
    if ((mission + 1) % 1000 === 0) console.error(`COVERAGE_PROGRESS ${mission + 1}/${RUNS} ${Math.round((Date.now() - started) / 1000)}s`);
  }
  const report = {
    runs: RUNS, elapsedSeconds: Math.round((Date.now() - started) / 1000), standard, totals, perVariant,
    averageToolsPerAgent: Number(((totals.toolsAssigned ?? 0) / Math.max(1, totals.taskedAgents ?? 0)).toFixed(2)),
    relevantServersExercised: Number(((totals.exercisedServers ?? 0) / Math.max(1, totals.relevantServers ?? 0)).toFixed(4)),
    violations: Object.fromEntries(violations),
  };
  writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  assert.deepEqual(Object.fromEntries(violations), {}, 'no mission broke a coverage or split ops invariant');
  assert.ok((totals.plans ?? 0) >= RUNS * 0.9, 'nearly every mission produced a plan');
  assert.ok((totals.splitAgents ?? 0) > 0 && (totals.cappedAt30 ?? 0) > 0 && (totals.deferredServers ?? 0) > 0, 'the run reached split ops, the 30-tool cap, and the 15-tool limit');
  assert.ok((totals.approvalFreeNonRead ?? 0) > 0, 'the run exercised routed tools that are not read-only');
  assert.equal(totals.approvalPrompts ?? 0, 0, 'in a GRIDLOCK-routed run nothing waits for the owner\'s approval');
  assert.ok((totals.sourceTasks ?? 0) > 0 && (totals.inputsCollected ?? 0) > 0, 'the run exercised Source Scope coverage');
});
