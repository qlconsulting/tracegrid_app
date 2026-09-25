import { agentContracts } from '../agent-contracts';
import type { SourceId } from '../source-governance';

/** Collectors and signal agents. Validation, planning, and QA are not sent to gather. */
const collectors = agentContracts.filter(contract => contract.sources.length);

export const WIDE_NET_DIRECTIVE = 'Assign one task to every collector or signal agent that can search a source in this mission, and include every in-scope source that agent is designed to search. Do not activate an agent with no overlap. More in-scope sources and signals are better. Gather widely so validation can vet what was collected.';

export type CollectionTask = { agentId: string; toolId: string; task: string; sources: SourceId[] };

export function eligibleCollectors(scope?: { mode?: 'all' | 'selected'; sources?: readonly SourceId[] }) {
  const selected = scope?.mode === 'selected' ? new Set(scope.sources ?? []) : null;
  return collectors.filter(agent => !selected || agent.sources.some(id => selected.has(id)));
}

/** Fill one task per in-scope collector. An agent with no overlap is left out. A missing tool is a gap, not an invented call. */
export function widenCollectionPlan<T extends CollectionTask>(tasks: T[], gaps: string[], scope: { mode?: 'all' | 'selected'; sources?: readonly SourceId[] } | undefined, tools: { id: string; agentIds: string[] }[]) {
  const selected = scope?.mode === 'selected' ? new Set(scope.sources ?? []) : null;
  const next = tasks.map(task => ({ ...task, sources: [...task.sources] }));
  const noted = [...gaps];
  for (const agent of eligibleCollectors(scope)) {
    const covered = (selected ? agent.sources.filter(id => selected.has(id)) : [...agent.sources]) as SourceId[];
    const existing = next.find(task => task.agentId === agent.id);
    if (existing) {
      for (const id of covered) if (!existing.sources.includes(id)) existing.sources.push(id);
      continue;
    }
    if (next.length >= 8) {
      noted.push(`${agent.id} can search in-scope sources, but the plan already has eight tasks.`);
      continue;
    }
    const tool = tools.find(item => item.agentIds.includes(agent.id));
    if (!tool) {
      noted.push(`${agent.lane} can search ${covered.join(', ')}, but no reviewed tool is assigned. No call was invented.`);
      continue;
    }
    next.push({ agentId: agent.id, toolId: tool.id, task: `Search only these mediums: ${covered.join(', ')}. Gather the widest set of sources and signals for later validation.`, sources: covered } as T);
  }
  return { tasks: next, gaps: noted };
}
