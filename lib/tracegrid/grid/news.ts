import 'server-only';
import { coordinatedFetch } from '../runtime/api-call';
import { XMLParser } from 'fast-xml-parser';
import { GRID_COMMANDS, gridUrl, type GridArticle } from './contracts';
import { gridReferenceNews } from './reference-news';

const cache = new Map<string, { expires: number; value: GridArticle[] }>();
const pending = new Map<string, Promise<GridArticle[]>>();
const clean = (value: unknown) => typeof value === 'string' ? value.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() : '';
export function parseGridFeed(xml: string, command: string, at = new Date().toISOString()): GridArticle[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || xml.length > 2_000_000) throw new Error('Unsupported news feed.');
  const parsed = new XMLParser({ ignoreAttributes: false, processEntities: false }).parse(xml);
  const items = parsed?.rss?.channel?.item;
  return (Array.isArray(items) ? items : items ? [items] : []).slice(0, 18).flatMap((item, index) => {
    const url = gridUrl(item.link), title = clean(item.title);
    if (!url || !title) return [];
    const timestamp = Date.parse(item.pubDate), outlet = clean(typeof item.source === 'object' ? item.source['#text'] : item.source);
    return [{ id: `live:${command}:${index}:${url}`, title, url, outlet: outlet || 'News source', summary: '', publishedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null, collectedAt: at, commands: [command], origin: 'live' as const }];
  });
}
async function commandNews(command: typeof GRID_COMMANDS[number]): Promise<GridArticle[]> {
  const saved = cache.get(command.id);
  if (saved && saved.expires > Date.now()) return saved.value;
  if (pending.has(command.id)) return pending.get(command.id)!;
  const request = (async () => {
    const url = new URL('https://news.google.com/rss/search');
    url.search = new URLSearchParams({ q: `(${command.id} OR ${command.query}) when:7d`, hl: 'en-US', gl: 'US', ceid: 'US:en' }).toString();
    const response = await coordinatedFetch('public-news', 'grid-feed')(url, { signal: AbortSignal.timeout(12000), redirect: 'manual', cache: 'no-store' });
    if (!response.ok) throw new Error('The news feed is temporarily unavailable.');
    const text = await response.text();
    const value = parseGridFeed(text, command.id);
    cache.set(command.id, { expires: Date.now() + 15 * 60_000, value });
    return value;
  })().finally(() => pending.delete(command.id));
  pending.set(command.id, request);
  return request;
}
export async function gridNews() {
  const results = await Promise.allSettled([...GRID_COMMANDS.map(commandNews), gridReferenceNews()]);
  const articles = new Map<string, GridArticle>(), unavailable: string[] = [];
  results.slice(0, GRID_COMMANDS.length).forEach((result, index) => {
    if (result.status === 'rejected') { unavailable.push(GRID_COMMANDS[index].id); return; }
    result.value.forEach(item => { const previous = articles.get(item.url); if (previous) previous.commands = [...new Set([...previous.commands, ...item.commands])]; else articles.set(item.url, { ...item, commands: [...item.commands] }); });
  });
  const references = results[GRID_COMMANDS.length];
  return {
    articles: [...articles.values(), ...(references.status === 'fulfilled' ? references.value : [])].sort((a, b) => (b.publishedAt ?? b.collectedAt).localeCompare(a.publishedAt ?? a.collectedAt)),
    unavailable, referenceUnavailable: references.status === 'rejected', checkedAt: new Date().toISOString(),
  };
}
