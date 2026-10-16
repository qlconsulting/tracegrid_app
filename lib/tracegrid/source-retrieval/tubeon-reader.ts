import 'server-only';
import { RuntimeFailure } from '../runtime/contracts';
import { prepareSourceContent } from '../intake/source-content';
import { retrievedSourceSchema } from './contracts';
import { mediaSourceKind, tubeonSummaryType, type MediaSourceKind } from './media-kind';
import { tubeonJobStatus, tubeonSourceText, tubeonSummaryFields } from './media-summary-text';

/*
 * The system-embedded reader for media links at intake (owner direction, 2026-10-16): a video, podcast or direct
 * audio/video link that native scraping cannot read as text is summarized through TubeOnAI's developer API. It has the
 * same shape as the native scraper — a reserved job started once, then polled — so the intake store's rule holds: an
 * interrupted read stays unknown and is never replayed. The result is an AI summary labelled as such; the source review
 * reads it as context, never as retrieved material. One key, in the header only: TUBE_ON_DEVELOPER_API_KEY.
 */
export const TUBEON_API = 'https://app.tubeonai.com/api/developer/v1';
export const TUBEON_JOB_PREFIX = 'tubeon:';
const READ_LIMIT = 512 * 1024;

function key(): string {
  const value = process.env.TUBE_ON_DEVELOPER_API_KEY?.trim();
  if (!value || /[\r\n]/.test(value)) throw new RuntimeFailure('not_configured', 'An administrator must add TUBE_ON_DEVELOPER_API_KEY for media summaries.', 503);
  return value;
}

export function createTubeOnReader(fetcher: typeof fetch = fetch) {
  async function request(path: string, signal: AbortSignal, body?: unknown): Promise<unknown> {
    const response = await fetcher(`${TUBEON_API}${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${key()}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), redirect: 'manual', cache: 'no-store', signal });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 429) throw new RuntimeFailure('rate_limited', 'TubeOnAI is at its request limit. The summary was not started.', 429);
      throw new RuntimeFailure('unavailable', `The media summary service is unavailable (HTTP ${response.status}).`, 503);
    }
    const reader = response.body?.getReader(); if (!reader) throw new RuntimeFailure('unavailable', 'The media summary service returned no response.', 503);
    const chunks: Uint8Array[] = []; let bytes = 0;
    try { for (;;) { const part = await reader.read(); if (part.done) break; bytes += part.value.byteLength; if (bytes > READ_LIMIT) { await reader.cancel(); throw new RuntimeFailure('invalid_arguments', 'The media summary exceeds the bounded size.', 413); } chunks.push(part.value); } }
    finally { reader.releaseLock(); }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  return {
    /** The job marker for a media link, or null for an ordinary page. Mirrors `dataset` on the native scraper. */
    dataset(url: URL): string | null {
      const kind = mediaSourceKind(url);
      return kind ? `${TUBEON_JOB_PREFIX}${kind}` : null;
    },
    /** Start one summary. Saved before it is sent by the caller; a start whose outcome is unknown is not repeated. */
    async start(datasetId: string, url: string, signal: AbortSignal): Promise<string> {
      const kind = datasetId.slice(TUBEON_JOB_PREFIX.length) as MediaSourceKind;
      const created = await request('/summaries', signal, { url, type: tubeonSummaryType(kind), options: { detail_level: 'comprehensive', tone: 'professional' } });
      const outer = created && typeof created === 'object' ? created as Record<string, unknown> : {};
      const data = outer.data && typeof outer.data === 'object' ? outer.data as Record<string, unknown> : outer;
      const id = typeof data.id === 'string' ? data.id : typeof data.summary_id === 'string' ? data.summary_id : '';
      if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new RuntimeFailure('unavailable', 'The media summary service did not return a job id.', 503);
      return id;
    },
    /** Check one summary. Pending while TubeOnAI processes (minutes for video and podcasts). */
    async poll(summaryId: string, signal: AbortSignal): Promise<{ status: 'pending' } | { status: 'ready'; data: unknown } | { status: 'error'; error: string }> {
      if (!/^[A-Za-z0-9_-]{1,200}$/.test(summaryId)) throw new RuntimeFailure('invalid_arguments', 'The saved media summary job is invalid.', 400);
      const payload = await request(`/summaries/${encodeURIComponent(summaryId)}`, signal);
      const status = tubeonJobStatus(payload);
      if (status === 'ready') return { status, data: payload };
      if (status === 'error') return { status, error: 'TubeOnAI could not summarize this media.' };
      return { status: 'pending' };
    },
  };
}

/** The intake source for a completed TubeOnAI summary: labelled as the system's AI reading, never as the source. */
export function tubeonSummarySource(data: unknown, requestedUrl: string, datasetId: string) {
  const fields = tubeonSummaryFields(data);
  if (!fields) throw new RuntimeFailure('invalid_arguments', 'TubeOnAI returned no summary text for this media.', 422);
  const kind = datasetId.startsWith(TUBEON_JOB_PREFIX) ? datasetId.slice(TUBEON_JOB_PREFIX.length) : 'media';
  const text = tubeonSourceText(fields, requestedUrl, kind);
  const name = (fields.title || new URL(requestedUrl).hostname).slice(0, 300);
  return retrievedSourceSchema.parse({ name, ...prepareSourceContent(text), url: requestedUrl, resolvedUrl: requestedUrl, retrievedAt: new Date().toISOString(), mimeType: 'text/plain', pageType: 'document' });
}
