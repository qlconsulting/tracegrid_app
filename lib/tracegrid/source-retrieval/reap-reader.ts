import 'server-only';
import { RuntimeFailure } from '../runtime/contracts';
import { prepareSourceContent } from '../intake/source-content';
import { retrievedSourceSchema } from './contracts';
import { mediaSourceKind, type MediaSourceKind } from './media-kind';
import { reapJobStatus, reapSourceText, reapTranscriptUrls, type ReapReading } from './media-summary-text';

/*
 * The system-embedded reader for media links at intake (owner direction, 2026-10-17): a video,
 * podcast or direct audio/video link that native scraping cannot read as text is transcribed through Reap's automation
 * API. It has the same shape as the native scraper — a reserved job started once, then polled — so the intake store's
 * rule holds: an interrupted read stays unknown and is never replayed. A completed project exposes a presigned plain-text
 * transcript, which is condensed and labelled as the system's AI reading; the source review reads it as context, never as
 * retrieved material. One key, in the header only: REAP_AI_API_KEY.
 */
/** Reap serves its reads and the reserved transcription job under its own automation route; these are Reap calls, never Teable automations. */
const REAP_API_BASE = 'https://public.reap.video/api/v1';
export const REAP_JOB_PREFIX = 'reap:';
const READ_LIMIT = 512 * 1024;

function key(): string {
  const value = process.env.REAP_AI_API_KEY?.trim();
  if (!value || /[\r\n]/.test(value)) throw new RuntimeFailure('not_configured', 'An administrator must add REAP_AI_API_KEY for media transcription.', 503);
  return value;
}

async function readBounded(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new RuntimeFailure('unavailable', 'The media transcription service returned no response.', 503);
  const chunks: Uint8Array[] = []; let bytes = 0;
  try { for (;;) { const part = await reader.read(); if (part.done) break; bytes += part.value.byteLength; if (bytes > READ_LIMIT) { await reader.cancel(); throw new RuntimeFailure('invalid_arguments', 'The media transcript exceeds the bounded size.', 413); } chunks.push(part.value); } }
  finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString('utf8');
}

export function createReapReader(fetcher: typeof fetch = fetch) {
  async function api(path: string, signal: AbortSignal, body?: unknown): Promise<unknown> {
    const response = await fetcher(`${REAP_API_BASE}/automation${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${key()}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), redirect: 'manual', cache: 'no-store', signal });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 429) throw new RuntimeFailure('rate_limited', 'Reap is at its request limit. The transcription was not started.', 429);
      throw new RuntimeFailure('unavailable', `The media transcription service is unavailable (HTTP ${response.status}).`, 503);
    }
    return JSON.parse(await readBounded(response));
  }
  /** Fetch a provider-issued presigned transcript URL. Bounded and HTTPS-only; no credential is attached. */
  async function fetchTranscript(url: string, signal: AbortSignal): Promise<string> {
    if (!/^https:\/\//i.test(url)) throw new RuntimeFailure('unavailable', 'Reap returned an invalid transcript location.', 503);
    const response = await fetcher(url, { redirect: 'manual', cache: 'no-store', signal });
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); throw new RuntimeFailure('unavailable', `The media transcript is unavailable (HTTP ${response.status}).`, 503); }
    return readBounded(response);
  }
  return {
    /** The job marker for a media link, or null for an ordinary page. Mirrors `dataset` on the native scraper. */
    dataset(url: URL): string | null {
      const kind = mediaSourceKind(url);
      return kind ? `${REAP_JOB_PREFIX}${kind}` : null;
    },
    /** Start one transcription. Saved before it is sent by the caller; a start whose outcome is unknown is not repeated. */
    async start(_datasetId: string, url: string, signal: AbortSignal): Promise<string> {
      const created = await api('/create-transcription', signal, { sourceUrl: url });
      const outer = created && typeof created === 'object' ? created as Record<string, unknown> : {};
      const data = outer.data && typeof outer.data === 'object' ? outer.data as Record<string, unknown> : outer;
      const id = typeof data.id === 'string' ? data.id : typeof data.projectId === 'string' ? data.projectId : '';
      if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new RuntimeFailure('unavailable', 'The media transcription service did not return a project id.', 503);
      return id;
    },
    /** Check one transcription. Pending while Reap processes (minutes for video and podcasts). */
    async poll(projectId: string, signal: AbortSignal): Promise<{ status: 'pending' } | { status: 'ready'; data: unknown } | { status: 'error'; error: string }> {
      if (!/^[A-Za-z0-9_-]{1,200}$/.test(projectId)) throw new RuntimeFailure('invalid_arguments', 'The saved media transcription job is invalid.', 400);
      const statusPayload = await api(`/get-project-status?projectId=${encodeURIComponent(projectId)}`, signal);
      const status = reapJobStatus(statusPayload);
      if (status === 'error') return { status, error: 'Reap could not transcribe this media.' };
      if (status === 'pending') return { status: 'pending' };
      const details = await api(`/get-project-details?projectId=${encodeURIComponent(projectId)}`, signal);
      const urls = reapTranscriptUrls(details);
      if (!urls) return { status: 'pending' };
      const transcript = await fetchTranscript(urls.txtUrl, signal);
      const reading: ReapReading = { title: urls.title, transcript };
      return { status: 'ready', data: reading };
    },
  };
}

/** The intake source for a completed Reap transcription: labelled as the system's AI reading, never as the source. */
export function reapSummarySource(data: unknown, requestedUrl: string, datasetId: string) {
  const reading = data && typeof data === 'object' ? data as Partial<ReapReading> : {};
  const transcript = typeof reading.transcript === 'string' ? reading.transcript.trim() : '';
  if (!transcript) throw new RuntimeFailure('invalid_arguments', 'Reap returned no transcript text for this media.', 422);
  const kind = datasetId.startsWith(REAP_JOB_PREFIX) ? datasetId.slice(REAP_JOB_PREFIX.length) : 'media';
  const title = typeof reading.title === 'string' ? reading.title : '';
  const text = reapSourceText({ title, transcript }, requestedUrl, kind);
  const name = (title || new URL(requestedUrl).hostname).slice(0, 300);
  return retrievedSourceSchema.parse({ name, ...prepareSourceContent(text), url: requestedUrl, resolvedUrl: requestedUrl, retrievedAt: new Date().toISOString(), mimeType: 'text/plain', pageType: 'document' });
}
