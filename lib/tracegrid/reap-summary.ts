import 'server-only';
import { gridUrl } from './grid/contracts';
import { publicSourceUrl, resolvePublicSource } from './source-retrieval/url';

/** Reap's REST API; the display-only ingested-link brief is produced here (owner direction, 2026-10-17). Reap serves its reads and the reserved transcription job under its own automation route; these are Reap calls, never Teable automations. */
const REAP_API_BASE = 'https://public.reap.video/api/v1';
/** At most two sentences, and at most this many characters, whichever is shorter. */
export const INTAKE_SUMMARY_CHARS = 280;
export const INTAKE_SUMMARY_SENTENCES = 2;
/** Bumped so a cached long summary for the same URL is not reused. */
const SUMMARY_CACHE_VERSION = 'brief-280';
const READY_MS = 24 * 60 * 60 * 1000;
const HOLD_MS = 30 * 60 * 1000;
const EMPTY_MS = 15 * 60 * 1000;
const RESPONSE_LIMIT = 512 * 1024;
const BATCH_LIMIT = 8;
const CREATE_BUDGET = 30;
const CREATE_WINDOW_MS = 60_000;

export type ReapSummaryKind = 'article' | 'audio' | 'video';
export type ReapSummary = { text: string | null; pending: boolean };
type CacheEntry = { state: 'ready'; summary: string; expires: number } | { state: 'pending'; id: string; expires: number } | { state: 'empty'; expires: number } | { state: 'unknown'; expires: number };
export type ReapDependencies = {
  fetch?: typeof fetch;
  token?: string | null;
  now?: () => number;
  delay?: (ms: number) => Promise<void>;
  verify?: (url: string) => Promise<void>;
};

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<ReapSummary>>();
const recentCreates: number[] = [];

export function resetReapSummaryState() {
  cache.clear();
  inflight.clear();
  recentCreates.length = 0;
}

function takeCreateBudget(now: number) {
  while (recentCreates.length && recentCreates[0] <= now - CREATE_WINDOW_MS) recentCreates.shift();
  if (recentCreates.length >= CREATE_BUDGET) return false;
  recentCreates.push(now);
  return true;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

const BULLET_LINE = /^(?:[-*+•●▪‣∙·–—]|\d{1,2}[.)])\s+(\S.*)$/;

export function reapSummaryCacheKey(url: string): string {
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
    .filter(line => line && !/^(?:summary|overview|key takeaways|takeaways|highlights|background|transcript)\s*:?\s*$/i.test(line));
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
  return body.replace(/^(?:summary|overview|key takeaways|takeaways|highlights|transcript)\s*:\s*/i, '').trim();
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
  return Buffer.concat(chunks).toString('utf8').slice(0, RESPONSE_LIMIT);
}

function parseLoose(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{')) return null;
  try { return record(JSON.parse(trimmed)); } catch { return null; }
}

async function reapGet(fetchImpl: typeof fetch, token: string, path: string): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const response = await fetchImpl(`${REAP_API_BASE}/automation${path}`, { method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(12_000) });
  if (response.status >= 300 && response.status < 400) { await response.body?.cancel().catch(() => undefined); return { status: response.status, body: null }; }
  const text = await readBounded(response);
  if (text.includes(token)) return { status: response.status, body: null };
  return { status: response.status, body: parseLoose(text) };
}

async function reapPost(fetchImpl: typeof fetch, token: string, path: string, payload: unknown): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const body = JSON.stringify(payload);
  if (body.includes(token)) return { status: 400, body: null };
  const response = await fetchImpl(`${REAP_API_BASE}/automation${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' }, body, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(12_000) });
  const text = await readBounded(response);
  if (text.includes(token)) return { status: response.status, body: null };
  return { status: response.status, body: parseLoose(text) };
}

function projectId(body: Record<string, unknown> | null): string {
  const data = record(body?.data) ?? body;
  const id = typeof data?.id === 'string' ? data.id : typeof data?.projectId === 'string' ? data.projectId : '';
  return /^[A-Za-z0-9_-]{1,200}$/.test(id) ? id : '';
}

function projectStatus(body: Record<string, unknown> | null): string {
  const data = record(body?.data) ?? body;
  return typeof data?.status === 'string' ? data.status.toLowerCase() : '';
}

function transcriptUrl(body: Record<string, unknown> | null): string {
  const data = record(body?.data) ?? body;
  const urls = record(data?.urls);
  const value = typeof urls?.transcription_txt === 'string' ? urls.transcription_txt : '';
  return /^https:\/\//i.test(value) ? value : '';
}

const READY = new Set(['completed', 'complete', 'done', 'ready', 'succeeded', 'success']);
const DEAD = new Set(['failed', 'error', 'errored', 'cancelled', 'canceled', 'invalid', 'expired']);

function remember(url: string, entry: CacheEntry) {
  const key = reapSummaryCacheKey(url);
  cache.delete(key);
  if (cache.size >= 500) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, entry);
}

/** Read a completed project's transcript and condense it to the brief. A missing transcript is treated as empty. */
async function readySummary(url: string, id: string, now: () => number, fetchImpl: typeof fetch, token: string): Promise<ReapSummary> {
  const details = await reapGet(fetchImpl, token, `/get-project-details?projectId=${encodeURIComponent(id)}`);
  const txtUrl = transcriptUrl(details.body);
  if (!txtUrl) { remember(url, { state: 'empty', expires: now() + EMPTY_MS }); return { text: null, pending: false }; }
  const response = await fetchImpl(txtUrl, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(12_000) });
  if (!response.ok) { await response.body?.cancel().catch(() => undefined); remember(url, { state: 'empty', expires: now() + EMPTY_MS }); return { text: null, pending: false }; }
  const brief = intakeSummaryBrief(await readBounded(response));
  if (!brief) { remember(url, { state: 'empty', expires: now() + EMPTY_MS }); return { text: null, pending: false }; }
  remember(url, { state: 'ready', summary: brief, expires: now() + READY_MS });
  return { text: brief, pending: false };
}

async function settle(url: string, id: string, status: string, now: () => number, fetchImpl: typeof fetch, token: string): Promise<ReapSummary | null> {
  if (READY.has(status)) return readySummary(url, id, now, fetchImpl, token);
  if (DEAD.has(status)) { remember(url, { state: 'empty', expires: now() + EMPTY_MS }); return { text: null, pending: false }; }
  if (status) { remember(url, { state: 'pending', id, expires: now() + HOLD_MS }); return { text: null, pending: true }; }
  return null;
}

async function loadOne(url: string, dependencies: Required<Pick<ReapDependencies, 'fetch' | 'now' | 'delay' | 'verify'>> & { token: string }): Promise<ReapSummary> {
  const { fetch: fetchImpl, now, delay, verify, token } = dependencies;
  const saved = cache.get(reapSummaryCacheKey(url));
  if (saved && saved.expires > now()) {
    if (saved.state === 'ready') return { text: intakeSummaryBrief(saved.summary) || null, pending: false };
    if (saved.state === 'empty' || saved.state === 'unknown') return { text: null, pending: false };
    const status = await reapGet(fetchImpl, token, `/get-project-status?projectId=${encodeURIComponent(saved.id)}`);
    const resolved = await settle(url, saved.id, projectStatus(status.body), now, fetchImpl, token);
    return resolved ?? { text: null, pending: true };
  }
  if (saved) cache.delete(reapSummaryCacheKey(url));
  try { await verify(url); }
  catch { remember(url, { state: 'empty', expires: now() + EMPTY_MS }); return { text: null, pending: false }; }
  if (!takeCreateBudget(now())) return { text: null, pending: true };
  let created: { status: number; body: Record<string, unknown> | null };
  try { created = await reapPost(fetchImpl, token, '/create-transcription', { sourceUrl: url }); }
  catch { remember(url, { state: 'unknown', expires: now() + HOLD_MS }); return { text: null, pending: false }; }
  if (created.status === 429 || created.status >= 500 || created.status === 408) { remember(url, { state: 'unknown', expires: now() + HOLD_MS }); return { text: null, pending: false }; }
  const id = projectId(created.body);
  if (!id) { remember(url, { state: 'unknown', expires: now() + HOLD_MS }); return { text: null, pending: false }; }
  const first = await settle(url, id, projectStatus(created.body), now, fetchImpl, token);
  if (first && (!first.pending || first.text)) return first;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await delay(2_000);
    const status = await reapGet(fetchImpl, token, `/get-project-status?projectId=${encodeURIComponent(id)}`);
    const next = await settle(url, id, projectStatus(status.body), now, fetchImpl, token);
    if (next && !next.pending) return next;
  }
  remember(url, { state: 'pending', id, expires: now() + HOLD_MS });
  return { text: null, pending: true };
}

/**
 * Direct Reap transcription + brief for a public source URL (display-only ingested-link preview).
 * A cached URL is not sent again. The cache key includes the brief version, so an older long summary is not reused.
 * A create whose outcome is unknown is not repeated.
 */
export async function reapSummaries(items: unknown, dependencies: ReapDependencies = {}): Promise<Record<string, ReapSummary>> {
  const configured = dependencies.token === undefined ? process.env.REAP_AI_API_KEY?.trim() || '' : dependencies.token?.trim() || '';
  const token = configured && !/[\r\n]/.test(configured) ? configured : '';
  const fetchImpl = dependencies.fetch ?? fetch;
  const now = dependencies.now ?? Date.now;
  const delay = dependencies.delay ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const verify = dependencies.verify ?? (async (url: string) => { await resolvePublicSource(publicSourceUrl(url)); });
  const queue: { url: string }[] = [];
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
    queue.push({ url });
  }
  const summaries: Record<string, ReapSummary> = {};
  if (!token) return Object.fromEntries(queue.map(item => [item.url, { text: null, pending: false }]));
  async function worker() {
    while (queue.length) {
      const item = queue.shift();
      if (!item) return;
      const key = reapSummaryCacheKey(item.url);
      const current = inflight.get(key);
      if (current) { summaries[item.url] = await current; continue; }
      let settleResult: (value: ReapSummary) => void = () => undefined;
      const request = new Promise<ReapSummary>(resolve => { settleResult = resolve; });
      inflight.set(key, request);
      void loadOne(item.url, { fetch: fetchImpl, token, now, delay, verify }).then(settleResult, () => settleResult({ text: null, pending: false })).finally(() => inflight.delete(key));
      summaries[item.url] = await request;
    }
  }
  await Promise.all(Array.from({ length: Math.min(2, queue.length) }, () => worker()));
  return summaries;
}
