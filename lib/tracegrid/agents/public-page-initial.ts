import { randomUUID } from 'node:crypto';
import { providerSecretAliases } from '../provider-catalog';
import { registryServer } from '../mcp-registry';
import { missionToolContainmentViolation, type ContainmentRole } from '../governance/mission-tool-containment';
import { createSafeTransport, type SafeTransport } from '../runtime/network';
import { RuntimeFailure } from '../runtime/contracts';
import { publicSourceUrl } from '../source-retrieval/url';

/** Public page collection. Other agents do not use this catalog. */
export const PUBLIC_PAGE_AGENT_ID = 'a3';

const RTRVR_API = 'https://api.rtrvr.ai';
const RTRVR_MCP = 'https://mcp.rtrvr.ai';
const NOTTE_API = 'https://api.notte.cc';
const SEARCH1_API = 'https://api.search1api.com';

const SIGNED_IN_TOOLS = ['scrape', 'cloud_scrape', 'get_page_data', 'get_browser_tabs'] as const;
type SignedInTool = typeof SIGNED_IN_TOOLS[number];
const NOTTE_DEPTH = ['standard', 'fast', 'deep'] as const;
const NOTTE_OUTPUT = ['searchResults', 'sourcedAnswer', 'structured'] as const;
type NotteDepth = typeof NOTTE_DEPTH[number];
type NotteOutput = typeof NOTTE_OUTPUT[number];

export type InitialTransportFactory = (
  endpoint: string,
  allowedOrigins: readonly string[],
  headers: Record<string, string>,
  timeoutMs: number,
) => SafeTransport;

export type PageExtraction = { totalBudgetMs?: number; pageLoadDelay?: number; maxParallelTabs?: number; onlyTextContent?: boolean };
export type ProxyLocation = { country?: string; region?: string; city?: string };
export type PageProxy = { mode: 'none' | 'custom' | 'default' | 'device'; location?: ProxyLocation };
type PageOptions = { visual?: boolean; links?: boolean; instructions?: string };

export type PublicPageJob =
  | ({ kind: 'page'; urls: string[]; trajectoryId?: string; extraction?: PageExtraction; proxy?: PageProxy; inlineOutputMaxBytes?: number } & PageOptions)
  | ({ kind: 'signed-in'; url: string; tool?: SignedInTool; params?: Record<string, unknown>; deviceId?: string } & PageOptions)
  | ({
      kind: 'planned';
      input: string;
      urls?: string[];
      schema?: Record<string, unknown>;
      variables?: Record<string, unknown>;
      files?: { displayName: string; uri: string; mimeType: string }[];
      dataInputs?: Record<string, unknown>;
      browser?: { timezone?: string; locale?: string };
      location?: ProxyLocation;
    } & PageOptions)
  | { kind: 'question'; query: string; depth?: NotteDepth; outputType?: NotteOutput }
  | { kind: 'search'; query: string; maxResults?: number; crawlResults?: number; includeSites?: string[]; excludeSites?: string[]; language?: string; depth?: NotteDepth; outputType?: NotteOutput }
  | { kind: 'news'; query: string; maxResults?: number; crawlResults?: number; includeSites?: string[]; excludeSites?: string[]; language?: string; depth?: NotteDepth; outputType?: NotteOutput }
  | { kind: 'trending'; maxResults?: number }
  | { kind: 'account-trail'; limit?: number; cursor?: string; since?: string; until?: string; action?: string; entity_type?: string; actor_id?: string };

export type InitialCall = {
  provider: 'rtrvr' | 'notte' | 'search1api';
  method: string;
  url: string;
  status: number;
  collected: boolean;
  kept: unknown;
  /** The call could not be made, or it failed. It is not repeated. */
  exhausted?: boolean;
  /**
   * Why a call with status 0 has no answer: no granted credential, refused by containment, no answer in time, a failure
   * before or without an answer, or a connection that ended after the request may have been sent.
   */
  reason?: 'no-credential' | 'refused' | 'timeout' | 'failed' | 'dropped';
};

/** News search_service values from Search1API's news docs. Empty string is listed there and is not an outlet. */
export const SEARCH1_NEWS_OUTLETS = [
  { id: 'google', outlet: 'Google News' },
  { id: 'bing', outlet: 'Bing News' },
  { id: 'duckduckgo', outlet: 'DuckDuckGo News' },
  { id: 'yahoo', outlet: 'Yahoo News' },
  { id: 'hackernews', outlet: 'Hacker News' },
  { id: 'reuters', outlet: 'Reuters' },
] as const;

export type PublicPageInitialResult = {
  calls: InitialCall[];
  mcpToolIds: readonly string[];
  findings: boolean;
  exhausted: boolean;
  noFindings: boolean;
  /** Relevant follow-on tools still run after the base APIs, including when a base call succeeded. */
  followOn: boolean;
};

const SECRET_KEY = /authorization|api[-_]?key|token|secret|password|cookie|vault_id|auth_ids|cdp_url|chrome_args|advanced_stealth/i;

/** Search1API aliases already registered for this app. No new name is added while one of these exists. */
export function search1ApiEnvAliases(): readonly string[] {
  const catalog = providerSecretAliases('search1api-mcp');
  const registry = registryServer('search1api-mcp')?.auth?.env ?? [];
  const aliases = [...new Set([...catalog, ...registry])];
  return aliases.length ? aliases : ['SEARCH1API_API_KEY'];
}

/** Bearer header from the granted Search1API env alias. The value is never written here. */
export function search1ApiAuthorization(env: Record<string, string | undefined>): string {
  for (const alias of search1ApiEnvAliases()) {
    const value = env[alias]?.trim();
    if (value && !/[\r\n]/.test(value)) return `Bearer ${value}`;
  }
  throw new RuntimeFailure('authentication_required', 'The Search1API credential is not available in this app runtime.', 401);
}

function bearer(value: string): string {
  if (!value.startsWith('Bearer ') || value.length < 12 || /[\r\n]/.test(value)) throw new RuntimeFailure('authentication_required', 'The provider credential must be an app-granted bearer token.', 401);
  return value;
}

function secretOf(authorization: string): string {
  return authorization.slice('Bearer '.length);
}

function assertNoSecret(url: string, body: string | undefined, secret: string) {
  if (secret && (url.includes(secret) || body?.includes(secret) || decodeURIComponent(url).includes(secret))) throw new RuntimeFailure('invalid_arguments', 'Provider credentials cannot appear in request arguments.', 400);
}

function pageUrl(value: string): string {
  return publicSourceUrl(value).href;
}

function text(value: unknown, max: number, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new RuntimeFailure('invalid_arguments', `${label} is required.`, 400);
  return value.trim();
}

function optionalText(value: unknown, max: number): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > max) throw new RuntimeFailure('invalid_arguments', 'A text field is outside its limit.', 400);
  return value;
}

function integer(value: number, min: number, max: number, label: string): number {
  if (!Number.isInteger(value) || value < min || value > max) throw new RuntimeFailure('invalid_arguments', `${label} is outside its limit.`, 400);
  return value;
}

function rejectSecrets(value: unknown, depth = 0): void {
  if (depth > 6 || !value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (SECRET_KEY.test(key)) throw new RuntimeFailure('invalid_arguments', 'Credentials are not accepted in this request.', 400);
    rejectSecrets(child, depth + 1);
  }
}

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => SECRET_KEY.test(key) ? [] : [[key, redact(child)]]));
}

function plainObject(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RuntimeFailure('invalid_arguments', `${label} must be an object.`, 400);
  rejectSecrets(value);
  return value as Record<string, unknown>;
}

function location(value: ProxyLocation | undefined): ProxyLocation | undefined {
  if (!value) return undefined;
  const kept = {
    ...(value.country !== undefined ? { country: optionalText(value.country, 80) } : {}),
    ...(value.region !== undefined ? { region: optionalText(value.region, 80) } : {}),
    ...(value.city !== undefined ? { city: optionalText(value.city, 80) } : {}),
  };
  return Object.values(kept).some(Boolean) ? kept : undefined;
}

function urlsOf(values: readonly string[]): string[] {
  if (!values.length || values.length > 10) throw new RuntimeFailure('invalid_arguments', 'Provide one to ten absolute page URLs.', 400);
  return values.map(pageUrl);
}

function contain(role: ContainmentRole, providerId: string, remoteName: string) {
  const violation = missionToolContainmentViolation(role, { providerId, remoteName, title: remoteName, effect: 'unknown' });
  if (violation) throw new RuntimeFailure('permission_denied', `TraceGrid mission tool containment refused this call because ${violation}`, 403);
}

function scrapeBody(job: Extract<PublicPageJob, { kind: 'page' }>, trajectoryId: string) {
  const extraction = job.extraction ?? {};
  const proxy = job.proxy;
  if (proxy?.location && proxy.mode !== 'default') throw new RuntimeFailure('invalid_arguments', 'Proxy location is sent only for managed mode default.', 400);
  const totalBudgetMs = extraction.totalBudgetMs === undefined ? 15000 : integer(extraction.totalBudgetMs, 1500, 30000, 'totalBudgetMs');
  const extractionConfig: Record<string, unknown> = { totalBudgetMs };
  if (extraction.pageLoadDelay !== undefined) extractionConfig.pageLoadDelay = integer(extraction.pageLoadDelay, 0, 60000, 'pageLoadDelay');
  if (extraction.maxParallelTabs !== undefined) extractionConfig.maxParallelTabs = integer(extraction.maxParallelTabs, 1, 8, 'maxParallelTabs');
  if (extraction.onlyTextContent !== undefined) extractionConfig.onlyTextContent = extraction.onlyTextContent === true;
  const proxyConfig = proxy ? { mode: proxy.mode, ...(proxy.mode === 'default' && location(proxy.location) ? { location: location(proxy.location) } : {}) } : undefined;
  return {
    urls: urlsOf(job.urls),
    trajectoryId,
    ...(proxyConfig ? { settings: { extractionConfig, proxyConfig } } : { settings: { extractionConfig } }),
    response: { inlineOutputMaxBytes: job.inlineOutputMaxBytes === undefined ? 1048576 : integer(job.inlineOutputMaxBytes, 1, 10485760, 'inlineOutputMaxBytes') },
  };
}

function signedInBody(job: Extract<PublicPageJob, { kind: 'signed-in' }>) {
  const tool = job.tool ?? (job.deviceId ? 'scrape' : 'cloud_scrape');
  if (!(SIGNED_IN_TOOLS as readonly string[]).includes(tool)) throw new RuntimeFailure('invalid_arguments', 'This initial catalog does not call that rtrvr tool.', 400);
  const params = { ...(job.params ?? {}) };
  rejectSecrets(params);
  if (tool === 'scrape' && params.target === undefined) params.target = job.deviceId ? 'extension' : 'cloud';
  return { tool, params, ...(job.deviceId ? { deviceId: text(job.deviceId, 200, 'deviceId') } : {}) };
}

function agentBody(job: Extract<PublicPageJob, { kind: 'planned' }>) {
  const input = text(job.input, 8000, 'input');
  const browser = job.browser ? { ...(job.browser.timezone !== undefined ? { timezone: optionalText(job.browser.timezone, 80) } : {}), ...(job.browser.locale !== undefined ? { locale: optionalText(job.browser.locale, 80) } : {}) } : undefined;
  const files = job.files?.map(file => ({ displayName: text(file.displayName, 200, 'displayName'), uri: pageUrl(file.uri), mimeType: text(file.mimeType, 120, 'mimeType') }));
  if (files?.some(file => !/^[\w.+-]+\/[\w.+-]+$/.test(file.mimeType))) throw new RuntimeFailure('invalid_arguments', 'A file mime type is not usable.', 400);
  return {
    input,
    ...(job.urls?.length ? { urls: urlsOf(job.urls) } : {}),
    ...(job.schema ? { schema: plainObject(job.schema, 'schema') } : {}),
    ...(job.variables ? { variables: plainObject(job.variables, 'variables') } : {}),
    ...(files?.length ? { files } : {}),
    ...(job.dataInputs ? { dataInputs: plainObject(job.dataInputs, 'dataInputs') } : {}),
    settings: { ...(browser && Object.keys(browser).length ? { browser } : {}), ...(location(job.location) ? { proxyConfig: { location: location(job.location) } } : {}) },
    response: { verbosity: 'final' as const },
    continuePlanning: false,
    tools: { mode: 'none' as const },
    reuseArtifacts: { mode: 'off' as const },
    options: { ui: { enableVnc: false, emitEvents: false } },
  };
}

function notteScrapeBody(url: string, instructions?: string) {
  return { url, only_main_content: false, scrape_links: true, scrape_images: false, ...(instructions ? { instructions: text(instructions, 4000, 'instructions') } : {}) };
}

function notteSearchBody(query: string, depth?: NotteDepth, outputType?: NotteOutput) {
  if (depth && !NOTTE_DEPTH.includes(depth)) throw new RuntimeFailure('invalid_arguments', 'Notte search depth is standard, fast, or deep.', 400);
  if (outputType && !NOTTE_OUTPUT.includes(outputType)) throw new RuntimeFailure('invalid_arguments', 'Notte search output is not one of the reviewed types.', 400);
  return { q: text(query, 2000, 'query'), depth: depth ?? 'standard', outputType: outputType ?? 'searchResults' };
}

function searchBody(job: Extract<PublicPageJob, { kind: 'search' | 'news' }>, service: string) {
  const sites = (values: string[] | undefined) => (values ?? []).map(value => text(value, 200, 'site'));
  return {
    query: text(job.query, 2000, 'query'),
    search_service: service,
    max_results: job.maxResults === undefined ? 5 : integer(job.maxResults, 1, 10, 'max_results'),
    crawl_results: job.crawlResults === undefined ? 0 : integer(job.crawlResults, 0, 10, 'crawl_results'),
    image: false,
    include_sites: sites(job.includeSites),
    exclude_sites: sites(job.excludeSites),
    language: job.language ?? '',
  };
}

function keepRtrvrScrape(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const tabs = Array.isArray(record.tabs) ? record.tabs.flatMap(tab => {
    if (!tab || typeof tab !== 'object') return [];
    const item = tab as Record<string, unknown>;
    return [{ url: item.url, title: item.title, status: item.status, content: item.content, tree: item.tree, elementLinkRecord: item.elementLinkRecord }];
  }) : [];
  const metadata = record.metadata && typeof record.metadata === 'object' ? record.metadata as Record<string, unknown> : undefined;
  return redact({ success: record.success, status: record.status, trajectoryId: record.trajectoryId, tabs, usageData: record.usageData, egress: record.egress, ...(metadata && 'responseRef' in metadata ? { metadata: { responseRef: metadata.responseRef } } : {}) });
}

function samePage(tabUrl: string, url: string): boolean {
  if (tabUrl === url) return true;
  try { return pageUrl(tabUrl) === url; } catch { return false; }
}

function scrapeCollected(kept: unknown, url: string): boolean {
  if (!kept || typeof kept !== 'object') return false;
  const record = kept as { success?: unknown; tabs?: { url?: unknown; content?: unknown }[] };
  if (record.success === false) return false;
  return (record.tabs ?? []).some(tab => typeof tab.content === 'string' && tab.content.trim().length > 0 && (typeof tab.url !== 'string' || samePage(tab.url, url)));
}

function anyScrapeCollected(kept: unknown): boolean {
  if (!kept || typeof kept !== 'object') return false;
  const record = kept as { success?: unknown; tabs?: { content?: unknown }[] };
  if (record.success === false) return false;
  return (record.tabs ?? []).some(tab => typeof tab.content === 'string' && tab.content.trim().length > 0);
}

function keepNotteScrape(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  return redact({ markdown: record.markdown, images: record.images, structured: record.structured });
}

function notteCollected(kept: unknown): boolean {
  return Boolean(kept && typeof kept === 'object' && typeof (kept as { markdown?: unknown }).markdown === 'string' && (kept as { markdown: string }).markdown.trim());
}

function keepAgent(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const result = record.result && typeof record.result === 'object' ? record.result as Record<string, unknown> : {};
  const metadata = record.metadata && typeof record.metadata === 'object' ? record.metadata as Record<string, unknown> : {};
  return redact({ result: { text: result.text, json: result.json }, output: record.output, usage: record.usage, metadata: { trajectoryId: metadata.trajectoryId }, status: record.status });
}

function agentCollected(kept: unknown): boolean {
  if (!kept || typeof kept !== 'object') return false;
  const record = kept as { result?: { text?: unknown; json?: unknown }; output?: unknown };
  return (typeof record.result?.text === 'string' && record.result.text.trim().length > 0) || record.result?.json !== undefined && record.result.json !== null || (typeof record.output === 'string' && record.output.trim().length > 0) || (record.output !== undefined && record.output !== null && typeof record.output === 'object');
}

function keepAudit(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  return redact({ items: record.items, next_cursor: record.next_cursor, has_more: record.has_more });
}

function defaultTransport(endpoint: string, allowedOrigins: readonly string[], headers: Record<string, string>, timeoutMs: number) {
  return createSafeTransport(endpoint, allowedOrigins, headers, timeoutMs);
}

async function send(factory: InitialTransportFactory, origin: string, path: string, authorization: string, init: { method: string; body?: unknown }, timeoutMs: number): Promise<{ status: number; json: unknown; bytes: Uint8Array; contentType: string }> {
  const header = bearer(authorization);
  const secret = secretOf(header);
  const url = `${origin}${path}`;
  const body = init.body === undefined ? undefined : JSON.stringify(init.body);
  assertNoSecret(url, body, secret);
  const network = factory(origin, [origin], { Authorization: header }, timeoutMs);
  try {
    const response = await network.fetch(url, { method: init.method, headers: init.body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json, image/png', 'Content-Type': 'application/json' }, body });
    const contentType = response.headers.get('content-type') ?? '';
    const bytes = new Uint8Array(await response.arrayBuffer());
    let json: unknown = null;
    if (!contentType.includes('image/') && bytes.byteLength) {
      const textBody = new TextDecoder().decode(bytes);
      if (textBody.includes(secret)) throw new RuntimeFailure('provider_error', 'The provider response was discarded because it echoed a credential.', 502);
      try { json = JSON.parse(textBody); } catch { json = null; }
    }
    return { status: response.status, json: redact(json), bytes, contentType };
  } finally {
    await network.close();
  }
}

function missedCall(provider: InitialCall['provider'], method: string, url: string, reason: NonNullable<InitialCall['reason']> = 'failed'): InitialCall {
  return { provider, method, url, status: 0, collected: false, kept: null, exhausted: true, reason };
}

async function call(factory: InitialTransportFactory, role: ContainmentRole, provider: InitialCall['provider'], providerId: string, remoteName: string, origin: string, path: string, authorization: string, init: { method: string; body?: unknown }, timeoutMs: number, keep: (json: unknown, bytes: Uint8Array, contentType: string) => { kept: unknown; collected: boolean }): Promise<InitialCall> {
  const url = `${origin}${path}`;
  if (!authorization.startsWith('Bearer ') || authorization.length < 12 || /[\r\n]/.test(authorization)) return missedCall(provider, init.method, url, 'no-credential');
  try {
    contain(role, providerId, remoteName);
    const response = await send(factory, origin, path, authorization, init, timeoutMs);
    const kept = response.status >= 200 && response.status < 300 ? keep(response.json, response.bytes, response.contentType) : { kept: null, collected: false };
    return { provider, method: init.method, url, status: response.status, collected: kept.collected, kept: kept.kept, exhausted: !kept.collected && (response.status < 200 || response.status >= 300) };
  } catch (error) {
    if (error instanceof RuntimeFailure && ['timeout', 'authentication_required', 'permission_denied', 'invalid_arguments', 'destination_blocked', 'provider_error', 'unavailable', 'mcp_error'].includes(error.code)) return missedCall(provider, init.method, url, error.code === 'timeout' ? 'timeout' : error.code === 'permission_denied' ? 'refused' : 'failed');
    // A transport abort or a dropped connection is a missed call too, so one base API cannot stop the rest of the task.
    if (error instanceof Error && /abort|timeout/i.test(error.name)) return missedCall(provider, init.method, url, 'timeout');
    if (error instanceof TypeError) {
      // A refused or unresolved connection never reached the provider. Any other transport failure may have come after the request was sent.
      const code = (error as { cause?: { code?: unknown } }).cause?.code;
      return missedCall(provider, init.method, url, typeof code === 'string' && /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN)$/.test(code) ? 'failed' : 'dropped');
    }
    throw error;
  }
}

function keepNews(json: unknown, outlet: string, service: string) {
  const record = json && typeof json === 'object' ? json as Record<string, unknown> : {};
  const results = Array.isArray(record.results) ? record.results.flatMap(item => item && typeof item === 'object' ? [{ ...(item as Record<string, unknown>), outlet }] : []) : [];
  return { kept: redact({ outlet, search_service: service, results }), collected: results.length > 0 };
}

/** Base APIs first. Their success, exhaustion, or empty result still leaves the assigned follow-on tools to run. */
function outcome(calls: InitialCall[], mcpToolIds: readonly string[]): PublicPageInitialResult {
  const findings = calls.some(item => item.collected);
  const exhausted = calls.some(item => item.exhausted);
  return { calls, mcpToolIds, findings, exhausted, noFindings: !findings && calls.some(item => !item.exhausted), followOn: true };
}

export function grantedBearer(aliases: readonly string[], env: Record<string, string | undefined> = process.env): string {
  for (const alias of aliases) {
    const value = env[alias]?.trim();
    if (value && !/[\r\n]/.test(value)) return `Bearer ${value}`;
  }
  return '';
}

export function publicPageJob(task: { task: string; sourceRef?: string }, request: string, focus: readonly string[] = []): PublicPageJob {
  const query = `${task.task}\n${request}`.replace(/\s+/g, ' ').trim().slice(0, 500);
  const news = focus.includes('News') || /\bnews\b/i.test(task.task);
  if (task.sourceRef) {
    try { return { kind: 'page', urls: [pageUrl(task.sourceRef)], visual: /\b(screenshot|visual)\b/i.test(task.task), links: /\blinks?\b/i.test(task.task) }; }
    catch { /* A task without a public URL uses search instead of scrape. */ }
  }
  if (news) return { kind: 'news', query: query || task.task.slice(0, 500) };
  if (/\btrend/i.test(task.task)) return { kind: 'trending' };
  if (query.includes('?')) return { kind: 'question', query };
  return { kind: 'search', query: query || 'public page' };
}

function jsonKeep(json: unknown) {
  return { kept: redact(json), collected: json !== null && typeof json === 'object' };
}

/**
 * a3 initial catalog. One rtrvr surface, then Notte only when that surface did not collect or the job has no URL,
 * then the Search1API call the job asked for. The MCP tool list is returned unchanged.
 */
export async function runPublicPageInitial(input: {
  agentId: string;
  job: PublicPageJob;
  mcpToolIds: readonly string[];
  authorization: { rtrvr: string; notte: string; search1: string };
  role?: ContainmentRole;
  transport?: InitialTransportFactory;
}): Promise<PublicPageInitialResult> {
  const mcpToolIds = input.mcpToolIds;
  if (input.agentId !== PUBLIC_PAGE_AGENT_ID) return { calls: [], mcpToolIds, findings: false, exhausted: false, noFindings: false, followOn: false };
  const factory = input.transport ?? defaultTransport;
  const role = input.role ?? 'worker';
  const calls: InitialCall[] = [];
  const auth = input.authorization;

  if (input.job.kind === 'account-trail') {
    const job = input.job;
    const query = new URLSearchParams();
    query.set('limit', String(job.limit === undefined ? 50 : integer(job.limit, 1, 100, 'limit')));
    if (job.cursor) query.set('cursor', text(job.cursor, 500, 'cursor'));
    for (const [name, value] of [['since', job.since], ['until', job.until]] as const) {
      if (!value) continue;
      if (Number.isNaN(Date.parse(value))) throw new RuntimeFailure('invalid_arguments', 'Audit times must be ISO-8601.', 400);
      query.set(name, value);
    }
    for (const [name, value] of [['action', job.action], ['entity_type', job.entity_type], ['actor_id', job.actor_id]] as const) if (value) query.set(name, text(value, 120, name));
    calls.push(await call(factory, role, 'notte', 'notte-mcp', 'audit-events', NOTTE_API, `/audit-events?${query}`, auth.notte, { method: 'GET' }, 20000, json => ({ kept: keepAudit(json), collected: false })));
    return outcome(calls, mcpToolIds);
  }

  if (input.job.kind === 'trending') {
    const body = { search_service: 'github', max_results: input.job.maxResults === undefined ? 10 : integer(input.job.maxResults, 1, 100, 'max_results') };
    calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'trending', SEARCH1_API, '/trending', auth.search1, { method: 'POST', body }, 20000, jsonKeep));
    return outcome(calls, mcpToolIds);
  }

  if (input.job.kind === 'question' || input.job.kind === 'search' || input.job.kind === 'news') {
    const job = input.job;
    const notteBody = notteSearchBody(job.query, job.depth, job.outputType);
    calls.push(await call(factory, role, 'notte', 'notte-mcp', 'search', NOTTE_API, '/search', auth.notte, { method: 'POST', body: notteBody }, 30000, jsonKeep));
    if (job.kind === 'question') calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'ask', SEARCH1_API, '/ask', auth.search1, { method: 'POST', body: { query: text(job.query, 2000, 'query') } }, 30000, jsonKeep));
    else if (job.kind === 'news') {
      // Each outlet is its own search; they run together, and their results keep the outlet order.
      calls.push(...await Promise.all(SEARCH1_NEWS_OUTLETS.map(outlet => call(factory, role, 'search1api', 'search1api-mcp', 'news', SEARCH1_API, '/news', auth.search1, { method: 'POST', body: searchBody(job, outlet.id) }, 30000, json => keepNews(json, outlet.outlet, outlet.id)))));
    } else calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'search', SEARCH1_API, '/search', auth.search1, { method: 'POST', body: searchBody(job, 'google') }, 30000, jsonKeep));
    return outcome(calls, mcpToolIds);
  }

  const pageUrls = input.job.kind === 'page' ? urlsOf(input.job.urls) : input.job.kind === 'signed-in' ? [pageUrl(input.job.url)] : input.job.urls?.length ? urlsOf(input.job.urls) : [];
  let missed = [...pageUrls];

  if (input.job.kind === 'page') {
    const trajectoryId = input.job.trajectoryId ?? randomUUID();
    const body = scrapeBody({ ...input.job, urls: pageUrls }, trajectoryId);
    let response = await call(factory, role, 'rtrvr', 'rtrvr-api', 'scrape', RTRVR_API, '/scrape', auth.rtrvr, { method: 'POST', body }, 45000, json => ({ kept: keepRtrvrScrape(json), collected: anyScrapeCollected(keepRtrvrScrape(json)) }));
    if (response.status === 409) {
      const recovered = await call(factory, role, 'rtrvr', 'rtrvr-api', 'execution', RTRVR_API, `/executions/${encodeURIComponent(trajectoryId)}`, auth.rtrvr, { method: 'GET' }, 20000, json => ({ kept: keepRtrvrScrape(json), collected: anyScrapeCollected(keepRtrvrScrape(json)) }));
      calls.push(response, recovered);
      response = recovered;
    } else calls.push(response);
    missed = pageUrls.filter(url => !scrapeCollected(response.kept, url));
  } else if (input.job.kind === 'signed-in') {
    const body = signedInBody(input.job);
    const response = await call(factory, role, 'rtrvr', 'rtrvr-mcp', body.tool, RTRVR_MCP, '/', auth.rtrvr, { method: 'POST', body }, 30000, json => ({ kept: redact(json), collected: responseCollected(json) }));
    calls.push(response);
    if (response.collected) missed = [];
  } else {
    const body = agentBody(input.job);
    const response = await call(factory, role, 'rtrvr', 'rtrvr-api', 'agent', RTRVR_API, '/agent', auth.rtrvr, { method: 'POST', body }, 45000, json => ({ kept: keepAgent(json), collected: agentCollected(keepAgent(json)) }));
    calls.push(response);
    if (response.collected) missed = [];
  }

  const still = [];
  for (const url of missed) {
    const body = notteScrapeBody(url, input.job.instructions);
    const response = await call(factory, role, 'notte', 'notte-mcp', 'scrape', NOTTE_API, '/scrape', auth.notte, { method: 'POST', body }, 45000, json => ({ kept: keepNotteScrape(json), collected: notteCollected(keepNotteScrape(json)) }));
    calls.push(response);
    if (!response.collected) still.push(url);
  }
  for (const url of still) {
    calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'crawl', SEARCH1_API, '/crawl', auth.search1, { method: 'POST', body: { url } }, 45000, jsonKeep));
  }
  if (input.job.visual) {
    for (const url of pageUrls) {
      const body = { url, format: 'png', full_page: false, viewport: { width: 1440, height: 900, device_scale_factor: 1 }, wait_until: 'load', delay_ms: 0, timeout_ms: 20000, omit_background: false, color_scheme: 'light', animations: 'disabled' };
      calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'screenshot', SEARCH1_API, '/screenshot', auth.search1, { method: 'POST', body }, 30000, (_json, bytes, contentType) => {
        const png = bytes.byteLength > 0 && !contentType.includes('json') && !contentType.includes('text/');
        return { kept: png ? { mediaType: 'image/png', bytes } : null, collected: png };
      }));
    }
  }
  if (input.job.links) {
    for (const url of pageUrls) calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'sitemap', SEARCH1_API, '/sitemap', auth.search1, { method: 'POST', body: { url } }, 30000, jsonKeep));
  }
  return outcome(calls, mcpToolIds);
}

function responseCollected(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (record.success === false || record.error) return false;
  const text = [record.content, record.text, record.result].find(item => typeof item === 'string' && item.trim());
  return Boolean(text) || record.success === true;
}

export function rtrvrCancel(which: 'scrape' | 'agent', trajectoryId: string) {
  if (!/^[A-Za-z0-9_-]{8,200}$/.test(trajectoryId)) throw new RuntimeFailure('invalid_arguments', 'A trajectory id is required to cancel.', 400);
  return { method: 'POST' as const, url: `${RTRVR_API}/${which}/cancel`, body: { trajectoryId } };
}

/** Named a3 base calls. The agent invokes one shape directly. MCP discovery is not the list. */
export const PUBLIC_PAGE_BASE_NAMES = [
  'rtrvr-scrape', 'rtrvr-signed-in', 'rtrvr-agent',
  'notte-scrape', 'notte-search', 'notte-audit',
  'search1-crawl', 'search1-screenshot', 'search1-trending', 'search1-sitemap', 'search1-ask', 'search1-search', 'search1-news',
] as const;
export type PublicPageBaseName = typeof PUBLIC_PAGE_BASE_NAMES[number];

/** One named base call. It does not walk the other shapes and it does not discover MCP tools. */
export async function invokePublicPageBaseTool(name: PublicPageBaseName, input: {
  job: PublicPageJob;
  authorization: { rtrvr: string; notte: string; search1: string };
  role?: ContainmentRole;
  transport?: InitialTransportFactory;
}): Promise<PublicPageInitialResult> {
  const factory = input.transport ?? defaultTransport;
  const role = input.role ?? 'worker';
  const auth = input.authorization;
  const job = input.job;
  const calls: InitialCall[] = [];
  if (name === 'rtrvr-scrape' && job.kind === 'page') {
    const pageUrls = urlsOf(job.urls);
    const trajectoryId = job.trajectoryId ?? randomUUID();
    const response = await call(factory, role, 'rtrvr', 'rtrvr-api', 'scrape', RTRVR_API, '/scrape', auth.rtrvr, { method: 'POST', body: scrapeBody({ ...job, urls: pageUrls }, trajectoryId) }, 45000, json => ({ kept: keepRtrvrScrape(json), collected: anyScrapeCollected(keepRtrvrScrape(json)) }));
    calls.push(response);
    if (response.status === 409) calls.push(await call(factory, role, 'rtrvr', 'rtrvr-api', 'execution', RTRVR_API, `/executions/${encodeURIComponent(trajectoryId)}`, auth.rtrvr, { method: 'GET' }, 20000, json => ({ kept: keepRtrvrScrape(json), collected: anyScrapeCollected(keepRtrvrScrape(json)) })));
  } else if (name === 'rtrvr-signed-in' && job.kind === 'signed-in') {
    const body = signedInBody(job);
    calls.push(await call(factory, role, 'rtrvr', 'rtrvr-mcp', body.tool, RTRVR_MCP, '/', auth.rtrvr, { method: 'POST', body }, 30000, json => ({ kept: redact(json), collected: responseCollected(json) })));
  } else if (name === 'rtrvr-agent' && job.kind === 'planned') {
    calls.push(await call(factory, role, 'rtrvr', 'rtrvr-api', 'agent', RTRVR_API, '/agent', auth.rtrvr, { method: 'POST', body: agentBody(job) }, 45000, json => ({ kept: keepAgent(json), collected: agentCollected(keepAgent(json)) })));
  } else if (name === 'notte-scrape' && (job.kind === 'page' || job.kind === 'signed-in' || job.kind === 'planned')) {
    const url = job.kind === 'signed-in' ? pageUrl(job.url) : pageUrl((job.urls ?? [])[0] ?? '');
    calls.push(await call(factory, role, 'notte', 'notte-mcp', 'scrape', NOTTE_API, '/scrape', auth.notte, { method: 'POST', body: notteScrapeBody(url, job.instructions) }, 45000, json => ({ kept: keepNotteScrape(json), collected: notteCollected(keepNotteScrape(json)) })));
  } else if (name === 'notte-search' && (job.kind === 'question' || job.kind === 'search' || job.kind === 'news')) {
    calls.push(await call(factory, role, 'notte', 'notte-mcp', 'search', NOTTE_API, '/search', auth.notte, { method: 'POST', body: notteSearchBody(job.query, job.depth, job.outputType) }, 30000, jsonKeep));
  } else if (name === 'notte-audit' && job.kind === 'account-trail') {
    const query = new URLSearchParams();
    query.set('limit', String(job.limit === undefined ? 50 : integer(job.limit, 1, 100, 'limit')));
    calls.push(await call(factory, role, 'notte', 'notte-mcp', 'audit-events', NOTTE_API, `/audit-events?${query}`, auth.notte, { method: 'GET' }, 20000, json => ({ kept: keepAudit(json), collected: false })));
  } else if (name === 'search1-crawl' && (job.kind === 'page' || job.kind === 'planned')) {
    const url = job.kind === 'page' ? urlsOf(job.urls)[0] : pageUrl((job.urls ?? [])[0] ?? '');
    calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'crawl', SEARCH1_API, '/crawl', auth.search1, { method: 'POST', body: { url } }, 45000, jsonKeep));
  } else if (name === 'search1-screenshot' && job.kind === 'page') {
    const url = urlsOf(job.urls)[0];
    const body = { url, format: 'png', full_page: false, viewport: { width: 1440, height: 900, device_scale_factor: 1 }, wait_until: 'load', delay_ms: 0, timeout_ms: 20000, omit_background: false, color_scheme: 'light', animations: 'disabled' };
    calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'screenshot', SEARCH1_API, '/screenshot', auth.search1, { method: 'POST', body }, 30000, () => ({ kept: null, collected: false })));
  } else if (name === 'search1-trending' && job.kind === 'trending') {
    calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'trending', SEARCH1_API, '/trending', auth.search1, { method: 'POST', body: { search_service: 'github', max_results: job.maxResults === undefined ? 10 : integer(job.maxResults, 1, 100, 'max_results') } }, 20000, jsonKeep));
  } else if (name === 'search1-sitemap' && job.kind === 'page') {
    calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'sitemap', SEARCH1_API, '/sitemap', auth.search1, { method: 'POST', body: { url: urlsOf(job.urls)[0] } }, 30000, jsonKeep));
  } else if (name === 'search1-ask' && job.kind === 'question') {
    calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'ask', SEARCH1_API, '/ask', auth.search1, { method: 'POST', body: { query: text(job.query, 2000, 'query') } }, 30000, jsonKeep));
  } else if (name === 'search1-search' && job.kind === 'search') {
    calls.push(await call(factory, role, 'search1api', 'search1api-mcp', 'search', SEARCH1_API, '/search', auth.search1, { method: 'POST', body: searchBody(job, 'google') }, 30000, jsonKeep));
  } else if (name === 'search1-news' && job.kind === 'news') {
    calls.push(...await Promise.all(SEARCH1_NEWS_OUTLETS.map(outlet => call(factory, role, 'search1api', 'search1api-mcp', 'news', SEARCH1_API, '/news', auth.search1, { method: 'POST', body: searchBody(job, outlet.id) }, 30000, json => keepNews(json, outlet.outlet, outlet.id)))));
  } else throw new RuntimeFailure('invalid_arguments', `${name} does not match the supplied base job.`, 400);
  return outcome(calls, []);
}
