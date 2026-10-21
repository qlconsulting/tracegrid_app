import 'server-only';
import { withApiCoordination } from '../runtime/api-call';
import { RuntimeFailure } from '../runtime/contracts';

/*
 * Entity and record research (a7) base reads: the direct REST searches of the research bench the registry assigns a7
 * that TraceGrid holds keys for, run the way the Signal Monitor's base reads are run: named operations, the key only in a
 * header, one first page each, bounded bodies, every request recorded in api_jobs before it is sent. Tavily (general and
 * news), Brave Search (web and news) and Exa when its key is granted. a7's MCP tools (Tracetify, Keenable, Apollo and the
 * rest of its bench) stay on the mission runtime's connections; its write tools need exact-task approval under the
 * GRIDLOCK rule and are never called from here. A missing key is reported as not configured, never thrown.
 */

export const ENTITY_RESEARCH_AGENT_ID = 'a7' as const;
export const TAVILY_ORIGIN = 'https://api.tavily.com';
export const BRAVE_ORIGIN = 'https://api.search.brave.com';
export const EXA_ORIGIN = 'https://api.exa.ai';
/** The named base reads, in the order they run; each is one request. */
export const ENTITY_RESEARCH_READS = [
  { provider: 'tavily', operation: 'search-general', origin: TAVILY_ORIGIN, path: '/search' },
  { provider: 'tavily', operation: 'search-news', origin: TAVILY_ORIGIN, path: '/search' },
  { provider: 'brave', operation: 'web-search', origin: BRAVE_ORIGIN, path: '/res/v1/web/search' },
  { provider: 'brave', operation: 'news-search', origin: BRAVE_ORIGIN, path: '/res/v1/news/search' },
  { provider: 'exa', operation: 'search', origin: EXA_ORIGIN, path: '/search' },
] as const;
export type EntityResearchRead = typeof ENTITY_RESEARCH_READS[number];
const CALL_MS = 20_000, BODY_LIMIT = 3_000_000, PER_READ = 8;

export type ResearchItem = { url: string; title: string; publisher: string; publishedAt?: string; snippet: string };
export type ResearchCall = { provider: EntityResearchRead['provider']; operation: string; status: number; outcome: 'collected' | 'empty' | 'failed' | 'timed-out' | 'not-configured'; items: ResearchItem[] };
export type EntityResearchBaseResult = { agentId: typeof ENTITY_RESEARCH_AGENT_ID; calls: ResearchCall[] };
export type ResearchKeys = { tavily?: string; brave?: string; exa?: string };
export type ResearchTransport = (url: string, init: RequestInit) => Promise<Response>;

type ObjectValue = Record<string, unknown>;
const object = (value: unknown): ObjectValue => value && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : {};
const text = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const clean = (key: string | undefined) => { const value = (key ?? '').trim(); return value && !/[\r\n\s]/.test(value) ? value : ''; };
function dateOf(value: unknown): string | undefined {
  const time = typeof value === 'string' && /\b(19|20)\d{2}\b/.test(value) ? Date.parse(value) : NaN;
  return Number.isFinite(time) && time > 0 ? new Date(time).toISOString() : undefined;
}
function publicHttp(value: unknown): string {
  try {
    const url = new URL(text(value));
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.port && url.hostname.includes('.') ? url.href : '';
  } catch { return ''; }
}
const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

async function boundedJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) { const next = await reader.read(); if (next.done) break; size += next.value.byteLength; if (size > BODY_LIMIT) return null; chunks.push(next.value); }
  } finally { await reader.cancel().catch(() => undefined); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
}

/** Items a read returned, in the shape each provider documents; anything without a public link and a title is left out. */
export function researchItems(read: EntityResearchRead, data: unknown): ResearchItem[] {
  const root = object(data);
  const rows: unknown[] = read.provider === 'tavily' ? (Array.isArray(root.results) ? root.results : [])
    : read.provider === 'brave' ? (read.operation === 'web-search' ? (Array.isArray(object(root.web).results) ? object(root.web).results as unknown[] : []) : (Array.isArray(root.results) ? root.results : []))
    : (Array.isArray(root.results) ? root.results : []);
  return rows.slice(0, 40).flatMap(raw => {
    const row = object(raw), url = publicHttp(row.url), title = text(row.title);
    if (!url || !title) return [];
    const snippet = text(row.content ?? row.description ?? row.text ?? row.snippet ?? row.summary);
    const published = dateOf(row.published_date ?? row.publishedDate ?? row.page_age ?? row.age ?? row.date);
    const publisher = text(object(row.meta_url).hostname) || text(row.author) || hostOf(url);
    return [{ url, title: title.slice(0, 300), publisher: publisher.slice(0, 160), ...(published ? { publishedAt: published } : {}), snippet: snippet.slice(0, 1_500) }];
  }).slice(0, PER_READ);
}

function request(read: EntityResearchRead, query: string, keys: ResearchKeys, days: number): { url: string; init: RequestInit; key: string } | null {
  const q = query.slice(0, 400);
  if (read.provider === 'tavily') {
    const key = clean(keys.tavily);
    if (!key) return null;
    return { key, url: `${TAVILY_ORIGIN}${read.path}`, init: { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query: q, topic: read.operation === 'search-news' ? 'news' : 'general', search_depth: 'basic', max_results: PER_READ, include_answer: false, include_raw_content: false, ...(read.operation === 'search-news' ? { days } : {}) }) } };
  }
  if (read.provider === 'brave') {
    const key = clean(keys.brave);
    if (!key) return null;
    const params = new URLSearchParams({ q, count: String(PER_READ), freshness: days <= 7 ? 'pw' : days <= 31 ? 'pm' : 'py' });
    if (read.operation === 'web-search') params.set('text_decorations', 'false');
    return { key, url: `${BRAVE_ORIGIN}${read.path}?${params}`, init: { method: 'GET', headers: { 'X-Subscription-Token': key, Accept: 'application/json' } } };
  }
  const key = clean(keys.exa);
  if (!key) return null;
  return { key, url: `${EXA_ORIGIN}${read.path}`, init: { method: 'POST', headers: { 'x-api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query: q, numResults: PER_READ, type: 'auto', contents: { text: { maxCharacters: 800 } } }) } };
}

/**
 * a7's base reads for one query, all at once inside the caller's window. Each call is recorded in api_jobs before it is
 * sent; one that cannot be made (no key) or does not complete is reported in its call and never thrown.
 */
export async function runEntityResearchBase(input: { query: string; days?: number; keys: ResearchKeys; signal?: AbortSignal; transport?: ResearchTransport }): Promise<EntityResearchBaseResult> {
  const query = input.query.trim(), days = input.days ?? 30, send: ResearchTransport = input.transport ?? ((url, init) => fetch(url, init));
  if (query.length < 2) throw new RuntimeFailure('invalid_arguments', 'Entity research needs a query of at least 2 characters.', 400);
  const calls = await Promise.all(ENTITY_RESEARCH_READS.map(async (read): Promise<ResearchCall> => {
    const prepared = request(read, query, input.keys, days);
    if (!prepared) return { provider: read.provider, operation: read.operation, status: 0, outcome: 'not-configured', items: [] };
    if (prepared.url.includes(prepared.key)) throw new RuntimeFailure('invalid_arguments', 'A research key cannot appear in the request URL.', 400);
    const signal = input.signal ? AbortSignal.any([input.signal, AbortSignal.timeout(CALL_MS)]) : AbortSignal.timeout(CALL_MS);
    try {
      const response = await withApiCoordination(`${read.provider}-api`, read.operation, () => send(prepared.url, { ...prepared.init, signal, cache: 'no-store', redirect: 'manual' }), { signal });
      const data = response.ok ? await boundedJson(response) : null;
      const items = response.ok ? researchItems(read, data) : [];
      return { provider: read.provider, operation: read.operation, status: response.status, outcome: !response.ok ? 'failed' : items.length ? 'collected' : 'empty', items };
    } catch (error) {
      if (input.signal?.aborted) throw error;
      return { provider: read.provider, operation: read.operation, status: 0, outcome: signal.aborted ? 'timed-out' : 'failed', items: [] };
    }
  }));
  return { agentId: ENTITY_RESEARCH_AGENT_ID, calls };
}
