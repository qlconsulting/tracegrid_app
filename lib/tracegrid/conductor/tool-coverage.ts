import { agentContract, agentContracts } from '../agent-contracts';
import { missionToolContainmentViolation, type ContainedTool } from '../governance/mission-tool-containment';
import { AGENT_RUN_TOOL_LIMIT, SPLIT_OPS_NAME } from '../governance/split-ops';
import { housekeeping } from '../gridlock/binding';
import type { GridlockRouting } from '../gridlock/planner';
import { collectionRank, SOURCE_LABELS, VAGUE_SOURCES, type SourceReach } from '../gridlock/source-scope';
import { tokens } from '../gridlock/text';
import type { RuntimeState } from '../runtime/persistence-types';
import type { SourceId } from '../source-governance';
import { applyExternalSearchDirective, EXTERNAL_SEARCH_DIRECTIVE, isExternalCollector } from './source-handoff';
import { readerRank } from './wide-net';

export const TOOL_COVERAGE_NAME = 'GRIDLOCK tool coverage';
export const TOOL_COVERAGE_RULE = `${TOOL_COVERAGE_NAME}: after you propose, TraceGrid adds one task for each other relevant MCP server GRIDLOCK routed to each proposed agent, then that agent's next most necessary routed tools until it holds ${AGENT_RUN_TOOL_LIMIT}. When an agent needs more than ${AGENT_RUN_TOOL_LIMIT} required servers, it enters ${SPLIT_OPS_NAME}. A tool GRIDLOCK routed runs without a separate approval, whatever its effect, unless mission tool containment refuses it. A tool GRIDLOCK did not route runs only when you propose it, and if it is not read-only it also needs the owner's exact-task approval.`;

export const SOURCE_COVERAGE_NAME = 'GRIDLOCK source coverage';
export const SOURCE_SCOPE_RULE = `Source Scope: each tool lists the intake inputs it collects (sources) and its reach. A direct tool is built for that platform or source class. A broad tool is a general web collector, such as rtrvr, Notte, CustomJS or Search1API. Assign each selected input to a tool that lists it for an agent whose contract searches it, direct tools first. Vague inputs (Intelligence reports, Think tanks, Web, US and foreign government releases, Media & industry journals) also use a broad web collector. ${SOURCE_COVERAGE_NAME}: after you propose, TraceGrid adds a task for any selected input that no task's tool collects.`;

/** A server is required for mission success when GRIDLOCK bound it in one of these categories. Candidate categories are relevant only. */
const REQUIRED_PRIORITIES = new Set(['primary', 'secondary', 'coverage']);
const SPLIT_OPS_CAPACITY = 2 * AGENT_RUN_TOOL_LIMIT;
const COVERAGE_LINE = `${TOOL_COVERAGE_NAME} · `;
const SOURCE_LINE = `${SOURCE_COVERAGE_NAME} · `;

/**
 * A planning catalog tool. `purpose` is its Mission Tool Map capability. `category` is its Abstract MCP Category, present only
 * when GRIDLOCK routed the tool for this run. `sources` and `reach` are its Source Scope row values.
 */
export type CoverageTool = { id: string; name?: string; provider?: string; providerId?: string; purpose?: string; category?: string; effect?: string; agentIds: readonly string[]; sources?: readonly SourceId[]; reach?: SourceReach };
export type CoverageCatalog = { tools: readonly CoverageTool[]; gridlock?: Pick<GridlockRouting, 'categories'> & Partial<Pick<GridlockRouting, 'sources'>> };
/** A tool TraceGrid can call, by the MCP server or API connection it belongs to. */
export type CallableTool = { server: string; remoteName: string };
export type CoverageTask = { agentId: string; toolId: string; task: string; sources: SourceId[]; duty?: 'search' | 'extract'; sourceRef?: string; coverage?: true };
export type CoveragePlan = { tasks: CoverageTask[]; gaps: string[]; blockers: string[] };
export type AgentCoverage = {
  agentId: string;
  /** Collection tools this agent may run without approval (GRIDLOCK-routed, or read-only), and the servers they belong to. */
  relevantTools: number; relevantServers: number;
  /** The proposal's own tools plus one tool for each other server in a resolved category. More than 15 starts split ops. */
  required: number;
  toolIds: string[]; exercisedServers: number; splitOps: boolean;
  /** Required servers beyond the 30 tools split ops holds, by the tool that would have run each. */
  unassigned: string[];
  /** Relevant servers that are not required and did not fit in 15 tools. */
  deferred: string[];
  /** Tools GRIDLOCK did not route that are not read-only. They run only when proposed and approved as exact tasks. */
  approval: string[];
  /** Tools TraceGrid mission tool containment refuses for a mission worker. */
  refused: string[];
  /** Read-only tools GRIDLOCK did not route in a routed run. Coverage does not add them; a proposal may still name them. */
  unrouted: string[];
};

/** The tools GRIDLOCK routed for this run, which run without exact-task approval. */
export function gridlockRoutedIds(catalog: CoverageCatalog): string[] {
  return catalog.tools.filter(tool => tool.category !== undefined).map(tool => tool.id);
}

export function callableTools(state: Pick<RuntimeState, 'tools' | 'connections'>): Map<string, CallableTool> {
  const connections = new Map(state.connections.map(connection => [connection.id, connection]));
  const callable = new Map<string, CallableTool>();
  for (const tool of state.tools) {
    const connection = connections.get(tool.connectionId);
    if (connection) callable.set(tool.id, { server: connection.providerId ?? connection.id, remoteName: tool.remoteName });
  }
  return callable;
}

const GENERIC = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'this', 'that', 'these', 'those', 'are', 'was', 'were', 'all', 'any', 'get', 'set', 'use', 'using', 'via', 'per', 'its', 'our', 'their', 'than', 'then', 'about', 'each', 'every', 'only', 'not', 'but', 'can', 'may', 'will', 'has', 'have', 'who', 'what', 'when', 'where', 'which', 'how', 'out', 'new', 'more', 'most', 'other', 'some', 'such', 'also', 'list', 'search', 'find', 'tool', 'data', 'mcp', 'api', 'server']);
const terms = (text: string) => new Set(tokens(text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_:./]+/g, ' ')).filter(word => word.length > 2 && !GENERIC.has(word)));
const shared = (wanted: ReadonlySet<string>, text: string) => [...terms(text)].filter(word => wanted.has(word)).length;

type Candidate = { tool: CoverageTool; server: string; required: boolean; inputs: number; rank: number; relevance: number; read: boolean; reader: number; order: number };
/** Required categories first, then tools that collect selected inputs, GRIDLOCK's category order, the mission's own words, free reads, page readers, and catalog order. */
const byNecessity = (left: Candidate, right: Candidate) =>
  Number(right.required) - Number(left.required) || right.inputs - left.inputs || left.rank - right.rank || right.relevance - left.relevance || Number(right.read) - Number(left.read) || right.reader - left.reader || left.order - right.order;

// The Mission Tool Map capability says which general reader is primary and which is the backup.
const readerRole = (tool: CoverageTool) => /\bprimary\b/i.test(tool.purpose ?? '') ? 2 : /\b(backup|fallback)\b/i.test(tool.purpose ?? '') ? 0 : 1;
/** The highest-scoring option by the given keys, compared in order. Ties keep catalog order. */
function best<T>(options: readonly T[], keys: (option: T) => number[]): T | undefined {
  let chosen: T | undefined;
  let top: number[] = [];
  for (const option of options) {
    const score = keys(option);
    const index = score.findIndex((value, position) => value !== top[position]);
    if (chosen === undefined || (index >= 0 && score[index] > top[index])) { chosen = option; top = score; }
  }
  return chosen;
}

const named = (tools: readonly CoverageTool[], limit = 6) =>
  `${tools.slice(0, limit).map(tool => `${tool.name ?? tool.id}${tool.provider ? ` (${tool.provider})` : ''}`).join(', ')}${tools.length > limit ? ` and ${tools.length - limit} more` : ''}`;

/** The proposal without GRIDLOCK tool and source coverage: what a planner may revise. */
export function proposalOnly<P extends CoveragePlan>(plan: P): P {
  return { ...plan, tasks: plan.tasks.filter(task => !task.coverage), gaps: plan.gaps.filter(gap => !gap.startsWith(COVERAGE_LINE) && !gap.startsWith(SOURCE_LINE)) };
}

type SourceChoice = { tool: CoverageTool; agentId: string; order: number };
/**
 * Source Scope coverage: every selected input a designed collector searches gets a task on a tool whose map row lists it,
 * direct tools first. A vague input also gets a broad general web collector. An input no usable tool collects is reported.
 */
function sourceCoverage(proposal: readonly CoverageTask[], catalog: CoverageCatalog, usable: (tool: CoverageTool) => boolean, rankOf: (tool: CoverageTool) => number, wanted: ReadonlySet<string>, request: string, agentName: (agentId: string) => string): { tasks: CoverageTask[]; gap?: string } {
  const selected = (catalog.gridlock?.sources ?? []).map(entry => entry.source);
  if (!selected.length) return { tasks: [] };
  const toolOf = new Map(catalog.tools.map(tool => [tool.id, tool]));
  const reachOf = (tool: CoverageTool | undefined) => tool?.reach ?? 'direct';
  const chosen: { choice: SourceChoice; sources: SourceId[] }[] = [];
  const tasked = new Set(proposal.map(task => task.agentId));
  const missing: string[] = [];
  for (const source of selected) {
    const designed = agentContracts.filter(contract => isExternalCollector(contract.id) && contract.sources.includes(source)).map(contract => contract.id);
    if (!designed.length) continue;
    const collects = (toolId: string, reach?: SourceReach) => Boolean(toolOf.get(toolId)?.sources?.includes(source)) && (!reach || reachOf(toolOf.get(toolId)) === reach);
    const held = (reach?: SourceReach) => proposal.some(task => task.sources.includes(source) && collects(task.toolId, reach)) || chosen.some(entry => entry.sources.includes(source) && collects(entry.choice.tool.id, reach));
    const needs: (SourceReach | undefined)[] = VAGUE_SOURCES.includes(source) ? ['broad', 'direct'] : [undefined];
    for (const reach of needs) {
      if (held(reach)) continue;
      const options = catalog.tools.flatMap((tool, order): SourceChoice[] => {
        if (!tool.sources?.includes(source) || (reach && reachOf(tool) !== reach) || !usable(tool)) return [];
        const agents = designed.filter(id => tool.agentIds.includes(id));
        return agents.length ? [{ tool, order, agentId: agents.find(id => tasked.has(id)) ?? agents[0] }] : [];
      });
      const pick = best(options, option => [Number(reachOf(option.tool) === 'direct'), Number(tasked.has(option.agentId)), -rankOf(option.tool), shared(wanted, `${option.tool.name ?? ''} ${option.tool.purpose ?? ''}`), readerRole(option.tool), collectionRank(option.tool.name ?? option.tool.id), readerRank(option.tool), Number(option.tool.effect === 'read')]);
      if (!pick) {
        if (reach !== 'direct') missing.push(`${SOURCE_LABELS[source]}${reach === 'broad' ? ' (no broad web collector)' : ''} for ${designed.map(agentName).join(' or ')}`);
        continue;
      }
      const existing = chosen.find(entry => entry.choice.agentId === pick.agentId && entry.choice.tool.id === pick.tool.id);
      if (existing) existing.sources.push(source);
      else chosen.push({ choice: pick, sources: [source] });
      tasked.add(pick.agentId);
    }
  }
  const tasks = chosen.map(({ choice, sources }) => {
    const assignment = (proposal.find(task => task.agentId === choice.agentId)?.task ?? request).replace(EXTERNAL_SEARCH_DIRECTIVE, '').trim();
    return { agentId: choice.agentId, toolId: choice.tool.id, sources: [...sources], coverage: true as const,
      task: `${SOURCE_COVERAGE_NAME}: collect ${sources.map(source => SOURCE_LABELS[source]).join(', ')} with ${choice.tool.name ?? choice.tool.id}${choice.tool.provider ? ` on ${choice.tool.provider}` : ''}. ${assignment}`.slice(0, 2999 - EXTERNAL_SEARCH_DIRECTIVE.length) };
  });
  return { tasks: applyExternalSearchDirective(tasks), ...(missing.length ? { gap: `${SOURCE_LINE}No connected tool in the Mission Tool Map collects ${missing.join('; ')}.`.slice(0, 2000) } : {}) };
}

/**
 * First gives each selected Source Scope input a task on a tool that collects it (see `sourceCoverage`); those tasks count
 * as required. Then gives every tasked agent one task on each other relevant MCP server GRIDLOCK routed for it, then its
 * next most necessary tools until it holds 15. Only when more than 15 servers in resolved categories are required does the
 * agent reach TraceGrid split ops, which holds 30; required servers beyond that are reported, never dropped silently.
 * Coverage tasks follow their agent's proposal tasks and keep its first task's assignment; their sources are the inputs the
 * tool lists that the agent searches, or the first task's sources when the tool lists none. A proposal task on a catalog
 * tool TraceGrid cannot call is removed; a tool outside the catalog is left for plan validation to refuse. Running it again
 * on its own output returns the same plan.
 */
export function enforceToolCoverage<P extends CoveragePlan>(plan: P, catalog: CoverageCatalog, callable: ReadonlyMap<string, CallableTool>, request: string, agentName: (agentId: string) => string = agentId => agentId): { plan: P; coverage: AgentCoverage[] } {
  const base = proposalOnly(plan);
  if (base.blockers.length || !base.tasks.length) return { plan: base, coverage: [] };
  const toolName = (id: string) => catalog.tools.find(tool => tool.id === id) ?? { id, agentIds: [] };
  const gaps = [...base.gaps];
  // Only a catalog tool listed for the task's agent is removed. Any other tool is left for plan validation to refuse.
  const uncallable = base.tasks.filter(task => !callable.has(task.toolId) && catalog.tools.some(tool => tool.id === task.toolId && tool.agentIds.includes(task.agentId)));
  const removed = [...new Set(uncallable.map(task => task.toolId))];
  // This note records a change to the proposal itself, so it is not a coverage line and stays when coverage runs again.
  const note = `${TOOL_COVERAGE_NAME} removed the task on ${named(removed.map(toolName))}: TraceGrid cannot call ${removed.length === 1 ? 'it' : 'them'}. A reference lookup is read from the agent's instructions, not run as a task.`.slice(0, 2000);
  if (removed.length && !gaps.includes(note)) gaps.push(note);
  const proposal = base.tasks.filter(task => !uncallable.includes(task));
  if (!proposal.length) return { plan: { ...base, tasks: [], gaps, blockers: ['No task in this proposal uses a tool TraceGrid can call. Discuss the plan to choose a connected tool.'] }, coverage: [] };
  const levels = new Map((catalog.gridlock?.categories ?? []).map((entry, index) => [entry.category as string, { rank: index, required: REQUIRED_PRIORITIES.has(entry.priority) }]));
  // In a GRIDLOCK-routed run coverage adds only routed tools. With no routing at all, it adds only read-only tools.
  const routedRun = catalog.gridlock !== undefined;
  const wanted = terms(request);
  const refusedFor = (tool: CoverageTool, remoteName: string) => missionToolContainmentViolation('worker', { providerId: tool.providerId, remoteName, title: tool.name, effect: (tool.effect ?? 'unknown') as ContainedTool['effect'] }) !== null;
  const usable = (tool: CoverageTool) => {
    const target = callable.get(tool.id);
    return Boolean(target) && !housekeeping(tool.name ?? '') && !housekeeping(target!.remoteName) && !refusedFor(tool, target!.remoteName) && (routedRun ? tool.category !== undefined : tool.effect === 'read');
  };
  const bySource = sourceCoverage(proposal, catalog, usable, tool => levels.get(tool.category ?? '')?.rank ?? levels.size, wanted, request, agentName);
  if (bySource.gap) gaps.push(bySource.gap);
  const planned = [...proposal, ...bySource.tasks];
  const selected = new Set((catalog.gridlock?.sources ?? []).map(entry => entry.source));
  const coverage: AgentCoverage[] = [];
  const added = new Map<string, CoverageTask[]>();
  for (const agentId of new Set(planned.map(task => task.agentId))) {
    const own = planned.filter(task => task.agentId === agentId);
    const plannedIds = [...new Set(own.map(task => task.toolId))];
    const serverOf = (id: string) => callable.get(id)?.server ?? id;
    const exercised = new Set(plannedIds.map(serverOf));
    const searches = new Set(agentContract(agentId).sources);
    const listed = catalog.tools.flatMap((tool, order) => {
      const target = callable.get(tool.id);
      if (!target || !tool.agentIds.includes(agentId) || plannedIds.includes(tool.id) || housekeeping(tool.name ?? '') || housekeeping(target.remoteName)) return [];
      return [{ tool, order, server: target.server, refused: refusedFor(tool, target.remoteName) }];
    });
    // Containment applies whatever the routing. A tool GRIDLOCK routed runs without approval; any other runs freely only when read-only.
    const refused = listed.filter(item => item.refused).map(item => item.tool);
    const allowed = listed.filter(item => !item.refused);
    const approval = allowed.filter(item => item.tool.category === undefined && item.tool.effect !== 'read').map(item => item.tool);
    const unrouted = routedRun ? allowed.filter(item => item.tool.category === undefined && item.tool.effect === 'read').map(item => item.tool) : [];
    const candidates = allowed.filter(item => routedRun ? item.tool.category !== undefined : item.tool.effect === 'read').map(({ tool, order, server }): Candidate => {
      const level = levels.get(tool.category ?? '');
      return { tool, server, required: Boolean(level?.required), inputs: (tool.sources ?? []).filter(source => selected.has(source) && searches.has(source)).length, rank: level?.rank ?? levels.size, relevance: shared(wanted, `${tool.name ?? ''} ${tool.purpose ?? ''}`), read: tool.effect === 'read', reader: readerRank(tool), order };
    }).sort(byNecessity);
    // A server's lead is its most necessary tool, so a server with any tool in a resolved category is required.
    const leads = new Map<string, Candidate>();
    for (const candidate of candidates) if (!exercised.has(candidate.server) && !leads.has(candidate.server)) leads.set(candidate.server, candidate);
    const requiredLeads = [...leads.values()].filter(lead => lead.required);
    const optionalLeads = [...leads.values()].filter(lead => !lead.required);
    const required = plannedIds.length + requiredLeads.length;
    const split = required > AGENT_RUN_TOOL_LIMIT;
    const chosen = split
      ? requiredLeads.slice(0, Math.max(0, SPLIT_OPS_CAPACITY - plannedIds.length))
      : [...requiredLeads, ...optionalLeads, ...candidates.filter(candidate => leads.get(candidate.server) !== candidate)].slice(0, Math.max(0, AGENT_RUN_TOOL_LIMIT - plannedIds.length));
    const chosenIds = new Set(chosen.map(candidate => candidate.tool.id));
    const unassigned = requiredLeads.filter(lead => !chosenIds.has(lead.tool.id)).map(lead => lead.tool);
    const deferred = optionalLeads.filter(lead => !chosenIds.has(lead.tool.id)).map(lead => lead.tool);
    // A coverage task keeps its agent's first proposal task: that assignment and, unless the tool lists inputs the agent searches, its sources.
    const lead = proposal.find(task => task.agentId === agentId);
    const assignment = (lead?.task ?? request).replace(EXTERNAL_SEARCH_DIRECTIVE, '').trim();
    const leadSources = lead?.sources ?? own[0].sources;
    const sourcesFor = (tool: CoverageTool) => {
      const inputs = (tool.sources ?? []).filter(source => searches.has(source) && (!selected.size || selected.has(source)));
      return inputs.length ? inputs : [...leadSources];
    };
    added.set(agentId, applyExternalSearchDirective(chosen.map(({ tool }) => ({
      agentId, toolId: tool.id, sources: sourcesFor(tool), coverage: true as const,
      task: `${TOOL_COVERAGE_NAME}: use ${tool.name ?? tool.id}${tool.provider ? ` on ${tool.provider}` : ''} for the same assignment. ${assignment}`.slice(0, 2999 - EXTERNAL_SEARCH_DIRECTIVE.length),
    }))));
    const toolIds = [...plannedIds, ...chosen.map(candidate => candidate.tool.id)];
    const relevantServers = new Set([...candidates.map(candidate => candidate.server), ...exercised]).size;
    const exercisedServers = new Set(toolIds.map(serverOf)).size;
    coverage.push({ agentId, relevantTools: candidates.length + plannedIds.length, relevantServers, required, toolIds, exercisedServers, splitOps: toolIds.length > AGENT_RUN_TOOL_LIMIT, unassigned: unassigned.map(tool => tool.id), deferred: deferred.map(tool => tool.id), approval: approval.map(tool => tool.id), refused: refused.map(tool => tool.id), unrouted: unrouted.map(tool => tool.id) });
    const name = agentName(agentId);
    const clauses = [`${name} runs ${toolIds.length} tool${toolIds.length === 1 ? '' : 's'} on ${exercisedServers} of ${relevantServers} relevant server${relevantServers === 1 ? '' : 's'}.`];
    if (split) clauses.push(`${required} are required, more than ${AGENT_RUN_TOOL_LIMIT}, so it runs in ${SPLIT_OPS_NAME}: ${AGENT_RUN_TOOL_LIMIT} tools on replicas 1 to 16 and ${toolIds.length - AGENT_RUN_TOOL_LIMIT} on replicas 17 to 32.`);
    if (unassigned.length) clauses.push(`Required but beyond the ${SPLIT_OPS_CAPACITY} tools ${SPLIT_OPS_NAME} holds: ${named(unassigned)}.`);
    if (deferred.length) clauses.push(`Not run because ${name} already holds ${AGENT_RUN_TOOL_LIMIT} tools: ${named(deferred)}.`);
    if (approval.length) clauses.push(`Not routed by GRIDLOCK and not read-only, so ${approval.length === 1 ? 'it runs' : 'they run'} only if you ask for ${approval.length === 1 ? 'it' : 'them'} and approve each task: ${named(approval)}.`);
    if (unrouted.length) clauses.push(`Not routed by GRIDLOCK for this run, so not added: ${named(unrouted)}.`);
    if (refused.length) clauses.push(`Refused by TraceGrid mission tool containment: ${named(refused)}.`);
    gaps.push(`${COVERAGE_LINE}${clauses.join(' ')}`.slice(0, 2000));
  }
  // Each agent's source and coverage tasks follow its last proposal task; an agent only source coverage tasked comes last.
  const after = (agentId: string) => [...bySource.tasks.filter(task => task.agentId === agentId), ...(added.get(agentId) ?? [])];
  const last = new Map(proposal.map((task, index) => [task.agentId, index]));
  const tasks = proposal.flatMap((task, index) => last.get(task.agentId) === index ? [task, ...after(task.agentId)] : [task]);
  for (const agentId of new Set(bySource.tasks.map(task => task.agentId))) if (!last.has(agentId)) tasks.push(...after(agentId));
  return { plan: { ...base, tasks, gaps } as P, coverage };
}

/** Tools coverage would add now that an accepted plan lacks, such as a server connected after acceptance. The plan is not changed. */
export function coverageDrift(plan: CoveragePlan, catalog: CoverageCatalog, callable: ReadonlyMap<string, CallableTool>, request: string, agentName: (agentId: string) => string = agentId => agentId): string[] {
  const held = new Set(plan.tasks.map(task => `${task.agentId} ${task.toolId}`));
  return enforceToolCoverage(plan, catalog, callable, request, agentName).coverage.flatMap(entry => {
    const missing = entry.toolIds.filter(id => !held.has(`${entry.agentId} ${id}`)).map(id => catalog.tools.find(tool => tool.id === id) ?? { id, agentIds: [] });
    return missing.length ? [`${COVERAGE_LINE}${agentName(entry.agentId)} gained ${named(missing)} after this plan was accepted. ${missing.length === 1 ? 'It runs' : 'They run'} only after you replan.`.slice(0, 2000)] : [];
  });
}
