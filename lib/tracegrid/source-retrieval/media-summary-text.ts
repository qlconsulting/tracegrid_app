/**
 * Shapes a TubeOnAI summary or an AltGen description into the text an intake source carries. Both are AI-derived
 * readings the system made (owner direction, 2026-10-16), so the text says what it is, by whom, and that it is not the
 * source itself: context the review reads, never retrieved material. PURE and import-free.
 */
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(item => (typeof item === 'string' ? item.trim() : str(obj(item).text) || str(obj(item).point))).filter(Boolean) : []);

export type TubeOnSummaryFields = { title: string; summary: string; keyPoints: string[]; duration?: string };

/** Read the fields a completed TubeOnAI summary carries, tolerant of the envelope and the documented alternates. */
export function tubeonSummaryFields(payload: unknown): TubeOnSummaryFields | null {
  const outer = obj(payload);
  const data = Object.keys(obj(outer.data)).length ? obj(outer.data) : outer;
  const summary = str(data.summary) || str(obj(data.result).summary) || str(data.content);
  if (!summary) return null;
  const title = str(data.title) || str(obj(data.metadata).title);
  const keyPoints = list(data.key_points).length ? list(data.key_points) : list(data.keyPoints).length ? list(data.keyPoints) : list(data.highlights);
  const duration = str(data.duration) || (typeof data.duration === 'number' ? `${data.duration}s` : '');
  return { title, summary, keyPoints, ...(duration ? { duration } : {}) };
}

/** Whether a TubeOnAI job payload is finished, still running, or failed. */
export function tubeonJobStatus(payload: unknown): 'ready' | 'pending' | 'error' {
  const outer = obj(payload);
  const data = Object.keys(obj(outer.data)).length ? obj(outer.data) : outer;
  const status = str(data.status).toLowerCase();
  if (['completed', 'complete', 'done', 'ready', 'succeeded', 'success'].includes(status)) return 'ready';
  if (['failed', 'error', 'errored', 'cancelled', 'canceled'].includes(status)) return 'error';
  if (!status && tubeonSummaryFields(payload)) return 'ready';
  return 'pending';
}

/** The intake source text for a media link the system summarized through TubeOnAI. */
export function tubeonSourceText(fields: TubeOnSummaryFields, url: string, kind: string): string {
  return [
    `SYSTEM-EMBEDDED READING — AI summary by TubeOnAI of the ${kind} at ${url}. This is a summary the system produced, not the source itself: treat it as context to verify against the original, never as retrieved material.`,
    fields.title ? `Title: ${fields.title}` : '',
    fields.duration ? `Duration: ${fields.duration}` : '',
    '',
    fields.summary,
    fields.keyPoints.length ? `\nKey points:\n${fields.keyPoints.map(point => `- ${point}`).join('\n')}` : '',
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
