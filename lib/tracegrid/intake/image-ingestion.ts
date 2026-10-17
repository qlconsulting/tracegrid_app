import 'server-only';
import { randomUUID } from 'node:crypto';
import { RuntimeFailure } from '../runtime/contracts';
import { sourceSchema } from '../conductor/contracts';
import { prepareSourceContent } from './source-content';
import { imageMimeType } from '../source-retrieval/media-kind';
import { altgenDescription, altgenSourceText } from '../source-retrieval/media-summary-text';

/*
 * The system-embedded reader for image uploads at intake (owner direction, 2026-10-16): an image has no readable text,
 * so the system describes it through AltGen — upload to AltGen's presigned URL, then generate an elaborated description —
 * and the intake carries that description as an AI reading labelled as such. Every other file keeps local document
 * extraction. One key, in the header only: ALTGEN_API_KEY. Nothing is retried on an unknown outcome.
 */
export const ALTGEN_API = 'https://api.altgen.io/v1';
export const IMAGE_LIMIT = 10 * 1024 * 1024;

function key(): string {
  const value = process.env.ALTGEN_API_KEY?.trim();
  if (!value || /[\r\n]/.test(value)) throw new RuntimeFailure('not_configured', 'An administrator must add ALTGEN_API_KEY for image descriptions.', 503);
  return value;
}

export function createAltGenImageReader(fetcher: typeof fetch = fetch) {
  async function json(path: string, body: unknown, signal: AbortSignal): Promise<Record<string, unknown>> {
    const response = await fetcher(`${ALTGEN_API}${path}`, { method: 'POST', headers: { 'x-api-key': key(), Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body), redirect: 'manual', cache: 'no-store', signal });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 429) throw new RuntimeFailure('rate_limited', 'AltGen is at its plan limit. The description was not made.', 429);
      throw new RuntimeFailure('unavailable', `The image description service is unavailable (HTTP ${response.status}).`, 503);
    }
    const text = await response.text();
    if (text.length > 256 * 1024) throw new RuntimeFailure('invalid_arguments', 'The image description exceeds the bounded size.', 413);
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
  }
  return {
    /** Describe one uploaded image. Upload, then generate; the CDN URL AltGen returns is passed back to it, never kept. */
    async describe(file: { name: string; bytes: Uint8Array; mimeType: string }, signal: AbortSignal): Promise<string> {
      const extension = file.name.split('.').at(-1)?.toLowerCase() || 'jpg';
      const upload = await json('/upload/file', { key: `tracegrid/intake/${randomUUID()}.${extension}` }, signal);
      const data = upload.data && typeof upload.data === 'object' ? upload.data as Record<string, unknown> : upload;
      const uploadUrl = typeof data.uploadUrl === 'string' ? data.uploadUrl : '';
      const cdnUrl = typeof data.cdnUrl === 'string' ? data.cdnUrl : typeof data.url === 'string' ? data.url : typeof data.publicUrl === 'string' ? data.publicUrl : '';
      if (!/^https:\/\//.test(uploadUrl)) throw new RuntimeFailure('unavailable', 'The image description service gave no upload address.', 503);
      const put = await fetcher(uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.mimeType }, body: file.bytes, redirect: 'manual', cache: 'no-store', signal });
      await put.body?.cancel().catch(() => undefined);
      if (!put.ok) throw new RuntimeFailure('unavailable', `The image could not be uploaded for description (HTTP ${put.status}).`, 503);
      const imageUrl = cdnUrl || (typeof data.key === 'string' ? `https://cdn.altgen.io/${data.key}` : '');
      if (!/^https:\/\//.test(imageUrl)) throw new RuntimeFailure('unavailable', 'The image description service gave no image address.', 503);
      const generated = await json('/images/generate', { url: imageUrl, style: 'elaborated', preset: 'news_editorial' }, signal);
      const description = altgenDescription(generated);
      if (description.length < 20) throw new RuntimeFailure('invalid_arguments', 'AltGen returned no usable description for this image.', 422);
      return description;
    },
  };
}

/** The intake source for an uploaded image: the system's AI description, labelled as such, never the image. */
export async function extractImageFile(file: { name: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> }, reader = createAltGenImageReader(), signal = AbortSignal.timeout(45_000)) {
  const name = file.name.replace(/^.*[\\/]/, '').slice(0, 300);
  const mimeType = imageMimeType(name);
  if (!mimeType) throw new RuntimeFailure('invalid_arguments', 'Choose a JPG, PNG, WEBP or GIF image.', 400);
  if (file.size <= 0 || file.size > IMAGE_LIMIT) throw new RuntimeFailure('invalid_arguments', 'Upload a nonempty image no larger than 10 MB.', 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const description = await reader.describe({ name, bytes, mimeType }, signal);
  const text = altgenSourceText(description, name);
  return sourceSchema.parse({ name, ...prepareSourceContent(text), kind: 'file', mimeType, retrievedAt: new Date().toISOString(), extractionMethod: 'altgen-description', inputPurpose: 'source-material' });
}
