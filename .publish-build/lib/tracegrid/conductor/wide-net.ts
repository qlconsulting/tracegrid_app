import { agentContracts } from '../agent-contracts';
import { housekeeping } from '../gridlock/binding';
import { narrowCollectionRequested } from '../narrow-collection';
import { isExternalCollector } from './source-handoff';
import type { SourceId } from '../source-governance';

export { narrowCollectionRequested };

/** Collectors and signal agents. Validation, planning, and QA are not sent to gather. */
const collectors = agentContracts.filter(contract => isExternalCollector(contract.id) && contract.sources.length);

export const WIDE_NET_DIRECTIVE = 'Assign one task to every collector or signal agent that can search a source in this mission, and include every in-scope source that agent is designed to search. Do not activate an agent with no overlap. More in-scope sources and signals are better. Gather widely so validation can vet what was collected.';

export type CollectionTask = { agentId: string; toolId: string; task: string; sources: SourceId[] };
/** A catalog tool. `purpose` is its Mission Tool Map capability text and `category` its Abstract MCP Category. */
type WebTool = { id: string; agentIds: string[]; providerId?: string; name?: string; purpose?: string; category?: string };

const HARD_PAGE = /\b(prox(?:y|ies)|sensitive sites?|hard(?:er)? to navigate|negotiat(?:e|ion))\b/i;

/** A task that names a proxy, a sensitive site, or a page that is hard to negotiate needs a hard-page reader. */
export function needsHardPageReader(text: string) {
  return HARD_PAGE.test(text);
}

// A web tool's role is read from its capability text in the Mission Tool Map, so the table decides which reader is primary.
const role = (tool: WebTool) => /\bprimary\b/i.test(tool.purpose ?? '') ? 2 : /\b(backup|fallback)\b/i.test(tool.purpose ?? '') ? 0 : 1;
const server = (tool: WebTool) => tool.providerId ?? tool.id;

/** Page readers first, hosted runs before signed-in browser tabs, and account, setup and listing tools last. */
export function readerRank(tool: Pick<WebTool, 'id' | 'name'>): number {
  const name = (tool.name ?? tool.id).toLowerCase();
  let rank = /scrape|crawl|extract|read|fetch|page|search/.test(name) ? 2 : 0;
  if (/cloud|hosted/.test(name)) rank += 1;
  if (/(^|[_\s-])(tabs?|devices?)($|[_\s-])/.test(name)) rank -= 1;
  if (housekeeping(name) || /(^|[_\s-])(list|manage|trigger|schedule|replay|skills?|profiles?|files?|auth|screenshot|executions?|results)($|[_\s-])/.test(name)) rank -= 3;
  return rank;
}

/** The highest-ranked tool by the given keys, compared in order. Ties keep catalog order, which follows GRIDLOCK's routing. */
function best<T extends WebTool>(tools: T[], keys: (tool: T) => number[]): T | undefined {
  let chosen: T | undefined;
  let top: number[] = [];
  for (const tool of tools) {
    const score = keys(tool);
    const index = score.findIndex((value, position) => value !== top[position]);
    if (!chosen || (index >= 0 && score[index] > top[index])) { chosen = tool; top = score; }
  }
  return chosen;
}

/** The web collector's reader: the tool the map calls primary, or a hard-page reader when the task needs one. */
export function primaryWebTool<T extends WebTool>(tools: T[], text = ''): T | undefined {
  const hard = needsHardPageReader(text);
  return best(tools.filter(tool => tool.agentIds.includes('a3')), tool => [hard ? Number(HARD_PAGE.test(tool.purpose ?? '')) : 0, role(tool), readerRank(tool)]);
}

/** The failed tool is not used again. The next run prefers the same category on a different server, in the other role. */
export function alternateCollectorTool<T extends WebTool>(tools: T[], agentId: string, failedToolId: string): T | undefined {
  const listed = tools.filter(tool => tool.agentIds.includes(agentId) && tool.id !== failedToolId);
  const failed = tools.find(tool => tool.id === failedToolId);
  if (!failed) return listed[0];
  const other = 2 - role(failed);
  return best(listed, tool => [Number(!failed.category || tool.category === failed.category), Number(server(tool) !== server(failed)), Number(role(failed) !== 1 && role(tool) === other), readerRank(tool)]);
}

export function eligibleCollectors(scope?: { mode?: 'all' | 'selected'; sources?: readonly SourceId[] }) {
  const selected = scope?.mode === 'selected' ? new Set(scope.sources ?? []) : null;
  return collectors.filter(agent => !selected || agent.sources.some(id => selected.has(id)));
}

/** Fill one task per in-scope collector. An agent with no overlap is left out. A missing tool is a gap, not an invented call. */
export function widenCollectionPlan<T extends CollectionTask>(tasks: T[], gaps: string[], scope: { mode?: 'all' | 'selected'; sources?: readonly SourceId[] } | undefined, tools: WebTool[], request = '') {
  const selected = scope?.mode === 'selected' ? new Set(scope.sources ?? []) : null;
  const narrow = narrowCollectionRequested(request);
  const next = tasks.map(task => ({ ...task, sources: [...task.sources] }));
  const noted = [...gaps];
  let heldNarrow = false;
  for (const agent of eligibleCollectors(scope)) {
    const covered = (selected ? agent.sources.filter(id => selected.has(id)) : [...agent.sources]) as SourceId[];
    const existing = next.find(task => task.agentId === agent.id);
    const tool = agent.id === 'a3' ? primaryWebTool(tools, existing?.task ?? '') : tools.find(item => item.agentIds.includes(agent.id));
    if (existing) {
      for (const id of covered) if (!existing.sources.includes(id)) existing.sources.push(id);
      if (tool && agent.id === 'a3') existing.toolId = tool.id;
      continue;
    }
    if (narrow) {
      heldNarrow = true;
      continue;
    }
    if (next.length >= 8) {
      noted.push(`${agent.id} can search in-scope sources, but the plan already has eight tasks.`);
      continue;
    }
    if (!tool) {
      noted.push(`${agent.lane} can search ${covered.join(', ')}, but no reviewed tool is assigned. No call was invented.`);
      continue;
    }
    next.push({ agentId: agent.id, toolId: tool.id, task: `Search only these mediums: ${covered.join(', ')}. Gather the widest set of sources and signals for later validation.`, sources: covered } as T);
  }
  if (heldNarrow) noted.push('Narrow request. Collection stays with the agents already proposed. No extra collector was added.');
  return { tasks: next, gaps: noted };
}
