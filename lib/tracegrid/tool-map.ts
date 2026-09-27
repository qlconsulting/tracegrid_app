import 'server-only';
import { sqlQuery, createRecords, updateRecords, deleteRecords } from '@/lib/teable';
import { TRACEGRID_BASE_ID } from './access-policy';
import { commandMapAgentIds } from './governance/command-tool-authority';
import { candidateAgentIds, MCP_REGISTRY, registryDomain, registryServer } from './mcp-registry';
import { providerDefinition } from './provider-catalog';
import { providerAppToolBlocked } from './result-access';
import type { RuntimeState } from './runtime/persistence-types';

export const TOOL_MAP_TABLE = 'tblAZ3kiy9z5nZammqU';
const fields = {
  key: 'fldJlTWM9WkPGMDTZ3g',
  name: 'fldKcYYWRe79ZNvFTEn',
  provider: 'fldDkuiweWB3TnQJIYd',
  remoteName: 'fldkHrfz9eVbXDtmM3B',
  effect: 'fldQbaTMriJQezrVtWL',
  agents: 'fldRYZqWLh1ac4cRclz',
  capability: 'fldrE3CFQT7EPzRE7M8',
  parameters: 'fldoMLtVu5Jh5yrJ20d',
  toolId: 'fldTe2PieAIVs4DYZbA',
  connectionId: 'fld7V8yZejCgAjeyiJd',
  renderable: 'fldRTrEPycuHkKpV13Q',
} as const;

export type ToolMapRow = {
  key: string; toolId: string; connectionId: string; name: string; provider: string; remoteName: string;
  effect: 'read' | 'write' | 'unknown'; agentIds: string[]; capability: string; parameters: string; renderable: boolean;
};

/** MCP tools whose results TraceGrid can show. Provider-app-only tools are omitted. */
export function renderableMcpTools(state: RuntimeState): ToolMapRow[] {
  const rows: ToolMapRow[] = [];
  for (const tool of state.tools) {
    const connection = state.connections.find(item => item.id === tool.connectionId);
    if (!connection || connection.kind !== 'mcp' || !connection.enabled || connection.health !== 'Connected' || !connection.lastCheckedAt) continue;
    if (!tool.available || tool.connectionRevision !== connection.revision || tool.approvedForHarmlessTest) continue;
    if (providerAppToolBlocked(connection.providerId, tool.remoteName, `${tool.title}`)) continue;
    const catalog = providerDefinition(connection.providerId);
    const server = registryServer(connection.providerId);
    const enabledAgentIds = state.agents.filter(agent => agent.enabled).map(agent => agent.id);
    const revoked = (id: string) => state.grants.some(grant => !grant.enabled && grant.agentId === id && grant.connectionId === connection.id && grant.toolId === tool.id);
    const domainAgentIds = (candidateAgentIds(connection.providerId ?? '') ?? []).filter(id => enabledAgentIds.includes(id) && !revoked(id));
    const agentIds = commandMapAgentIds(domainAgentIds, enabledAgentIds.filter(id => !revoked(id)));
    if (!agentIds.length) continue;
    rows.push({
      key: `${connection.id}:${tool.remoteName}`.slice(0, 200),
      toolId: tool.id,
      connectionId: connection.id,
      name: tool.title.slice(0, 160),
      provider: connection.name.slice(0, 160),
      remoteName: tool.remoteName.slice(0, 128),
      effect: tool.effect,
      agentIds,
      capability: (catalog?.description ?? server?.summary ?? tool.title).slice(0, 2000),
      parameters: Object.keys((tool.inputSchema.properties ?? {}) as object).slice(0, 40).join(', ').slice(0, 2000),
      renderable: true,
    });
  }
  return rows;
}

/**
 * One row for each registered server that is not connected yet, so the map shows every server and the agents it may be
 * assigned to. These rows are never renderable, so no agent can be assigned a server until an administrator connects it.
 */
export function registryMapRows(state: RuntimeState): ToolMapRow[] {
  const enabledAgentIds = state.agents.filter(agent => agent.enabled).map(agent => agent.id);
  const connected = new Set(state.connections.map(connection => connection.providerId).filter(Boolean));
  return MCP_REGISTRY.servers.filter(server => server.status !== 'catalog' && !connected.has(server.id)).map(server => ({
    key: `registry:${server.id}`,
    toolId: `registry:${server.id}`,
    connectionId: '',
    name: server.name,
    provider: registryDomain(server.domain)?.name ?? server.domain,
    remoteName: '',
    effect: 'unknown' as const,
    agentIds: server.status === 'blocked' ? [] : commandMapAgentIds(server.agents, enabledAgentIds),
    capability: `${server.summary} ${server.status === 'blocked' ? `Blocked: ${server.blockedReason}` : 'Planned: an administrator connects it by adding its endpoint and credential under this registry id. Until then no agent can be assigned it.'}`.slice(0, 2000),
    parameters: '',
    renderable: false,
  }));
}

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
const recordFields = (row: ToolMapRow) => ({
  [fields.key]: row.key,
  [fields.name]: row.name,
  [fields.provider]: row.provider,
  [fields.remoteName]: row.remoteName,
  [fields.effect]: row.effect,
  [fields.agents]: row.agentIds.join(','),
  [fields.capability]: row.capability,
  [fields.parameters]: row.parameters,
  [fields.toolId]: row.toolId,
  [fields.connectionId]: row.connectionId,
  [fields.renderable]: row.renderable,
});

export async function syncMissionToolMap(state: RuntimeState): Promise<ToolMapRow[]> {
  const rows = [...renderableMcpTools(state), ...registryMapRows(state)];
  const existing = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "__id", "Tool_Key" FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" LIMIT 500`);
  const saved = new Map(existing.rows.map(row => [String(row.Tool_Key), String(row.__id)]));
  const current = new Set(rows.map(row => row.key));
  const creating = rows.filter(row => !saved.has(row.key));
  const updating = rows.filter(row => saved.has(row.key));
  for (let index = 0; index < creating.length; index += 20) await createRecords(TOOL_MAP_TABLE, creating.slice(index, index + 20).map(row => ({ fields: recordFields(row) })));
  for (let index = 0; index < updating.length; index += 20) await updateRecords(TOOL_MAP_TABLE, updating.slice(index, index + 20).map(row => ({ id: saved.get(row.key)!, fields: recordFields(row) })));
  const stale = [...saved.entries()].filter(([key]) => !current.has(key)).map(([, id]) => id);
  if (stale.length) await deleteRecords(TOOL_MAP_TABLE, stale);
  return rows;
}

export async function readMissionToolMap(): Promise<ToolMapRow[]> {
  const { rows } = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "Tool_Key", "Tool_Name", "Provider", "Remote_Name", "Effect", "Agent_IDs", "Capability", "Parameters", "Tool_ID", "Connection_ID" FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" WHERE "Renderable" = true LIMIT 500`);
  return rows.flatMap(row => {
    const effect = row.Effect;
    if (effect !== 'read' && effect !== 'write' && effect !== 'unknown') return [];
    const agentIds = String(row.Agent_IDs ?? '').split(',').map(id => id.trim()).filter(Boolean);
    if (!agentIds.length || !row.Tool_ID) return [];
    return [{ key: String(row.Tool_Key), toolId: String(row.Tool_ID), connectionId: String(row.Connection_ID ?? ''), name: String(row.Tool_Name ?? ''), provider: String(row.Provider ?? ''), remoteName: String(row.Remote_Name ?? ''), effect, agentIds, capability: String(row.Capability ?? ''), parameters: String(row.Parameters ?? ''), renderable: true }];
  });
}

/** Refresh the Teable map for a live provider registry, then return it. Controlled tests do not write the table. */
export async function missionToolMap(state: RuntimeState): Promise<ToolMapRow[] | undefined> {
  if (!state.connections.some(connection => connection.id.startsWith('provider_'))) return undefined;
  try { await syncMissionToolMap(state); return await readMissionToolMap(); }
  catch { return renderableMcpTools(state); }
}
