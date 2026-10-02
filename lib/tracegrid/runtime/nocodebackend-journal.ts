import 'server-only';
import { TRACEGRID_BASE_ID } from '../access-policy';
import { bindTelemetryReplay, stageTelemetryDeadLetter } from '../intelligence/dead-letter';
import { TRACEGRID_TENANT_ID } from '../intelligence/tenant';
import { RuntimeFailure } from './contracts';
import { journalFields } from './journal-records';
import type { NocodebackendClient, NocodebackendRow } from './nocodebackend';

/** NoCodeBackend string columns are 255 characters. Pieces stay under that, including a multi-byte character. */
const PART_CHARS = 240;
const JOURNAL_TABLE = 'runtime_journal';
/** The Data API returns at most 500 rows, even when a larger limit is requested. */
const PAGE_SIZE = 500;
export const NCB_JOURNAL_UNAVAILABLE = 'NoCodeBackend journal storage is not available. Previously saved data was not read or deleted.';

const table = `"${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF"`;
const quotedTable = table.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const headSql = new RegExp(`^SELECT "State", "Revision" FROM ${quotedTable} WHERE "Commit_Key" LIKE 'runtime:%'(?: AND "Revision" (>=|<) (\\d+))? ORDER BY "Revision" DESC LIMIT 25$`);
const partsSql = new RegExp(`^SELECT "Commit_Key", "State" FROM ${quotedTable} WHERE "Commit_Key" IN \\((.+)\\) LIMIT 81$`);
const markerSql = new RegExp(`^SELECT "State" FROM ${quotedTable} WHERE "Commit_Key" = '([^']+)' LIMIT 2$`);
const completionsSql = new RegExp(`^SELECT "State", "Revision" FROM ${quotedTable} WHERE "Commit_Key" LIKE 'runtime:%' AND "Operation" IN \\('finish-invocation', 'rejected-attempt'\\)(?: AND "Entity_Key" = '([a-zA-Z0-9-]{1,100})')?(?: AND "Revision" < (\\d+))? ORDER BY "Revision" DESC LIMIT (1|100)$`);

const unsupported = () => new RuntimeFailure('storage_unavailable', 'The journal storage query is not supported.', 503);
const kept = () => new RuntimeFailure('storage_unavailable', 'Durable storage did not keep this runtime commit. No later step was treated as saved.', 503);
const invalid = () => new RuntimeFailure('storage_unavailable', 'The saved runtime state is invalid. Restore its last intact commit before execution.', 503);
const missingParts = () => new RuntimeFailure('storage_unavailable', 'A journal snapshot has missing or duplicate parts.', 503);

function fail(error: string): never {
  if (/doesn't exist/i.test(error)) throw new RuntimeFailure('storage_unavailable', NCB_JOURNAL_UNAVAILABLE, 503);
  throw new RuntimeFailure('storage_unavailable', 'NoCodeBackend journal storage rejected the request.', 503);
}

/** Splits a cell without cutting a surrogate pair, so each piece fits a 255-character column. */
export function splitJournalCell(value: string): string[] {
  if (!value) return [''];
  const parts: string[] = [];
  let start = 0;
  while (start < value.length) {
    let end = Math.min(value.length, start + PART_CHARS);
    if (end < value.length && value.charCodeAt(end - 1) >= 0xD800 && value.charCodeAt(end - 1) <= 0xDBFF) end -= 1;
    if (end <= start) throw new RuntimeFailure('storage_unavailable', 'A journal record exceeds its text-cell bound.', 503);
    parts.push(value.slice(start, end));
    start = end;
  }
  return parts;
}

type Opened = { key: string; revision: number; state: string; operation: string; entity: string };

/**
 * Translates the runtime journal's existing SQL into NoCodeBackend equality reads.
 * The journal still sees one State cell; this adapter splits and reassembles it.
 */
export function createNocodebackendJournal(client: NocodebackendClient) {
  bindTelemetryReplay(async record => {
    const written = await client.insert(JOURNAL_TABLE, record);
    return written.ok || written.reason === 'conflict';
  });
  async function read(filters: Record<string, string>, options: { limit: number; page?: number; sort?: string; order?: 'asc' | 'desc' }) {
    const result = await client.readRows(JOURNAL_TABLE, filters, { ...options, fresh: true });
    if (!result.ok) fail(result.error);
    return result.rows;
  }

  async function assembled(row: NocodebackendRow): Promise<Opened> {
    const key = String(row.record_key ?? '');
    const revision = Number(row.revision);
    const partCount = Number(row.part_count);
    if (!key || !Number.isSafeInteger(revision) || !Number.isInteger(partCount) || partCount < 1) throw invalid();
    if (partCount === 1) return { key, revision, state: typeof row.state_part === 'string' ? row.state_part : '', operation: String(row.operation ?? ''), entity: String(row.entity_key ?? '') };
    const pieces = new Map<number, string>();
    const groupKey = String(row.group_key ?? key);
    const pageCount = Math.ceil(partCount / PAGE_SIZE);
    const batches = await Promise.all(Array.from({ length: pageCount }, (_, index) => read({ group_key: groupKey }, { limit: PAGE_SIZE, page: index + 1, sort: 'part_index', order: 'asc' })));
    const firstId = batches[0]?.[0]?.id;
    for (const [index, rows] of batches.entries()) {
      if (!rows.length) break;
      if (index > 0 && rows[0]?.id === firstId) break;
      for (const item of rows) {
        const partIndex = Number(item.part_index);
        if (Number.isInteger(partIndex) && typeof item.state_part === 'string') pieces.set(partIndex, item.state_part);
      }
    }
    if (pieces.size !== partCount) throw missingParts();
    let state = '';
    for (let index = 0; index < partCount; index += 1) {
      const piece = pieces.get(index);
      if (piece === undefined) throw missingParts();
      state += piece;
    }
    return { key, revision, state, operation: String(row.operation ?? ''), entity: String(row.entity_key ?? '') };
  }

  async function byKey(key: string) {
    const rows = (await read({ record_key: key }, { limit: 2 })).filter(row => row.record_key === key);
    if (rows.length > 1) throw new RuntimeFailure('storage_unavailable', 'Duplicate journal parts require reconciliation.', 503);
    return rows[0];
  }

  function runtimeRows(rows: NocodebackendRow[], revision: { op: '>=' | '<'; value: number } | undefined, limit: number) {
    return rows.filter(row => {
      if (row.record_kind !== 'runtime' || !String(row.record_key ?? '').startsWith('runtime:')) return false;
      const current = Number(row.revision);
      if (revision?.op === '>=' && !(current >= revision.value)) return false;
      if (revision?.op === '<' && !(current < revision.value)) return false;
      return true;
    }).sort((left, right) => Number(right.revision) - Number(left.revision)).slice(0, limit);
  }

  return {
    /** The unfiltered head read. An empty result is the only moment a Teable copy may run. */
    isColdHead(sql: string) {
      return sql.includes("LIKE 'runtime:%'") && sql.includes('LIMIT 25') && !sql.includes('"Operation"');
    },
    async query(sql: string): Promise<{ rows: Record<string, unknown>[] }> {
      const head = headSql.exec(sql);
      if (head) {
        const revision = head[1] === '>=' || head[1] === '<' ? { op: head[1], value: Number(head[2]) } : undefined;
        const filters: Record<string, string> = { record_kind: 'runtime' };
        if (revision?.op === '>=') filters['revision[gt]'] = String(revision.value - 1);
        if (revision?.op === '<') filters['revision[lt]'] = String(revision.value);
        const selected = runtimeRows(await read(filters, { limit: 25, sort: 'revision', order: 'desc' }), revision, 25);
        const rows = await Promise.all(selected.map(async row => {
          const item = await assembled(row);
          return { State: item.state, Revision: item.revision };
        }));
        return { rows };
      }
      const parts = partsSql.exec(sql);
      if (parts) {
        const keys = [...parts[1].matchAll(/'([^']*)'/g)].map(match => match[1]);
        if (!keys.length || keys.length > 81 || keys.some(key => !/^[A-Za-z0-9_.:-]{1,220}$/.test(key))) throw unsupported();
        const loaded = await Promise.all(keys.map(async key => {
          const row = await byKey(key);
          if (!row) return;
          const item = await assembled(row);
          return { Commit_Key: item.key, State: item.state };
        }));
        return { rows: loaded.filter((row): row is { Commit_Key: string; State: string } => row !== undefined) };
      }
      const marker = markerSql.exec(sql);
      if (marker) {
        if (!/^journal-format:[a-z0-9-]{1,40}$/.test(marker[1])) throw unsupported();
        const row = await byKey(marker[1]);
        if (!row) return { rows: [] };
        return { rows: [{ State: (await assembled(row)).state }] };
      }
      const completions = completionsSql.exec(sql);
      if (completions) {
        const entity = completions[1];
        const before = completions[2] === undefined ? undefined : Number(completions[2]);
        const limit = Number(completions[3]);
        const collected: NocodebackendRow[] = [];
        for (const operation of ['finish-invocation', 'rejected-attempt']) {
          const filters: Record<string, string> = { record_kind: 'runtime', operation };
          if (entity) filters.entity_key = entity;
          if (before !== undefined) filters['revision[lt]'] = String(before);
          for (const row of await read(filters, { limit, sort: 'revision', order: 'desc' })) {
            if (row.operation !== operation || row.record_kind !== 'runtime' || !String(row.record_key ?? '').startsWith('runtime:')) continue;
            if (entity && row.entity_key !== entity) continue;
            if (before !== undefined && !(Number(row.revision) < before)) continue;
            collected.push(row);
          }
        }
        collected.sort((left, right) => Number(right.revision) - Number(left.revision));
        const rows = await Promise.all(collected.slice(0, limit).map(async row => {
          const item = await assembled(row);
          return { State: item.state, Revision: item.revision };
        }));
        return { rows };
      }
      throw unsupported();
    },
    async create(fields: Record<string, unknown>) {
      const key = fields[journalFields.key];
      const revision = Number(fields[journalFields.revision]);
      const operation = fields[journalFields.operation];
      const state = fields[journalFields.state];
      const entity = fields[journalFields.entity];
      if (typeof key !== 'string' || !key || typeof operation !== 'string' || typeof state !== 'string' || typeof entity !== 'string' || !Number.isSafeInteger(revision)) {
        throw new RuntimeFailure('storage_unavailable', 'The journal record is incomplete.', 503);
      }
      if (key.length > 220 || operation.length > 200 || entity.length > 220) throw new RuntimeFailure('storage_unavailable', 'A journal record exceeds its text-cell bound.', 503);
      const pieces = splitJournalCell(state);
      const visible = key.startsWith('runtime:') ? 'runtime' : 'record';
      const records = pieces.map((piece, index) => ({
        record_key: index === 0 ? key : `${key}#${index}`,
        group_key: key,
        revision,
        operation,
        entity_key: entity,
        part_index: index,
        part_count: pieces.length,
        state_part: piece,
        record_kind: index === 0 ? visible : 'part',
      }));
      for (const record of [...records.slice(1), records[0]]) {
        const written = await client.insert(JOURNAL_TABLE, record);
        if (written.ok || written.reason === 'conflict') continue;
        if (written.reason === 'unavailable') stageTelemetryDeadLetter({ recordKey: record.record_key, tenantId: TRACEGRID_TENANT_ID, operation, record });
        const probe = await client.readRows(JOURNAL_TABLE, { record_key: record.record_key }, { fresh: true, limit: 1 });
        if (!probe.ok) fail(probe.error);
        throw new RuntimeFailure('storage_unavailable', 'NoCodeBackend journal storage rejected the request.', 503);
      }
      const row = await byKey(key);
      if (!row) throw kept();
      if ((await assembled(row)).state !== state) throw kept();
      return { records: [{ fields }] };
    },
  };
}
