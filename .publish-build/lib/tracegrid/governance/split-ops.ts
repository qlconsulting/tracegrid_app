/** Hard-coded per-run MCP tool limit for every agent, and TraceGrid split ops. */
export const AGENT_RUN_TOOL_LIMIT = 15;
export const AGENT_REPLICA_COUNT = 32;
export const SPLIT_OPS_HALF = AGENT_REPLICA_COUNT / 2;
export const SPLIT_OPS_NAME = 'TraceGrid split ops';

export const SPLIT_OPS_RULE = 'Each agent may hold at most 15 MCP tools in a run. When the Mission Conductor or the router finds more than 15 tools for one agent, the list is ordered by how necessary each tool is to mission success and the top 15 are used. Only when more than 15 tools are required for mission success does the Mission Commander direct that agent into TraceGrid split ops: of its 32 replicas, replicas 1 to 16 hold the 15 highest-priority required tools and replicas 17 to 32 hold the next required tools, up to 15. No replica holds more than 15 tools. Required tools beyond those two sets are not assigned and are reported as gaps. This rule is hard-coded. Only strict written approval from the repository owner can change or circumvent it.';

/** A tool found for one agent. `required` means mission success depends on it. `necessity` orders tools with the same `required` value. */
export type ToolNeed = { toolId: string; required: boolean; necessity: number };
/** `first` belongs to replicas 1 to 16 and `second` to replicas 17 to 32. */
export type SplitOps = { first: string[]; second: string[] };
export type ToolAllocation = { toolIds: string[]; splitOps?: SplitOps; unassigned: string[] };

const necessity = (need: ToolNeed) => (Number.isFinite(need.necessity) ? need.necessity : 0);

/** Required tools first, then higher necessity, then tool ID, so the same needs always produce the same order. */
export function rankToolNeeds(needs: readonly ToolNeed[]): ToolNeed[] {
  const strongest = new Map<string, ToolNeed>();
  for (const need of needs) {
    const held = strongest.get(need.toolId);
    if (!held || (need.required && !held.required) || (need.required === held.required && necessity(need) > necessity(held))) strongest.set(need.toolId, need);
  }
  return [...strongest.values()].sort((a, b) => Number(b.required) - Number(a.required) || necessity(b) - necessity(a) || (a.toolId < b.toolId ? -1 : a.toolId > b.toolId ? 1 : 0));
}

export function allocateAgentTools(needs: readonly ToolNeed[]): ToolAllocation {
  const ranked = rankToolNeeds(needs);
  const required = ranked.filter(need => need.required).map(need => need.toolId);
  if (required.length <= AGENT_RUN_TOOL_LIMIT) {
    return { toolIds: ranked.slice(0, AGENT_RUN_TOOL_LIMIT).map(need => need.toolId), unassigned: ranked.slice(AGENT_RUN_TOOL_LIMIT).map(need => need.toolId) };
  }
  const first = required.slice(0, AGENT_RUN_TOOL_LIMIT);
  const second = required.slice(AGENT_RUN_TOOL_LIMIT, AGENT_RUN_TOOL_LIMIT * 2);
  const kept = new Set([...first, ...second]);
  return { toolIds: [...first, ...second], splitOps: { first, second }, unassigned: ranked.map(need => need.toolId).filter(id => !kept.has(id)) };
}

/** Without split ops an agent's 32 replicas share its tools. Under split ops each half opens at most 16 replicas, only on its own tools. */
export function replicaRoom(openReplicaToolIds: readonly string[], toolId: string, splitOps?: SplitOps): number {
  if (!splitOps) return Math.max(0, AGENT_REPLICA_COUNT - openReplicaToolIds.length);
  const half = splitOps.first.includes(toolId) ? splitOps.first : splitOps.second.includes(toolId) ? splitOps.second : null;
  if (!half) return 0;
  return Math.max(0, SPLIT_OPS_HALF - openReplicaToolIds.filter(id => half.includes(id)).length);
}

/** Why an agent's run assignment breaks the rule, or null when it complies. */
export function toolAssignmentViolation(toolIds: readonly string[], splitOps?: SplitOps): string | null {
  if (new Set(toolIds).size !== toolIds.length) return 'An agent run assignment lists the same tool twice.';
  if (!splitOps) return toolIds.length <= AGENT_RUN_TOOL_LIMIT ? null : `An agent may hold at most ${AGENT_RUN_TOOL_LIMIT} MCP tools in a run. More required tools need ${SPLIT_OPS_NAME}.`;
  if (toolIds.length <= AGENT_RUN_TOOL_LIMIT) return `${SPLIT_OPS_NAME} is used only when more than ${AGENT_RUN_TOOL_LIMIT} tools are required.`;
  if (splitOps.first.length !== AGENT_RUN_TOOL_LIMIT || !splitOps.second.length || splitOps.second.length > AGENT_RUN_TOOL_LIMIT) return `Under ${SPLIT_OPS_NAME}, replicas 1 to 16 hold ${AGENT_RUN_TOOL_LIMIT} tools and replicas 17 to 32 hold 1 to ${AGENT_RUN_TOOL_LIMIT}.`;
  const halves = [...splitOps.first, ...splitOps.second];
  if (new Set(halves).size !== halves.length || halves.length !== toolIds.length || halves.some(id => !toolIds.includes(id))) return `Under ${SPLIT_OPS_NAME}, the two replica halves hold separate tools that together make up the agent's run assignment.`;
  return null;
}

export function splitOpsDirective(agentName: string, splitOps: SplitOps): string {
  return `Mission Commander directive: ${agentName} runs in ${SPLIT_OPS_NAME}. Replicas 1 to 16 use ${splitOps.first.length} tools and replicas 17 to 32 use the other ${splitOps.second.length}. No replica holds more than ${AGENT_RUN_TOOL_LIMIT} tools.`;
}
