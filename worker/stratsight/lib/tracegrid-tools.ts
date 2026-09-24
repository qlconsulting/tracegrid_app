import { createPublicKey, verify } from 'node:crypto';
import { z } from 'zod';
const protocol = 'tracegrid-tools-v1';
const route = '/api/tracegrid-tools';
// Public verification key only; the private signing key belongs exclusively to TraceGrid.
const verificationKey = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEADY2lISvvmpPAg8kKLEqXuaQzWKuEMj8H7CMcLbqPWls=
-----END PUBLIC KEY-----`;
const providers = {
  'miromiro-mcp': { endpoint: 'https://miromiro.app/mcp', key: 'MIRO_MIRO_API_KEY', header: 'Authorization' },
  'rtrvr-mcp': { endpoint: 'https://mcp.rtrvr.ai/', key: 'RTRVR_API_KEY', header: 'Authorization' },
  'rtrvr-api': { endpoint: 'https://api.rtrvr.ai', key: 'RTRVR_API_KEY', header: 'Authorization' },
  'paperguide-api': { endpoint: 'https://api.paperguide.ai', key: 'PAPERGUIDE_API_KEY', header: 'x-api-key' },
  'notte-mcp': { endpoint: 'https://api.notte.cc/mcp/', key: 'NOTTE_API_KEY', header: 'Authorization' },
  'narrateai-mcp': { endpoint: 'https://mcp.narrateai.app/mcp', key: 'NARRATE_AI_API_KEY', header: 'x-api-key' },
  'creator-insights-mcp': { endpoint: 'https://api.creatorinsights.in/mcp', key: 'CREATOR_INSIGHTS_API_KEY', header: 'Authorization' },
  'search1api-mcp': { endpoint: 'https://mcp.search1api.com/mcp', key: 'SEARCH1API_KEY', header: 'Authorization' },
  'rival-ads-mcp': { endpoint: 'https://www.rivalads.io/api/mcp', key: 'RIVAL_ADS_API_KEY', header: 'Authorization' },
  'rival-ads-api': { endpoint: 'https://www.rivalads.io', key: 'RIVAL_ADS_API_KEY', header: 'Authorization' },
  'anytospeech-mcp': { endpoint: 'https://anytospeech.com/api/mcp', key: 'ANYTOSPEECH_API_KEY', header: 'Authorization' },
  'tracetify-mcp': { endpoint: 'https://tracetify.com/api/mcp', key: 'TRACETIFY_API_KEY', header: 'Authorization' },
  'sitebeacon-api': { endpoint: 'https://sitebeacon.ai', key: 'SITE_BEACON_API_KEY', header: 'Authorization' },
  'customjs-api': { endpoint: 'https://e.customjs.io', key: 'CUSTOMJS_API_KEY', header: 'x-api-key' },
  'customjs-pages': { endpoint: 'https://api.app.customjs.io', key: 'CUSTOMJS_API_KEY', header: 'x-api-key' },
  'customjs-mcp': { endpoint: 'https://mcp.customjs.space/customjs/mcp', key: 'CUSTOMJS_API_KEY', header: 'x-api-key' },
} as const;
const teableCredentialProviders = new Set(['paperguide-api', 'creator-insights-mcp', 'search1api-mcp', 'customjs-api', 'customjs-pages', 'customjs-mcp', 'anytospeech-mcp']);
const envelope = z.object({
  protocol: z.literal(protocol), providerId: z.enum(['miromiro-mcp', 'rtrvr-mcp', 'rtrvr-api', 'paperguide-api', 'notte-mcp', 'narrateai-mcp', 'creator-insights-mcp', 'sitebeacon-api', 'search1api-mcp', 'rival-ads-mcp', 'rival-ads-api', 'anytospeech-mcp', 'tracetify-mcp', 'customjs-api', 'customjs-pages', 'customjs-mcp']),
  operation: z.enum(['request', 'probe']), method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']), path: z.string().max(6000), body: z.string().max(40000).optional(),
  headers: z.object({ accept: z.string().max(150).optional(), 'content-type': z.string().max(100).optional(), 'mcp-session-id': z.string().max(500).optional(), 'mcp-protocol-version': z.string().max(80).optional(), 'last-event-id': z.string().max(500).optional() }).strict(),
  credential: z.string().min(1).max(500).optional(),
}).strict();
const reply = (status: number, message: string, retryAfter?: string | null) => Response.json({ error: { message } }, { status, headers: { 'Cache-Control': 'no-store', 'x-tracegrid-worker': protocol, ...(retryAfter && /^\d{1,6}$/.test(retryAfter) ? { 'Retry-After': retryAfter } : {}) } });

// Reviewed REST contract subset. Values remain arguments, never origins, headers or credential names.
function validSiteBeaconRequest(url: URL, method: string, body?: string): boolean {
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
function validCustomJsRequest(providerId: string, url: URL, method: string, body: string | undefined, key: string): boolean {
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
function customJsBody(body: string | undefined, shape?: z.ZodTypeAny): boolean {
  if (!body || !shape) return false;
  let value: unknown; try { value = JSON.parse(body); } catch { return false; }
  return shape.safeParse(value).success;
}
function validRivalAdsRequest(url: URL, method: string, body?: string): boolean {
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
async function bounded(request: Request) {
  const reader = request.body?.getReader(); if (!reader) return '';
  const chunks: Uint8Array[] = []; let length = 0;
  try { while (true) { const item = await reader.read(); if (item.done) break; length += item.value.byteLength; if (length > 64000) throw new Error('size'); chunks.push(item.value); } return Buffer.concat(chunks).toString('utf8'); }
  finally { await reader.cancel().catch(() => undefined); }
}
export function createTraceGridWorker(options: { env: (key: string) => string | undefined; fetch?: typeof fetch; publicKey?: string; now?: () => number }) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST' || new URL(request.url).pathname !== route) return reply(405, 'Use the signed TraceGrid worker route.');
    if (request.headers.has('origin') || request.headers.has('sec-fetch-site')) return reply(403, 'Browser requests are not supported.');
    const timestamp = request.headers.get('x-tracegrid-timestamp') ?? '';
    const signature = request.headers.get('x-tracegrid-signature') ?? '';
    if (!/^\d{13}$/.test(timestamp) || Math.abs((options.now ?? Date.now)() - Number(timestamp)) > 60000 || !/^[A-Za-z0-9_-]{86}$/.test(signature)) return reply(401, 'A current TraceGrid signature is required.');
    let raw: string;
    try { raw = await bounded(request); } catch { return reply(413, 'Request exceeds the worker size limit.'); }
    try { if (!verify(null, Buffer.from(`${protocol}\n${timestamp}\nPOST\n${route}\n${raw}`), createPublicKey(options.publicKey ?? verificationKey), Buffer.from(signature, 'base64url'))) return reply(401, 'TraceGrid signature rejected.'); }
    catch { return reply(401, 'TraceGrid signature rejected.'); }
    let data: z.infer<typeof envelope>;
    try { data = envelope.parse(JSON.parse(raw)); } catch { return reply(400, 'Unsupported worker request.'); }
    const provider = providers[data.providerId];
    const teableKey = teableCredentialProviders.has(data.providerId);
    if (teableKey !== Boolean(data.credential)) return reply(400, 'Unsupported worker request.');
    const key = teableKey ? data.credential! : options.env(provider.key);
    if (!key || /[\r\n]/.test(key)) return reply(503, teableKey ? 'The TraceGrid secret is not in this signed request.' : 'The provider credential is not available in this Netlify deployment.');
    let url: URL; let method: string = data.method; let body = data.body;
    try { url = new URL(data.path, provider.endpoint); } catch { return reply(400, 'Unsupported provider path.'); }
    const expected = new URL(provider.endpoint);
    if (url.origin !== expected.origin || url.username || url.password || url.hash) return reply(400, 'Unsupported provider destination.');
    if (data.operation === 'probe') {
      if (data.providerId !== 'rtrvr-api' || method !== 'GET' || data.path !== '/agent' || body !== undefined) return reply(400, 'Unsupported capability check.');
      url = new URL('https://mcp.rtrvr.ai/'); method = 'POST'; body = JSON.stringify({ tool: 'get_current_credits', params: {} });
    } else if (data.providerId.endsWith('-mcp')) {
      if (!['GET', 'POST', 'DELETE'].includes(method) || url.href !== expected.href || (method === 'POST' ? !body : body !== undefined)) return reply(400, 'Unsupported MCP request.');
      if (body) { let rpc; try { rpc = JSON.parse(body); } catch { return reply(400, 'Invalid MCP message.'); }
        if (!rpc || rpc.jsonrpc !== '2.0' || !['initialize', 'notifications/initialized', 'tools/list', 'tools/call', 'ping', 'notifications/cancelled'].includes(rpc.method)) return reply(400, 'Unsupported MCP method.');
      }
    } else if (data.providerId === 'paperguide-api') {
      if (method !== 'GET' || body !== undefined || !['/v1/search', '/v1/usage'].includes(url.pathname)) return reply(400, 'Unsupported Paperguide operation.');
      const allowed = url.pathname === '/v1/usage' ? [] : ['query', 'source', 'field_of_study', 'year', 'limit'];
      if ([...url.searchParams.keys()].some(key => !allowed.includes(key))) return reply(400, 'Unsupported Paperguide argument.');
    } else if (data.providerId === 'rival-ads-api') {
      if (!validRivalAdsRequest(url, method, body)) return reply(400, 'Unsupported Rival Ads operation or arguments.');
    } else if (data.providerId === 'customjs-api' || data.providerId === 'customjs-pages') {
      if (!validCustomJsRequest(data.providerId, url, method, body, key)) return reply(400, 'Unsupported CustomJS operation or arguments.');
    } else if (data.providerId === 'sitebeacon-api') {
      if (url.pathname === '/api/ai/website-audit') return reply(409, 'Website audits require a longer-running job worker and are not enabled.');
      if (!validSiteBeaconRequest(url, method, body)) return reply(400, 'Unsupported SiteBeacon operation or arguments.');
    } else {
      if (method !== 'POST' || url.pathname !== '/agent' || url.search || !body) return reply(400, 'Unsupported rtrvr operation.');
      let task; try { task = z.object({ input: z.string().min(1).max(8000), urls: z.array(z.string().url().max(2000)).max(10).optional() }).strict().parse(JSON.parse(body)); } catch { return reply(400, 'Invalid rtrvr agent arguments.'); }
      // Tool mode stays off. rtrvr would otherwise run the account's MCP servers, custom tools, sheets, and recordings. The provider still injects the reserved general skill; this API has no per-request switch for it.
      body = JSON.stringify({ ...task, continuePlanning: false, tools: { mode: 'none' }, reuseArtifacts: { mode: 'off' }, settings: { cookieSync: { enabled: false } }, response: { verbosity: 'final', inlineOutputMaxBytes: 200000 }, options: { ui: { enableVnc: false, emitEvents: false }, limits: { creditCeiling: { credits: 5, onExceed: 'stop' } } } });
    }
    const headers = new Headers(data.headers as Record<string, string>);
    headers.set(provider.header, provider.header === 'Authorization' ? `Bearer ${key}` : key);
    if (body) headers.set('Content-Type', 'application/json');
    try {
      const upstream = await (options.fetch ?? fetch)(url, { method, body, headers, redirect: 'manual', cache: 'no-store', signal: AbortSignal.any([request.signal, AbortSignal.timeout(45000)]) });
      if (!upstream.ok) { await upstream.body?.cancel(); return reply(upstream.status >= 300 && upstream.status < 400 ? 502 : upstream.status, 'The provider rejected or could not complete this request. No automatic retry was made.', upstream.status === 429 ? upstream.headers.get('Retry-After') : null); }
      const outputHeaders = new Headers({ 'Cache-Control': 'no-store', 'x-tracegrid-worker': protocol });
      for (const header of ['content-type', 'mcp-session-id', 'mcp-protocol-version', 'x-request-id', 'x-ratelimit-limit', 'x-ratelimit-used', 'x-ratelimit-remaining']) { const value = upstream.headers.get(header); if (value && !value.includes(key)) outputHeaders.set(header, value); }
      if (!upstream.body) return new Response(null, { status: upstream.status, headers: outputHeaders });
      const type = upstream.headers.get('content-type') ?? '';
      if (type.startsWith('image/') || type.startsWith('application/pdf')) {
        const bytes = new Uint8Array(await upstream.arrayBuffer());
        if (bytes.byteLength > 2 * 1024 * 1024 || Buffer.from(bytes).includes(key)) return reply(502, 'The provider response was withheld.');
        return new Response(bytes, { status: upstream.status, headers: outputHeaders });
      }
      const decoder = new TextDecoder(); const encoder = new TextEncoder(); let pending = ''; let bytes = 0;
      const stream = upstream.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          bytes += chunk.byteLength; if (bytes > 2 * 1024 * 1024) throw new Error('Provider response too large');
          pending += decoder.decode(chunk, { stream: true }); pending = pending.split(key).join('[redacted]');
          let cut = pending.length;
          for (let length = 1; length < key.length && length <= pending.length; length++) if (pending.endsWith(key.slice(0, length))) cut = pending.length - length;
          if (cut) { controller.enqueue(encoder.encode(pending.slice(0, cut))); pending = pending.slice(cut); }
        },
        flush(controller) { controller.enqueue(encoder.encode((pending + decoder.decode()).split(key).join('[redacted]'))); },
      }));
      return new Response(stream, { status: upstream.status, headers: outputHeaders });
    } catch { return reply(502, 'The provider connection failed. No automatic retry was made.'); }
  };
}
