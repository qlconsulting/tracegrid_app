import { agentContracts } from '../agent-contracts';
import { narrowCollectionRequested } from '../narrow-collection';
import { isExternalCollector } from './source-handoff';
import type { SourceId } from '../source-governance';

export { narrowCollectionRequested };

/** Collectors and signal agents. Validation, planning, and QA are not sent to gather. */
const collectors = agentContracts.filter(contract => isExternalCollector(contract.id) && contract.sources.length);

export const WIDE_NET_DIRECTIVE = 'Assign one task to every collector or signal agent that can search a source in this mission, and include every in-scope source that agent is designed to search. Do not activate an agent with no overlap. More in-scope sources and signals are better. Gather widely so validation can vet what was collected.';

export type CollectionTask = { agentId: string; toolId: string; task: string; sources: SourceId[] };
type WebTool = { id: string; agentIds: string[]; providerId?: string; name?: string };

/** A proxy, a sensitive site, or a page that is hard to negotiate uses Notte. Everything else uses rtrvr. */
export function prefersNotte(text: string) {
  return /\b(prox(?:y|ies)|sensitive sites?|hard(?:er)? to navigate|negotiat(?:e|ion))\b/i.test(text);
}

function matches(tool: WebTool, id: string) {
  return tool.providerId === id || tool.id === id || `${tool.providerId ?? ''} ${tool.id} ${tool.name ?? ''}`.toLowerCase().includes(id.toLowerCase());
}

/** rtrvr cloud collection is the primary web reader. Notte is the backup and the reader for a hard or proxied page. */
export function primaryWebTool<T extends WebTool>(tools: T[], text = ''): T | undefined {
  const listed = tools.filter(tool => tool.agentIds.includes('a3'));
  const cloud = listed.find(tool => matches(tool, 'rtrvr-mcp') || /cloud_scrape/i.test(`${tool.providerId ?? ''} ${tool.id} ${tool.name ?? ''}`));
  const rtrvr = cloud ?? listed.find(tool => matches(tool, 'rtrvr'));
  const notte = listed.find(tool => matches(tool, 'notte'));
  if (prefersNotte(text)) return notte ?? rtrvr;
  return rtrvr ?? listed.find(tool => !matches(tool, 'notte')) ?? notte;
}

/** The failed tool is not used again. A web failure prefers the other of rtrvr and Notte. */
export function alternateCollectorTool<T extends WebTool>(tools: T[], agentId: string, failedToolId: string): T | undefined {
  const listed = tools.filter(tool => tool.agentIds.includes(agentId) && tool.id !== failedToolId);
  if (!listed.length) return undefined;
  if (agentId !== 'a3') return listed[0];
  const failed = tools.find(tool => tool.id === failedToolId);
  if (failed && matches(failed, 'rtrvr')) return listed.find(tool => matches(tool, 'notte')) ?? listed[0];
  if (failed && matches(failed, 'notte')) return listed.find(tool => matches(tool, 'rtrvr')) ?? listed[0];
  return listed[0];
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
