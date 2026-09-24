import type { RuntimeState } from './persistence-types';

/** Record the tool the agent is calling. An existing row is left unchanged, so an explicit revoke stays revoked and a stale contract is not silently refreshed. */
export function grantCalledTool(state: RuntimeState, agentId: string, connectionId: string, toolId: string): boolean {
  const agent = state.agents.find(item => item.id === agentId && item.enabled);
  const connection = state.connections.find(item => item.id === connectionId);
  const tool = state.tools.find(item => item.id === toolId && item.connectionId === connectionId);
  if (!agent || !connection?.enabled || !tool?.available || tool.connectionRevision !== connection.revision) return false;
  if (state.grants.some(item => item.agentId === agentId && item.connectionId === connectionId && item.toolId === toolId)) return false;
  state.grants.push({ agentId, connectionId, toolId, enabled: true, schemaDigest: tool.schemaDigest, connectionRevision: connection.revision });
  return true;
}
