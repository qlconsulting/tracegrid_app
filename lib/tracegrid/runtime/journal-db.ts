import 'server-only';

/**
 * Trace Grid DB, the D1 journal. Provider, analyst, model, and credential calls are recorded here
 * before they are sent. A missing binding fails closed.
 */
export const JOURNAL_BINDING = 'JOURNAL';
/** Trace Grid DB on Cloudflare. Stored name remains `test`; this id is the journal Quintin named. */
export const JOURNAL_DATABASE_ID = 'ac60bb3a-535a-41d6-8466-dbb8c2c2e55a';
export const JOURNAL_UNAVAILABLE = 'Journal storage is not available. Previously saved data was not read or deleted.';

export interface D1RunMeta { last_row_id?: number; changes?: number }
export interface D1Statement {
  bind(...values: readonly (string | number | null)[]): D1Statement;
  all<T extends Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<{ success?: boolean; meta?: D1RunMeta }>;
}
export interface JournalDatabase {
  prepare(sql: string): D1Statement;
  batch?(statements: D1Statement[]): Promise<unknown>;
}

type D1HttpCredentials = { accountId: string; token: string; databaseId: string };
type D1HttpQueryResult = { results?: Record<string, unknown>[]; success?: boolean; meta?: D1RunMeta; error?: string };

/** Account API token and account id that can query Trace Grid DB over HTTPS (Netlify and local). */
export function d1HttpCredentials(env: NodeJS.ProcessEnv = process.env): D1HttpCredentials | null {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = (env.CLOUDFLARE_D1_API_TOKEN || env.CLOUDFLARE_API_TOKEN || env.CLOUDFLARE_API_KEY)?.trim();
  const databaseId = (env.CLOUDFLARE_D1_DATABASE_ID || JOURNAL_DATABASE_ID).trim();
  if (!accountId || !token || /\s/.test(token) || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(databaseId)) return null;
  return { accountId, token, databaseId };
}

function d1HttpError(payload: { errors?: { message?: string }[]; messages?: string[] }, fallback: string) {
  const message = payload.errors?.[0]?.message || payload.messages?.[0] || fallback;
  return new Error(message);
}

/** Speaks the Worker JOURNAL binding shape against Cloudflare's D1 HTTP API. */
export function createD1HttpDatabase(credentials: D1HttpCredentials, fetchImpl: typeof fetch = fetch): JournalDatabase {
  async function query(sql: string, params: readonly (string | number | null)[]): Promise<D1HttpQueryResult> {
    const response = await fetchImpl(
      `https://api.cloudflare.com/client/v4/accounts/${credentials.accountId}/d1/database/${credentials.databaseId}/query`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${credentials.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ sql, params: [...params] }),
        signal: AbortSignal.timeout(30_000),
      },
    );
    const payload = await response.json() as { success?: boolean; result?: D1HttpQueryResult[]; errors?: { message?: string }[]; messages?: string[] };
    if (!response.ok || payload.success === false) throw d1HttpError(payload, `D1 HTTP query failed (HTTP ${response.status})`);
    const first = payload.result?.[0];
    if (!first) throw new Error('D1 HTTP query returned no result');
    if (first.success === false) throw new Error(first.error || 'D1 HTTP statement failed');
    return first;
  }
  return {
    prepare(sql: string) {
      let bound: (string | number | null)[] = [];
      const prepared: D1Statement = {
        bind(...values: readonly (string | number | null)[]) { bound = [...values]; return prepared; },
        async all<T extends Record<string, unknown>>() {
          const result = await query(sql, bound);
          return { results: (result.results ?? []) as T[] };
        },
        async run() {
          const result = await query(sql, bound);
          return { success: result.success !== false, meta: result.meta };
        },
      };
      return prepared;
    },
    async batch(statements) {
      for (const statement of statements) await statement.run();
    },
  };
}

let httpDatabase: JournalDatabase | null | undefined;

export type JournalRow = Record<string, unknown> & { id: number };
export type JournalWrite =
  | { ok: true; id?: number; reason?: undefined; constraint?: undefined; status?: undefined }
  | { ok: false; id?: undefined; reason: 'conflict' | 'missing_parent' | 'rejected' | 'unavailable'; constraint?: string; status?: number };

const TABLES = {
  runtime_journal: ['record_key', 'group_key', 'revision', 'operation', 'entity_key', 'part_index', 'part_count', 'state_part', 'record_kind'],
  api_jobs: ['job_id', 'idempotency_key', 'mission_id', 'task_id', 'owner_id', 'workspace_session_id', 'provider_id', 'connection_id', 'connection_revision', 'tool_digest', 'approval_ref', 'state', 'priority', 'next_eligible_at', 'lease_owner', 'lease_expires_at', 'result_ref', 'enqueued_at', 'changed_at'],
  api_attempts: ['attempt_id', 'job_id', 'started_at', 'ended_at', 'outcome', 'http_status', 'provider_request_ref', 'failure_code', 'retry_after_at'],
  provider_limits: ['connection_id', 'provider_id', 'max_in_flight', 'request_budget', 'budget_window_seconds', 'cooldown_seconds', 'enabled', 'config_revision', 'limit_source'],
  dispatch_leases: ['lease_id', 'connection_id', 'slot', 'job_id', 'worker_id', 'expires_at'],
  report_fingerprints: ['fingerprint', 'document_id', 'surface', 'signed', 'byte_length', 'issued_at', 'issued_by'],
} as const;
type TableName = keyof typeof TABLES;
const UNIQUE: Record<string, string> = {
  'api_jobs.job_id': 'uq_api_jobs_job_id',
  'api_jobs.idempotency_key': 'uq_api_jobs_idempotency',
  'api_attempts.attempt_id': 'uq_api_attempts_attempt_id',
  'provider_limits.connection_id': 'uq_provider_limits_connection',
  'dispatch_leases.lease_id': 'uq_dispatch_leases_lease_id',
  'dispatch_leases.job_id': 'uq_dispatch_leases_job',
  'dispatch_leases.connection_id, dispatch_leases.slot': 'uq_dispatch_leases_slot',
  'runtime_journal.record_key': 'uq_runtime_journal_record_key',
  'report_fingerprints.fingerprint': 'uq_report_fingerprints_fingerprint',
};

let override: JournalDatabase | null | undefined;
const listeners = new Set<() => void>();

/** Tests inject the database here. Production reads the Worker binding `JOURNAL`, then D1 over HTTP. */
export function setJournalDatabaseForTests(db: JournalDatabase | null | undefined) {
  override = db;
  httpDatabase = undefined;
  for (const listener of listeners) listener();
}
/** Clears cached clients when a test swaps the database. */
export function onJournalDatabaseChange(listener: () => void) { listeners.add(listener); }

export function openJournalDatabase(): JournalDatabase | null {
  if (override !== undefined) return override;
  try {
    const loaded = require('@opennextjs/cloudflare') as { getCloudflareContext?: () => { env?: Record<string, unknown> } };
    const binding = loaded.getCloudflareContext?.().env?.JOURNAL;
    if (binding && typeof (binding as JournalDatabase).prepare === 'function') return binding as JournalDatabase;
  } catch { /* Outside a Worker request the binding is absent; Netlify uses D1 HTTP below. */ }
  if (httpDatabase !== undefined) return httpDatabase;
  const credentials = d1HttpCredentials();
  httpDatabase = credentials ? createD1HttpDatabase(credentials) : null;
  return httpDatabase;
}

function tableName(table: string): TableName | null {
  return Object.hasOwn(TABLES, table) ? table as TableName : null;
}
function columns(table: TableName): readonly string[] {
  return TABLES[table];
}
function cell(value: unknown): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') return value;
  throw new Error('unsupported value');
}
function constraintName(message: string): string | undefined {
  const failed = /UNIQUE constraint failed: (.+)$/i.exec(message)?.[1]?.trim();
  if (!failed) return undefined;
  return UNIQUE[failed] ?? UNIQUE[failed.replaceAll(' ', '')];
}
function writeFailure(error: unknown): JournalWrite {
  const message = error instanceof Error ? error.message : '';
  if (/UNIQUE constraint failed/i.test(message)) return { ok: false, reason: 'conflict', constraint: constraintName(message), status: 409 };
  if (/FOREIGN KEY constraint failed/i.test(message)) return { ok: false, reason: 'missing_parent', status: 409 };
  if (/CHECK constraint failed/i.test(message)) return { ok: false, reason: 'rejected', status: 400 };
  if (/doesn't exist|no such table/i.test(message)) return { ok: false, reason: 'unavailable', status: 500 };
  return { ok: false, reason: 'unavailable', status: 503 };
}
function quote(name: string): string {
  if (!/^[a-z_]+$/.test(name)) throw new Error('invalid identifier');
  return name;
}

type Read = { fresh?: boolean; limit?: number; page?: number; sort?: string; order?: 'asc' | 'desc' };

export function createJournalClient(db: JournalDatabase) {
  async function run(sql: string, params: readonly (string | number | null)[]) {
    return db.prepare(sql).bind(...params).run();
  }
  function values(table: TableName, record: Record<string, unknown>): { names: string[]; params: (string | number | null)[] } | JournalWrite {
    const allowed = new Set(columns(table));
    const names: string[] = [];
    const params: (string | number | null)[] = [];
    for (const [key, value] of Object.entries(record)) {
      if (!allowed.has(key) || /token|secret|password|authorization|api_key|credential|response|body/i.test(key)) return { ok: false, reason: 'rejected', status: 400 };
      try { params.push(cell(value)); } catch { return { ok: false, reason: 'rejected', status: 400 }; }
      names.push(key);
    }
    if (!names.length) return { ok: false, reason: 'rejected', status: 400 };
    return { names, params };
  }
  async function insertRow(table: string, record: Record<string, unknown>, withId: boolean): Promise<JournalWrite> {
    const name = tableName(table);
    if (!name) return { ok: false, reason: 'rejected', status: 400 };
    const parsed = values(name, record);
    if ('ok' in parsed) return parsed;
    const sql = `INSERT INTO ${quote(name)} (${parsed.names.map(quote).join(', ')}) VALUES (${parsed.names.map(() => '?').join(', ')})`;
    try {
      const result = await run(sql, parsed.params);
      const id = Number(result.meta?.last_row_id);
      if (withId && (!Number.isSafeInteger(id) || id < 1)) return { ok: false, reason: 'unavailable', status: 503 };
      return withId ? { ok: true, id } : { ok: true };
    } catch (error) {
      return writeFailure(error);
    }
  }
  async function readRows(table: string, filters: Record<string, string>, read: Read = {}): Promise<{ ok: true; rows: JournalRow[] } | { ok: false; status: number; error: string }> {
    const name = tableName(table);
    if (!name) return { ok: false, status: 400, error: '' };
    const allowed = new Set(['id', ...columns(name)]);
    const where: string[] = [];
    const params: (string | number | null)[] = [];
    for (const [key, value] of Object.entries(filters)) {
      const parsed = /^([a-z_]+)(?:\[(lt|gt)\])?$/.exec(key);
      if (!parsed || !allowed.has(parsed[1])) return { ok: false, status: 400, error: '' };
      if (parsed[1] === 'id' && parsed[2] === 'gt') continue;
      const column = quote(parsed[1]);
      if (parsed[2] === 'lt') { where.push(`${column} < ?`); params.push(value); }
      else if (parsed[2] === 'gt') {
        const bound = Number(value);
        if (!Number.isFinite(bound)) return { ok: false, status: 400, error: '' };
        where.push(`${column} > ?`);
        params.push(bound);
      }
      else { where.push(`${column} = ?`); params.push(value); }
    }
    const limit = Math.min(1000, Math.max(1, Math.floor(read.limit ?? 100)));
    const page = Math.floor(read.page ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000) return { ok: false, status: 400, error: '' };
    const sort = read.sort && allowed.has(read.sort) ? quote(read.sort) : '';
    const order = read.order === 'asc' ? 'ASC' : 'DESC';
    const sql = `SELECT id, ${columns(name).map(quote).join(', ')} FROM ${quote(name)}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}${sort ? ` ORDER BY ${sort} ${order}` : ''} LIMIT ? OFFSET ?`;
    try {
      const result = await db.prepare(sql).bind(...params, limit, (page - 1) * limit).all<JournalRow>();
      return { ok: true, rows: (result.results ?? []).filter(row => Number.isInteger(row?.id)) };
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const missing = /doesn't exist|no such table/i.test(message);
      return { ok: false, status: missing ? 500 : 503, error: missing ? 'no such table' : '' };
    }
  }
  return {
    async create(table: string, record: Record<string, unknown>) { return insertRow(table, record, true); },
    async insert(table: string, record: Record<string, unknown>) { return insertRow(table, record, false); },
    async insertMany(table: string, records: readonly Record<string, unknown>[]): Promise<boolean> {
      if (!records.length) return true;
      const statements: D1Statement[] = [];
      for (const record of records) {
        const name = tableName(table);
        if (!name) return false;
        const parsed = values(name, record);
        if ('ok' in parsed) return false;
        statements.push(db.prepare(`INSERT INTO ${quote(name)} (${parsed.names.map(quote).join(', ')}) VALUES (${parsed.names.map(() => '?').join(', ')})`).bind(...parsed.params));
      }
      try {
        if (db.batch) await db.batch(statements);
        else for (const statement of statements) await statement.run();
        return true;
      } catch { return false; }
    },
    readRows,
    async rows(table: string, filters: Record<string, string>, read: Read = {}) {
      const result = await readRows(table, filters, read);
      return result.ok ? result.rows : null;
    },
    async update(table: string, id: number, patch: Record<string, unknown>): Promise<boolean> {
      const name = tableName(table);
      if (!name || !Number.isInteger(id) || id < 1) return false;
      const parsed = values(name, patch);
      if ('ok' in parsed) return false;
      try {
        const result = await run(`UPDATE ${quote(name)} SET ${parsed.names.map(column => `${quote(column)} = ?`).join(', ')} WHERE id = ?`, [...parsed.params, id]);
        return Number(result.meta?.changes) > 0;
      } catch { return false; }
    },
    async remove(table: string, id: number): Promise<'deleted' | 'missing' | 'failed'> {
      const name = tableName(table);
      if (!name || !Number.isInteger(id) || id < 1) return 'failed';
      try {
        const result = await run(`DELETE FROM ${quote(name)} WHERE id = ?`, [id]);
        return Number(result.meta?.changes) > 0 ? 'deleted' : 'missing';
      } catch { return 'failed'; }
    },
  };
}

export type JournalClient = ReturnType<typeof createJournalClient>;

export function journalClient(): JournalClient | null {
  const db = openJournalDatabase();
  return db ? createJournalClient(db) : null;
}
