import 'server-only';
import { sqlQuery, createRecords, updateRecords, deleteRecords } from '@/lib/teable';
import { TRACEGRID_BASE_ID } from './access-policy';
import { commandMapAgentIds } from './governance/command-tool-authority';
import { candidateAgentIds, MCP_REGISTRY, registryDomain, registryServer } from './mcp-registry';
import { NATIVE_MAP_TOOLS, nativeMapTool, type NativeMapTool } from './native-fact-check';
import { providerApiTools, providerDefinition } from './provider-catalog';
import { providerAppToolBlocked } from './result-access';
import { agentMayUse, connectionScope } from './tool-access';
import type { RuntimeState } from './runtime/persistence-types';
import { memoryToolMap, type CategoryToolRow, type MissionToolMapReader } from './gridlock/binding';
import { abstractMcpCategories, isAbstractMcpCategory, type AbstractMcpCategory } from './gridlock/categories';
import type { IntakeState, WorkspaceMission } from './gridlock/gateway';
import { ABSTRACT_CATEGORY_FIELD, alignAbstractCategoryChoices, ensureAbstractCategoryField, inspectAbstractCategoryField, requireAbstractCategory, type FieldDetails, type FieldState } from './gridlock/migration';
import { routeMission, type MissionRouting } from './gridlock/planner';
import { abstractCategoryFor } from './gridlock/taxonomy';
import { nativeReferenceRows } from './native-reference';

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
  abstractCategory: ABSTRACT_CATEGORY_FIELD.id,
} as const;

export type ToolMapRow = {
  key: string; toolId: string; connectionId: string; name: string; provider: string; remoteName: string;
  effect: 'read' | 'write' | 'unknown'; agentIds: string[]; capability: string; parameters: string; renderable: boolean;
  abstractCategory: AbstractMcpCategory;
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
    const key = `${connection.id}:${tool.remoteName}`.slice(0, 200);
    const capability = (catalog?.description ?? server?.summary ?? tool.title).slice(0, 2000);
    rows.push({
      key,
      toolId: tool.id,
      connectionId: connection.id,
      name: tool.title.slice(0, 160),
      provider: connection.name.slice(0, 160),
      remoteName: tool.remoteName.slice(0, 128),
      effect: tool.effect,
      agentIds,
      capability,
      parameters: Object.keys((tool.inputSchema.properties ?? {}) as object).slice(0, 40).join(', ').slice(0, 2000),
      renderable: true,
      abstractCategory: abstractCategoryFor({ key, providerId: connection.providerId, provider: connection.name, name: tool.title, capability }).category,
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
    abstractCategory: abstractCategoryFor({ key: `registry:${server.id}`, providerId: server.id, provider: server.name, name: server.name, capability: server.summary }).category,
  }));
}

/** A native tool's row. Without a connection it is planned: not renderable, so no agent can be assigned it. */
function nativeRow(native: NativeMapTool, agentIds: string[], connected?: { toolId: string; connectionId: string }): ToolMapRow {
  const declared = providerApiTools(native.providerId).find(item => item.remoteName === native.remoteName)!;
  return {
    key: native.key,
    toolId: connected?.toolId ?? native.toolId,
    connectionId: connected?.connectionId ?? '',
    name: native.title,
    provider: native.provider,
    remoteName: native.remoteName,
    effect: declared.effect,
    agentIds,
    capability: connected ? native.capability : `${native.capability} Planned: an administrator adds ${providerDefinition(native.providerId)!.name} under Integrations and tests the connection. Until then no agent can be assigned it.`,
    parameters: Object.keys((declared.inputSchema.properties ?? {}) as object).join(', '),
    renderable: Boolean(connected),
    abstractCategory: abstractCategoryFor({ key: native.key, providerId: native.providerId, provider: native.provider, name: native.title, capability: native.capability }).category,
  };
}

/**
 * One static row for each of TraceGrid's native tools, under its `native:` key. Like an MCP tool's row it is renderable only
 * while its connection is enabled and has passed its check. A native tool is not an MCP tool, so the Mission Commander
 * cannot assign it to itself: the row lists only the enabled agents the catalog registers for it.
 */
export function nativeMapRows(state: RuntimeState): ToolMapRow[] {
  const enabledAgentIds = state.agents.filter(agent => agent.enabled).map(agent => agent.id);
  return NATIVE_MAP_TOOLS.map(native => {
    const connection = state.connections.find(item => item.providerId === native.providerId);
    const tool = connection && state.tools.find(item => item.connectionId === connection.id && item.connectionRevision === connection.revision && item.remoteName === native.remoteName);
    const connected = Boolean(connection && tool && connection.enabled && connection.health === 'Connected' && connection.lastCheckedAt && tool.available);
    const revoked = (id: string) => state.grants.some(grant => !grant.enabled && grant.agentId === id && grant.connectionId === connection?.id && grant.toolId === tool?.id);
    const agentIds = (candidateAgentIds(native.providerId) ?? []).filter(id => enabledAgentIds.includes(id) && !revoked(id));
    return nativeRow(native, agentIds, connected ? { toolId: tool!.id, connectionId: connection!.id } : undefined);
  });
}

/**
 * A row for each connected API or Teable-managed tool whose result renders in TraceGrid, so GRIDLOCK assesses it by
 * category like an MCP tool. A native tool keeps its own row. These tools are not MCP tools, so the Mission Commander
 * cannot assign them to itself: the row lists the enabled agents that may use the connection.
 */
export function renderableApiTools(state: RuntimeState): ToolMapRow[] {
  const rows: ToolMapRow[] = [];
  const enabledAgentIds = state.agents.filter(agent => agent.enabled).map(agent => agent.id);
  for (const tool of state.tools) {
    const connection = state.connections.find(item => item.id === tool.connectionId);
    if (!connection || connection.kind === 'mcp' || !connection.enabled || connection.health !== 'Connected' || !connection.lastCheckedAt) continue;
    if (!tool.available || tool.connectionRevision !== connection.revision || tool.approvedForHarmlessTest) continue;
    if (nativeMapTool(connection.providerId, tool.remoteName) || providerAppToolBlocked(connection.providerId, tool.remoteName, `${tool.title}`)) continue;
    const revoked = (id: string) => state.grants.some(grant => !grant.enabled && grant.agentId === id && grant.connectionId === connection.id && grant.toolId === tool.id);
    const agentIds = enabledAgentIds.filter(id => !revoked(id) && agentMayUse(connectionScope(connection), id, state.toolAccess, false));
    if (!agentIds.length) continue;
    const key = `${connection.id}:${tool.remoteName}`.slice(0, 200);
    const capability = (providerDefinition(connection.providerId)?.description ?? tool.title).slice(0, 2000);
    rows.push({
      key,
      toolId: tool.id,
      connectionId: connection.id,
      name: tool.title.slice(0, 160),
      provider: connection.name.slice(0, 160),
      remoteName: tool.remoteName.slice(0, 128),
      effect: tool.effect,
      agentIds,
      capability,
      parameters: Object.keys((tool.inputSchema.properties ?? {}) as object).slice(0, 40).join(', ').slice(0, 2000),
      renderable: true,
      abstractCategory: abstractCategoryFor({ key, providerId: connection.providerId, provider: connection.name, name: tool.title, capability }).category,
    });
  }
  return rows;
}

/** Every row the sync writes: connected MCP, API and managed tools, native fact-check, the reference lookups, and unconnected registry servers. */
function mapRows(state: RuntimeState): ToolMapRow[] {
  return [...renderableMcpTools(state), ...renderableApiTools(state), ...nativeMapRows(state), ...nativeReferenceRows(), ...registryMapRows(state)];
}

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
const recordFields = (row: ToolMapRow, withCategory: boolean) => ({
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
  ...(withCategory ? { [fields.abstractCategory]: row.abstractCategory } : {}),
});

// Until the migration has added Abstract_MCP_Category, the map is written without it and GRIDLOCK reads the same rows in
// memory, so a deployment that cannot change the schema keeps working. A failed check is retried on the next sync.
let categoryField: Promise<FieldState | undefined> | undefined;
let categoryRequired = false;
function categoryFieldState(): Promise<FieldState | undefined> {
  categoryField ??= ensureAbstractCategoryField(TOOL_MAP_TABLE).then(
    state => { categoryRequired = state.required; return state; },
    () => { categoryField = undefined; return undefined; });
  return categoryField;
}

export async function syncMissionToolMap(state: RuntimeState): Promise<ToolMapRow[]> {
  const rows = mapRows(state);
  const withCategory = Boolean((await categoryFieldState())?.present);
  const existing = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "__id", "Tool_Key"${withCategory ? `, "${ABSTRACT_CATEGORY_FIELD.dbFieldName}"` : ''} FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" LIMIT 1000`);
  const saved = new Map(existing.rows.map(row => [String(row.Tool_Key), String(row.__id)]));
  // A category set in the table wins over the computed one, so an administrator can move a tool without a code change.
  const chosen = new Map(existing.rows.filter(row => isAbstractMcpCategory(row[ABSTRACT_CATEGORY_FIELD.dbFieldName])).map(row => [String(row.Tool_Key), row[ABSTRACT_CATEGORY_FIELD.dbFieldName] as AbstractMcpCategory]));
  for (const row of rows) row.abstractCategory = chosen.get(row.key) ?? row.abstractCategory;
  const current = new Set(rows.map(row => row.key));
  const creating = rows.filter(row => !saved.has(row.key));
  const updating = rows.filter(row => saved.has(row.key));
  for (let index = 0; index < creating.length; index += 20) await createRecords(TOOL_MAP_TABLE, creating.slice(index, index + 20).map(row => ({ fields: recordFields(row, withCategory) })));
  for (let index = 0; index < updating.length; index += 20) await updateRecords(TOOL_MAP_TABLE, updating.slice(index, index + 20).map(row => ({ id: saved.get(row.key)!, fields: recordFields(row, withCategory && !chosen.has(row.key)) })));
  const stale = [...saved.entries()].filter(([key]) => !current.has(key)).map(([, id]) => id);
  if (stale.length) await deleteRecords(TOOL_MAP_TABLE, stale);
  // Every remaining row now carries a category, so the field can become mandatory.
  if (withCategory && !categoryRequired) await requireAbstractCategory(TOOL_MAP_TABLE).then(() => { categoryRequired = true; }, () => undefined);
  return rows;
}

export type CategoryMigration = { field: FieldState; seeded: string[]; rows: number; filled: number; kept: number; categories: Partial<Record<AbstractMcpCategory, number>>; required: boolean };

/**
 * Adds Abstract_MCP_Category to the live table, inserts each native tool row the table lacks, and fills every row that has
 * no category; a category already set in the table is kept unless `recategorize` is set. A seeded native row is planned
 * until the app's sync sees its connection pass. The field then becomes mandatory, unless `deferRequired` leaves that to the
 * first sync after this code is deployed (an older deployment creates rows without the field).
 */
export async function migrateMissionToolMapCategories(options: { deferRequired?: boolean; recategorize?: boolean } = {}): Promise<CategoryMigration> {
  const field = await ensureAbstractCategoryField(TOOL_MAP_TABLE);
  await alignAbstractCategoryChoices(TOOL_MAP_TABLE);
  const present = new Set((await sqlQuery(TRACEGRID_BASE_ID, `SELECT "Tool_Key" FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" LIMIT 1000`)).rows.map(row => String(row.Tool_Key)));
  const seeded = NATIVE_MAP_TOOLS.filter(native => !present.has(native.key)).map(native => nativeRow(native, [...(candidateAgentIds(native.providerId) ?? [])]));
  if (seeded.length) await createRecords(TOOL_MAP_TABLE, seeded.map(row => ({ fields: recordFields(row, true) })));
  const { rows } = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "__id", "Tool_Key", "Provider", "Tool_Name", "Capability", "${ABSTRACT_CATEGORY_FIELD.dbFieldName}" FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" LIMIT 1000`);
  const categories: Partial<Record<AbstractMcpCategory, number>> = {};
  const updates: { id: string; fields: Record<string, string> }[] = [];
  for (const row of rows) {
    const stored = row[ABSTRACT_CATEGORY_FIELD.dbFieldName];
    const category = isAbstractMcpCategory(stored) && !options.recategorize ? stored
      : abstractCategoryFor({ key: String(row.Tool_Key ?? ''), provider: String(row.Provider ?? ''), name: String(row.Tool_Name ?? ''), capability: String(row.Capability ?? '') }).category;
    categories[category] = (categories[category] ?? 0) + 1;
    if (category !== stored) updates.push({ id: String(row.__id), fields: { [fields.abstractCategory]: category } });
  }
  for (let index = 0; index < updates.length; index += 20) await updateRecords(TOOL_MAP_TABLE, updates.slice(index, index + 20));
  const presentAfter = new Set(rows.map(row => String(row.Tool_Key)));
  const seeding = nativeReferenceRows().filter(row => !presentAfter.has(row.key));
  if (seeding.length) await createRecords(TOOL_MAP_TABLE, seeding.map(row => ({ fields: recordFields(row, true) })));
  for (const row of seeding) categories[row.abstractCategory] = (categories[row.abstractCategory] ?? 0) + 1;
  const required = field.required || !options.deferRequired;
  if (!field.required && required) await requireAbstractCategory(TOOL_MAP_TABLE);
  categoryField = Promise.resolve({ ...field, present: true, required });
  categoryRequired = required;
  return { field, seeded: seeded.map(row => row.key), rows: rows.length, filled: updates.length, kept: rows.length - updates.length, categories, required };
}

export type NativeRowState = { key: string; present: boolean; category?: string; renderable?: boolean; toolId?: string; agentIds?: string };
export type CategoryReadiness = { field: FieldDetails; rows: number; missing: number; categories: Partial<Record<AbstractMcpCategory, number>>; native: NativeRowState[]; ready: boolean; problems: string[] };

/**
 * Whether the live Mission Tool Map is ready for Abstract_MCP_Category to become NOT NULL: the field exists as a single
 * select of exactly the Abstract MCP Categories that refuses new options, every row holds one, and every native tool row is present.
 * Reads only.
 */
export async function toolMapCategoryReadiness(): Promise<CategoryReadiness> {
  const field = await inspectAbstractCategoryField(TOOL_MAP_TABLE);
  const problems: string[] = [];
  if (!field.present) problems.push('Abstract_MCP_Category does not exist yet.');
  else {
    if (field.id !== ABSTRACT_CATEGORY_FIELD.id) problems.push(`The field id is ${field.id}, not ${ABSTRACT_CATEGORY_FIELD.id}.`);
    if (field.type !== 'singleSelect') problems.push(`The field is ${field.type}, not a single select.`);
    if (field.choices.join(',') !== abstractMcpCategories.join(',')) problems.push('The field choices are not exactly the Abstract MCP Categories.');
    if (!field.preventAutoNewOptions) problems.push('The field accepts new options.');
  }
  const { rows } = field.present
    ? await sqlQuery(TRACEGRID_BASE_ID, `SELECT "Tool_Key", "Tool_ID", "Agent_IDs", "Renderable", "${ABSTRACT_CATEGORY_FIELD.dbFieldName}" AS category FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" LIMIT 1000`)
    : await sqlQuery(TRACEGRID_BASE_ID, `SELECT "Tool_Key", "Tool_ID", "Agent_IDs", "Renderable" FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" LIMIT 1000`);
  const categories: Partial<Record<AbstractMcpCategory, number>> = {};
  let missing = 0;
  for (const row of rows) {
    if (isAbstractMcpCategory(row.category)) categories[row.category] = (categories[row.category] ?? 0) + 1;
    else missing += 1;
  }
  if (missing) problems.push(`${missing} rows have no category.`);
  const native = NATIVE_MAP_TOOLS.map((tool): NativeRowState => {
    const row = rows.find(item => item.Tool_Key === tool.key);
    return row ? { key: tool.key, present: true, category: row.category === undefined ? undefined : String(row.category), renderable: row.Renderable === true, toolId: String(row.Tool_ID ?? ''), agentIds: String(row.Agent_IDs ?? '') } : { key: tool.key, present: false };
  });
  for (const row of native) if (!row.present) problems.push(`The native row ${row.key} is missing. pnpm gridlock:migrate-tool-map inserts it, and every Mission Tool Map sync after deployment writes it.`);
  return { field, rows: rows.length, missing, categories, native, ready: !problems.length, problems };
}

/** GRIDLOCK's view of the Mission Tool Map: rows selected by Abstract_MCP_Category, connected and planned alike. */
export const teableToolMapReader: MissionToolMapReader = {
  async rowsForCategories(categories) {
    const wanted = categories.filter(isAbstractMcpCategory);
    if (!wanted.length || !(await categoryFieldState())?.present) return [];
    const { rows } = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "Tool_Key", "Tool_Name", "Provider", "Tool_ID", "Agent_IDs", "Renderable", "Capability", "${ABSTRACT_CATEGORY_FIELD.dbFieldName}" FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" WHERE "${ABSTRACT_CATEGORY_FIELD.dbFieldName}" IN (${wanted.map(quote).join(', ')}) LIMIT 1000`);
    return rows.flatMap((row): CategoryToolRow[] => {
      const category = row[ABSTRACT_CATEGORY_FIELD.dbFieldName];
      if (!isAbstractMcpCategory(category) || !row.Tool_ID) return [];
      return [{ key: String(row.Tool_Key), toolId: String(row.Tool_ID), name: String(row.Tool_Name ?? ''), provider: String(row.Provider ?? ''), category,
        renderable: row.Renderable === true, agentIds: String(row.Agent_IDs ?? '').split(',').map(id => id.trim()).filter(Boolean), capability: planningText(String(row.Capability ?? '')) }];
    });
  },
};

// Registry rows carry setup instructions after the server summary; the planner and Layer 2 read only the summary.
const planningText = (capability: string) => capability.replace(/\s*(Planned|Blocked): [\s\S]*$/, '');

const categoryRow = (row: ToolMapRow): CategoryToolRow => ({
  key: row.key, toolId: row.toolId, name: row.name, provider: row.provider, category: row.abstractCategory, renderable: row.renderable, agentIds: row.agentIds, capability: planningText(row.capability),
});

/**
 * The planner's tools for a mission, found through GRIDLOCK. The Teable map is refreshed first and read by
 * Abstract_MCP_Category; until the migration adds that field, or when Teable cannot be read, the same rows the sync writes
 * are read by category in memory. Controlled runs without provider connections have no map.
 */
export async function missionToolMap(state: RuntimeState, intake: IntakeState, history: readonly WorkspaceMission[] = [], options: { refresh?: boolean } = {}): Promise<MissionRouting | undefined> {
  if (!state.connections.some(connection => connection.id.startsWith('provider_'))) return undefined;
  try {
    if (options.refresh ?? true) await syncMissionToolMap(state);
    if ((await categoryFieldState())?.present) return await routeMission(intake, history, teableToolMapReader, 'Mission Tool Map');
  } catch { /* The connections below hold the same rows. */ }
  return routeMission(intake, history, memoryToolMap(mapRows(state).map(categoryRow)), 'Mission Tool Map rows from current connections');
}
