/** Hard-coded MCP tool authority: every agent starts blank and the Mission Commander assigns tools as the mission requires. */
export const MISSION_COMMANDER_ID = 'a1';
export const PLANNING_AGENT_ID = 'a2';
export const COMMAND_AGENT_IDS = [MISSION_COMMANDER_ID, PLANNING_AGENT_ID] as const;

export const COMMAND_TOOL_RULE = 'Every agent starts each mission with no MCP tools. As intake begins, the Mission Commander assigns itself only the connected MCP tools the mission needs, and it releases or reassigns its own tools as the mission requires. When the run starts, it assigns MCP tools to the Planning Agent first and then to each other agent, only from the tools registered for that agent\'s domain and only as many as the task needs. A specialist never sees a tool outside its domain. A revoked grant stays revoked, a blocked registry server is never assigned, and the command agents keep every built-in skill. This rule is hard-coded. Only strict written approval from the repository owner can change or circumvent it.';

export function isCommandAgent(agentId: string): boolean {
  return (COMMAND_AGENT_IDS as readonly string[]).includes(agentId);
}

/** The Mission Commander may assign itself any connected MCP tool. No agent holds an MCP tool before it is assigned. */
export function conductorMaySelfAssign(agentId: string, connectedMcp: boolean): boolean {
  return connectedMcp && agentId === MISSION_COMMANDER_ID;
}

/** Tool-map rows list the enabled agents registered for the tool's domain, plus the Mission Commander, which may assign the tool to itself. */
export function commandMapAgentIds(domainAgentIds: readonly string[], enabledAgentIds: readonly string[]): string[] {
  const enabled = new Set(enabledAgentIds);
  const listed = domainAgentIds.filter(id => enabled.has(id) && id !== MISSION_COMMANDER_ID);
  return [...new Set(enabled.has(MISSION_COMMANDER_ID) ? [...listed, MISSION_COMMANDER_ID] : listed)];
}

/** A mission skill assignment or saved selection cannot remove a command agent's built-in skills. */
export function commandAgentSkillIds<T extends string>(agentId: string, allSkillIds: readonly T[], ordinarySkillIds: readonly T[]): T[] {
  return isCommandAgent(agentId) ? [...allSkillIds] : [...ordinarySkillIds];
}

/**
 * Assignment order. The Mission Commander assigns itself during intake and at any later point. The Planning Agent
 * receives tools when the run starts, before plan acceptance. Every other agent receives tools only after the owner
 * accepts the plan. `eligible` already limits the commander to connected MCP tools and every other agent to its domain.
 */
export function assignmentAllowed(eligible: boolean, planAccepted: boolean, agentId: string, revoked: boolean): boolean {
  if (revoked || !eligible) return false;
  return isCommandAgent(agentId) || planAccepted;
}
