import { z } from 'zod';

/** Reviewed REST contract subsets. Values remain arguments, never origins, headers or credential names. */

const MCP_METHODS = new Set(['initialize', 'notifications/initialized', 'tools/list', 'tools/call', 'ping', 'notifications/cancelled']);

/** One JSON-RPC 2.0 message per POST: a reviewed MCP method, or a reply to the server that invokes nothing. */
export function reviewedMcpMessage(method: string, body: string | undefined): boolean {
  if (method !== 'POST') return body === undefined;
  if (!body) return false;
  let message: unknown; try { message = JSON.parse(body); } catch { return false; }
  if (!message || typeof message !== 'object' || Array.isArray(message)) return false;
  const rpc = message as Record<string, unknown>;
  if (rpc.jsonrpc !== '2.0') return false;
  if (typeof rpc.method === 'string') return MCP_METHODS.has(rpc.method);
  return 'id' in rpc && ('result' in rpc || 'error' in rpc);
}

export function validPaperguideRequest(url: URL, method: string, body?: string): boolean {
  if (method !== 'GET' || body !== undefined || !['/v1/search', '/v1/usage'].includes(url.pathname)) return false;
  const allowed = url.pathname === '/v1/usage' ? [] : ['query', 'source', 'field_of_study', 'year', 'limit'];
  return [...url.searchParams.keys()].every(key => allowed.includes(key));
}

/**
 * rtrvr agent tasks keep tool mode off, so a task cannot run the account's MCP servers, custom tools, sheets or recordings.
 * The provider still injects its reserved general skill; the API has no per-request switch for it.
 */
const rtrvrAgentTask = z.object({ input: z.string().min(1).max(8000), urls: z.array(z.string().url().max(2000)).max(10).optional() }).strict();

export function rtrvrAgentBody(url: URL, method: string, body?: string): string | null {
  if (method !== 'POST' || url.pathname !== '/agent' || url.search || !body) return null;
  let value: unknown; try { value = JSON.parse(body); } catch { return null; }
  const task = rtrvrAgentTask.safeParse(value);
  if (!task.success) return null;
  return JSON.stringify({ ...task.data, continuePlanning: false, tools: { mode: 'none' }, reuseArtifacts: { mode: 'off' }, settings: { cookieSync: { enabled: false } }, response: { verbosity: 'final', inlineOutputMaxBytes: 200000 }, options: { ui: { enableVnc: false, emitEvents: false }, limits: { creditCeiling: { credits: 5, onExceed: 'stop' } } } });
}

export const SITEBEACON_AUDIT_PATH = '/api/ai/website-audit';

export function validSiteBeaconRequest(url: URL, method: string, body?: string): boolean {
  const text = (max = 200) => z.string().min(1).max(max);
  const teamId = text().optional();
  const pipeline = z.enum(['New Lead', 'Contacted', 'Responded', 'Meeting Scheduled', 'Proposal Sent', 'Closed - Won', 'Closed - Lost']);
  const record = /^\/api\/agent\/(searches|leads)\/[A-Za-z0-9_-]{1,200}$/.exec(url.pathname);
  if (method === 'GET') {
    if (body !== undefined || new Set(url.searchParams.keys()).size !== [...url.searchParams.keys()].length) return false;
    const query = Object.fromEntries(url.searchParams);
    const shapes: Record<string, z.ZodTypeAny> = {
      '/api/agent/me': z.object({}).strict(),
      '/api/agent/searches': z.object({ limit: z.coerce.number().int().min(1).max(100).optional() }).strict(),
      '/api/agent/lead': z.object({ placeId: text(), searchId: text().optional(), findEmail: z.enum(['true', 'false']), teamId }).strict(),
      '/api/agent/leads': z.object({ teamId, status: pipeline.optional(), suppressed: z.enum(['true', 'false']).optional(), outreachStatus: z.enum(['sent', 'replied', 'suppressed']).optional(), limit: z.coerce.number().int().min(1).max(200).optional() }).strict(),
    };
    return (record ? z.object({}).strict() : shapes[url.pathname])?.safeParse(query).success ?? false;
  }
  if (!body || url.search) return false;
  let args: unknown; try { args = JSON.parse(body); } catch { return false; }
  if (method === 'PATCH' && record?.[1] === 'leads') return z.object({ status: pipeline.optional(), notes: z.string().max(5000).optional(), contactEmail: z.string().max(320).optional() }).strict().safeParse(args).success;
  if (method !== 'POST') return false;
  const shapes: Record<string, z.ZodTypeAny> = {
    '/api/agent/search': z.object({ keyword: text(500), location: text(500), searchMode: z.enum(['website', 'reputation', 'gmb']).optional(), radiusMeters: z.number().min(100).max(50000).optional(), maxRating: text(10).optional(), country: z.string().length(2).optional(), teamId }).strict(),
    '/api/agent/analyze': z.object({ placeId: text(), searchId: text().optional(), teamId }).strict(),
    '/api/agent/leads': z.object({ placeId: text(), searchId: text().optional(), category: text(500).optional(), city: text(500).optional(), teamId }).strict(),
    '/api/outreach/find-contact': z.object({ leadId: text(), category: text(500).optional(), city: text(500).optional(), teamId, force: z.boolean().optional() }).strict(),
    '/api/outreach/status': z.object({ leadId: text(), action: z.enum(['sent', 'replied', 'no-thanks', 'clear']) }).strict(),
    '/api/outreach/aivis': z.object({ category: text(500), city: text(500), language: text(100).optional(), teamId }).strict(),
  };
  return shapes[url.pathname]?.safeParse(args).success ?? false;
}

function customJsBody(body: string | undefined, shape?: z.ZodTypeAny): boolean {
  if (!body || !shape) return false;
  let value: unknown; try { value = JSON.parse(body); } catch { return false; }
  return shape.safeParse(value).success;
}

export function validCustomJsRequest(providerId: string, url: URL, method: string, body: string | undefined, key: string): boolean {
  if (url.username || url.password || url.hash || url.search) return false;
  if (providerId === 'customjs-pages') {
    if (method === 'GET' && url.pathname === '/pages/api/page') return body === undefined;
    const pageId = /^\/pages\/api\/page\/id\/([A-Za-z0-9_-]{1,80})\/update-html$/.exec(url.pathname)?.[1];
    if (method === 'PUT' && pageId) return customJsBody(body, z.object({ htmlContent: z.string().min(1).max(12000), name: z.string().min(1).max(120).optional() }).strict());
    if (method === 'POST' && url.pathname === '/pages/page/upload-html') return customJsBody(body, z.object({ name: z.string().min(1).max(120), htmlContent: z.string().min(1).max(12000), slug: z.string().min(1).max(80).optional() }).strict());
    return false;
  }
  if (providerId !== 'customjs-api' || method !== 'POST' || !body || url.pathname.includes(key)) return false;
  const text = (max: number) => z.string().min(1).max(max);
  const shapes: Record<string, z.ZodTypeAny> = {
    '/html2pdf': z.object({ input: z.object({ html: text(12000), data: z.record(z.string(), z.unknown()).optional(), config: z.object({ pdfWidthMm: z.number().min(1).max(1000).optional(), pdfHeightMm: z.number().min(1).max(1000).optional() }).strict().optional() }).strict() }).strict(),
    '/markdown2pdf': z.object({ input: z.object({ markdown: text(12000) }).strict() }).strict(),
    '/screenshot': z.object({ input: z.object({ url: z.string().url().max(2000), commands: z.array(z.discriminatedUnion('action', [z.object({ action: z.literal('click'), selector: text(300) }).strict(), z.object({ action: z.literal('type'), selector: text(300), value: text(500) }).strict(), z.object({ action: z.literal('wait'), value: z.number().min(0).max(60000) }).strict(), z.object({ action: z.literal('scroll'), value: z.number().min(0).max(100000) }).strict()])).max(10).optional(), box: z.object({ x: z.number().min(0).max(20000), y: z.number().min(0).max(20000), width: z.number().gt(0).max(20000), height: z.number().gt(0).max(20000) }).strict().optional() }).strict() }).strict(),
    '/ai-scraper': z.union([
      z.object({ input: z.object({ goal: text(2000), maxSteps: z.number().min(1).max(30).optional(), output: z.enum(['ai_extract', 'text', 'html', 'markdown', 'screenshot']).optional(), url: z.string().url().max(2000).optional() }).strict() }).strict(),
      z.object({ input: z.object({ url: z.string().url().max(2000).optional(), commands: z.array(z.discriminatedUnion('action', [
        z.object({ action: z.literal('navigate'), url: z.string().url().max(2000) }).strict(),
        z.object({ action: z.literal('click'), selector: text(300) }).strict(),
        z.object({ action: z.literal('type'), selector: text(300), value: text(500) }).strict(),
        z.object({ action: z.literal('wait'), ms: z.number().min(0).max(60000) }).strict(),
        z.object({ action: z.literal('extract'), selector: text(300), multiple: z.boolean().optional(), attribute: text(200).optional(), as: text(80).optional() }).strict(),
        z.object({ action: z.literal('screenshot'), as: text(80).optional() }).strict(),
        z.object({ action: z.literal('scroll'), direction: z.enum(['up', 'down']).optional(), amount: z.number().min(0).max(100000).optional() }).strict(),
        z.object({ action: z.literal('evaluate'), expression: text(4000), as: text(80).optional() }).strict(),
      ])).min(1).max(20), returnType: z.enum(['json', 'text', 'html', 'markdown', 'screenshot']).optional() }).strict() }).strict(),
    ]),
    '/__js1-': z.object({ code: text(8000), input: z.union([z.string().min(1).max(8000), z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,79}$/), z.string().max(8000)).refine(value => Object.keys(value).length <= 20)]).optional(), returnBinary: z.union([z.boolean(), z.enum(['true', 'false'])]).optional() }).strict(),
  };
  if (shapes[url.pathname]) return customJsBody(body, shapes[url.pathname]);
  if (!/^\/[A-Za-z0-9]{1,80}$/.test(url.pathname)) return false;
  return customJsBody(body, z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,79}$/), z.string().max(8000)).refine(value => { const names = Object.keys(value); return names.length <= 20 && !names.includes('code') && names.every(name => !/^(authorization|api[-_]?key|access[-_]?token|refresh[-_]?token|password|secret|cookie)$/i.test(name)); }));
}

export function validRivalAdsRequest(url: URL, method: string, body?: string): boolean {
  if (url.origin !== 'https://www.rivalads.io' || url.username || url.password || url.hash) return false;
  const id = z.string().regex(/^[A-Za-z0-9_-]{1,200}$/);
  const region = z.string().regex(/^[A-Za-z]{2}$/);
  const regions = z.array(region).min(1).max(5);
  const limit = z.number().int().min(1).max(100);
  const cursor = z.string().min(1).max(500);
  const shared = { regions: regions.optional(), defaultRegion: region.optional(), projectId: id.optional() };
  const parts = url.pathname.split('/').filter(Boolean);
  const queries = [...url.searchParams.keys()];
  const only = (allowed: string[]) => queries.every(key => allowed.includes(key)) && queries.length === new Set(queries).size;
  const args = Object.fromEntries([...url.searchParams].map(([key, value]) => [key, value]));
  const json = () => { try { return body ? JSON.parse(body) : undefined; } catch { return null; } };
  if (method === 'GET' && url.pathname === '/api/v1/workspace') return !body && queries.length === 0;
  if (method === 'GET' && url.pathname === '/api/v1/monitors') return !body && only(['cursor', 'limit']) && z.object({ cursor: cursor.optional(), limit: z.coerce.number().pipe(limit).optional() }).strict().safeParse(args).success;
  if (method === 'GET' && url.pathname === '/api/v1/projects') return !body && queries.length === 0;
  if (method === 'GET' && url.pathname === '/api/v1/library/folders') return !body && queries.length === 0;
  if (method === 'GET' && url.pathname === '/api/v1/library/ads') return !body && only(['folderId', 'cursor', 'limit']) && z.object({ folderId: id.optional(), cursor: cursor.optional(), limit: z.coerce.number().pipe(limit).optional() }).strict().safeParse(args).success;
  if (parts.length === 3 && parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'monitors' && method === 'POST') {
    if (queries.length || !body) return false;
    const value = json(); if (value === null) return false;
    const base = { name: z.string().min(1).max(100), ...shared };
    return z.union([
      z.object({ ...base, channel: z.literal('META').optional(), facebookPageUrl: z.string().min(1).max(2000), metaRegion: region.optional() }).strict(),
      z.object({ ...base, channel: z.literal('GOOGLE'), googleDomain: z.string().min(1).max(253), googleRegion: region.optional() }).strict(),
      z.object({ ...base, channel: z.literal('TIKTOK'), tiktokAdvertiser: z.string().min(1).max(200), tiktokAdvertiserId: z.string().min(1).max(200), tiktokRegion: region.optional() }).strict(),
      z.object({ ...base, channel: z.literal('LINKEDIN'), linkedinAdvertiser: z.string().min(1).max(200), linkedinCountry: region.optional() }).strict(),
    ]).safeParse(value).success;
  }
  const monitor = parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'monitors' && id.safeParse(parts[3]).success ? parts[3] : undefined;
  if (monitor && parts.length === 4 && method === 'GET') return !body && queries.length === 0;
  if (monitor && parts.length === 4 && method === 'DELETE') return !body && queries.length === 0;
  if (monitor && parts.length === 4 && method === 'PATCH') {
    if (queries.length || !body) return false;
    const value = json(); if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).length) return false;
    return z.object({ regions: regions.optional(), defaultRegion: region.optional(), name: z.string().min(1).max(100).optional(), facebookPageUrl: z.string().min(1).max(2000).optional(), googleDomain: z.string().min(1).max(253).optional(), tiktokAdvertiser: z.string().min(1).max(200).optional(), linkedinAdvertiser: z.string().min(1).max(200).optional(), isActive: z.boolean().optional(), alertsEnabled: z.boolean().optional(), projectId: id.optional(), clearHistory: z.boolean().optional() }).strict().safeParse(value).success;
  }
  if (monitor && parts[4] === 'ads' && parts.length === 5 && method === 'GET') return !body && only(['period', 'region']) && z.object({ period: z.enum(['day', 'week', 'month']).optional(), region: region.optional() }).strict().safeParse(args).success;
  if (monitor && parts[4] === 'analyses' && parts.length === 5 && method === 'GET') return !body && only(['limit']) && z.object({ limit: z.coerce.number().pipe(limit).optional() }).strict().safeParse(args).success;
  if (monitor && parts[4] === 'sync' && parts.length === 5 && method === 'POST') return !body && queries.length === 0;
  if (monitor && parts[4] === 'sync' && parts.length === 5 && method === 'GET') return !body && only(['jobId']) && z.object({ jobId: id }).strict().safeParse(args).success;
  if (monitor && parts[4] === 'report-share' && parts.length === 5 && method === 'GET') return !body && queries.length === 0;
  if (monitor && parts[4] === 'report-share' && parts.length === 5 && method === 'PATCH') {
    if (queries.length || !body) return false;
    const value = json(); if (!value || typeof value !== 'object' || !Object.keys(value).length) return false;
    return z.object({ enabled: z.boolean().optional(), rotate: z.boolean().optional(), locale: z.string().min(1).max(35).optional() }).strict().safeParse(value).success;
  }
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'projects' && parts.length === 3 && method === 'POST') {
    if (queries.length || !body) return false;
    return z.object({ name: z.string().min(1).max(60), locale: z.string().min(1).max(35).optional() }).strict().safeParse(json()).success;
  }
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'projects' && id.safeParse(parts[3]).success && parts.length === 4 && method === 'GET') return !body && queries.length === 0;
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'projects' && id.safeParse(parts[3]).success && parts.length === 4 && method === 'DELETE') return !body && queries.length === 0;
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'projects' && id.safeParse(parts[3]).success && parts.length === 4 && method === 'PATCH') {
    if (queries.length || !body) return false;
    const value = json(); if (!value || typeof value !== 'object' || !Object.keys(value).length) return false;
    return z.object({ name: z.string().min(1).max(60).optional(), locale: z.string().min(1).max(35).optional() }).strict().safeParse(value).success;
  }
  if (method === 'POST' && url.pathname === '/api/v1/library/folders') return queries.length === 0 && z.object({ name: z.string().min(1).max(60) }).strict().safeParse(json()).success;
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'library' && parts[3] === 'folders' && id.safeParse(parts[4]).success && parts.length === 5 && method === 'PATCH') return queries.length === 0 && z.object({ name: z.string().min(1).max(60) }).strict().safeParse(json()).success;
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'library' && parts[3] === 'folders' && id.safeParse(parts[4]).success && parts.length === 5 && method === 'DELETE') return !body && queries.length === 0;
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'library' && parts[3] === 'ads' && id.safeParse(parts[4]).success && parts.length === 5 && method === 'PUT') {
    if (queries.length || !body) return false;
    const value = json(); if (!value || typeof value !== 'object') return false;
    return z.object({ folderId: id.optional(), note: z.string().max(1000).optional() }).strict().safeParse(value).success;
  }
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'library' && parts[3] === 'ads' && id.safeParse(parts[4]).success && parts.length === 5 && method === 'DELETE') return !body && queries.length === 0;
  return false;
}
