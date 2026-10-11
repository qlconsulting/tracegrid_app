import 'server-only';
import { gridUrl } from './grid/contracts';
import { publicSourceUrl, resolvePublicSource } from './source-retrieval/url';

const ENDPOINT = 'https://app.tubeonai.com/mcp';
const PROTOCOL = '2025-03-26';
/** At most two sentences, and at most this many characters, whichever is shorter. */
export const INTAKE_SUMMARY_CHARS = 280;
export const INTAKE_SUMMARY_SENTENCES = 2;
/** Bumped so a cached long summary for the same URL is not reused. */
const SUMMARY_CACHE_VERSION = 'brief-280';
/**
 * TubeOn has no length field. `concise` is a deprecated alias of `simple`.
 * This instruction requests the brief; intakeSummaryBrief still trims the result.
 */
export const INTAKE_SUMMARY_PROMPT = 'Write one brief of at most two sentences and at most 280 characters. Name the event, the place, and the one most relevant actor only if the source states them. Plain prose only. No bullets, no background history, and no second or third incident.';
const READY_MS = 24 * 60 * 60 * 1000;
const HOLD_MS = 30 * 60 * 1000;
const EMPTY_MS = 15 * 60 * 1000;
const RESPONSE_LIMIT = 512 * 1024;
const BATCH_LIMIT = 8;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TubeOnSummaryKind = 'article' | 'audio' | 'video';
export type TubeOnSummary = { text: string | null; pending: boolean };
type Job = { id?: string; status?: string; summary?: string };
type CacheEntry = { state: 'ready'; summary: string; expires: number } | { state: 'pending'; id: string; expires: number } | { state: 'empty'; expires: number } | { state: 'unknown'; expires: number };
type CallResult = { type: 'job'; job: Job } | { type: 'unavailable' } | { type: 'uncertain' } | { type: 'retry' };
export type TubeOnDependencies = {
  fetch?: typeof fetch;
  token?: string | null;
  now?: () => number;
  delay?: (ms: number) => Promise<void>;
  verify?: (url: string) => Promise<void>;
};

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<TubeOnSummary>>();
const recentCreates: number[] = [];
let session: { id: string; tools: Set<string> } | null = null;
let opening: Promise<'ready' | 'down' | 'missing'> | null = null;
let toolMissingUntil = 0;
let rpcId = 1;
const CREATE_BUDGET = 30;
const CREATE_WINDOW_MS = 60_000;

export function resetTubeOnSummaryState() {
  cache.clear();
  inflight.clear();
  recentCreates.length = 0;
  session = null;
  opening = null;
  toolMissingUntil = 0;
  rpcId = 1;
}

function takeCreateBudget(now: number) {
  while (recentCreates.length && recentCreates[0] <= now - CREATE_WINDOW_MS) recentCreates.shift();
  if (recentCreates.length >= CREATE_BUDGET) return false;
  recentCreates.push(now);
  return true;
}

/** Listed summarize types only. Imagery has no matching type. */
export function tubeonContentType(url: string, kind: TubeOnSummaryKind): 'youtube' | 'rumble' | 'podcast' | 'article' | 'audio' | 'video' {
  const host = new URL(url).hostname.toLowerCase().replace(/\.$/, '');
  if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com')) return 'youtube';
  if (host === 'rumble.com' || host.endsWith('.rumble.com')) return 'rumble';
  if (kind === 'audio' && (host === 'spotify.com' || host.endsWith('.spotify.com') || host === 'podcasts.apple.com' || host.endsWith('.podcasts.apple.com'))) return 'podcast';
  return kind === 'article' ? 'article' : kind;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

const BULLET_LINE = /^(?:[-*+•●▪‣∙·–—]|\d{1,2}[.)])\s+(\S.*)$/;

export function tubeonSummaryCacheKey(url: string): string {
  return `${SUMMARY_CACHE_VERSION}:${url}`;
}

function cleanLines(value: string): string[] {
  const stripped = value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|li|div|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&bull;|&#8226;|&#x2022;/gi, ' • ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1');
  return stripped
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.trim().replace(/^#{1,6}\s+/, ''))
    .filter(line => line && !/^(?:summary|overview|key takeaways|takeaways|highlights|background)\s*:?\s*$/i.test(line));
}

/** First listed incident only. Later bullets are other incidents and stay out. */
function openingIncident(lines: string[]): string {
  const bullets = lines.flatMap(line => {
    const match = line.match(BULLET_LINE);
    return match ? [match[1].trim()] : [];
  });
  if (bullets.length >= 2) return bullets[0];
  const joined = lines.join(' ');
  const inline = joined.split(/\s*[•●▪‣∙·]\s*/).map(part => part.trim()).filter(Boolean);
  const body = (inline.length >= 2 ? inline[0] : joined).replace(/^(?:[-*+•●▪‣∙·–—]|\d{1,2}[.)])\s+/, '');
  return body.replace(/^(?:summary|overview|key takeaways|takeaways|highlights)\s*:\s*/i, '').trim();
}

function sentenceSpans(text: string): string[] {
  const parts: string[] = [];
  const re = /[.!?]+(?=\s+[A-Z0-9“"'(]|\s*$)/g;
  let start = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null && parts.length < INTAKE_SUMMARY_SENTENCES) {
    const sentence = text.slice(start, match.index + match[0].length).trim();
    if (sentence) parts.push(sentence);
    start = match.index + match[0].length;
  }
  if (parts.length < INTAKE_SUMMARY_SENTENCES) {
    const rest = text.slice(start).trim();
    if (rest) parts.push(rest);
  }
  return parts.slice(0, INTAKE_SUMMARY_SENTENCES);
}

function capCharacters(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const window = text.slice(0, limit);
  const boundary = window.lastIndexOf(' ');
  const cut = boundary >= 40 ? window.slice(0, boundary) : window;
  return cut.replace(/[\s,;:–—-]+$/u, '').trim();
}

/**
 * Short precise brief for an ingested link.
 * The shown text is the first two sentences, cut on a word boundary when those exceed 280 characters.
 */
export function intakeSummaryBrief(value: string): string {
  const lines = cleanLines(value);
  if (!lines.length) return '';
  const incident = openingIncident(lines).replace(/[•●▪‣∙·]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!incident) return '';
  return capCharacters(sentenceSpans(incident).join(' '), INTAKE_SUMMARY_CHARS);
}

function boundedSummary(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = intakeSummaryBrief(value);
  return text || undefined;
}

/** Read a summarize tool result. Transcripts, credit balances and other fields stay out. */
export function readTubeOnToolResult(payload: unknown): Job {
  const root = record(payload);
  const result = record(root?.result) ?? root;
  if (result?.isError === true) return {};
  const content = Array.isArray(result?.content) ? result.content : [];
  const text = content.flatMap(item => {
    const block = record(item);
    return block?.type === 'text' && typeof block.text === 'string' ? [block.text] : [];
  }).join('\n');
  let parsed = record(parseLoose(text));
  if (!parsed) {
    const summary = boundedSummary(summaryField(text));
    return summary ? { summary } : {};
  }
  const data = record(parsed.data) ?? parsed;
  const id = typeof data.id === 'string' && UUID.test(data.id) ? data.id : undefined;
  const status = typeof data.status === 'string' ? data.status.toLowerCase() : undefined;
  const summary = boundedSummary(data.summary);
  return { id, status, summary };
}

function parseLoose(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{')) return null;
  try { return JSON.parse(trimmed); } catch { return null; }
}

function summaryField(text: string): string | undefined {
  const match = text.match(/"summary"\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (!match) return undefined;
  try { return JSON.parse(`"${match[1]}"`) as string; } catch { return undefined; }
}

function remember(url: string, entry: CacheEntry) {
  const key = tubeonSummaryCacheKey(url);
  cache.delete(key);
  if (cache.size >= 500) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, entry);
}

async function readBounded(response: Response): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      chunks.push(part.value);
      if (size > RESPONSE_LIMIT) { await reader.cancel(); break; }
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size > RESPONSE_LIMIT ? RESPONSE_LIMIT : chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    const slice = offset + chunk.byteLength > bytes.length ? chunk.subarray(0, bytes.length - offset) : chunk;
    bytes.set(slice, offset);
    offset += slice.byteLength;
    if (offset >= bytes.length) break;
  }
  return new TextDecoder().decode(bytes);
}

function rpcBody(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return parseLoose(trimmed);
  const data = [...trimmed.matchAll(/^data:\s*(.+)$/gm)].map(match => match[1]).filter(item => item !== '[DONE]');
  return data.length ? parseLoose(data.at(-1) ?? '') : null;
}

async function rpc(fetchImpl: typeof fetch, token: string, method: string, params: unknown, sessionId = '', notify = false): Promise<{ status: number; sessionId: string; body: unknown }> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${token}`,
    accept: 'application/json, text/event-stream',
    'content-type': 'application/json',
    'mcp-protocol-version': PROTOCOL,
  };
  if (sessionId) headers['mcp-session-id'] = sessionId;
  const payload = notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: rpcId++, method, params };
  const body = JSON.stringify(payload);
  if (body.includes(token)) return { status: 400, sessionId, body: null };
  const response = await fetchImpl(ENDPOINT, { method: 'POST', headers, body, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(12_000) });
  const nextSession = response.headers.get('mcp-session-id') || sessionId;
  if (response.status >= 300 && response.status < 400) { await response.body?.cancel().catch(() => undefined); return { status: response.status, sessionId: nextSession, body: null }; }
  const text = await readBounded(response);
  if (text.includes(token)) return { status: response.status, sessionId: nextSession, body: null };
  return { status: response.status, sessionId: /[\r\n]/.test(nextSession) ? '' : nextSession, body: rpcBody(text) };
}

async function openSession(fetchImpl: typeof fetch, token: string, now: number): Promise<'ready' | 'down' | 'missing'> {
  try {
    const init = await rpc(fetchImpl, token, 'initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'tracegrid-grid', version: '1.0.0' } });
    if (init.status === 401 || init.status === 403) { toolMissingUntil = now + 60_000; return 'missing'; }
    if (init.status !== 200 || !init.sessionId) return 'down';
    await rpc(fetchImpl, token, 'notifications/initialized', {}, init.sessionId, true).catch(() => undefined);
    const listed = await rpc(fetchImpl, token, 'tools/list', {}, init.sessionId);
    const tools = new Set<string>();
    const list = record(record(listed.body)?.result)?.tools;
    if (Array.isArray(list)) for (const tool of list) { const name = record(tool)?.name; if (typeof name === 'string') tools.add(name); }
    if (listed.status !== 200) return 'down';
    if (!tools.has('summarize')) { toolMissingUntil = now + HOLD_MS; return 'missing'; }
    session = { id: init.sessionId, tools };
    return 'ready';
  } catch { return 'down'; }
}

async function ensureSession(fetchImpl: typeof fetch, token: string, now: number) {
  if (toolMissingUntil > now) return 'missing' as const;
  if (session) return 'ready' as const;
  if (!opening) {
    opening = (async () => {
      await Promise.resolve();
      return openSession(fetchImpl, token, now);
    })().finally(() => { opening = null; });
  }
  return opening;
}

async function callSummarize(fetchImpl: typeof fetch, token: string, args: { action: 'create'; url: string; options: { type: string; detail_level: 'simple'; custom_prompt: string } } | { action: 'status'; id: string }, now: number): Promise<CallResult> {
  const current = await ensureSession(fetchImpl, token, now);
  if (current === 'down') return { type: 'retry' };
  if (current !== 'ready' || !session || !session.tools.has('summarize')) return { type: 'unavailable' };
  const active = session;
  let response;
  try { response = await rpc(fetchImpl, token, 'tools/call', { name: 'summarize', arguments: args }, active.id); }
  catch { return { type: args.action === 'create' ? 'uncertain' : 'retry' }; }
  if (response.status === 404) session = null;
  if (response.status === 401 || response.status === 403) { toolMissingUntil = now + 60_000; session = null; return { type: 'unavailable' }; }
  if (response.status >= 500 || response.status === 429 || response.status === 408) return { type: args.action === 'create' ? 'uncertain' : 'retry' };
  const envelope = record(response.body);
  if (envelope?.error || record(envelope?.result)?.isError === true) return { type: args.action === 'create' ? 'uncertain' : 'retry' };
  if (!envelope) return { type: args.action === 'create' ? 'uncertain' : 'retry' };
  return { type: 'job', job: readTubeOnToolResult(envelope) };
}

function settled(url: string, job: Job, now: number): TubeOnSummary | null {
  const pending = job.status === 'pending' || job.status === 'processing' || job.status === 'queued' || job.status === 'running';
  if (job.status === 'completed' && job.summary) { remember(url, { state: 'ready', summary: job.summary, expires: now + READY_MS }); return { text: job.summary, pending: false }; }
  if (job.status === 'failed' || job.status === 'error' || job.status === 'cancelled' || (job.status === 'completed' && !job.summary)) { remember(url, { state: 'empty', expires: now + EMPTY_MS }); return { text: null, pending: false }; }
  if (pending && job.id) { remember(url, { state: 'pending', id: job.id, expires: now + HOLD_MS }); return { text: null, pending: true }; }
  return null;
}

async function finish(url: string, result: CallResult, fromCreate: boolean, now: () => number, delay: (ms: number) => Promise<void>, fetchImpl: typeof fetch, token: string): Promise<TubeOnSummary> {
  if (result.type === 'unavailable') return { text: null, pending: false };
  if (result.type === 'uncertain') { remember(url, { state: 'unknown', expires: now() + HOLD_MS }); return { text: null, pending: false }; }
  if (result.type === 'retry') return { text: null, pending: true };
  const done = settled(url, result.job, now());
  if (done?.text || done?.pending === false) return done;
  if (!result.job.id) { remember(url, { state: 'unknown', expires: now() + HOLD_MS }); return { text: null, pending: false }; }
  if (!fromCreate) return { text: null, pending: true };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await delay(2_000);
    const status = await callSummarize(fetchImpl, token, { action: 'status', id: result.job.id }, now());
    if (status.type === 'job') {
      const next = settled(url, status.job, now());
      if (next && (!next.pending || status.job.summary)) return next;
      if (next?.pending === false) return next;
    }
    if (status.type === 'unavailable') return { text: null, pending: false };
  }
  return { text: null, pending: true };
}

async function loadOne(url: string, kind: TubeOnSummaryKind, dependencies: Required<Pick<TubeOnDependencies, 'fetch' | 'now' | 'delay' | 'verify'>> & { token: string }): Promise<TubeOnSummary> {
  const saved = cache.get(tubeonSummaryCacheKey(url));
  if (saved && saved.expires > dependencies.now()) {
    if (saved.state === 'ready') {
      const text = intakeSummaryBrief(saved.summary);
      return { text: text || null, pending: false };
    }
    if (saved.state === 'empty' || saved.state === 'unknown') return { text: null, pending: false };
    return finish(url, await callSummarize(dependencies.fetch, dependencies.token, { action: 'status', id: saved.id }, dependencies.now()), false, dependencies.now, dependencies.delay, dependencies.fetch, dependencies.token);
  }
  if (saved) cache.delete(tubeonSummaryCacheKey(url));
  try { await dependencies.verify(url); }
  catch { remember(url, { state: 'empty', expires: dependencies.now() + EMPTY_MS }); return { text: null, pending: false }; }
  if (!takeCreateBudget(dependencies.now())) return { text: null, pending: true };
  const created = await callSummarize(dependencies.fetch, dependencies.token, { action: 'create', url, options: { type: tubeonContentType(url, kind), detail_level: 'simple', custom_prompt: INTAKE_SUMMARY_PROMPT } }, dependencies.now());
  return finish(url, created, true, dependencies.now, dependencies.delay, dependencies.fetch, dependencies.token);
}

/**
 * Direct TubeOn summarize call for a public source URL.
 * A cached URL is not sent again. The cache key includes the brief version, so an older long summary is not reused.
 * A create whose outcome is unknown is not repeated.
 */
export async function tubeonSummaries(items: unknown, dependencies: TubeOnDependencies = {}): Promise<Record<string, TubeOnSummary>> {
  const configured = dependencies.token === undefined ? process.env.TUBE_ON_API_KEY?.trim() || '' : dependencies.token?.trim() || '';
  const token = configured && !/[\r\n]/.test(configured) ? configured : '';
  const fetchImpl = dependencies.fetch ?? fetch;
  const now = dependencies.now ?? Date.now;
  const delay = dependencies.delay ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const verify = dependencies.verify ?? (async (url: string) => { await resolvePublicSource(publicSourceUrl(url)); });
  const queue: { url: string; kind: TubeOnSummaryKind }[] = [];
  const seen = new Set<string>();
  const list = Array.isArray(items) ? items : [];
  for (const item of list) {
    if (queue.length >= BATCH_LIMIT) break;
    const recordItem = record(item);
    const kind = recordItem?.kind;
    if (kind !== 'article' && kind !== 'audio' && kind !== 'video') continue;
    const url = gridUrl(recordItem?.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    queue.push({ url, kind });
  }
  const summaries: Record<string, TubeOnSummary> = {};
  if (!token) return Object.fromEntries(queue.map(item => [item.url, { text: null, pending: false }]));
  async function worker() {
    while (queue.length) {
      const item = queue.shift();
      if (!item) return;
      const key = tubeonSummaryCacheKey(item.url);
      const current = inflight.get(key);
      if (current) { summaries[item.url] = await current; continue; }
      let settle: (value: TubeOnSummary) => void = () => undefined;
      const request = new Promise<TubeOnSummary>(resolve => { settle = resolve; });
      inflight.set(key, request);
      void loadOne(item.url, item.kind, { fetch: fetchImpl, token, now, delay, verify }).then(settle, () => settle({ text: null, pending: false })).finally(() => inflight.delete(key));
      summaries[item.url] = await request;
    }
  }
  await Promise.all(Array.from({ length: Math.min(2, queue.length) }, () => worker()));
  return summaries;
}
