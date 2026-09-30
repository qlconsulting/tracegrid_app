/** Hard-coded MCP tool authority: every agent starts blank and the Mission Commander assigns tools as the mission requires. */
export const MISSION_COMMANDER_ID = 'a1';
export const PLANNING_AGENT_ID = 'a2';
export const COMMAND_AGENT_IDS = [MISSION_COMMANDER_ID, PLANNING_AGENT_ID] as const;

export const COMMAND_TOOL_RULE = 'The Mission Commander and the Planning Agent are enabled for every mission-eligible connected TraceGrid MCP tool and reviewed catalog API operation and every built-in skill. Provider account, credit, usage, billing, quota, credential and account-setting tools are administrator-only: no command-agent entitlement, mission assignment, saved grant or task approval delegates them to a user or worker. Other agents keep the tools and skills specified for them. During execution, the Mission Commander may task another agent with a connected MCP tool or reviewed catalog API operation when the commander deems that necessary. This rule is hard-coded. Only strict written approval from the repository owner can change or circumvent it.';

export function isCommandAgent(agentId: string): boolean {
  return (COMMAND_AGENT_IDS as readonly string[]).includes(agentId);
}

/** Connected MCP and reviewed API capabilities stay enabled for command agents. */
export function commandAgentHoldsMcp(agentId: string, connectedMcp: boolean): boolean {
  return connectedMcp && isCommandAgent(agentId);
}

/** The lock's original name. Command agents hold mission-eligible connected tools. */
export function conductorMaySelfAssign(agentId: string, connectedMcp: boolean): boolean {
  return commandAgentHoldsMcp(agentId, connectedMcp);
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
 * During an accepted run, the commander's assignment of a connected MCP or reviewed API capability is the decision that the specialist needs it.
 * Command agents already hold those tools. A revoked specialist grant stays revoked.
 */
export function assignmentAllowed(eligible: boolean, planAccepted: boolean, agentId: string, revoked: boolean): boolean {
  if (revoked || !eligible) return false;
  return isCommandAgent(agentId) || planAccepted;
}
