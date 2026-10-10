import 'server-only';
import { gridUrl } from './grid/contracts';

const SCAN_URL = 'https://api.altgen.io/v1/scraper/scan';
const CACHE_MS = 15 * 60_000;
const cache = new Map<string, { expires: number; image: string | null }>();
const pending = new Map<string, Promise<string | null>>();

type ScannedImage = { src?: unknown; quality?: unknown; width?: unknown; height?: unknown };

/** Prefer a usable page image from an AltGen scan. Public https URLs only. */
export function altgenPreviewFromScan(images: ScannedImage[]): string | null {
  const ranked = images.flatMap(item => {
    const src = gridUrl(item.src);
    if (!src) return [];
    const width = typeof item.width === 'number' ? item.width : 0;
    const height = typeof item.height === 'number' ? item.height : 0;
    return [{ src, good: item.quality === 'good' ? 1 : 0, area: Math.max(0, width) * Math.max(0, height) }];
  }).sort((a, b) => b.good - a.good || b.area - a.area);
  return ranked[0]?.src ?? null;
}

async function scanPage(url: string, key: string): Promise<string | null> {
  const response = await fetch(SCAN_URL, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json', 'x-api-key': key },
    body: JSON.stringify({ url }),
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) { await response.body?.cancel().catch(() => undefined); return null; }
  const body = await response.json() as { images?: ScannedImage[] };
  return altgenPreviewFromScan(Array.isArray(body.images) ? body.images : []);
}

/**
 * Image URL for a page. A known image is returned as-is.
 * AltGen POST /scraper/scan runs only on a cache miss, and empty scans are cached.
 */
export async function altgenScanPreview(pageUrl: string, knownImage?: string | null): Promise<string | null> {
  const known = knownImage ? gridUrl(knownImage) : null;
  if (known) return known;
  const url = gridUrl(pageUrl);
  if (!url) return null;
  const saved = cache.get(url);
  if (saved && saved.expires > Date.now()) return saved.image;
  const inflight = pending.get(url);
  if (inflight) return inflight;
  const request = (async () => {
    const key = process.env.ALTGEN_API_KEY?.trim();
    if (!key) return null;
    const image = await scanPage(url, key).catch(() => null);
    cache.set(url, { expires: Date.now() + CACHE_MS, image });
    return image;
  })().finally(() => pending.delete(url));
  pending.set(url, request);
  return request;
}

/** Resolve preview images for a small batch. Callers that already have an image should pass it so AltGen is skipped. */
export async function altgenPreviewImages(items: { url: string; image?: string | null }[]): Promise<Record<string, string | null>> {
  const queue = items.filter(item => typeof item.url === 'string').slice(0, 12);
  const images: Record<string, string | null> = {};
  async function worker() {
    while (queue.length) {
      const item = queue.shift();
      if (!item) return;
      images[item.url] = await altgenScanPreview(item.url, item.image);
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, () => worker()));
  return images;
}
