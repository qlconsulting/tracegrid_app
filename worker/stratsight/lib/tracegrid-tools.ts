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
} as const;
const envelope = z.object({
  protocol: z.literal(protocol), providerId: z.enum(['miromiro-mcp', 'rtrvr-mcp', 'rtrvr-api', 'paperguide-api']),
  operation: z.enum(['request', 'probe']), method: z.enum(['GET', 'POST', 'DELETE']), path: z.string().max(6000), body: z.string().max(40000).optional(),
  headers: z.object({ accept: z.string().max(150).optional(), 'content-type': z.string().max(100).optional(), 'mcp-session-id': z.string().max(500).optional(), 'mcp-protocol-version': z.string().max(80).optional(), 'last-event-id': z.string().max(500).optional() }).strict(),
}).strict();
const reply = (status: number, message: string) => Response.json({ error: { message } }, { status, headers: { 'Cache-Control': 'no-store', 'x-tracegrid-worker': protocol } });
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
    const key = options.env(provider.key);
    if (!key || /[\r\n]/.test(key)) return reply(503, 'The provider credential is not available in this Netlify deployment.');
    let url: URL; let method: string = data.method; let body = data.body;
    try { url = new URL(data.path, provider.endpoint); } catch { return reply(400, 'Unsupported provider path.'); }
    const expected = new URL(provider.endpoint);
    if (url.origin !== expected.origin || url.username || url.password || url.hash) return reply(400, 'Unsupported provider destination.');
    if (data.operation === 'probe') {
      if (data.providerId !== 'rtrvr-api' || method !== 'GET' || data.path !== '/agent' || body !== undefined) return reply(400, 'Unsupported capability check.');
      url = new URL('https://mcp.rtrvr.ai/'); method = 'POST'; body = JSON.stringify({ tool: 'get_current_credits', params: {} });
    } else if (data.providerId.endsWith('-mcp')) {
      if (url.href !== expected.href || (method === 'POST' ? !body : body !== undefined)) return reply(400, 'Unsupported MCP request.');
      if (body) { let rpc; try { rpc = JSON.parse(body); } catch { return reply(400, 'Invalid MCP message.'); }
        if (!rpc || rpc.jsonrpc !== '2.0' || !['initialize', 'notifications/initialized', 'tools/list', 'tools/call', 'ping', 'notifications/cancelled'].includes(rpc.method)) return reply(400, 'Unsupported MCP method.');
      }
    } else if (data.providerId === 'paperguide-api') {
      if (method !== 'GET' || body !== undefined || !['/v1/search', '/v1/usage'].includes(url.pathname)) return reply(400, 'Unsupported Paperguide operation.');
      const allowed = url.pathname === '/v1/usage' ? [] : ['query', 'source', 'field_of_study', 'year', 'limit'];
      if ([...url.searchParams.keys()].some(key => !allowed.includes(key))) return reply(400, 'Unsupported Paperguide argument.');
    } else {
      if (method !== 'POST' || url.pathname !== '/agent' || url.search || !body) return reply(400, 'Unsupported rtrvr operation.');
      let task; try { task = z.object({ input: z.string().min(1).max(8000), urls: z.array(z.string().url().max(2000)).max(10).optional() }).strict().parse(JSON.parse(body)); } catch { return reply(400, 'Invalid rtrvr agent arguments.'); }
      body = JSON.stringify({ ...task, continuePlanning: false, tools: { mode: 'none' }, reuseArtifacts: { mode: 'off' }, settings: { cookieSync: { enabled: false } }, response: { verbosity: 'final', inlineOutputMaxBytes: 200000 }, options: { ui: { enableVnc: false, emitEvents: false }, limits: { creditCeiling: { credits: 5, onExceed: 'stop' } } } });
    }
    const headers = new Headers(data.headers as Record<string, string>);
    headers.set(provider.header, provider.header === 'Authorization' ? `Bearer ${key}` : key);
    if (body) headers.set('Content-Type', 'application/json');
    try {
      const upstream = await (options.fetch ?? fetch)(url, { method, body, headers, redirect: 'manual', cache: 'no-store', signal: AbortSignal.any([request.signal, AbortSignal.timeout(45000)]) });
      if (!upstream.ok) { await upstream.body?.cancel(); return reply(upstream.status >= 300 && upstream.status < 400 ? 502 : upstream.status, 'The provider rejected or could not complete this request. No automatic retry was made.'); }
      const outputHeaders = new Headers({ 'Cache-Control': 'no-store', 'x-tracegrid-worker': protocol });
      for (const header of ['content-type', 'mcp-session-id', 'mcp-protocol-version', 'x-request-id']) { const value = upstream.headers.get(header); if (value && !value.includes(key)) outputHeaders.set(header, value); }
      if (!upstream.body) return new Response(null, { status: upstream.status, headers: outputHeaders });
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
