import { providerAccountTool } from './provider-account-tools';
import { systemEmbeddedRow } from './system-embedded-tools';
import { missionCapabilityConnection } from './mission-capabilities';
import 'server-only';
import { sqlQuery, createRecords, updateRecords, deleteRecords, type IUpdateRecordsInput, type RecordFields } from '@/lib/teable';
import { TRACEGRID_BASE_ID } from './access-policy';
import { commandMapAgentIds, PLANNING_AGENT_ID } from './governance/command-tool-authority';
import { candidateAgentIds, MCP_REGISTRY, registryDomain, registryServer } from './mcp-registry';
import { NATIVE_MAP_TOOLS, nativeMapTool, type NativeMapTool } from './native-fact-check';
import { providerApiTools, providerDefinition } from './provider-catalog';
import { providerAppToolBlocked } from './result-access';
import { agentMayUse, connectionScope } from './tool-access';
import type { RuntimeState } from './runtime/persistence-types';
import { memoryToolMap, type CategoryToolRow, type MissionToolMapReader } from './gridlock/binding';
import { abstractMcpCategories, isAbstractMcpCategory, type AbstractMcpCategory } from './gridlock/categories';
import { createHeadCache } from './runtime/head-cache';
import type { IntakeState } from './gridlock/gateway';
import { ABSTRACT_CATEGORY_FIELD, alignAbstractCategoryChoices, ensureAbstractCategoryField, ensureSourceScopeFields, inspectAbstractCategoryField, inspectSourceScopeFields, requireAbstractCategory, type FieldDetails, type FieldState, type SourceFieldDetails } from './gridlock/migration';
import { routeMission, type MissionRouting } from './gridlock/planner';
import { applyGridlockManifest, type GridlockSnapshot, type GridlockCapability, type GridlockTool, providerIdFromToolKey } from './gridlock/table-router';
import { TEABLE_BASE } from './agents/governance';
import { parseSourceReach, parseSourceScope, sourceLabels, sourceScopeFor, SOURCE_REACH_FIELD, SOURCE_REACH_LABELS, SOURCE_SCOPE_FIELD, type SourceReach } from './gridlock/source-scope';
import { abstractCategoryFor } from './gridlock/taxonomy';
import { nativeReferenceRows } from './native-reference';
import type { SourceId } from './source-governance';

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
  sourceScope: SOURCE_SCOPE_FIELD.id,
  sourceReach: SOURCE_REACH_FIELD.id,
} as const;

/** `sourceScope` lists the Source Scope inputs the tool collects; `sourceReach` says whether it is built for them or a general web collector. */
export type ToolMapRow = {
  key: string; toolId: string; connectionId: string; name: string; provider: string; remoteName: string;
  effect: 'read' | 'write' | 'unknown'; agentIds: string[]; capability: string; parameters: string; renderable: boolean;
  abstractCategory: AbstractMcpCategory; sourceScope?: SourceId[]; sourceReach?: SourceReach;
};
const sourceFields = (mapping: { sources: SourceId[]; reach?: SourceReach }) => ({ sourceScope: mapping.sources, ...(mapping.reach ? { sourceReach: mapping.reach } : {}) });

/** Connected MCP and reviewed API capabilities whose results TraceGrid can show.
 * The export name is retained for existing callers. Catalog agent alignment is reference data. */
export function renderableMcpTools(state: RuntimeState): ToolMapRow[] {
  const rows: ToolMapRow[] = [];
  for (const tool of state.tools) {
    const connection = state.connections.find(item => item.id === tool.connectionId);
    if (!connection || nativeMapTool(connection.providerId, tool.remoteName) || !missionCapabilityConnection(connection, tool) || !connection.enabled || connection.health !== 'Connected' || !connection.lastCheckedAt) continue;
    if (!tool.available || providerAccountTool(tool) || tool.connectionRevision !== connection.revision || tool.approvedForHarmlessTest) continue;
    if (providerAppToolBlocked(connection.providerId, tool.remoteName, `${tool.title}`)) continue;
    const catalog = providerDefinition(connection.providerId);
    const server = registryServer(connection.providerId);
    const enabledAgentIds = state.agents.filter(agent => agent.enabled).map(agent => agent.id);
    const revoked = (id: string) => state.grants.some(grant => !grant.enabled && grant.agentId === id && grant.connectionId === connection.id && grant.toolId === tool.id);
    const domainAgentIds = (candidateAgentIds(connection.providerId ?? '') ?? []).filter(id => enabledAgentIds.includes(id) && !revoked(id));
    const agentIds = commandMapAgentIds(domainAgentIds, enabledAgentIds.filter(id => !revoked(id)));
    if (enabledAgentIds.includes(PLANNING_AGENT_ID) && !revoked(PLANNING_AGENT_ID) && !agentIds.includes(PLANNING_AGENT_ID)) agentIds.push(PLANNING_AGENT_ID);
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
      ...sourceFields(sourceScopeFor({ key, providerId: connection.providerId, remoteName: tool.remoteName, name: tool.title, capability })),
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
    ...sourceFields(sourceScopeFor({ key: `registry:${server.id}`, providerId: server.id, name: server.name, capability: server.summary })),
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
    ...sourceFields(sourceScopeFor({ key: native.key, providerId: native.providerId, remoteName: native.remoteName, name: native.title })),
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
  // System-embedded work (owner direction, 2026-10-16) is not offered to mission agents: people sourcing is the system's
  // through the people/business base, social lookups through its embedded providers. GRIDLOCK still routes to the need;
  // the system fulfils it and the agents enrich from every other medium. Mirrors the providerAccountTool gate above.
  return [...renderableMcpTools(state), ...renderableApiTools(state), ...nativeMapRows(state), ...nativeReferenceRows(), ...registryMapRows(state)].filter(row => !systemEmbeddedRow(row));
}

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
const recordFields = (row: ToolMapRow, withCategory: boolean, withSources = false) => ({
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
  ...(withSources ? { [fields.sourceScope]: sourceLabels(row.sourceScope ?? []), [fields.sourceReach]: row.sourceScope?.length && row.sourceReach ? SOURCE_REACH_LABELS[row.sourceReach] : null } : {}),
});

// Until the migration has added Abstract_MCP_Category, the map is written without it and GRIDLOCK reads the same rows in
// memory, so a deployment that cannot change the schema keeps working. A failed check is retried on the next sync.
let categoryField: Promise<FieldState | undefined> | undefined;
let categoryRequired = false;
function categoryFieldState(): Promise<FieldState | undefined> {
  categoryField ??= ensureAbstractCategoryField(TOOL_MAP_TABLE).then(
    async state => { await alignAbstractCategoryChoices(TOOL_MAP_TABLE).catch(() => undefined); categoryRequired = state.required; return state; },
    () => { categoryField = undefined; return undefined; });
  return categoryField;
}
let sourceField: Promise<FieldState | undefined> | undefined;
function sourceFieldState(): Promise<FieldState | undefined> {
  sourceField ??= ensureSourceScopeFields(TOOL_MAP_TABLE).catch(() => { sourceField = undefined; return undefined; });
  return sourceField;
}

const PAGE = 500;
/** Every Mission Tool Map row, oldest first. The table outgrows one query, so it is read in pages. */
async function readMapRows(columns: readonly string[]): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; offset < 100 * PAGE; offset += PAGE) {
    const { rows: page } = await sqlQuery(TRACEGRID_BASE_ID, `SELECT ${columns.map(column => `"${column}"`).join(', ')} FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" ORDER BY "__auto_number" LIMIT ${PAGE} OFFSET ${offset}`);
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

/** The oldest row for each key, and the later copies of a key, which a sync that read only part of the table created. */
function byKey(rows: readonly Record<string, unknown>[]) {
  const first = new Map<string, Record<string, unknown>>();
  const duplicates: string[] = [];
  for (const row of rows) {
    const key = String(row.Tool_Key ?? '');
    if (first.has(key)) duplicates.push(String(row.__id));
    else first.set(key, row);
  }
  return { first, duplicates };
}

async function deleteMapRecords(ids: readonly string[]) {
  for (let index = 0; index < ids.length; index += 100) await deleteRecords(TOOL_MAP_TABLE, ids.slice(index, index + 100));
}

const COLUMNS: Readonly<Record<string, string>> = {
  [fields.key]: 'Tool_Key', [fields.name]: 'Tool_Name', [fields.provider]: 'Provider', [fields.remoteName]: 'Remote_Name', [fields.effect]: 'Effect',
  [fields.agents]: 'Agent_IDs', [fields.capability]: 'Capability', [fields.parameters]: 'Parameters', [fields.toolId]: 'Tool_ID', [fields.connectionId]: 'Connection_ID',
  [fields.renderable]: 'Renderable', [fields.abstractCategory]: ABSTRACT_CATEGORY_FIELD.dbFieldName, [fields.sourceScope]: SOURCE_SCOPE_FIELD.dbFieldName, [fields.sourceReach]: SOURCE_REACH_FIELD.dbFieldName,
};
const storedList = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value) return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : [value]; } catch { return [value]; }
};
const sameCell = (stored: unknown, value: unknown) =>
  Array.isArray(value) ? JSON.stringify(storedList(stored)) === JSON.stringify(value)
    : typeof value === 'boolean' ? (stored === true) === value
      : String(stored ?? '') === String(value ?? '');
/** Whether a saved row already holds every value the sync would write, so the row needs no update call. */
const unchanged = (saved: Record<string, unknown>, next: Record<string, unknown>) => Object.entries(next).every(([id, value]) => sameCell(saved[COLUMNS[id]], value));

/**
 * Brings the map in line with the current connections and returns its rows. A category or Source Scope set in the table wins
 * over the computed one, so an administrator can move a tool without a code change. Only rows whose values changed are
 * written. A mission does not call this; the minute drain does, under the shared 8-call budget. `requireCategory: false` leaves
 * Abstract_MCP_Category optional while an older deployment still creates rows without it.
 */
export async function syncMissionToolMap(state: RuntimeState, options: { requireCategory?: boolean } = {}): Promise<ToolMapRow[]> {
  const rows = mapRows(state);
  const withCategory = Boolean((await categoryFieldState())?.present);
  const withSources = Boolean((await sourceFieldState())?.present);
  const existing = await readMapRows(['__id', 'Tool_Key', 'Tool_Name', 'Provider', 'Remote_Name', 'Effect', 'Agent_IDs', 'Capability', 'Parameters', 'Tool_ID', 'Connection_ID', 'Renderable',
    ...(withCategory ? [ABSTRACT_CATEGORY_FIELD.dbFieldName] : []), ...(withSources ? [SOURCE_SCOPE_FIELD.dbFieldName, SOURCE_REACH_FIELD.dbFieldName] : [])]);
  const { first, duplicates } = byKey(existing);
  const chosen = new Map([...first].filter(([, row]) => isAbstractMcpCategory(row[ABSTRACT_CATEGORY_FIELD.dbFieldName])).map(([key, row]) => [key, row[ABSTRACT_CATEGORY_FIELD.dbFieldName] as AbstractMcpCategory]));
  const listed = new Map([...first].flatMap(([key, row]) => {
    const sources = parseSourceScope(row[SOURCE_SCOPE_FIELD.dbFieldName]);
    return sources.length ? [[key, { sources, reach: parseSourceReach(row[SOURCE_REACH_FIELD.dbFieldName]) }] as const] : [];
  }));
  for (const row of rows) {
    row.abstractCategory = chosen.get(row.key) ?? row.abstractCategory;
    const set = listed.get(row.key);
    if (set) { row.sourceScope = set.sources; row.sourceReach = set.reach ?? row.sourceReach; }
  }
  const current = new Set(rows.map(row => row.key));
  const creating = rows.filter(row => !first.has(row.key));
  const updating = rows.flatMap(row => {
    const saved = first.get(row.key);
    const next = saved && recordFields(row, withCategory && !chosen.has(row.key), withSources && !listed.has(row.key));
    return saved && next && !unchanged(saved, next) ? [{ id: String(saved.__id), fields: next }] : [];
  });
  for (let index = 0; index < creating.length; index += 20) await createRecords(TOOL_MAP_TABLE, creating.slice(index, index + 20).map(row => ({ fields: recordFields(row, withCategory, withSources) })));
  for (let index = 0; index < updating.length; index += 20) await updateRecords(TOOL_MAP_TABLE, updating.slice(index, index + 20));
  const stale = [...first].filter(([key]) => !current.has(key)).map(([, row]) => String(row.__id));
  if (stale.length || duplicates.length) await deleteMapRecords([...stale, ...duplicates]);
  // Every remaining row now carries a category, so the field can become mandatory.
  if (withCategory && !categoryRequired && (options.requireCategory ?? true)) await requireAbstractCategory(TOOL_MAP_TABLE).then(() => { categoryRequired = true; }, () => undefined);
  return rows;
}

export type SourceMigration = { field: FieldState; filled: number; kept: number; inputs: Partial<Record<SourceId, number>> };
export type CategoryMigration = { field: FieldState; seeded: string[]; rows: number; filled: number; kept: number; categories: Partial<Record<AbstractMcpCategory, number>>; required: boolean; sources: SourceMigration; duplicates: number };

const count = <K extends string>(tally: Partial<Record<K, number>>, key: K) => { tally[key] = (tally[key] ?? 0) + 1; };

/**
 * Adds Abstract_MCP_Category, Source_Scope and Source_Reach to the live table, removes later copies of a key, inserts each
 * native tool row the table lacks, and fills every row that has no category or no Source Scope. Values already set in the
 * table are kept unless `recategorize` or `remapSources` is set. A seeded native row is planned until the app's sync sees its
 * connection pass. The category then becomes mandatory, unless `deferRequired` leaves that to the first sync after this code
 * is deployed (an older deployment creates rows without the field).
 */
export async function migrateMissionToolMapCategories(options: { deferRequired?: boolean; recategorize?: boolean; remapSources?: boolean } = {}): Promise<CategoryMigration> {
  const field = await ensureAbstractCategoryField(TOOL_MAP_TABLE);
  await alignAbstractCategoryChoices(TOOL_MAP_TABLE);
  const scopeField = await ensureSourceScopeFields(TOOL_MAP_TABLE);
  const before = byKey(await readMapRows(['__id', 'Tool_Key']));
  if (before.duplicates.length) await deleteMapRecords(before.duplicates);
  const seeded = NATIVE_MAP_TOOLS.filter(native => !before.first.has(native.key)).map(native => nativeRow(native, [...(candidateAgentIds(native.providerId) ?? [])]));
  if (seeded.length) await createRecords(TOOL_MAP_TABLE, seeded.map(row => ({ fields: recordFields(row, true, true) })));
  const rows = [...byKey(await readMapRows(['__id', 'Tool_Key', 'Provider', 'Tool_Name', 'Remote_Name', 'Capability', ABSTRACT_CATEGORY_FIELD.dbFieldName, SOURCE_SCOPE_FIELD.dbFieldName, SOURCE_REACH_FIELD.dbFieldName])).first.values()];
  const categories: Partial<Record<AbstractMcpCategory, number>> = {};
  const inputs: Partial<Record<SourceId, number>> = {};
  const updates: IUpdateRecordsInput[] = [];
  let filled = 0, sourcesFilled = 0;
  for (const row of rows) {
    const key = String(row.Tool_Key ?? '');
    const update: RecordFields = {};
    const stored = row[ABSTRACT_CATEGORY_FIELD.dbFieldName];
    const category = isAbstractMcpCategory(stored) && !options.recategorize ? stored
      : abstractCategoryFor({ key, provider: String(row.Provider ?? ''), name: String(row.Tool_Name ?? ''), capability: String(row.Capability ?? '') }).category;
    count(categories, category);
    if (category !== stored) { update[fields.abstractCategory] = category; filled += 1; }
    const storedSources = parseSourceScope(row[SOURCE_SCOPE_FIELD.dbFieldName]);
    const storedReach = parseSourceReach(row[SOURCE_REACH_FIELD.dbFieldName]);
    const mapping = storedSources.length && !options.remapSources ? { sources: storedSources, reach: storedReach }
      : sourceScopeFor({ key, remoteName: String(row.Remote_Name ?? ''), name: String(row.Tool_Name ?? ''), capability: String(row.Capability ?? '') });
    for (const source of mapping.sources) count(inputs, source);
    if (mapping.sources.join(',') !== storedSources.join(',') || (mapping.sources.length ? mapping.reach : undefined) !== storedReach) {
      update[fields.sourceScope] = sourceLabels(mapping.sources);
      update[fields.sourceReach] = mapping.sources.length && mapping.reach ? SOURCE_REACH_LABELS[mapping.reach] : null;
      sourcesFilled += 1;
    }
    if (Object.keys(update).length) updates.push({ id: String(row.__id), fields: update });
  }
  for (let index = 0; index < updates.length; index += 20) await updateRecords(TOOL_MAP_TABLE, updates.slice(index, index + 20));
  const presentAfter = new Set(rows.map(row => String(row.Tool_Key)));
  const seeding = nativeReferenceRows().filter(row => !presentAfter.has(row.key));
  if (seeding.length) await createRecords(TOOL_MAP_TABLE, seeding.map(row => ({ fields: recordFields(row, true, true) })));
  for (const row of seeding) count(categories, row.abstractCategory);
  const required = field.required || !options.deferRequired;
  if (!field.required && required) await requireAbstractCategory(TOOL_MAP_TABLE);
  categoryField = Promise.resolve({ ...field, present: true, required });
  categoryRequired = required;
  sourceField = Promise.resolve({ ...scopeField, present: true });
  return {
    field, seeded: seeded.map(row => row.key), rows: rows.length, filled, kept: rows.length - filled, categories, required,
    sources: { field: scopeField, filled: sourcesFilled, kept: rows.length - sourcesFilled, inputs }, duplicates: before.duplicates.length,
  };
}

export type NativeRowState = { key: string; present: boolean; category?: string; renderable?: boolean; toolId?: string; agentIds?: string };
export type CategoryReadiness = {
  field: FieldDetails; rows: number; missing: number; categories: Partial<Record<AbstractMcpCategory, number>>; native: NativeRowState[];
  sources: SourceFieldDetails & { inputs: Partial<Record<SourceId, number>> }; duplicates: number; ready: boolean; problems: string[];
};

/**
 * Whether the live Mission Tool Map is ready for Abstract_MCP_Category to become NOT NULL: the field exists as a single
 * select of exactly the Abstract MCP Categories that refuses new options, every row holds one, every native tool row is
 * present, the Source Scope fields hold the intake's inputs, and no key has a second row. Reads only.
 */
export async function toolMapCategoryReadiness(): Promise<CategoryReadiness> {
  const field = await inspectAbstractCategoryField(TOOL_MAP_TABLE);
  const sourceFields = await inspectSourceScopeFields(TOOL_MAP_TABLE);
  const problems: string[] = [];
  if (!field.present) problems.push('Abstract_MCP_Category does not exist yet.');
  else {
    if (field.id !== ABSTRACT_CATEGORY_FIELD.id) problems.push(`The field id is ${field.id}, not ${ABSTRACT_CATEGORY_FIELD.id}.`);
    if (field.type !== 'singleSelect') problems.push(`The field is ${field.type}, not a single select.`);
    if (field.choices.join(',') !== abstractMcpCategories.join(',')) problems.push('The field choices are not exactly the Abstract MCP Categories.');
    if (!field.preventAutoNewOptions) problems.push('The field accepts new options.');
  }
  if (!sourceFields.present) problems.push('Source_Scope and Source_Reach do not exist yet.');
  else if (!sourceFields.choicesAligned) problems.push('The Source Scope field choices are not exactly the intake inputs.');
  const all = await readMapRows(['Tool_Key', 'Tool_ID', 'Agent_IDs', 'Renderable', ...(field.present ? [ABSTRACT_CATEGORY_FIELD.dbFieldName] : []), ...(sourceFields.present ? [SOURCE_SCOPE_FIELD.dbFieldName] : [])]);
  const { first, duplicates } = byKey(all);
  const rows = [...first.values()];
  const categories: Partial<Record<AbstractMcpCategory, number>> = {};
  const inputs: Partial<Record<SourceId, number>> = {};
  let missing = 0;
  for (const row of rows) {
    const category = row[ABSTRACT_CATEGORY_FIELD.dbFieldName];
    if (isAbstractMcpCategory(category)) count(categories, category);
    else missing += 1;
    for (const source of parseSourceScope(row[SOURCE_SCOPE_FIELD.dbFieldName])) count(inputs, source);
  }
  if (missing) problems.push(`${missing} rows have no category.`);
  if (duplicates.length) problems.push(`${duplicates.length} rows repeat a key that already has a row.`);
  const native = NATIVE_MAP_TOOLS.map((tool): NativeRowState => {
    const row = first.get(tool.key);
    const category = row?.[ABSTRACT_CATEGORY_FIELD.dbFieldName];
    return row ? { key: tool.key, present: true, category: category === undefined || category === null ? undefined : String(category), renderable: row.Renderable === true, toolId: String(row.Tool_ID ?? ''), agentIds: String(row.Agent_IDs ?? '') } : { key: tool.key, present: false };
  });
  for (const row of native) if (!row.present) problems.push(`The native row ${row.key} is missing. pnpm gridlock:migrate-tool-map inserts it, and every Mission Tool Map sync after deployment writes it.`);
  return { field, rows: rows.length, missing, categories, native, sources: { ...sourceFields, inputs }, duplicates: duplicates.length, ready: !problems.length, problems };
}

/** GRIDLOCK's view of the Mission Tool Map: rows selected by Abstract_MCP_Category, connected and planned alike, with their Source Scope. */
export const teableToolMapReader: MissionToolMapReader = {
  async rowsForCategories(categories) {
    const wanted = categories.filter(isAbstractMcpCategory);
    if (!wanted.length || !(await categoryFieldState())?.present) return [];
    const withSources = Boolean((await sourceFieldState())?.present);
    const rows: Record<string, unknown>[] = [];
    for (let offset = 0; offset < 100 * PAGE; offset += PAGE) {
      const { rows: page } = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "Tool_Key", "Tool_Name", "Provider", "Tool_ID", "Agent_IDs", "Renderable", "Capability", "${ABSTRACT_CATEGORY_FIELD.dbFieldName}"${withSources ? `, "${SOURCE_SCOPE_FIELD.dbFieldName}", "${SOURCE_REACH_FIELD.dbFieldName}"` : ''} FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" WHERE "${ABSTRACT_CATEGORY_FIELD.dbFieldName}" IN (${wanted.map(quote).join(', ')}) ORDER BY "__auto_number" LIMIT ${PAGE} OFFSET ${offset}`);
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    const seen = new Set<string>();
    return rows.flatMap((row): CategoryToolRow[] => {
      const category = row[ABSTRACT_CATEGORY_FIELD.dbFieldName];
      const key = String(row.Tool_Key);
      if (!isAbstractMcpCategory(category) || !row.Tool_ID || seen.has(key)) return [];
      seen.add(key);
      return [{ key, toolId: String(row.Tool_ID), name: String(row.Tool_Name ?? ''), provider: String(row.Provider ?? ''), category,
        renderable: row.Renderable === true, agentIds: String(row.Agent_IDs ?? '').split(',').map(id => id.trim()).filter(Boolean), capability: planningText(String(row.Capability ?? '')),
        ...(withSources ? { sources: parseSourceScope(row[SOURCE_SCOPE_FIELD.dbFieldName]), reach: parseSourceReach(row[SOURCE_REACH_FIELD.dbFieldName]) } : {}) }];
    });
  },
};

// Registry rows carry setup instructions after the server summary; the planner and Layer 2 read only the summary.
const planningText = (capability: string) => capability.replace(/\s*(Planned|Blocked): [\s\S]*$/, '');

const categoryRow = (row: ToolMapRow): CategoryToolRow => ({
  key: row.key, toolId: row.toolId, name: row.name, provider: row.provider, category: row.abstractCategory, renderable: row.renderable, agentIds: row.agentIds, capability: planningText(row.capability),
  sources: row.sourceScope ?? [], reach: row.sourceReach,
});

/**
 * The planner's tools for a mission, found through GRIDLOCK from that mission's own intake; other missions are not
 * consulted. A mission reads the saved map and never rewrites it. A sync, when one is needed, is queued for the minute
 * drain. When Teable cannot be read, the same rows are taken from the current connections in memory.
 */
// Every preparation step plans from the same saved map; a failed read is not kept. Dispatch still checks grants and tool access itself.
const planningRows = createHeadCache<CategoryToolRow[]>(60000);
const gridlockSnapshot = createHeadCache<GridlockSnapshot | null>(60000);

function textCell(row: Record<string, unknown>, name: string): string {
  return String(row[name] ?? '');
}

/** Router-side read of the seeded GRIDLOCK tables. Agents never call this during a run. */
async function loadGridlockSnapshot(): Promise<GridlockSnapshot | null> {
  const base = TEABLE_BASE.baseId;
  const capabilities: GridlockCapability[] = [];
  const tools: GridlockTool[] = [];
  for (let offset = 0; offset < 5000; offset += 200) {
    const page = await sqlQuery(base, `SELECT "Capability", "Eligible_Agents", "Required_Capability", "Enabling_Tools_Note" FROM "${base}"."${TEABLE_BASE.gridlock.capabilities}" ORDER BY "__auto_number" LIMIT 200 OFFSET ${offset}`);
    for (const row of page.rows) capabilities.push({ intake: textCell(row, 'Capability'), capability: textCell(row, 'Required_Capability'), agents: textCell(row, 'Eligible_Agents'), note: textCell(row, 'Enabling_Tools_Note') });
    if (page.rows.length < 200) break;
  }
  for (let offset = 0; offset < 5000; offset += 200) {
    const page = await sqlQuery(base, `SELECT "Tool_Key", "Agent_IDs", "Functional_Capabilities" FROM "${base}"."${TEABLE_BASE.gridlock.tools}" ORDER BY "__auto_number" LIMIT 200 OFFSET ${offset}`);
    for (const row of page.rows) {
      const key = textCell(row, 'Tool_Key');
      const providerId = providerIdFromToolKey(key) ?? '';
      tools.push({ key, providerId, agentIds: textCell(row, 'Agent_IDs').split(',').map(id => id.trim()).filter(Boolean), capability: textCell(row, 'Functional_Capabilities') });
    }
    if (page.rows.length < 200) break;
  }
  return capabilities.length ? { capabilities, tools } : null;
}

async function enforceManifest(routing: MissionRouting, intake: IntakeState): Promise<MissionRouting> {
  if (process.env.NODE_TEST_CONTEXT) return routing;
  try {
    const snapshot = await gridlockSnapshot.read(loadGridlockSnapshot);
    if (!snapshot?.capabilities.length) return routing;
    return applyGridlockManifest(routing, intake, snapshot);
  } catch {
    return routing;
  }
}

export async function missionToolMap(state: RuntimeState, intake: IntakeState, _options: { refresh?: boolean } = {}): Promise<MissionRouting | undefined> {
  if (!state.connections.some(connection => connection.id.startsWith('provider_'))) return undefined;
  void import('./intelligence/deferred-teable').then(queue => queue.scheduleToolMapSync()).catch(() => undefined);
  try {
    const rows = await planningRows.read(() => teableToolMapReader.rowsForCategories(abstractMcpCategories));
    if (rows.length) return enforceManifest(await routeMission(intake, [], memoryToolMap(rows), 'Mission Tool Map'), intake);
  } catch { /* The connections below hold the same rows. */ }
  return enforceManifest(await routeMission(intake, [], memoryToolMap(mapRows(state).map(categoryRow)), 'Mission Tool Map rows from current connections'), intake);
}
