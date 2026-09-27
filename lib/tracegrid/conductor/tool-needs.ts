import type { SplitOps, ToolNeed } from '../governance/split-ops';

type PlannedTask = { agentId: string; toolId: string; sources: readonly string[] };

/** Without strict null checks the inferred run type marks both halves optional. A missing half holds no tools. */
export function recordedSplitOps(value: { first?: string[]; second?: string[] } | undefined): SplitOps | undefined {
  return value ? { first: value.first ?? [], second: value.second ?? [] } : undefined;
}

/**
 * A tool that one of the agent's planned tasks uses is required. A tool serving more requested sources ranks higher,
 * then the tool whose first task comes earlier. A held tool that no task uses anymore is not required.
 */
export function agentToolNeeds(agentId: string, tasks: readonly PlannedTask[], held: readonly string[] = []): ToolNeed[] {
  const own = tasks.filter(task => task.agentId === agentId);
  const coverage = new Map<string, { sources: Set<string>; first: number }>();
  own.forEach((task, index) => {
    const entry = coverage.get(task.toolId) ?? { sources: new Set<string>(), first: index };
    for (const source of task.sources) entry.sources.add(source);
    coverage.set(task.toolId, entry);
  });
  const span = own.length + 1;
  return [
    ...[...coverage].map(([toolId, entry]) => ({ toolId, required: true, necessity: entry.sources.size + (span - entry.first) / span })),
    ...held.filter(toolId => !coverage.has(toolId)).map(toolId => ({ toolId, required: false, necessity: 0 })),
  ];
}
