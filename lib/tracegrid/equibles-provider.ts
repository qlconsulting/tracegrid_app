import contracts from './provider-contracts/equibles-mcp.json';
import { RuntimeFailure, type Connection, type JsonObject, type ToolDefinition } from './runtime/contracts';
import { compileInputContract } from './runtime/validation';

export const EQUIBLES_ENDPOINT = 'https://mcp.equibles.com/mcp';
export const EQUIBLES_PROBE = 'GetMarketStatus';
export const EQUIBLES_ACCOUNT_TOOLS = new Set(['GetMyPortfolio', 'ListWebDataFeeds', 'GetWebDataFeed']);
export const EQUIBLES_METADATA_TOOLS = new Set(['GetInvestorRelationsNews', 'GetInvestorEventSlideMetadata', 'ListInvestorEvents', 'GetUpcomingInvestorEvents', 'GetEarningsCallEvent', 'ListFilings']);
export const EQUIBLES_DERIVED_TOOLS = new Set(['GetEarningsBrief', 'GetEarningsCallToneAndThemes', 'GetIndexForecast', 'GetInstitutionCloneBacktest']);
export const EQUIBLES_BLOCKED_TOOLS = ['AddPortfolioLot', 'UpdatePortfolioLot', 'ClosePortfolioLot', 'RemovePortfolioLot', 'CreateMyPortfolio', 'DeleteMyPortfolio', 'WatchInstrument', 'UnwatchInstrument', 'ReportProblem', 'SuggestToolImprovement'];
export const EQUIBLES_TOOLS = Object.keys(contracts);
export function equiblesConnection(connection: Pick<Connection, 'providerId' | 'endpoint'>) {
  return connection.providerId === 'equibles-mcp' || connection.endpoint === EQUIBLES_ENDPOINT;
}
const caps: Record<string, [number, number]> = {
  maxResults: [1, 50], maxItems: [1, 50], limit: [1, 50], maxResultsPerCompany: [1, 10],
  offset: [0, 10000], page: [1, 1000], snapshotOffset: [0, 1000],
  maxExcerptChars: [100, 2000], maxEvidenceCharacters: [100, 2000], evidenceOffset: [0, 100000],
  maxHistory: [1, 25], maxCovenants: [1, 25], maxDocuments: [1, 25], maxReportedTotals: [1, 25],
  historyOffset: [0, 10000], covenantOffset: [0, 10000], documentOffset: [0, 10000], reportedTotalOffset: [0, 10000],
  year: [1900, 2100], fiscalYear: [1900, 2100], fiscalQuarter: [1, 4], maxYears: [1, 10],
  maxPeriods: [1, 40], maxFilings: [1, 20], windowYears: [1, 20], days: [1, 365],
  minInstitutions: [1, 10], period: [1, 250], kPeriod: [1, 250], dPeriod: [1, 250], stdDev: [0.1, 10],
  startLine: [1, 1000000], endLine: [1, 1000000], crd: [1, 999999999],
};
function bound(schema: JsonObject, key = '', toolName = ''): JsonObject {
  const value = { ...schema }, types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (types.includes('object')) {
    const properties = Object.fromEntries(Object.entries((schema.properties ?? {}) as Record<string, JsonObject>).map(([name, item]) => [name, bound(item, name, toolName)]));
    value.properties = properties; value.additionalProperties = false;
    value.required = [...new Set([...(schema.required as string[] ?? []), ...Object.keys(properties).filter(name => /^(maxResults|maxItems|limit|maxExcerptChars|maxEvidenceCharacters|maxHistory|maxCovenants|maxDocuments|maxReportedTotals)$/.test(name))])];
  }
  if (types.includes('string')) { value.minLength = 1; value.maxLength = key === 'query' ? 1000 : ['ticker', 'benchmark', 'seriesId', 'cik'].includes(key) ? 40 : 300; }
  if (types.includes('array')) { value.minItems = 1; value.maxItems = key === 'institutionNames' ? 10 : 25; value.uniqueItems = true; value.items = bound(schema.items as JsonObject, key === 'tickers' || key === 'excludeTickers' ? 'ticker' : key, toolName); }
  if (types.includes('integer') || types.includes('number')) {
    const [minimum, maximum] = caps[key] ?? [-1000000000000000, 1000000000000000];
    value.minimum = minimum; value.maximum = maximum;
    if (key === 'limit' && ['GetEarningsBrief', 'GetEarningsCallToneAndThemes'].includes(toolName)) value.maximum = 8;
  }
  return value;
}
export const EQUIBLES_SCHEMAS: Record<string, JsonObject> = Object.fromEntries(Object.entries(contracts).map(([name, schema]) => [name, bound(schema as JsonObject, '', name)]));
export function assertEquiblesArguments(name: string, args: JsonObject) {
  const schema = EQUIBLES_SCHEMAS[name];
  const invalid = () => { throw new RuntimeFailure('invalid_arguments', 'Use the reviewed Equibles arguments, explicit result limits and valid date or document ranges.', 400); };
  if (!schema || !compileInputContract(schema)(args)) invalid();
  if (name === 'ReadDocumentLines' && (Number(args.endLine) < Number(args.startLine) || Number(args.endLine) - Number(args.startLine) >= 200)) invalid();
  for (const [start, end] of [['startDate', 'endDate'], ['fromDate', 'toDate']]) {
    if (typeof args[start] === 'string' && typeof args[end] === 'string' && Date.parse(args[start]) > Date.parse(args[end])) invalid();
  }
  for (const [key, value] of Object.entries(args)) {
    if (value !== null && /^(startDate|endDate|fromDate|toDate|reportDate|date|expiration|since|asOf|capturedAtOrBefore)$/.test(key)) {
      const text = String(value), parsed = Date.parse(text);
      if (!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(text) || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== text.slice(0, 10)) invalid();
    }
    if (key.startsWith('min')) {
      const other = args[`max${key.slice(3)}`];
      if (typeof value === 'number' && typeof other === 'number' && value > other) invalid();
    }
  }
  if (name === 'SearchDocuments' && args.ticker && (args.excludeTickers !== undefined || args.maxResultsPerCompany !== undefined)) invalid();
  if (name === 'GetInstitutionConsensusHoldings' && Number(args.minInstitutions) > (args.institutionNames as unknown[]).length) invalid();
}

const record = (value: unknown): JsonObject | undefined => value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : undefined;
export function equiblesPayloads(result: unknown): unknown[] {
  const root = record(result); if (!root) return [];
  const values: unknown[] = root.structuredContent === undefined ? [] : [root.structuredContent];
  if (Array.isArray(root.content)) for (const block of root.content) {
    const item = record(block); if (item?.type !== 'text' || typeof item.text !== 'string') continue;
    try { values.push(JSON.parse(item.text)); } catch { values.push(item.text); }
  }
  return values;
}
function failureText(text: string): RuntimeFailure | undefined {
  // Inspect the provider's preamble, not arbitrary quotations inside filings or transcript rows.
  const lead = text.split(/^\|/m)[0].replace(/[#*_`]/g, '').trim().slice(0, 1000);
  if (/^(?:(?:error|equibles|rate limited)\s*[:—-]?\s*)?(?:daily (?:call|request|usage) limit|rate limit|quota|(?:you(?:'ve| have)|your account has) (?:used|reached|exceeded)).{0,120}(?:exceed|reach|limit|used|reset)|^too many requests/i.test(lead)) return new RuntimeFailure('provider_error', 'Equibles reached its call allowance. Wait for the provider reset before an explicit retry.', 429);
  if (/^(?:error\s*[:—-]?\s*)?(?:unauthorized|invalid (?:api )?key|authentication (?:required|failed)|access token (?:expired|invalid)|please (?:sign|log) in)/i.test(lead)) return new RuntimeFailure('authentication_required', 'Equibles rejected the credential. Check the granted key or saved OAuth token.', 401);
  if (/(?:requires?|needs?|only available|available (?:only |on |with |to |for )|upgrade (?:your plan )?to|not (?:included|available)).{0,100}\b(?:paid|Plus|Pro)\b|(?:Free plan|your (?:current )?plan).{0,120}(?:does not|doesn't|upgrade|required|not available|not include)/i.test(lead)) return new RuntimeFailure('permission_denied', 'This Equibles operation requires a different account entitlement. Review the plan in Admin.', 403);
  if (/^(?:error\b|failed to\b|unable to\b|service (?:is )?(?:temporarily )?unavailable|request timed out|provider error)/i.test(lead)) return new RuntimeFailure('provider_error', 'Equibles could not complete the requested operation. No automatic retry was made.', 502);
}
export function assertEquiblesResult(result: unknown) {
  const root = record(result);
  if (record(root?._meta)?.['mcp/www_authenticate']) throw new RuntimeFailure('authentication_required', 'Equibles requires account authorization.', 401);
  const payloads = equiblesPayloads(result);
  for (const payload of payloads) {
    const value = record(payload);
    const text = typeof payload === 'string' ? payload : String(value?.message ?? value?.error ?? '');
    const failure = failureText(text); if (failure) throw failure;
    if (value?.code === 'rate_limited') throw new RuntimeFailure('provider_error', 'Equibles reached its call allowance. Wait for the provider reset before an explicit retry.', 429);
    if (value?.code === 'upgrade_required') throw new RuntimeFailure('permission_denied', 'This Equibles operation requires a different account entitlement. Review the plan in Admin.', 403);
    if (value?.error || value?.success === false || value?.successful === false || ['failed', 'error', 'rate_limited', 'upgrade_required'].includes(String(value?.status ?? value?.code).toLowerCase())) throw new RuntimeFailure('provider_error', 'Equibles returned an operation failure. The result was not accepted as data.', 502);
  }
  if (root?.isError || !payloads.some(value => typeof value === 'string' ? value.trim().length > 0 : value !== null)) throw new RuntimeFailure('provider_error', 'Equibles did not return a successful readable response.', 502);
}
export function assertEquiblesProbe(result: unknown) {
  assertEquiblesResult(result);
  const text = equiblesPayloads(result).map(value => typeof value === 'string' ? value : JSON.stringify(value)).join('\n');
  if (!/market|NYSE|Nasdaq/i.test(text) || !/\b(?:open|closed|pre-market|after-hours|regular|session)\b/i.test(text)) throw new RuntimeFailure('provider_error', 'Equibles did not confirm the expected market-status response.', 502);
}
export function equiblesProtocolFailure(error: unknown): RuntimeFailure | undefined {
  const code = record(error)?.code;
  if (code === 401) return new RuntimeFailure('authentication_required', 'Equibles rejected the granted key or saved OAuth token.', 401);
  if (code === 402 || code === 403) return new RuntimeFailure('permission_denied', 'Equibles refused the account entitlement or OAuth scope for this operation.', 403);
  if (code === 429) return new RuntimeFailure('provider_error', 'Equibles reached its call allowance. Wait for the provider reset before an explicit retry.', 429);
  return undefined;
}
function staleQuote(text: string): boolean {
  if (/\bstale\s*[:=]\s*true\b/i.test(text)) return true;
  const rows = text.split('\n').filter(line => line.trim().startsWith('|')).map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));
  const header = rows.findIndex(cells => cells.some(cell => /^stale$/i.test(cell)));
  if (header < 0) return false;
  const index = rows[header].findIndex(cell => /^stale$/i.test(cell));
  return rows.slice(header + 2).some(cells => /^true$/i.test(cells[index] ?? ''));
}
export function equiblesEvidenceReady(connection: Connection, tool: ToolDefinition, result: unknown): boolean | undefined {
  if (!equiblesConnection(connection)) return undefined;
  if (!EQUIBLES_TOOLS.includes(tool.remoteName) || EQUIBLES_ACCOUNT_TOOLS.has(tool.remoteName) || EQUIBLES_DERIVED_TOOLS.has(tool.remoteName) || EQUIBLES_METADATA_TOOLS.has(tool.remoteName) || tool.remoteName === EQUIBLES_PROBE) return false;
  try { assertEquiblesResult(result); } catch { return false; }
  let content = false, incomplete = false;
  const visit = (value: unknown, depth = 0): void => {
    if (depth > 20) { incomplete = true; return; }
    if (typeof value === 'string') {
      const lead = value.replace(/^#{1,6}\s+.+$/gm, '').replace(/[#*_`]/g, '').trim();
      if (/^(?:no (?:data|results?|readings?|filings?|transcript|records?|snapshot)|stock not found|snapshots? (?:are )?unavailable|data (?:is )?unavailable|transcript (?:is )?(?:unavailable|pending))/i.test(lead)) incomplete = true;
      if (tool.remoteName === 'GetLiveQuote' && staleQuote(value)) incomplete = true;
      const rows = value.split('\n').filter(line => /^\s*\|/.test(line));
      const table = rows.length >= 3 && rows.some(line => /^\s*\|[\s:|-]+\|\s*$/.test(line)) && rows.some(line => /\d/.test(line));
      const sourcedText = lead.length > 120 && /https:\/\/|\b(?:document|event)\s*(?:id|:)\s|\b(?:19|20)\d{2}-\d{2}-\d{2}\b/i.test(lead);
      if (table || sourcedText) content = true;
    } else if (Array.isArray(value)) value.forEach(item => visit(item, depth + 1));
    else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) {
      const field = key.toLowerCase();
      if (['stale', 'unavailable', 'pending'].includes(field) && item === true) incomplete = true;
      if (field === 'status' && /^(pending|unavailable|failed|empty)$/i.test(String(item))) incomplete = true;
      if (!['message', 'count', 'total', 'id', 'documentid', 'eventid', 'offset', 'limit'].includes(field)) {
        if (typeof item === 'number' && Number.isFinite(item)) content = true;
        visit(item, depth + 1);
      }
    }
  };
  equiblesPayloads(result).forEach(value => visit(value));
  return content && !incomplete;
}
