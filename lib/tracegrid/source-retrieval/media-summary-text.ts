/**
 * Shapes a Reap transcription or an AltGen description into the text an intake source carries. Both are AI-derived
 * readings the system made (owner direction, 2026-10-17: Reap is the media reader), so the text says
 * what it is, by whom, and that it is not the source itself: context the review reads, never retrieved material.
 * PURE and import-free.
 */
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export type ReapTranscriptUrls = { title: string; txtUrl: string };
export type ReapReading = { title: string; transcript: string };

/** Read the title and the plain-text transcript URL a completed Reap project carries, tolerant of the envelope. */
export function reapTranscriptUrls(payload: unknown): ReapTranscriptUrls | null {
  const outer = obj(payload);
  const data = Object.keys(obj(outer.data)).length ? obj(outer.data) : outer;
  const urls = obj(data.urls);
  const txtUrl = str(urls.transcription_txt) || str(urls.transcriptionTxt);
  if (!txtUrl) return null;
  const title = str(data.title) || str(obj(data.metadata).title);
  return { title, txtUrl };
}

/** Whether a Reap project status payload is finished, still running, or failed. */
export function reapJobStatus(payload: unknown): 'ready' | 'pending' | 'error' {
  const outer = obj(payload);
  const data = Object.keys(obj(outer.data)).length ? obj(outer.data) : outer;
  const status = str(data.status).toLowerCase();
  if (['completed', 'complete', 'done', 'ready', 'succeeded', 'success'].includes(status)) return 'ready';
  if (['failed', 'error', 'errored', 'cancelled', 'canceled', 'invalid', 'expired'].includes(status)) return 'error';
  return 'pending';
}

/**
 * Condense a transcript to a bounded, sentence-trimmed reading. No model call: a faithful leading excerpt that mirrors
 * the short-summary shape the media reader used to return, rather than a full transcript dump.
 */
export function condenseTranscript(text: string, maxChars = 1800): string {
  const clean = str(text).replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  const window = clean.slice(0, maxChars);
  const stop = Math.max(window.lastIndexOf('. '), window.lastIndexOf('! '), window.lastIndexOf('? '));
  if (stop >= 200) return window.slice(0, stop + 1).trim();
  const space = window.lastIndexOf(' ');
  return (space > 0 ? window.slice(0, space) : window).trim();
}

/** The intake source text for a media link the system transcribed through Reap. */
export function reapSourceText(fields: ReapReading, url: string, kind: string): string {
  return [
    `SYSTEM-EMBEDDED READING — AI transcription by Reap of the ${kind} at ${url}. This is a condensed transcript the system produced, not the source itself: treat it as context to verify against the original, never as retrieved material.`,
    fields.title ? `Title: ${fields.title}` : '',
    '',
    condenseTranscript(fields.transcript),
  ].filter((line, index, all) => line !== '' || (index > 0 && all[index - 1] !== '')).join('\n').trim();
}

/** The intake source text for an uploaded image the system described through AltGen. */
export function altgenSourceText(description: string, fileName: string): string {
  return `SYSTEM-EMBEDDED READING — AI description by AltGen of the uploaded image "${fileName}". This is a description the system produced, not the image itself: treat it as context to verify against the original, never as retrieved material.\n\n${description.trim()}`;
}

/** The alt text an AltGen generate response carries, tolerant of the envelope. */
export function altgenDescription(payload: unknown): string {
  const outer = obj(payload);
  const data = Object.keys(obj(outer.data)).length ? obj(outer.data) : outer;
  return str(data.alt_text) || str(data.altText) || str(data.alt) || str(data.description) || str(obj(data.image).alt_text) || str(obj(data.result).alt_text);
}
