import 'server-only';
import { withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import type { ResearchDepth, ResearchPlatform } from './contract';

/*
 * LocalTry's Social Research API, called with TraceGrid's system key (owner request, 2026-10-16). The key is the
 * Worker secret LOCALTRY_RESEARCH_API_KEY; it travels only in the Authorization header, never in a URL, a message or
 * the browser. A research job is created once and then read until its brief is ready: a second POST would be a second
 * job and a second charge to the LocalTry workspace's AI provider, so a submission is never repeated by this code.
 * Every request is recorded in NoCodeBackend api_jobs before it is sent. Job reads go to the fixed origin by job ID;
 * the pollUrl a response names is not followed.
 */

export const LOCALTRY_ORIGIN = 'https://localtry.com';
export const LOCALTRY_JOBS_PATH = '/api/v1/research/jobs';
export const LOCALTRY_KEY = 'LOCALTRY_RESEARCH_API_KEY';
export const LOCALTRY_PROVIDER = 'localtry-research';
const CALL_MS = 30_000, MAX_BODY = 4_000_000;
/** Reads that get no answer in a row before the wait gives up; each one is retried at the next poll. */
const UNANSWERED_IN_A_ROW = 8;
const JOB_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;

/** The system key, or '' when it is not set (or not a single token). */
export function localTryKey(env: Record<string, string | undefined> = process.env): string {
  const key = env[LOCALTRY_KEY]?.trim() ?? '';
  return key && !/\s/.test(key) ? key : '';
}

export type JobRequest = { query: string; platform: ResearchPlatform; limit?: number; depth: ResearchDepth };
export type ResearchJob = { id: string; state: string; analysisStatus: string; analysis: Record<string, unknown> | null; analysisError: string };

type ObjectValue = Record<string, unknown>;
const object = (value: unknown): ObjectValue => value && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : {};
const word = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase().slice(0, 60) : '';
/** Text from the service, safe to show: control characters out, bounded, and never the key. */
export function serviceText(value: unknown, key = ''): string {
  const raw = typeof value === 'string' ? value : typeof object(value).message === 'string' ? String(object(value).message) : '';
  let text = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (key) text = text.split(key).join('[key]');
  return text.slice(0, 300);
}

async function bounded(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const next = await reader.read(); if (next.done) break;
      size += next.value.byteLength;
      if (size > MAX_BODY) throw new RuntimeFailure('provider_error', 'The research service returned more than TraceGrid reads in one answer.', 502);
      chunks.push(next.value);
    }
  } finally { await reader.cancel().catch(() => undefined); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
}

/** A job as the service describes it, from the answer itself or its `job` field. Null when it names no usable ID. */
export function jobOf(data: unknown): ResearchJob | null {
  const top = object(data), found = object(top.job).id !== undefined ? object(top.job) : top;
  const id = typeof found.id === 'string' || typeof found.id === 'number' ? String(found.id).trim() : '';
  if (!JOB_ID.test(id)) return null;
  const analysis = found.analysis && typeof found.analysis === 'object' && !Array.isArray(found.analysis) ? found.analysis as Record<string, unknown> : null;
  return { id, state: word(found.state), analysisStatus: word(found.analysisStatus), analysis, analysisError: serviceText(found.analysisError) };
}

/** Where a job stands: its brief is ready, it failed, or it is still collecting or analyzing. */
export function researchStatus(job: ResearchJob): 'succeeded' | 'failed' | 'pending' {
  if (job.analysisStatus === 'succeeded' && job.analysis) return 'succeeded';
  if (job.analysisStatus === 'failed') return 'failed';
  if (['failed', 'cancelled', 'canceled', 'error', 'expired'].includes(job.state) && job.analysisStatus !== 'succeeded') return 'failed';
  return 'pending';
}

/** Retry-After as milliseconds, between 10 seconds and 2 minutes. */
export function retryAfter(headers: Headers, now = Date.now()): number {
  const value = headers.get('retry-after')?.trim() ?? '';
  const ms = /^\d{1,6}$/.test(value) ? Number(value) * 1000 : Number.isFinite(Date.parse(value)) ? Date.parse(value) - now : 15_000;
  return Math.min(120_000, Math.max(10_000, ms));
}

const unanswered = (failure: RuntimeFailure) => { failure.unanswered = true; return failure; };
const UNCONFIRMED = 'The research service did not confirm the request. Wait a few minutes before trying again: if it was accepted, a second run is charged again.';

/**
 * Starts one research job. Sent once: a request the service did not confirm is reported as possibly accepted, never
 * sent again here.
 */
export async function createResearchJob(request: JobRequest, key: string, signal: AbortSignal): Promise<ResearchJob> {
  if (!key) throw new RuntimeFailure('not_configured', `An administrator must add ${LOCALTRY_KEY} before Social Research can run. Nothing was sent.`, 503);
  // Only the documented fields: the service rejects any other.
  const body = JSON.stringify({ query: request.query, platform: request.platform, ...(request.limit ? { limit: request.limit } : {}), depth: request.depth });
  let response: Response;
  try {
    response = await withApiCoordination(LOCALTRY_PROVIDER, 'create-research-job', () => fetch(`${LOCALTRY_ORIGIN}${LOCALTRY_JOBS_PATH}`, {
      method: 'POST', cache: 'no-store', redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(CALL_MS)]),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body,
    }), { signal });
  } catch (error) {
    if (error instanceof RuntimeFailure) throw error;
    throw new RuntimeFailure(signal.aborted ? 'timeout' : 'unavailable', signal.aborted ? 'The research request was stopped before the service confirmed it. If it was accepted, it still runs and is charged.' : UNCONFIRMED, signal.aborted ? 504 : 503);
  }
  const data = await bounded(response).catch(() => null);
  if (response.ok) {
    const job = jobOf(data);
    if (!job) throw new RuntimeFailure('provider_error', 'The research service accepted the request but named no research job TraceGrid can follow. It may still be charged.', 502);
    return job;
  }
  const said = serviceText(object(data).error ?? object(data).message, key);
  if (response.status === 400) throw new RuntimeFailure('invalid_arguments', `The research service refused this request as written${said ? ` (${said})` : ''}. Check the query or address.`, 400);
  if (response.status === 401) throw new RuntimeFailure('not_configured', `The research service rejected TraceGrid's key. An administrator must check or replace ${LOCALTRY_KEY}. Nothing was run.`, 503);
  if (response.status === 403) throw new RuntimeFailure('not_configured', 'The research service account is not active for API research (an inactive subscription, or an edition without it). Nothing was run.', 503);
  if (response.status === 409) throw new RuntimeFailure('not_configured', 'The research service has no primary AI provider and key selected in its workspace settings. Nothing was run.', 503);
  if (response.status === 413) throw new RuntimeFailure('invalid_arguments', 'This research request is too large for the research service.', 413);
  if (response.status === 429) throw new RuntimeFailure('task_busy', `The research service is busy. Try again in ${Math.round(retryAfter(response.headers) / 1000)} seconds.`, 429);
  if (response.status >= 300 && response.status < 400) throw new RuntimeFailure('provider_error', 'The research service answered with a redirect, which TraceGrid does not follow with its key. Nothing was run.', 502);
  throw new RuntimeFailure('unavailable', UNCONFIRMED, 503);
}

/** One read of a job: the job, or how long to wait when the service asks TraceGrid to slow down. */
export async function readResearchJob(id: string, key: string, signal: AbortSignal): Promise<{ job: ResearchJob } | { retryAfterMs: number }> {
  if (!JOB_ID.test(id)) throw new RuntimeFailure('invalid_arguments', 'This research job cannot be read.', 400);
  let response: Response;
  try {
    response = await withApiCoordination(LOCALTRY_PROVIDER, 'read-research-job', () => fetch(`${LOCALTRY_ORIGIN}${LOCALTRY_JOBS_PATH}/${encodeURIComponent(id)}`, {
      method: 'GET', cache: 'no-store', redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(CALL_MS)]),
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
    }), { signal });
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof RuntimeFailure && !error.unanswered && error.code !== 'unavailable') throw error;
    throw unanswered(new RuntimeFailure('unavailable', 'The research service did not answer.', 503));
  }
  if (response.status === 429) { await response.body?.cancel().catch(() => undefined); return { retryAfterMs: retryAfter(response.headers) }; }
  const data = await bounded(response).catch(() => null);
  if (response.ok) {
    const job = jobOf(data);
    if (!job) throw unanswered(new RuntimeFailure('provider_error', 'The research service answered without the research job.', 502));
    return { job };
  }
  if (response.status === 401 || response.status === 403) throw new RuntimeFailure('not_configured', `The research service stopped accepting TraceGrid's key while the research ran. An administrator must check ${LOCALTRY_KEY}.`, 503);
  if (response.status === 404) throw new RuntimeFailure('provider_error', 'The research service no longer has this research for TraceGrid\'s workspace (its key may have changed).', 502);
  throw unanswered(new RuntimeFailure('unavailable', `The research service could not answer now (HTTP ${response.status}).`, 503));
}

const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) return reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
  const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, Math.max(0, ms));
  const stop = () => { clearTimeout(timer); reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError')); };
  signal.addEventListener('abort', stop, { once: true });
});

export type WaitOptions = {
  signal: AbortSignal;
  /** When to stop waiting (epoch ms): the job is then still running and null is returned. */
  until: number;
  pollMs: number;
  /** Ask once straight away, before the first pause (a run picking up a job it started earlier). */
  immediate?: boolean;
  now?: () => number;
  pause?: (ms: number, signal: AbortSignal) => Promise<void>;
  onStatus?: (job: ResearchJob) => void;
};

/**
 * Reads the job until its brief is ready, it fails, or `until` passes (null: still running). Reads are safe to repeat;
 * a read that gets no answer is tried again at the next poll, and the service's Retry-After is honoured.
 */
export async function waitForResearch(id: string, key: string, options: WaitOptions): Promise<ResearchJob | null> {
  const now = options.now ?? Date.now, pause = options.pause ?? sleep;
  let missed = 0, wait = options.immediate ? 0 : options.pollMs;
  for (;;) {
    const left = options.until - now();
    if (left <= 0) return null;
    if (wait > 0) await pause(Math.min(wait, left), options.signal);
    if (options.until - now() <= 0) return null;
    let read: Awaited<ReturnType<typeof readResearchJob>>;
    try { read = await readResearchJob(id, key, options.signal); }
    catch (error) {
      if (options.signal.aborted || !(error instanceof RuntimeFailure) || !error.unanswered) throw error;
      if (++missed >= UNANSWERED_IN_A_ROW) throw new RuntimeFailure('unavailable', 'The research service stopped answering while the research ran. It may still finish and be charged.', 503);
      wait = options.pollMs;
      continue;
    }
    missed = 0;
    if ('retryAfterMs' in read) { wait = read.retryAfterMs; continue; }
    options.onStatus?.(read.job);
    const status = researchStatus(read.job);
    if (status === 'succeeded') return read.job;
    if (status === 'failed') throw new RuntimeFailure('provider_error', `The research service could not finish this research${read.job.analysisError ? `: ${serviceText(read.job.analysisError, key)}` : '.'}`, 502);
    wait = options.pollMs;
  }
}
