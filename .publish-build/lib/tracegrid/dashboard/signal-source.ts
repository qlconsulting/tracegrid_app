import { dashboardSourceUrl } from './source-category';

/** Published administrative centroids. A point is used only when the source's own text names that place. */
const PLACES: { name: string; lat: number; lng: number }[] = [
  { name: 'United States', lat: 39.83, lng: -98.58 },
  { name: 'United Kingdom', lat: 54.23, lng: -2.53 },
  { name: 'South Korea', lat: 35.91, lng: 127.77 },
  { name: 'North Korea', lat: 40.34, lng: 127.51 },
  { name: 'New Zealand', lat: -41.0, lng: 174.0 },
  { name: 'South Africa', lat: -29.0, lng: 24.0 },
  { name: 'Saudi Arabia', lat: 24.0, lng: 45.0 },
  { name: 'Costa Rica', lat: 10.0, lng: -84.0 },
  { name: 'El Salvador', lat: 13.79, lng: -88.9 },
  { name: 'Puerto Rico', lat: 18.22, lng: -66.59 },
  { name: 'Dominican Republic', lat: 19.0, lng: -70.67 },
  { name: 'Papua New Guinea', lat: -6.0, lng: 147.0 },
  { name: 'Ukraine', lat: 48.38, lng: 31.17 },
  { name: 'Vancouver', lat: 49.28, lng: -123.12 },
  { name: 'Washington', lat: 38.91, lng: -77.04 },
  { name: 'Zaporizhzhia', lat: 47.84, lng: 35.14 },
  { name: 'Sevastopol', lat: 44.62, lng: 33.53 },
  { name: 'Mariupol', lat: 47.1, lng: 37.54 },
  { name: 'Kharkiv', lat: 49.99, lng: 36.23 },
  { name: 'Kherson', lat: 46.64, lng: 32.62 },
  { name: 'Donetsk', lat: 48.0, lng: 37.8 },
  { name: 'Crimea', lat: 45.3, lng: 34.4 },
  { name: 'Dnipro', lat: 48.46, lng: 35.05 },
  { name: 'Odesa', lat: 46.48, lng: 30.73 },
  { name: 'Kyiv', lat: 50.45, lng: 30.52 },
  { name: 'Lviv', lat: 49.84, lng: 24.03 },
  { name: 'Moscow', lat: 55.75, lng: 37.62 },
  { name: 'Russia', lat: 61.52, lng: 105.32 },
  { name: 'Poland', lat: 52.07, lng: 19.48 },
  { name: 'Germany', lat: 51.17, lng: 10.45 },
  { name: 'France', lat: 46.23, lng: 2.21 },
  { name: 'Canada', lat: 56.13, lng: -106.35 },
  { name: 'Mexico', lat: 23.63, lng: -102.55 },
  { name: 'China', lat: 35.86, lng: 104.2 },
  { name: 'Taiwan', lat: 23.7, lng: 120.96 },
  { name: 'Japan', lat: 36.2, lng: 138.25 },
  { name: 'Israel', lat: 31.05, lng: 34.85 },
  { name: 'Syria', lat: 35.0, lng: 38.0 },
  { name: 'Iraq', lat: 33.22, lng: 43.68 },
  { name: 'Yemen', lat: 15.55, lng: 48.52 },
  { name: 'Kenya', lat: 0.02, lng: 37.91 },
  { name: 'Sudan', lat: 12.86, lng: 30.22 },
  { name: 'Libya', lat: 26.34, lng: 17.23 },
  { name: 'Nigeria', lat: 9.08, lng: 8.68 },
  { name: 'Somalia', lat: 5.15, lng: 46.2 },
  { name: 'Bahamas', lat: 25.03, lng: -77.4 },
  { name: 'Greenland', lat: 71.71, lng: -42.6 },
  { name: 'Colombia', lat: 4.57, lng: -74.3 },
  { name: 'Venezuela', lat: 6.42, lng: -66.59 },
  { name: 'Panama', lat: 8.54, lng: -80.78 },
  { name: 'Haiti', lat: 18.97, lng: -72.29 },
  { name: 'Philippines', lat: 12.88, lng: 121.77 },
].sort((a, b) => b.name.length - a.name.length);

const SKIP = new Set(['query', 'search_operators', 'mixed', 'thumbnail', 'favicon', 'meta_url', 'profile']);
const CDN = /(^|\.)imgs\.search\.brave\.com$|(^|\.)gstatic\.com$|(^|\.)googleusercontent\.com$/i;
/** Fields whose text can name a place. An outlet or publisher name is not a place the source reports, so it is not read here. */
const PLACE_KEYS = ['title', 'name', 'snippet', 'description', 'region', 'city', 'country', 'place'];

export type SourceCatalog = { domain: string; outlet: string; country: string };
export type EvidenceSource = {
  label: string;
  url: string | null;
  host: string | null;
  place: string | null;
  lat: number | null;
  lng: number | null;
};

const object = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

function finite(value: unknown, limit: number) {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

function coordinates(record: Record<string, unknown>) {
  const location = object(record.location) ?? object(record.geo) ?? object(record.coordinates) ?? (record.lat !== undefined || record.latitude !== undefined ? record : null);
  if (!location) return null;
  const lat = finite(location.lat ?? location.latitude, 90);
  const lng = finite(location.lng ?? location.lon ?? location.longitude, 180);
  if (lat === null || lng === null) return null;
  if (!('lat' in location || 'latitude' in location) || !('lng' in location || 'lon' in location || 'longitude' in location)) return null;
  return { lat, lng };
}

function pageUrl(record: Record<string, unknown>) {
  for (const key of ['url', 'sourceUrl', 'link', 'permalink']) {
    const value = dashboardSourceUrl(record[key]);
    if (!value) continue;
    const url = new URL(value);
    if (!CDN.test(url.hostname)) return url;
  }
  return null;
}

function namedPlace(text: string) {
  const sample = text.slice(0, 800);
  for (const place of PLACES) {
    const escaped = place.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(sample)) return place;
  }
  return null;
}

function placeText(record: Record<string, unknown>) {
  const parts: string[] = [];
  for (const key of PLACE_KEYS) {
    const value = record[key];
    if (typeof value === 'string') parts.push(value.slice(0, 400));
  }
  return parts.join('\n');
}

function catalogFor(host: string | null, catalog: readonly SourceCatalog[]) {
  if (!host) return null;
  return catalog.find(item => host === item.domain || host.endsWith(`.${item.domain}`)) ?? null;
}

/** Outlet, page, or catalog route on one collected record. Search-engine locale fields are ignored. */
export function evidenceSources(data: unknown, catalog: readonly SourceCatalog[] = []): EvidenceSource[] {
  const found: Record<string, unknown>[] = [];
  const notes: string[] = [];
  const visit = (value: unknown, key: string, depth: number) => {
    if (depth > 6 || value == null || SKIP.has(key)) return;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if ((trimmed.startsWith('{') || trimmed.startsWith('[')) && trimmed.length < 200_000) {
        try { visit(JSON.parse(trimmed), key, depth + 1); return; } catch { /* Plain text continues. */ }
      }
      if ((PLACE_KEYS.includes(key) || ['text', 'caption', 'summary', 'content'].includes(key)) && trimmed.length <= 800) notes.push(trimmed);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 30)) visit(item, key, depth + 1);
      return;
    }
    const record = object(value);
    if (!record) return;
    if (pageUrl(record) || coordinates(record) && placeText(record)) found.push(record);
    for (const [child, item] of Object.entries(record)) visit(item, child, depth + 1);
  };
  visit(data, '', 0);
  const sources: EvidenceSource[] = [];
  const seen = new Set<string>();
  const add = (record: Record<string, unknown> | null, note = '') => {
    const url = record ? pageUrl(record) : null;
    const host = url?.hostname.replace(/^www\./, '') ?? null;
    const listed = catalogFor(host, catalog);
    const profile = record ? object(record.profile) : null;
    const outlet = listed?.outlet || (typeof profile?.name === 'string' ? profile.name.trim().slice(0, 120) : '') || (typeof record?.publisher === 'string' ? record.publisher.trim().slice(0, 120) : '');
    const explicit = record ? coordinates(record) : null;
    // Only the source's own text or coordinates place it. The outlet's name and its catalog country say where the outlet is,
    // not what it reported, so outlet names are removed from the text first ("… — The Washington Post" names no place).
    const outlets = [listed?.outlet, typeof profile?.name === 'string' ? profile.name : '', typeof record?.publisher === 'string' ? record.publisher : '', typeof record?.outlet === 'string' ? record.outlet : ''].map(name => name?.trim() ?? '').filter(name => name.length >= 3);
    const withoutOutlets = (value: string) => outlets.reduce((text, name) => text.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'), ' '), value);
    const named = namedPlace(withoutOutlets(record ? placeText(record) : '')) ?? namedPlace(withoutOutlets(note));
    const place = explicit ? 'source-reported coordinates' : named?.name ?? null;
    const lat = explicit?.lat ?? named?.lat ?? null;
    const lng = explicit?.lng ?? named?.lng ?? null;
    const label = outlet || host || '';
    if (!label && !place) return;
    // Keep distinct articles/posts at the same place, so every retained source has its own review link.
    const key = `${url?.href ?? host ?? ''}|${label.toLowerCase()}|${place ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    sources.push({ label: label || place || 'source', url: url?.href ?? null, host, place, lat, lng });
  };
  if (found.length) for (const record of found) add(record);
  else if (notes.length) add(null, notes.slice(0, 4).join('\n'));
  return sources.slice(0, 12);
}

export function commanderSynopsis(value: string) {
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length <= 220) return text;
  const sentence = text.split(/(?<=[.!?])\s+/)[0] ?? text;
  const brief = sentence.length <= 220 ? sentence : text.slice(0, 217).trimEnd();
  return brief.endsWith('.') || brief.endsWith('…') ? brief : `${brief}…`;
}
