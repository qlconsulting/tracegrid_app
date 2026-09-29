import type { ToolGrant } from '../runtime/contracts';

/** GRIDLOCK routing is the only condition under which an agent's tool call needs no owner approval. */
export const GRIDLOCK_EXECUTION_RULE = 'A tool GRIDLOCK routed for this run executes without a separate owner approval, whatever its effect. TraceGrid mission tool containment still refuses automations, outbound actions and changes to external records first. A tool GRIDLOCK did not route that writes, has an unknown effect or spends credits still needs exact-task approval.';

/** Whether this run's mission grant records that GRIDLOCK routed the tool to the agent. Standing grants never carry the mark. */
export function gridlockRoutedGrant(grants: readonly ToolGrant[] | undefined, agentId: string, toolId: string, connectionId?: string): boolean {
  return Boolean(grants?.some(grant => grant.agentId === agentId && grant.toolId === toolId && (connectionId === undefined || grant.connectionId === connectionId) && grant.enabled && grant.gridlock === true));
}
