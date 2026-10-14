import 'server-only';
import { getConfig } from '@/lib/request';
import { withApiCoordination } from '../runtime/api-call';
import { takeTeableSlot } from '../runtime/teable-budget';
import { GRID_COMMANDS, gridUrl, type GridArticle } from './contracts';

const CACHE_MS = 15 * 60_000;
const LOOKBACK_MS = 7 * 24 * 60 * 60_000;
const commands = new Set<string>(GRID_COMMANDS.slice(0, 6).map(command => command.id));
const text = (value: unknown, limit: number) => typeof value === 'string' ? value.replace(/<[^>]*>/g, '').trim().slice(0, limit) : '';

/** Observed At is a collection timestamp, never a publisher's publication date. */
export function referenceNewsFromRows(rows: Record<string, unknown>[], now = Date.now()): GridArticle[] {
  const articles = new Map<string, GridArticle>();
  for (const row of rows.slice(0, 200)) {
    const url = gridUrl(row.Article_URL), title = text(row.Title, 250);
    const command = text(row.Command, 30), country = text(row.Country, 120);
    const observed = Date.parse(String(row.Observed_At ?? ''));
    if (!url || !title || !country || !commands.has(command) || !Number.isFinite(observed) || observed > now || now - observed > LOOKBACK_MS) continue;
    const current: GridArticle = {
      id: `reference:${url}`, title, url, outlet: new URL(url).hostname.replace(/^www\./, ''),
      summary: text(row.Text, 600), publishedAt: null, collectedAt: new Date(observed).toISOString(),
      commands: [command], countries: [country], origin: 'reference',
    };
    const previous = articles.get(url);
    if (previous) {
      const newest = previous.collectedAt >= current.collectedAt ? previous : current;
      articles.set(url, { ...newest, commands: [...new Set([...previous.commands, command])], countries: [...new Set([...(previous.countries ?? []), country])] });
    } else articles.set(url, current);
  }
  return [...articles.values()].sort((a, b) => b.collectedAt.localeCompare(a.collectedAt));
}

/** Share in-flight reads and cache only this public reference table, not owned mission data. */
export function createReferenceNewsReader(load: () => Promise<Record<string, unknown>[]>, now = Date.now) {
  let saved: { expires: number; articles: GridArticle[] } | undefined;
  let failed: { until: number; error: unknown } | undefined;
  let pending: Promise<GridArticle[]> | undefined;
  return async (): Promise<GridArticle[]> => {
    if (saved && saved.expires > now()) return structuredClone(saved.articles);
    if (failed && failed.until > now()) throw failed.error;
    if (!pending) {
      pending = load().then(rows => {
        const articles = referenceNewsFromRows(rows, now());
        saved = { expires: now() + CACHE_MS, articles };
        failed = undefined;
        return articles;
      }).catch(error => {
        failed = { until: now() + 30_000, error };
        throw error;
      }).finally(() => { pending = undefined; });
    }
    return structuredClone(await pending);
  };
}

async function loadReferenceRows(): Promise<Record<string, unknown>[]> {
  const { baseUrl, token } = getConfig();
  const at = Date.now(), oldest = new Date(at - LOOKBACK_MS).toISOString(), latest = new Date(at).toISOString();
  const sql = `SELECT "Command", "Country", left("Article_URL", 2048) AS "Article_URL", "Observed_At", left("Title", 250) AS "Title", left("Text", 600) AS "Text"
    FROM "bsefETWqluitbiLBUXL"."tbl9BPfWO89y1HxMvIj"
    WHERE "Observed_At" >= '${oldest}' AND "Observed_At" <= '${latest}'
    ORDER BY "Observed_At" DESC, "__id" ASC LIMIT 200`;
  const data = await withApiCoordination('teable', 'grid-country-news-read', async () => {
    await takeTeableSlot();
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/api/base/bsefETWqluitbiLBUXL/sql-query`, {
      method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12_000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Encoding': 'identity' },
      body: JSON.stringify({ sql }),
    });
    if (!response.ok) { await response.body?.cancel(); throw new Error(`Country reference news is unavailable (HTTP ${response.status}).`); }
    return response.json() as Promise<{ rows?: unknown }>;
  });
  if (!Array.isArray(data.rows)) throw new Error('Country reference news returned an invalid result.');
  return data.rows.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object' && !Array.isArray(row));
}

export const gridReferenceNews = createReferenceNewsReader(loadReferenceRows);
