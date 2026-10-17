import 'server-only';
import { randomUUID } from 'node:crypto';

/**
 * ClickHouse Cloud Query API. This is not a mission collector and not the journal.
 * The credential is an organization API key (HTTP Basic), not a SQL user.
 * A missing URL or key sends nothing.
 */
export const CLICKHOUSE_QUERY_HOST = 'queries.clickhouse.cloud';
const QUERY_PATH = /^\/service\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/run$/i;
const STATEMENT_LIMIT = 8_000;
const RESPONSE_LIMIT = 1_000_000;
const ROW_LIMIT = 1_000;
const FORBIDDEN_SQL = /\b(insert|alter|drop|create|truncate|optimize|system|grant|revoke|kill|rename|attach|detach|exchange|undrop|delete|update|into)\b/i;

export type ClickhouseConfiguration = {
  endpoint: string;
  serviceId: string;
  keyId: string;
  keySecret: string;
};

export type ClickhouseResult =
  | { ok: true; rows: unknown[] }
  | { ok: false; status: number; error: string };

function clean(value: string | undefined): string {
  return value?.trim() ?? '';
}

function usableId(value: string): boolean {
  return Boolean(value) && !value.includes(':') && !/\s/.test(value);
}

function usableSecret(value: string): boolean {
  return Boolean(value) && !/\s/.test(value);
}

/** A copied Cloud key is `keyId:keySecret`. The id before the colon must be one this environment already names. */
function copiedPair(value: string, ids: readonly string[]): { keyId: string; keySecret: string } | null {
  const splitAt = value.indexOf(':');
  if (splitAt <= 0) return null;
  const keyId = value.slice(0, splitAt);
  const keySecret = value.slice(splitAt + 1);
  if (!ids.includes(keyId) || !usableId(keyId) || !usableSecret(keySecret)) return null;
  return { keyId, keySecret };
}

function keyMaterial(env: Record<string, string | undefined>): { keyId: string; keySecret: string } | null {
  const developerId = clean(env.CLICKHOUSE_DEVELOPER_KEY_ID);
  const shortId = clean(env.CLICKHOUSE_KEY_ID);
  const developerKey = clean(env.CLICKHOUSE_DEVELOPER_KEY);
  const shortKey = clean(env.CLICKHOUSE_KEY);
  const copied = copiedPair(developerKey, [developerId, shortId]);
  if (copied) return copied;
  if (usableId(developerId) && usableSecret(developerKey)) return { keyId: developerId, keySecret: developerKey };
  if (usableId(shortId) && usableSecret(shortKey)) return { keyId: shortId, keySecret: shortKey };
  return null;
}

/** Allow only the Cloud Query API host. Credentials never travel in the URL. */
export function clickhouseQueryEndpoint(value: string): { endpoint: string; serviceId: string } | null {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  const path = QUERY_PATH.exec(url.pathname);
  if (url.protocol !== 'https:' || url.hostname !== CLICKHOUSE_QUERY_HOST || url.port || url.username || url.password || url.hash || !path) return null;
  const serviceId = path[1].toLowerCase();
  return { endpoint: `https://${CLICKHOUSE_QUERY_HOST}/service/${serviceId}/run`, serviceId };
}

export function clickhouseConfiguration(env: Record<string, string | undefined> = process.env): ClickhouseConfiguration | null {
  const endpoint = clickhouseQueryEndpoint(clean(env.CLICKHOUSE_QUERY_URL));
  const keys = keyMaterial(env);
  if (!endpoint || !keys) return null;
  return { ...endpoint, ...keys };
}

/** One read statement. Writes, multi-statements, and `INTO` are refused before any request. */
export function clickhouseReadStatement(sql: string): string | null {
  const trimmed = sql.trim();
  if (!trimmed || trimmed.length > STATEMENT_LIMIT) return null;
  const statement = trimmed.replace(/;+\s*$/, '').trim();
  if (!statement || statement.includes(';') || !/^(select|with)\b/i.test(statement) || FORBIDDEN_SQL.test(statement)) return null;
  return statement;
}

function basicAuthorization(keyId: string, keySecret: string): string {
  const bytes = new TextEncoder().encode(`${keyId}:${keySecret}`);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `Basic ${btoa(binary)}`;
}

function redact(text: string, config: ClickhouseConfiguration): string {
  return text.split(config.keySecret).join('[redacted]').split(config.keyId).join('[redacted]').slice(0, 200);
}

function parseJsonEachRow(text: string): unknown[] | null {
  const rows: unknown[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (rows.length >= ROW_LIMIT) return null;
    try { rows.push(JSON.parse(trimmed) as unknown); } catch { return null; }
  }
  return rows;
}

export type ClickhouseClient = ReturnType<typeof createClickhouseClient>;

export function createClickhouseClient(config: ClickhouseConfiguration, options: { fetch?: typeof fetch; timeoutMs?: number } = {}) {
  const endpoint = clickhouseQueryEndpoint(config.endpoint);
  const send = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;
  async function post(sql: string, wake: boolean): Promise<{ status: number; text: string }> {
    if (!endpoint || endpoint.endpoint !== config.endpoint || endpoint.serviceId !== config.serviceId) {
      return { status: 0, text: '' };
    }
    const url = new URL(config.endpoint);
    url.searchParams.set('format', 'JSONEachRow');
    try {
      const response = await send(url, {
        method: 'POST',
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Authorization: basicAuthorization(config.keyId, config.keySecret),
          Accept: 'application/x-ndjson, application/json',
          'Content-Type': 'application/json',
          'auth-provider': 'custom',
          'x-service-type': 'clickhouse',
          ...(wake ? { 'wake-service': 'true' } : {}),
        },
        body: JSON.stringify({ runId: randomUUID(), sql }),
      });
      const text = await response.text().catch(() => '');
      if (text.length > RESPONSE_LIMIT) return { status: 0, text: '' };
      return { status: response.status, text };
    } catch {
      return { status: 0, text: '' };
    }
  }
  return {
    endpoint: config.endpoint,
    async query(sql: string): Promise<ClickhouseResult> {
      const statement = clickhouseReadStatement(sql);
      if (!statement || !endpoint) return { ok: false, status: 0, error: 'ClickHouse query was not sent.' };
      let response = await post(statement, false);
      if (response.status === 206 && response.text.includes('Confirm wake service')) response = await post(statement, true);
      if (response.status !== 200) {
        const error = response.status === 0 ? 'ClickHouse did not answer.' : redact(response.text, config) || 'ClickHouse refused the query.';
        return { ok: false, status: response.status, error };
      }
      const rows = parseJsonEachRow(response.text);
      if (!rows) return { ok: false, status: 200, error: 'ClickHouse response was not JSONEachRow.' };
      return { ok: true, rows };
    },
  };
}

/** `SELECT 1`. Sends nothing when the Query API URL or key is missing. */
export async function clickhouseSelectOne(env: Record<string, string | undefined> = process.env, options: { fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<ClickhouseResult> {
  const config = clickhouseConfiguration(env);
  if (!config) return { ok: false, status: 0, error: 'ClickHouse query was not sent.' };
  return createClickhouseClient(config, options).query('SELECT 1');
}
