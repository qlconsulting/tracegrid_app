import 'server-only';

/** The auth-enabled database accepts the granted account key. A database-scoped `NCB_SECRET_KEY` is used only when that account key is absent.
 * The previous database's key (`TRACEGRID_NOCODEBACKEND_API_KEY`) is not read, so this app cannot keep writing to `777726_tracegrid`. */
export const NOCODEBACKEND_SECRET_ALIASES = ['NOCODEBACKEND_API_KEY', 'NCB_SECRET_KEY'] as const;
export const NOCODEBACKEND_INSTANCE = '777726_tracegrid_1';
export const NOCODEBACKEND_DATA_URL = 'https://data.tracegrid.ai';
/** The same Data API answers on all three hosts. The database secret is never sent anywhere else. */
const DATA_HOSTS = new Set(['data.tracegrid.ai', 'app.nocodebackend.com', 'openapi.nocodebackend.com']);

export type NocodebackendConfiguration = { instance: string; dataUrl: string; secret: string };
export type NocodebackendRow = Record<string, unknown> & { id: number };
/** `conflict` names the unique key that refused the row; only the bulk route reports it. `status` is the HTTP status of a
 * refused bulk write (0 when nothing answered), so a caller can tell a passing outage from a refusal. */
export type NocodebackendWrite =
  | { ok: true; id?: number; reason?: undefined; constraint?: undefined; status?: undefined }
  | { ok: false; id?: undefined; reason: 'conflict' | 'missing_parent' | 'rejected' | 'unavailable'; constraint?: string; status?: number };

export function nocodebackendConfiguration(env: Record<string, string | undefined> = process.env): NocodebackendConfiguration | null {
  const secret = NOCODEBACKEND_SECRET_ALIASES.map(alias => env[alias]?.trim()).find(value => value && !/\s/.test(value));
  if (!secret) return null;
  const instance = env.NCB_INSTANCE?.trim() || NOCODEBACKEND_INSTANCE;
  const dataUrl = (env.NCB_DATA_API_URL?.trim() || NOCODEBACKEND_DATA_URL).replace(/\/+$/, '');
  let url: URL;
  try { url = new URL(dataUrl); } catch { return null; }
  if (url.protocol !== 'https:' || !DATA_HOSTS.has(url.hostname) || url.port || url.username || url.password || url.search || url.hash) return null;
  if (instance !== NOCODEBACKEND_INSTANCE) return null;
  return { instance, dataUrl, secret };
}

export type NocodebackendClient = ReturnType<typeof createNocodebackendClient>;

/**
 * Server-side NoCodeBackend Data API client. List reads are served from a short per-URL cache that writes do not
 * clear, so `fresh` reads add a no-op filter that makes the URL unique. Correctness never rests on a read: unique keys
 * arbitrate every claim.
 */
export function createNocodebackendClient(config: NocodebackendConfiguration, options: { fetch?: typeof fetch; timeoutMs?: number } = {}) {
  const send = options.fetch ?? fetch;
  async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, query: Record<string, string> = {}) {
    const url = new URL(`${config.dataUrl}/${path}`);
    url.searchParams.set('Instance', config.instance);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    try {
      const response = await send(url, {
        method, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(options.timeoutMs ?? 5000),
        headers: { Authorization: `Bearer ${config.secret}`, Accept: 'application/json', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text().catch(() => '');
      let parsed: { id?: unknown; data?: unknown; error?: unknown } | null = null;
      try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
      return { status: response.status, body: parsed };
    } catch {
      return { status: 0, body: null };
    }
  }
  const unavailable = (status: number) => status === 0 || status === 401 || status === 403 || status >= 502;
  async function readRows(table: string, filters: Record<string, string>, read: { fresh?: boolean; limit?: number; page?: number; sort?: string; order?: 'asc' | 'desc' } = {}): Promise<{ ok: true; rows: NocodebackendRow[] } | { ok: false; status: number; error: string }> {
    const query: Record<string, string> = { ...filters, limit: String(read.limit ?? 100) };
    if (read.page && read.page > 1) query.page = String(read.page);
    if (read.sort) query.sort = read.sort;
    if (read.order) query.order = read.order;
    if (read.fresh) query['id[gt]'] = String(-1 - Math.floor(Math.random() * 2_000_000_000));
    const { status, body } = await call('GET', `read/${table}`, undefined, query);
    if (status === 200 && Array.isArray(body?.data)) return { ok: true, rows: (body.data as NocodebackendRow[]).filter(row => Number.isInteger(row?.id)) };
    return { ok: false, status, error: typeof body?.error === 'string' ? body.error : '' };
  }
  return {
    instance: config.instance,
    async create(table: string, record: Record<string, unknown>): Promise<NocodebackendWrite> {
      const { status, body } = await call('POST', `create/${table}`, record);
      const id = Number(body?.id);
      if (status === 201 && Number.isInteger(id) && id > 0) return { ok: true, id };
      return { ok: false, reason: unavailable(status) ? 'unavailable' : 'rejected', status };
    },
    /** One row through the bulk route, whose errors name the refusing constraint. It does not return the new row ID. */
    async insert(table: string, record: Record<string, unknown>): Promise<NocodebackendWrite> {
      const { status, body } = await call('POST', `bulk/create/${table}`, { records: [record] });
      const summary = (body as { summary?: { succeeded?: number } } | null)?.summary;
      if (status === 207 && summary?.succeeded === 1) return { ok: true };
      const error = typeof body?.error === 'string' ? body.error : '';
      const duplicate = /Duplicate entry .* for key '([A-Za-z0-9_]+)'/.exec(error);
      if (duplicate) return { ok: false, reason: 'conflict', constraint: duplicate[1] };
      if (/foreign key constraint fails/i.test(error)) return { ok: false, reason: 'missing_parent' };
      return { ok: false, reason: unavailable(status) ? 'unavailable' : 'rejected', status };
    },
    /** Many rows in one bulk call. Only a reply confirming every row counts; anything else is `false`, and some rows may have landed. */
    async insertMany(table: string, records: readonly Record<string, unknown>[]): Promise<boolean> {
      const { status, body } = await call('POST', `bulk/create/${table}`, { records });
      const summary = (body as { summary?: { succeeded?: number; failed?: number } } | null)?.summary;
      return status === 207 && summary?.succeeded === records.length && !summary.failed;
    },
    readRows,
    async rows(table: string, filters: Record<string, string>, read: { fresh?: boolean; limit?: number; page?: number; sort?: string; order?: 'asc' | 'desc' } = {}): Promise<NocodebackendRow[] | null> {
      const result = await readRows(table, filters, read);
      return result.ok ? result.rows : null;
    },
    async update(table: string, id: number, patch: Record<string, unknown>): Promise<boolean> {
      return (await call('PUT', `update/${table}/${id}`, patch)).status === 200;
    },
    async remove(table: string, id: number): Promise<'deleted' | 'missing' | 'failed'> {
      const { status } = await call('DELETE', `delete/${table}/${id}`);
      return status === 200 ? 'deleted' : status === 404 ? 'missing' : 'failed';
    },
  };
}
