import 'server-only';
import { coordinatedFetch } from '@/lib/tracegrid/runtime/api-call';
import { XMLParser } from 'fast-xml-parser';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { expertScope, publicHttps, type InformationDomainRequest, type InformationSource, type SourceCoverage } from './contract';

type Edition = { hl: string; gl: string; ceid: string; label: string };
const ENGLISH: Edition = { hl: 'en-US', gl: 'US', ceid: 'US:en', label: 'English' };
/** Public news index editions by language. A language without an edition is reported as not searched. */
const EDITIONS: Record<string, Edition> = {
  arabic: { hl: 'ar', gl: 'EG', ceid: 'EG:ar', label: 'Arabic' },
  chinese: { hl: 'zh-CN', gl: 'CN', ceid: 'CN:zh-Hans', label: 'Chinese' },
  french: { hl: 'fr', gl: 'FR', ceid: 'FR:fr', label: 'French' },
  german: { hl: 'de', gl: 'DE', ceid: 'DE:de', label: 'German' },
  hebrew: { hl: 'he', gl: 'IL', ceid: 'IL:he', label: 'Hebrew' },
  hindi: { hl: 'hi', gl: 'IN', ceid: 'IN:hi', label: 'Hindi' },
  indonesian: { hl: 'id', gl: 'ID', ceid: 'ID:id', label: 'Indonesian' },
  italian: { hl: 'it', gl: 'IT', ceid: 'IT:it', label: 'Italian' },
  japanese: { hl: 'ja', gl: 'JP', ceid: 'JP:ja', label: 'Japanese' },
  korean: { hl: 'ko', gl: 'KR', ceid: 'KR:ko', label: 'Korean' },
  polish: { hl: 'pl', gl: 'PL', ceid: 'PL:pl', label: 'Polish' },
  portuguese: { hl: 'pt-BR', gl: 'BR', ceid: 'BR:pt-419', label: 'Portuguese' },
  russian: { hl: 'ru', gl: 'RU', ceid: 'RU:ru', label: 'Russian' },
  spanish: { hl: 'es-419', gl: 'MX', ceid: 'MX:es-419', label: 'Spanish' },
  thai: { hl: 'th', gl: 'TH', ceid: 'TH:th', label: 'Thai' },
  turkish: { hl: 'tr', gl: 'TR', ceid: 'TR:tr', label: 'Turkish' },
  ukrainian: { hl: 'uk', gl: 'UA', ceid: 'UA:uk', label: 'Ukrainian' },
  vietnamese: { hl: 'vi', gl: 'VN', ceid: 'VN:vi', label: 'Vietnamese' },
};
const CODES: Record<string, string> = { ar: 'arabic', zh: 'chinese', fr: 'french', de: 'german', he: 'hebrew', hi: 'hindi', id: 'indonesian', it: 'italian', ja: 'japanese', ko: 'korean', pl: 'polish', pt: 'portuguese', ru: 'russian', es: 'spanish', th: 'thai', tr: 'turkish', uk: 'ukrainian', vi: 'vietnamese' };
const ALIASES: Record<string, string> = { mandarin: 'chinese', indonesia: 'indonesian' };
const PER_EDITION = 10, MAX_SOURCES = 20, EXTRA_EDITIONS = 2;

/** A language name anywhere in the entry ("Simplified Chinese"), or an entry that is only a language code ("zh-CN"). */
function languageOf(raw: string) {
  const key = raw.normalize('NFKC').toLowerCase().replace(/\(.*?\)/g, ' ').trim();
  const words = key.split(/[^\p{L}]+/u).filter(Boolean);
  if (words.includes('english') || /^en([-_][a-z]{2,4})?$/.test(key)) return 'english';
  const named = words.map(word => ALIASES[word] ?? word).find(word => EDITIONS[word]);
  if (named) return named;
  return /^[a-z]{2}([-_][a-z0-9]{2,4})?$/.test(key) ? CODES[key.slice(0, 2)] : undefined;
}

/** English plus up to two editions for the requested languages; languages without an edition are listed as not searched. */
export function editionsFor(languages: string[]) {
  const editions: Edition[] = [ENGLISH], unsupported: string[] = [];
  for (const raw of languages) {
    const language = languageOf(raw);
    if (language === 'english') continue;
    const edition = language ? EDITIONS[language] : undefined;
    if (edition && editions.includes(edition)) continue;
    if (edition && editions.length <= EXTRA_EDITIONS) editions.push(edition);
    else unsupported.push(raw.trim());
  }
  return { editions, unsupported };
}

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().trim();
const asDomain = (entry: string) => {
  const value = normalize(entry).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(value) ? value : null;
};
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A named source matches the publisher's domain (entries like "bbc.co.uk") or its name as whole words ("AP" does not match "Japan Times"). */
export function matchesSource(entry: string, publisher: string, publisherUrl: string) {
  const domain = asDomain(entry);
  if (domain) {
    let host = '';
    try { host = new URL(publisherUrl).hostname.toLowerCase().replace(/^www\./, ''); } catch { /* no publisher address */ }
    return !!host && (host === domain || host.endsWith(`.${domain}`));
  }
  const name = normalize(entry);
  return !!name && new RegExp(`(^|[^\\p{L}\\p{N}])${escape(name)}($|[^\\p{L}\\p{N}])`, 'u').test(normalize(publisher));
}

export function searchQuery(input: InformationDomainRequest) {
  const scope = expertScope(input), subject = input.subject.trim();
  const place = scope && !normalize(subject).includes(normalize(scope.focus)) ? ` ${scope.focus}` : '';
  // When every named source is a domain, the search itself is narrowed to them; outlet names are matched on the results.
  const named = input.sources.mode === 'restricted' ? input.sources.include.map(asDomain) : [];
  const domains = named.length && named.length <= 8 && named.every(Boolean) ? named : [];
  const sites = domains.length ? ` (${domains.map(domain => `site:${domain}`).join(' OR ')})` : '';
  return `${subject}${place}${sites} when:${input.timeframeDays}d`;
}

async function readEdition(input: InformationDomainRequest, edition: Edition, signal: AbortSignal): Promise<InformationSource[]> {
  const url = new URL('https://news.google.com/rss/search');
  url.searchParams.set('q', searchQuery(input));
  url.searchParams.set('hl', edition.hl); url.searchParams.set('gl', edition.gl); url.searchParams.set('ceid', edition.ceid);
  const response = await coordinatedFetch('public-news', 'information-domain-feed')(url, { headers: { Accept: 'application/rss+xml, application/xml' }, cache: 'no-store', redirect: 'manual', signal });
  if (!response.ok) throw new Error('Source unavailable');
  const reader = response.body?.getReader(); if (!reader) throw new Error('Missing feed');
  const chunks: Uint8Array[] = []; let length = 0;
  try {
    while (true) {
      const item = await reader.read(); if (item.done) break;
      length += item.value.byteLength; if (length > 1_500_000) throw new Error('Feed too large'); chunks.push(item.value);
    }
  } finally { await reader.cancel().catch(() => undefined); }
  const xml = Buffer.concat(chunks).toString('utf8');
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Unsupported feed');
  const parsed = new XMLParser({ ignoreAttributes: false, parseTagValue: false }).parse(xml);
  if (!parsed?.rss || !Object.hasOwn(parsed.rss, 'channel')) throw new Error('Malformed feed');
  const raw = parsed.rss.channel?.item ?? [], items = Array.isArray(raw) ? raw : [raw];
  const now = Date.now(), cutoff = now - input.timeframeDays * 86_400_000;
  return items.slice(0, 150).flatMap(item => {
    const link = typeof item.link === 'string' ? item.link.trim() : '', title = typeof item.title === 'string' ? item.title.trim() : '';
    const publisher = typeof item.source === 'string' ? item.source : typeof item.source?.['#text'] === 'string' ? item.source['#text'] : '';
    const publisherUrl = typeof item.source?.['@_url'] === 'string' ? item.source['@_url'] : '';
    const date = Date.parse(item.pubDate);
    if (!publicHttps(link) || !title || !publisher || !Number.isFinite(date) || date < cutoff || date > now) return [];
    const { include, exclude, mode } = input.sources;
    if (exclude.some(entry => matchesSource(entry, publisher, publisherUrl))) return [];
    if (mode === 'restricted' && !include.some(entry => matchesSource(entry, publisher, publisherUrl))) return [];
    return [{ url: link, title: title.slice(0, 1000), publisher: publisher.slice(0, 200), publishedAt: new Date(date).toISOString(), edition: edition.label }];
  }).slice(0, PER_EDITION);
}

/** Headlines are source reporting, not full articles or independent verification. */
export async function collectPublicSources(input: InformationDomainRequest, signal: AbortSignal): Promise<{ sources: InformationSource[]; coverage: SourceCoverage }> {
  const { editions, unsupported } = editionsFor(input.languages);
  const results = await Promise.allSettled(editions.map(edition => readEdition(input, edition, signal)));
  if (results.every(result => result.status === 'rejected')) {
    throw new RuntimeFailure(signal.aborted ? 'timeout' : 'provider_error', signal.aborted ? 'The public news search did not answer in time. Try again.' : 'The public news search is unavailable. No sources were invented.', signal.aborted ? 504 : 502);
  }
  const seen = new Set<string>(), sources: InformationSource[] = [];
  const lists = results.map(result => result.status === 'fulfilled' ? result.value : []);
  for (let index = 0; sources.length < MAX_SOURCES && lists.some(list => index < list.length); index++) {
    for (const list of lists) {
      const source = list[index];
      if (source && !seen.has(source.url) && sources.length < MAX_SOURCES) { seen.add(source.url); sources.push(source); }
    }
  }
  return {
    sources,
    coverage: {
      editions: editions.filter((_, index) => results[index].status === 'fulfilled').map(edition => edition.label),
      failedEditions: editions.filter((_, index) => results[index].status === 'rejected').map(edition => edition.label),
      unsupportedLanguages: unsupported,
    },
  };
}
