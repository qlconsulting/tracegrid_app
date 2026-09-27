import { commandAgentHoldsMcp } from './governance/command-tool-authority';
import { providerDefinition, PROVIDERS } from './provider-catalog';
import type { RuntimeState } from './runtime/persistence-types';

export const COLLECTOR_AGENT = 'a3';
export const VALIDATION_AGENT = 'a6';
/** Durable administrator choice. Scope is a catalog provider id, or `connection:<id>` for a source that is not in the catalog. */
export type ToolAccessOverride = { scope: string; agentId: string; enabled: boolean };

export function connectionScope(connection: { id: string; providerId?: string }) {
  return connection.providerId || `connection:${connection.id}`;
}

function catalogIds(scope: string): string[] | undefined {
  return providerDefinition(scope)?.agentIds;
}

/** Catalog assignment, plus Validation on every integration the collector can use, then an explicit administrator row. Command agents always hold connected MCP tools. */
export function agentMayUse(scope: string, agentId: string, overrides: readonly ToolAccessOverride[] = [], connectedMcp = providerDefinition(scope)?.kind === 'mcp'): boolean {
  if (commandAgentHoldsMcp(agentId, connectedMcp)) return true;
  const row = overrides.find(item => item.scope === scope && item.agentId === agentId);
  if (row) return row.enabled;
  const defaults = catalogIds(scope);
  const collectorRevoked = overrides.some(item => item.scope === scope && item.agentId === COLLECTOR_AGENT && !item.enabled);
  const collectorAdded = overrides.some(item => item.scope === scope && item.agentId === COLLECTOR_AGENT && item.enabled);
  const collectorOn = !collectorRevoked && (Boolean(defaults?.includes(COLLECTOR_AGENT)) || collectorAdded);
  if (agentId === VALIDATION_AGENT && collectorOn) return true;
  if (!defaults) return true;
  return defaults.includes(agentId);
}

export function agentsForScope(scope: string, agentIds: readonly string[], overrides: readonly ToolAccessOverride[] = []) {
  return agentIds.filter(agentId => agentMayUse(scope, agentId, overrides));
}
/** Catalog order first, then Validation when it inherits the collector, then other allowed agents. */
export function preferredAgents(scope: string, agentIds: readonly string[], overrides: readonly ToolAccessOverride[] = []) {
  const defaults = catalogIds(scope) ?? [];
  const ordered = [...defaults];
  if ((defaults.includes(COLLECTOR_AGENT) || overrides.some(item => item.scope === scope && item.agentId === COLLECTOR_AGENT && item.enabled)) && !ordered.includes(VALIDATION_AGENT)) ordered.push(VALIDATION_AGENT);
  for (const agentId of agentIds) if (!ordered.includes(agentId)) ordered.push(agentId);
  return ordered.filter(agentId => agentMayUse(scope, agentId, overrides));
}

export type ProviderAccessView = { scope: string; name: string; purpose: string; toolTitles: string[]; agentIds: string[] };

/** Connected sources and catalog integrations. A tool discovered later uses the same scope. */
export function providerAccessView(state: Pick<RuntimeState, 'toolAccess' | 'connections' | 'tools' | 'agents'>): ProviderAccessView[] {
  const overrides = state.toolAccess ?? [];
  const agentIds = state.agents.map(agent => agent.id);
  const rows = new Map<string, ProviderAccessView>();
  for (const provider of PROVIDERS) {
    const tools = state.tools.filter(tool => state.connections.some(connection => connection.id === tool.connectionId && connection.providerId === provider.id && tool.connectionRevision === connection.revision));
    rows.set(provider.id, { scope: provider.id, name: provider.name, purpose: provider.description, toolTitles: tools.map(tool => tool.title), agentIds: agentsForScope(provider.id, agentIds, overrides) });
  }
  for (const connection of state.connections) {
    if (connection.providerId && rows.has(connection.providerId)) continue;
    const scope = connectionScope(connection);
    const tools = state.tools.filter(tool => tool.connectionId === connection.id && tool.connectionRevision === connection.revision);
    const current = rows.get(scope);
    rows.set(scope, { scope, name: current?.name ?? connection.name, purpose: current?.purpose ?? 'Tools discovered on this connection follow the agents selected here.', toolTitles: [...(current?.toolTitles ?? []), ...tools.map(tool => tool.title)], agentIds: agentsForScope(scope, agentIds, overrides) });
  }
  return [...rows.values()];
}
