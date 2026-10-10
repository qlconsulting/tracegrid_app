import { RuntimeFailure, type JsonObject } from '../runtime/contracts';

/** Existing hosted MCP server. These names are not a REST client. */
export const TRACETIFY_PROVIDER_ID = 'tracetify-mcp';
export const TRACETIFY_AGENTS = ['a5', 'a7'] as const;
export const TRACETIFY_PLAN = { name: 'AppSumo 5-code', credits: 500, expires: false, startTraceCost: 10, tracesIfPoolIsOnlyStartTrace: 50 } as const;
export const TRACETIFY_POLL_MIN_MS = 10_000;
export const TRACETIFY_POLL_MAX_MS = 15_000;

const CRM_OR_REST = ['http://', 'https://tracetify.com/api/', '/v1/'];

type Param = { name: string; required?: boolean; kind: 'string' | 'number' | 'boolean'; enum?: readonly number[] };
type Tool = { name: string; effect: 'read' | 'write'; credits: number; params: readonly Param[] };

export const TRACETIFY_TOOLS: readonly Tool[] = [
  { name: 'search_reports', effect: 'read', credits: 0, params: [{ name: 'query', required: true, kind: 'string' }] },
  { name: 'read_report', effect: 'read', credits: 0, params: [{ name: 'slug', required: true, kind: 'string' }] },
  { name: 'get_trace', effect: 'read', credits: 0, params: [{ name: 'job_id', required: true, kind: 'string' }] },
  { name: 'gsc_overview', effect: 'read', credits: 0, params: [{ name: 'range_days', kind: 'number', enum: [28, 90] }] },
  { name: 'gsc_queries', effect: 'read', credits: 0, params: [{ name: 'range_days', kind: 'number', enum: [28, 90] }] },
  { name: 'gsc_pages', effect: 'read', credits: 0, params: [{ name: 'range_days', kind: 'number', enum: [28, 90] }] },
  { name: 'site_audit_get', effect: 'read', credits: 0, params: [{ name: 'audit_id', required: true, kind: 'string' }] },
  { name: 'start_trace', effect: 'write', credits: 10, params: [{ name: 'url', required: true, kind: 'string' }, { name: 'refresh', kind: 'boolean' }] },
  { name: 'unlock_report', effect: 'write', credits: 10, params: [{ name: 'slug', required: true, kind: 'string' }] },
  { name: 'site_audit_start', effect: 'write', credits: 3, params: [{ name: 'url', required: true, kind: 'string' }, { name: 'confirm', kind: 'boolean' }, { name: 'request_key', kind: 'string' }] },
  { name: 'research_competitors', effect: 'write', credits: 2, params: [{ name: 'domain', required: true, kind: 'string' }] },
  { name: 'research_domain_overview', effect: 'write', credits: 3, params: [{ name: 'domain', required: true, kind: 'string' }] },
  { name: 'research_backlinks', effect: 'write', credits: 3, params: [{ name: 'domain', required: true, kind: 'string' }] },
  { name: 'research_keyword_volume', effect: 'write', credits: 2, params: [{ name: 'keywords', required: true, kind: 'string' }, { name: 'location_code', kind: 'number' }] },
  { name: 'research_serp_breakdown', effect: 'write', credits: 3, params: [{ name: 'keyword', required: true, kind: 'string' }, { name: 'location_code', kind: 'number' }] },
  { name: 'research_competitor_ads', effect: 'write', credits: 3, params: [{ name: 'domain', required: true, kind: 'string' }] },
  { name: 'research_brand_lookup', effect: 'write', credits: 12, params: [{ name: 'brand', required: true, kind: 'string' }] },
  { name: 'backlink_directories', effect: 'write', credits: 8, params: [] },
];

export const TRACETIFY_TOOL_NAMES = TRACETIFY_TOOLS.map(tool => tool.name);
export const TRACETIFY_FREE_TOOLS = TRACETIFY_TOOLS.filter(tool => tool.effect === 'read').map(tool => tool.name);

export function tracetifyTool(name: string) { return TRACETIFY_TOOLS.find(tool => tool.name === name); }

export function tracetifyInputSchema(name: string): JsonObject | undefined {
  const tool = tracetifyTool(name);
  if (!tool) return undefined;
  const properties: JsonObject = {};
  const required: string[] = [];
  for (const param of tool.params) {
    properties[param.name] = param.enum ? { type: param.kind, enum: [...param.enum] } : { type: param.kind };
    if (param.required) required.push(param.name);
  }
  return { type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false };
}

type Read = { library: boolean; timelineLockedCost: number | null; unlocked: boolean };
type State = { remaining: number; live: boolean; directoriesDay: string | null; lastPollAt: number | null; startedAudit: boolean; reads: Map<string, Read>; overviews: Set<string> };

const state: State = { remaining: TRACETIFY_PLAN.credits, live: false, directoriesDay: null, lastPollAt: null, startedAudit: false, reads: new Map(), overviews: new Set() };
let now = () => Date.now();

export function resetTracetifyBudget(clock: () => number = () => Date.now()) {
  now = clock;
  state.remaining = TRACETIFY_PLAN.credits;
  state.live = false;
  state.directoriesDay = null;
  state.lastPollAt = null;
  state.startedAudit = false;
  state.reads.clear();
  state.overviews.clear();
}

export function tracetifyBalance() { return { remaining: state.remaining, live: state.live, staticCredits: TRACETIFY_PLAN.credits }; }

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function libraryReport(value: unknown) {
  const row = record(value);
  return row.library === true;
}

export function noteTracetifyResult(name: string, result: unknown) {
  const row = record(result);
  if (typeof row.balance === 'number') {
    state.remaining = row.balance;
    state.live = true;
  }
  if (name === 'read_report') {
    const slug = typeof row.slug === 'string' ? row.slug : '';
    const locked = record(row.timelineLocked);
    state.reads.set(slug, { library: libraryReport(row), timelineLockedCost: typeof locked.cost === 'number' ? locked.cost : null, unlocked: row.unlocked === true || !('timelineLocked' in row) });
  }
  if (name === 'research_domain_overview' && typeof row.domain === 'string') state.overviews.add(row.domain);
  if (name === 'site_audit_start') state.startedAudit = true;
  if (row.cached === true) return 0;
  return undefined;
}

function argumentsOf(tool: Tool, args: Record<string, unknown>) {
  const unknown = Object.keys(args).filter(key => !tool.params.some(param => param.name === key));
  if (unknown.length) throw new RuntimeFailure('invalid_arguments', `${tool.name} has no argument ${unknown[0]}.`, 400);
  const clean: Record<string, unknown> = {};
  for (const param of tool.params) {
    if (!(param.name in args) || args[param.name] === undefined) {
      if (param.required) throw new RuntimeFailure('invalid_arguments', `${tool.name} needs ${param.name}.`, 400);
      continue;
    }
    const value = args[param.name];
    if (param.kind === 'string' && typeof value !== 'string') throw new RuntimeFailure('invalid_arguments', `${param.name} is a string.`, 400);
    if (param.kind === 'number' && typeof value !== 'number') throw new RuntimeFailure('invalid_arguments', `${param.name} is a number.`, 400);
    if (param.kind === 'boolean' && typeof value !== 'boolean') throw new RuntimeFailure('invalid_arguments', `${param.name} is a boolean.`, 400);
    if (param.enum && !param.enum.includes(value as number)) throw new RuntimeFailure('invalid_arguments', `${param.name} is 28 or 90.`, 400);
    clean[param.name] = value;
  }
  if (tool.name === 'research_keyword_volume') {
    const keywords = String(clean.keywords).split(',').map(item => item.trim()).filter(Boolean);
    if (keywords.length < 1 || keywords.length > 10) throw new RuntimeFailure('invalid_arguments', 'research_keyword_volume takes 1 to 10 keywords.', 400);
  }
  return clean;
}

export type TracetifyCallInput = {
  agentId: 'a5' | 'a7';
  name: string;
  args?: Record<string, unknown>;
  ownSite?: boolean;
  fresh?: boolean;
  searchMiss?: boolean;
  libraryReport?: boolean;
  quotedCost?: number;
  agreed?: boolean;
  missionNeedsCredit?: boolean;
};

/** One MCP tools/call. a5 and a7 share the credit pool. No REST path is built. */
export function prepareTracetifyCall(input: TracetifyCallInput) {
  if (!TRACETIFY_AGENTS.includes(input.agentId)) throw new RuntimeFailure('permission_denied', 'Tracetify base tools are for Entity Discovery and Entity Research.', 403);
  const tool = tracetifyTool(input.name);
  if (!tool) throw new RuntimeFailure('tool_unavailable', `${input.name} is not a pre-registered Tracetify tool.`, 409);
  const args = argumentsOf(tool, input.args ?? {});
  if (tool.name === 'research_domain_overview' && input.ownSite) throw new RuntimeFailure('invalid_arguments', 'Use a gsc tool for the user’s own site.', 400);
  if (tool.name === 'start_trace' && !input.searchMiss && !input.fresh) throw new RuntimeFailure('invalid_arguments', 'Call search_reports before start_trace unless the mission asks for fresh data.', 400);
  if (tool.name === 'get_trace') {
    if (state.lastPollAt !== null && now() - state.lastPollAt < TRACETIFY_POLL_MIN_MS) throw new RuntimeFailure('invalid_arguments', 'Poll get_trace every 10 to 15 seconds.', 429);
    state.lastPollAt = now();
  }
  if (tool.name === 'site_audit_get' && !state.startedAudit) throw new RuntimeFailure('invalid_arguments', 'Call site_audit_start before site_audit_get.', 400);
  if (tool.name === 'unlock_report') {
    const slug = String(args.slug);
    const prior = state.reads.get(slug);
    if (input.libraryReport || prior?.library) throw new RuntimeFailure('invalid_arguments', 'Library reports are already unlocked. Use read_report.', 400);
    if (!prior || prior.timelineLockedCost === null) throw new RuntimeFailure('invalid_arguments', 'Read the report and quote timelineLocked.cost before unlock_report.', 400);
    if (input.quotedCost !== prior.timelineLockedCost || input.agreed !== true) throw new RuntimeFailure('approval_required', 'unlock_report waits for an explicit yes to the quoted price.', 403);
  }
  if (tool.effect === 'write' && tool.name !== 'unlock_report' && input.missionNeedsCredit !== true && tool.name !== 'site_audit_start') {
    throw new RuntimeFailure('invalid_arguments', 'A credit tool runs only when the mission needs that answer.', 400);
  }
  let cost = tool.credits;
  if (tool.name === 'site_audit_start' && args.confirm !== true) cost = 0;
  if (tool.name === 'unlock_report' && state.reads.get(String(args.slug))?.unlocked) cost = 0;
  if (tool.name === 'backlink_directories') {
    const day = new Date(now()).toISOString().slice(0, 10);
    if (state.directoriesDay === day) cost = 0;
    else state.directoriesDay = day;
  }
  if (tool.name === 'research_competitors' && typeof args.domain === 'string' && state.overviews.has(args.domain)) cost = 0;
  if (cost > 0 && state.remaining < cost) throw new RuntimeFailure('provider_error', 'The Tracetify credit pool cannot cover this call.', 402);
  if (cost > 0) state.remaining -= cost;
  const serialized = JSON.stringify({ method: 'tools/call', params: { name: tool.name, arguments: args } });
  if (CRM_OR_REST.some(token => serialized.includes(token))) throw new RuntimeFailure('invalid_arguments', 'Tracetify calls stay on the MCP tool name.', 400);
  return { providerId: TRACETIFY_PROVIDER_ID, method: 'tools/call' as const, params: { name: tool.name, arguments: args }, credits: cost };
}

export function fanTracetifyCalls(calls: readonly { name: string }[]) {
  const credit = calls.filter(call => tracetifyTool(call.name)?.effect === 'write');
  if (credit.length > 1) throw new RuntimeFailure('invalid_arguments', 'Do not fan a Tracetify credit tool across sub-agents.', 400);
  if (calls.length > 32) throw new RuntimeFailure('invalid_arguments', 'At most 32 Tracetify calls are in flight.', 400);
  return [...calls].sort((left, right) => Number(tracetifyTool(right.name)?.effect === 'read') - Number(tracetifyTool(left.name)?.effect === 'read'));
}

/** null was not checked. An empty list was checked and found nothing. */
export function competitorAdSource(value: unknown) {
  if (value === null) return { checked: false, empty: false };
  if (Array.isArray(value)) return { checked: true, empty: value.length === 0 };
  return { checked: true, empty: false };
}

export type TracetifyMcpClient = { callTool: (input: { name: string; arguments: Record<string, unknown> }) => Promise<unknown> };

export async function callTracetifyTool(input: TracetifyCallInput, client: TracetifyMcpClient) {
  const call = prepareTracetifyCall(input);
  const result = await client.callTool({ name: call.params.name, arguments: call.params.arguments });
  const cached = noteTracetifyResult(call.params.name, result);
  if (cached === 0 && call.credits > 0) state.remaining += call.credits;
  return { call, result, balance: tracetifyBalance() };
}
