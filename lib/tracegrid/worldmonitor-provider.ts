import contracts from './provider-contracts/worldmonitor-mcp.json';
import { RuntimeFailure, type Connection, type JsonObject, type ToolDefinition } from './runtime/contracts';
import { compileInputContract } from './runtime/validation';

export const WORLD_MONITOR_ENDPOINT = 'https://worldmonitor.app/mcp';
export const WORLD_MONITOR_ACCOUNT_RESOURCE = 'worldmonitor://account/mcp-allowance';
const reviewed = contracts as Record<string, { schema: JsonObject; access: string; weight: number; onDemand: boolean }>;
export const WORLD_MONITOR_TOOLS = Object.keys(reviewed);
export const WORLD_MONITOR_ON_DEMAND = WORLD_MONITOR_TOOLS.filter(name => reviewed[name].onDemand);
export const WORLD_MONITOR_DERIVED = new Set([
  'get_world_brief', 'get_country_brief', 'analyze_situation', 'generate_forecasts',
  'get_forecast_predictions', 'get_forecast_scorecard', 'classify_event', 'analyze_news_headlines',
  'extract_entities', 'simulate_infrastructure_cascade',
]);
export const WORLD_MONITOR_METADATA = new Set(['get_sources', 'describe_tool']);
export function worldMonitorConnection(connection: Pick<Connection, 'providerId' | 'endpoint'>) {
  return connection.providerId === 'worldmonitor' || connection.endpoint === WORLD_MONITOR_ENDPOINT;
}
const bounds: Record<string, [number, number]> = {
  limit: [1, 50], page_size: [1, 50], year: [1900, 2100], min_fatalities: [0, 10000000],
  min_importance: [0, 100], min_magnitude: [0, 10], min_aqi: [0, 1000], min_automation_score: [1, 100],
  passengers: [1, 9], trip_duration: [1, 30], lat: [-90, 90], lon: [-180, 180],
  radius_km: [0.1, 1000], disruption_level: [0.1, 1], from: [0, 8640000000000], to: [0, 8640000000000],
};
function boundedSchema(schema: JsonObject, key = ''): JsonObject {
  const result = { ...schema };
  if (schema.type === 'object') {
    result.additionalProperties = false;
    const properties = Object.fromEntries(Object.entries((schema.properties ?? {}) as Record<string, JsonObject>).map(([name, value]) => [name, boundedSchema(value, name)]));
    result.properties = properties;
    // No provider default may silently choose an uncapped/large result window.
    result.required = [...new Set([...(schema.required as string[] ?? []), ...['limit', 'page_size'].filter(name => name in properties)])];
  }
  if (schema.type === 'string') {
    result.maxLength = Math.min(Number(schema.maxLength ?? 2000), key === 'jmespath' ? 1024 : 2000);
    if (key === 'jmespath') result.minLength = 1;
  }
  if (schema.type === 'array') {
    result.maxItems = Math.min(Number(schema.maxItems ?? 30), 30);
    if (schema.items) result.items = boundedSchema(schema.items as JsonObject, key);
  }
  if ((schema.type === 'number' || schema.type === 'integer') && bounds[key]) {
    const [min, max] = bounds[key];
    result.minimum = Math.max(Number(schema.minimum ?? min), min);
    result.maximum = Math.min(Number(schema.maximum ?? max), max);
    if (['limit', 'page_size', 'year', 'passengers', 'trip_duration', 'from', 'to'].includes(key)) result.type = 'integer';
  }
  // Unprojected output preserves coverage, timestamps and source provenance for evidence review.
  if (key === 'jmespath') result.description = 'Optional bounded inspection projection. Projected results are not collected as source evidence because provenance or coverage may be omitted.';
  return result;
}
export const WORLD_MONITOR_SCHEMAS: Record<string, JsonObject> = Object.fromEntries(WORLD_MONITOR_TOOLS.map(name => [name, boundedSchema(reviewed[name].schema)]));

export function assertWorldMonitorArguments(name: string, args: JsonObject) {
  const schema = WORLD_MONITOR_SCHEMAS[name];
  const invalid = () => { throw new RuntimeFailure('invalid_arguments', 'Use the reviewed World Monitor arguments, bounded result limits and valid date or location scope.', 400); };
  if (!schema || !compileInputContract(schema)(args)) invalid();
  if (typeof args.jmespath === 'string' && Buffer.byteLength(args.jmespath) > 1024) invalid();
  if (typeof args.from === 'number' && typeof args.to === 'number' && args.from > args.to) invalid();
  if (name === 'get_intel_timeline' && !args.domain && !args.country) invalid();
  if (name === 'get_five_factor_scorecard' && ['country_code', 'preset', 'members'].filter(key => args[key] !== undefined).length !== 1) invalid();
  if (name === 'get_signal_convergence' && ['lat', 'lon', 'radius_km'].some(key => args[key] !== undefined) && !['lat', 'lon', 'radius_km'].every(key => args[key] !== undefined)) invalid();
  if (name === 'get_population_exposure' && args.mode === 'point' && (args.lat === undefined || args.lon === undefined)) invalid();
  if (name === 'get_company_intelligence') {
    if (args.view === 'filings-search' ? !args.query || Number(args.limit) > 25 : !args.ticker && !args.name) invalid();
  }
  if (name === 'describe_tool' && !WORLD_MONITOR_TOOLS.includes(String(args.tool_name))) invalid();
  if (name.startsWith('search_flight')) {
    for (const key of ['origin', 'destination']) if (!/^[A-Z]{3}$/.test(String(args[key]))) invalid();
    for (const key of ['departure_date', 'return_date', 'start_date', 'end_date']) if (args[key] !== undefined) {
      const value = String(args[key]), parsed = Date.parse(value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== value) invalid();
    }
    if (args.return_date && String(args.return_date) < String(args.departure_date)) invalid();
    if (args.start_date && args.end_date && (String(args.end_date) < String(args.start_date) || Date.parse(String(args.end_date)) - Date.parse(String(args.start_date)) > 31 * 86400000)) invalid();
    if (args.is_round_trip === true && !args.trip_duration) invalid();
  }
}

function object(value: unknown): JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : undefined;
}
/** Inspect both MCP forms; a success-looking structured result cannot hide a text error. */
export function worldMonitorPayloads(result: unknown): unknown[] {
  const root = object(result);
  if (!root) return [];
  const payloads: unknown[] = [];
  if (root.structuredContent !== undefined) payloads.push(root.structuredContent);
  if (Array.isArray(root.content)) for (const block of root.content) {
    const item = object(block);
    if (item?.type === 'text' && typeof item.text === 'string') {
      try { payloads.push(JSON.parse(item.text)); } catch { /* Free text does not establish data or account access. */ }
    }
  }
  if (!('content' in root) && !('structuredContent' in root)) payloads.push(root);
  return payloads;
}
export function assertWorldMonitorResult(result: unknown) {
  const root = object(result);
  if (object(root?._meta)?.['mcp/www_authenticate']) throw new RuntimeFailure('authentication_required', 'World Monitor requires account authorization. Check the granted key or saved OAuth token.', 401);
  if (root?.isError) throw new RuntimeFailure('provider_error', 'World Monitor returned an operation failure. The task was not successful.', 502);
  const payloads = worldMonitorPayloads(result);
  if (!payloads.length) throw new RuntimeFailure('provider_error', 'World Monitor did not return a readable data response.', 502);
  for (const payload of payloads) {
    const value = object(payload);
    if (!value) continue;
    if ('_budget_exceeded' in value) throw new RuntimeFailure('provider_error', 'World Monitor exceeded its response budget. Narrow the filters or projection before an explicit retry; the executed call may have consumed quota.', 502);
    if ('_jmespath_error' in value) throw new RuntimeFailure('invalid_arguments', 'World Monitor rejected the projection. Correct it before an explicit retry; the executed call may have consumed quota.', 400);
    if (value.error || value.success === false || value.successful === false || ['error', 'failed', 'failure'].includes(String(value.status).toLowerCase())) throw new RuntimeFailure('provider_error', 'World Monitor returned an application error. The task was not successful.', 502);
  }
}
/** No provider account counters or account-resource content leave this administrator-only check. */
export function assertWorldMonitorAccount(result: unknown) {
  const root = object(result), contents = root?.contents;
  if (!Array.isArray(contents)) throw new RuntimeFailure('authentication_required', 'World Monitor did not confirm account access.', 401);
  for (const block of contents) {
    const item = object(block);
    if (item?.uri !== WORLD_MONITOR_ACCOUNT_RESOURCE || typeof item.text !== 'string') continue;
    let account: JsonObject | undefined;
    try { account = object(JSON.parse(item.text)); } catch { continue; }
    if (account && !account.error && ['used', 'limit', 'remaining'].every(key => typeof account[key] === 'number' && Number.isFinite(account[key]) && Number(account[key]) >= 0)) return;
  }
  throw new RuntimeFailure('authentication_required', 'World Monitor did not confirm account access. Check the granted key or saved OAuth token.', 401);
}
export function worldMonitorProtocolFailure(error: unknown): RuntimeFailure | undefined {
  const code = object(error)?.code;
  const timeout = object(object(error)?.data);
  // The SDK's RequestTimeout shares -32001 with this provider's authentication error.
  if (code === -32001 && (typeof timeout?.timeout === 'number' || typeof timeout?.maxTotalTimeout === 'number')) return new RuntimeFailure('timeout', 'The World Monitor request timed out. Reconcile its outcome before an explicit retry.', 504);
  if (code === -32001 || code === 401) return new RuntimeFailure('authentication_required', 'World Monitor rejected the credential. Check the granted key or saved OAuth token.', 401);
  if (code === -32002 || code === 403) return new RuntimeFailure('permission_denied', 'This World Monitor account does not have access to the requested data. Review its plan or entitlement in Admin.', 403);
  if (code === -32029 || code === 429) return new RuntimeFailure('provider_error', 'World Monitor reached a rate or allowance limit. Wait for the provider reset before an explicit retry.', 429);
  if (code === -32602) return new RuntimeFailure('invalid_arguments', 'World Monitor rejected the tool arguments.', 400);
  if (code === -32603 || code === 503) return new RuntimeFailure('provider_error', 'World Monitor could not serve the request. No automatic retry was made.', 503);
  return undefined;
}

/** Derived analysis, metadata and degraded/empty coverage never become completed source evidence. */
export function worldMonitorEvidenceReady(connection: Connection, tool: ToolDefinition, args: JsonObject, result: unknown): boolean | undefined {
  if (!worldMonitorConnection(connection)) return undefined;
  if (!WORLD_MONITOR_TOOLS.includes(tool.remoteName) || WORLD_MONITOR_DERIVED.has(tool.remoteName) || WORLD_MONITOR_METADATA.has(tool.remoteName) || args.summary === true || args.jmespath !== undefined) return false;
  try { assertWorldMonitorResult(result); } catch { return false; }
  let degraded = false, substantive = false;
  const visit = (value: unknown, depth = 0): void => {
    if (depth > 20) { degraded = true; return; }
    if (Array.isArray(value)) { value.forEach(item => visit(item, depth + 1)); return; }
    const data = object(value);
    if (!data) return;
    for (const [key, item] of Object.entries(data)) {
      if ((['stale', 'degraded', 'disabled', 'truncated', '_budget_exceeded'].includes(key) && item === true) || ['coverageState', 'status', 'sourceStatus'].includes(key) && /^(disabled|degraded|unavailable|not[_ -]covered|error|failed|pending|empty|partial)$/i.test(String(item))) degraded = true;
      if (/^(sourceUrl|source_url|url|link|permalink)$/.test(key) && typeof item === 'string' && /^https:\/\//.test(item)) substantive = true;
      if (typeof item === 'object' && item !== null) visit(item, depth + 1);
    }
  };
  worldMonitorPayloads(result).forEach(payload => visit(payload));
  // Source-linked records still enter ordinary QA/QC as pending, never pre-validated.
  return substantive && !degraded;
}
