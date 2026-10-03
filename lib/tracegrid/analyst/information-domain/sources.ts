import 'server-only';
import { coordinatedFetch } from '@/lib/tracegrid/runtime/api-call';
import { XMLParser } from 'fast-xml-parser';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { publicHttps, type InformationDomainRequest, type InformationSource } from './contract';

/** Headlines are source reporting, not full articles or independent verification. */
export async function collectPublicSources(input: InformationDomainRequest, signal: AbortSignal): Promise<InformationSource[]> {
  const url = new URL('https://news.google.com/rss/search');
  url.searchParams.set('q', `${input.subject}${input.country ? ` ${input.country}` : ''} when:${input.timeframeDays}d`);
  url.searchParams.set('hl', 'en-US'); url.searchParams.set('gl', 'US'); url.searchParams.set('ceid', 'US:en');
  try {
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
    const raw = parsed.rss.channel.item ?? [], items = Array.isArray(raw) ? raw : [raw];
    const seen = new Set<string>(), now = Date.now(), cutoff = now - input.timeframeDays * 86_400_000;
    return items.slice(0, 150).flatMap(item => {
      const link = typeof item.link === 'string' ? item.link.trim() : '', title = typeof item.title === 'string' ? item.title.trim() : '';
      const publisher = typeof item.source === 'string' ? item.source : typeof item.source?.['#text'] === 'string' ? item.source['#text'] : '';
      const date = Date.parse(item.pubDate);
      if (!publicHttps(link) || !title || !publisher || !Number.isFinite(date) || date < cutoff || date > now || seen.has(link)) return [];
      seen.add(link);
      return [{ url: link, title: title.slice(0, 1000), publisher: publisher.slice(0, 200), publishedAt: new Date(date).toISOString() }];
    }).slice(0, 12);
  } catch {
    throw new RuntimeFailure(signal.aborted ? 'timeout' : 'provider_error', signal.aborted ? 'The public news search did not answer in time. Try again.' : 'The public news search is unavailable. No sources were invented.', signal.aborted ? 504 : 502);
  }
}
