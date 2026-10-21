import 'server-only';
import { z } from 'zod';
import { getConfig } from '@/lib/request';
import { RuntimeFailure } from '../runtime/contracts';
import { publicSourceUrl } from './url';
import { readablePageText } from './readers';
import { prepareSourceContent } from '../intake/source-content';
import { retrievedSourceSchema } from './contracts';

const snapshots = z.object({ status: z.enum(['pending', 'ready', 'error']), data: z.unknown().optional(), error: z.string().optional() });
const datasets = z.object({ datasets: z.array(z.object({ id: z.string().regex(/^gd_[a-z0-9]+$/i), name: z.string(), inputs: z.array(z.object({ name: z.string() })).optional() })) });
const catalogCache = new Map<string, { until: number; value: string | null }>();
export class NativeScrapeRejected extends RuntimeFailure {}
export class NativePageFailure extends RuntimeFailure {}
/** Persist only allowlisted failure categories, never provider bodies or credentials. */
export function nativePageFailure(detail:unknown){
 const text=typeof detail==='string'?detail:JSON.stringify(detail??'');
 return new NativePageFailure('invalid_arguments',/blocked by|target.*blocked|proxy|access denied|forbidden|captcha|403/i.test(text)?'The source extraction service restricted access to this website.':/404|not found|does not exist/i.test(text)?'The requested source page was not found.':'The source extraction service could not read this page.',422);
}
export function curatedIntakeDataset(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, ''), path = url.pathname;
  if (host === 'reuters.com' && path.split('/').filter(Boolean).length >= 2 && /\d{4}-\d{2}-\d{2}/.test(path)) return 'reuter_news';
  if (host === 'github.com' && /^\/[^/]+\/[^/]+\/blob\/.+/.test(path)) return 'github_repository_file';
  if (['x.com', 'twitter.com'].includes(host) && /^\/[^/]+\/status\/\d+/.test(path)) return 'x_posts';
  if (host === 'reddit.com' && /^\/r\/[^/]+\/comments\//.test(path)) return 'reddit_posts';
  if (host === 'youtube.com' && path === '/watch' && url.searchParams.get('v')) return 'youtube_videos';
  if (host === 'linkedin.com') {
    if (/^\/in\/[^/]+\/?$/.test(path)) return 'linkedin_person_profile';
    if (/^\/company\/[^/]+\/?$/.test(path)) return 'linkedin_company_profile';
    if (/^\/(posts|pulse)\/.+/.test(path)) return 'linkedin_posts';
    if (/^\/jobs\/view\//.test(path)) return 'linkedin_job_listings';
  }
  if (host === 'instagram.com' && /^\/(p|reel)\/.+/.test(path)) return path.startsWith('/reel/') ? 'instagram_reels' : 'instagram_posts';
  if (host === 'tiktok.com' && /^\/@[^/]+\/video\/\d+/.test(path)) return 'tiktok_posts';
  if (host === 'crunchbase.com' && /^\/organization\/[^/]+\/?$/.test(path)) return 'crunchbase_company';
  if (/^amazon\.(com|co\.uk|ca|de|fr|co\.jp|com\.au)$/.test(host) && /\/dp\/[A-Z0-9]+/i.test(path)) return 'amazon_product';
  return null;
}
export function createNativeScraper(fetcher: typeof fetch = fetch) {
  async function request(path: string, signal: AbortSignal, body?: unknown): Promise<unknown> {
    const { baseUrl, token, baseId } = getConfig();
    const response = await fetcher(`${baseUrl}/api/base/${baseId}/scrape/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store', redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) });
    if (!response.ok) {
      const message = `Native source extraction is unavailable (HTTP ${response.status}).`;
      if (body && response.status >= 400 && response.status < 500) throw new NativeScrapeRejected('unavailable', message, 503);
      throw new RuntimeFailure('unavailable', message, 503);
    }
    const reader = response.body?.getReader(); if (!reader) throw new RuntimeFailure('unavailable', 'Native extraction returned no response.', 503);
    const chunks: Uint8Array[] = []; let bytes = 0;
    try { for (;;) { const part = await reader.read(); if (part.done) break; bytes += part.value.byteLength; if (bytes > 2 * 1024 * 1024) { await reader.cancel(); throw new RuntimeFailure('invalid_arguments', 'Native extraction exceeds the bounded extraction budget.', 413); } chunks.push(part.value); } }
    finally { reader.releaseLock(); }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  return {
    async dataset(url: URL, signal: AbortSignal): Promise<string | null> {
      const curated = curatedIntakeDataset(url); if (curated) return curated;
      const key = `${getConfig().baseId}:${url.hostname}`; const cached = catalogCache.get(key); if (cached && cached.until > Date.now()) return cached.value;
      const result = datasets.parse(await request(`datasets?q=${encodeURIComponent(url.hostname.replace(/^www\./, ''))}&limit=5`, signal));
      // Only exact-page collectors with the single known URL input are eligible.
      // Feed, search, comments and discovery modes never become intake authority.
      const matching = result.datasets.filter(item => item.inputs?.length === 1 && item.inputs[0].name === 'url' && /\b(news|article|post|profile|product|file|company|video)\b/i.test(item.name) && !/\b(comments?|reviews?|search|feed|category|discovery)\b/i.test(item.name));
      const value = matching.length === 1 ? matching[0].id : null;
      if (catalogCache.size >= 256) catalogCache.delete(catalogCache.keys().next().value!);
      catalogCache.set(key, { value, until: Date.now() + 900000 }); return value;
    },
    async start(datasetId: string, url: string, signal: AbortSignal) {
      return z.object({ snapshotId: z.string().regex(/^[A-Za-z0-9_-]+$/).max(200) }).parse(await request('trigger', signal, { datasetId, inputs: [{ url }], limitPerInput: 1 })).snapshotId;
    },
    async poll(snapshotId: string, signal: AbortSignal) {
      if (!/^[A-Za-z0-9_-]{1,200}$/.test(snapshotId)) throw new RuntimeFailure('invalid_arguments', 'The saved native snapshot is invalid.', 400);
      return snapshots.parse(await request(`snapshot/${encodeURIComponent(snapshotId)}`, signal));
    },
  };
}
export function nativeScrapeSource(data: unknown, requestedUrl: string) {
  const rows = Array.isArray(data) ? data : [data];
  if (rows.length !== 1 || !rows[0] || typeof rows[0] !== 'object') throw new RuntimeFailure('invalid_arguments', 'Native extraction did not return exactly the requested source.', 422);
  const row = rows[0] as Record<string, unknown>;
  if (row.error || row.error_code || row.errors && (typeof row.errors!=='object'||Object.keys(row.errors as object).length)) throw nativePageFailure(row.error??row.errors??row.error_code);
  const returnedUrl = typeof row.url === 'string' ? row.url : typeof row.input === 'object' && row.input ? (row.input as Record<string, unknown>).url : undefined;
  if (typeof returnedUrl !== 'string') throw new RuntimeFailure('invalid_arguments', 'Native extraction did not confirm the requested URL.', 422);
  const requested = publicSourceUrl(requestedUrl), returned = publicSourceUrl(returnedUrl), comparable = new URL(returned.href);
  // GitHub's collector returns the same file's raw representation. This is a
  // fixed representation parameter, not permission to accept another page.
  if (requested.hostname === 'github.com' && /\/blob\//.test(requested.pathname) && !requested.searchParams.has('raw') && comparable.searchParams.get('raw') === 'true') comparable.searchParams.delete('raw');
  if (comparable.href !== requested.href) throw new RuntimeFailure('invalid_arguments', 'Native extraction did not confirm the requested URL.', 422);
  if (row.input && typeof row.input === 'object' && typeof (row.input as Record<string, unknown>).url === 'string' && publicSourceUrl((row.input as { url: string }).url).href !== requested.href) throw new RuntimeFailure('invalid_arguments', 'Native extraction returned a different input receipt.', 422);
  const meaningful = Object.entries(row).some(([key, value]) => {
    if (/^(?:url|id|.*_url|.*_id|timestamp|date|.*_date|images?|.*_image)$/i.test(key)) return false;
    const text = typeof value === 'string' ? value : Array.isArray(value) && value.every(line => typeof line === 'string') ? value.join('\n') : '';
    return text.trim().length >= 100;
  });
  if (!meaningful) throw new RuntimeFailure('invalid_arguments', 'Native extraction returned metadata without enough readable source text.', 422);
  const name = String(row.title ?? row.headline ?? row.name ?? new URL(requestedUrl).hostname).slice(0, 300);
  const text = JSON.stringify(row, null, 2);
  try { readablePageText(text, name); } catch { throw new RuntimeFailure('invalid_arguments', 'Native extraction returned insufficient text or an access-check page.', 422); }
  return retrievedSourceSchema.parse({ name, ...prepareSourceContent(text), url: requestedUrl, resolvedUrl: returned.href, retrievedAt: new Date().toISOString(), mimeType: 'application/json', pageType: 'page' });
}
