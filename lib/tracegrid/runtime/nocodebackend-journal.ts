import 'server-only';
import { randomUUID } from 'node:crypto';
import { TRACEGRID_BASE_ID } from '../access-policy';
import { bindTelemetryReplay, stageTelemetryDeadLetter } from '../intelligence/dead-letter';
import { TRACEGRID_TENANT_ID } from '../intelligence/tenant';
import { RuntimeFailure } from './contracts';
import { journalFields } from './journal-records';
import type { NocodebackendClient, NocodebackendRow, NocodebackendWrite } from './nocodebackend';

/** NoCodeBackend string columns are 255 characters. Pieces stay under that, including a multi-byte character. */
const PART_CHARS = 240;
const JOURNAL_TABLE = 'runtime_journal';
/** The Data API returns at most 500 rows, even when a larger limit is requested. */
const PAGE_SIZE = 500;
/** The Data API slows past a handful of simultaneous calls, and a Cloudflare Worker keeps six connections open per request. Piece writes share this bound. */
const READS_AT_ONCE = 6;
/** Pieces per bulk insert: a full snapshot is about 4,300 pieces, so one save stays far below Cloudflare's subrequest limit. */
const INSERT_BATCH = 100;
const STATE_CACHE_LIMIT = 64;
export const NCB_JOURNAL_UNAVAILABLE = 'NoCodeBackend journal storage is not available. Previously saved data was not read or deleted.';

const table = `"${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF"`;
const quotedTable = table.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const headSql = new RegExp(`^SELECT "State", "Revision" FROM ${quotedTable} WHERE "Commit_Key" LIKE 'runtime:%'(?: AND "Revision" (>=|<) (\\d+))? ORDER BY "Revision" DESC LIMIT 25$`);
const partsSql = new RegExp(`^SELECT "Commit_Key", "State" FROM ${quotedTable} WHERE "Commit_Key" IN \\((.+)\\) LIMIT 81$`);
const markerSql = new RegExp(`^SELECT "State" FROM ${quotedTable} WHERE "Commit_Key" = '([^']+)' LIMIT 2$`);
const completionsSql = new RegExp(`^SELECT "State", "Revision" FROM ${quotedTable} WHERE "Commit_Key" LIKE 'runtime:%' AND "Operation" IN \\('finish-invocation', 'rejected-attempt'\\)(?: AND "Entity_Key" = '([a-zA-Z0-9-]{1,100})')?(?: AND "Revision" > (\\d+))?(?: AND "Revision" < (\\d+))? ORDER BY "Revision" DESC LIMIT (1|100)$`);

const unsupported = () => new RuntimeFailure('storage_unavailable', 'The journal storage query is not supported.', 503);
const kept = () => new RuntimeFailure('storage_unavailable', 'Durable storage did not keep this runtime commit. No later step was treated as saved.', 503);
const invalid = () => new RuntimeFailure('storage_unavailable', 'The saved runtime state is invalid. Restore its last intact commit before execution.', 503);
const missingParts = () => new RuntimeFailure('storage_unavailable', 'A journal snapshot has missing or duplicate parts.', 503);

/** `unanswered` marks a failure that was no answer rather than a refusal, so a caller may send the same commit again. */
function fail(error: string, unanswered = false): never {
  if (/doesn't exist/i.test(error)) throw new RuntimeFailure('storage_unavailable', NCB_JOURNAL_UNAVAILABLE, 503);
  const failure = new RuntimeFailure('storage_unavailable', 'NoCodeBackend journal storage rejected the request.', 503);
  if (unanswered) failure.unanswered = true;
  throw failure;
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

/** Runs `work` over every item with at most READS_AT_ONCE in flight, keeping the results in order. */
async function inTurns<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(READS_AT_ONCE, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  }));
  return results;
}

/**
 * How many times a journal request is sent again when storage did not answer, rate-limited it or failed with a server
 * error. A read changes nothing. Every row has a unique key: a row that already landed answers as a conflict, and a
 * commit's head row is read back before the commit counts as saved, so sending a row again cannot save anything twice.
 * No request is sent again six seconds or more after its first send, so a timed-out request is sent once more at most.
 */
export const JOURNAL_RETRIES = 2;
const JOURNAL_RETRY_PAUSE_MS = 400;
const JOURNAL_RETRY_WINDOW_MS = 6000;
/** A read worth asking again: nothing answered (0), rate limiting or a server error. A missing table is not passing. */
const passingRead = (status: number, error: string) => (status === 0 || status === 429 || status >= 500) && !/doesn't exist/i.test(error);
/** A row write worth sending again: nothing answered, rate limiting or a gateway error. A conflict or a missing parent is an
 * answer, and a 500 is not sent again, since a refused row and a missing table answer with it too. */
const passingWrite = (written: NocodebackendWrite) => !written.ok && written.reason !== 'conflict' && written.reason !== 'missing_parent'
  && (written.status === undefined ? written.reason === 'unavailable' : written.status === 0 || written.status === 429 || written.status >= 502);

/**
 * Translates the runtime journal's existing SQL into NoCodeBackend equality reads.
 * The journal still sees one State cell; this adapter splits and reassembles it.
 */
export function createNocodebackendJournal(client: NocodebackendClient, options: { retryPauseMs?: number; retryWindowMs?: number } = {}) {
  bindTelemetryReplay(async record => {
    const written = await client.insert(JOURNAL_TABLE, record);
    return written.ok || written.reason === 'conflict';
  });
  const wait = (attempt: number) => (options.retryPauseMs ?? JOURNAL_RETRY_PAUSE_MS) * (attempt + 1);
  const pause = (attempt: number) => new Promise<void>(resolve => { setTimeout(resolve, wait(attempt)); });
  /** The next send would start at or past the window. */
  const late = (started: number, attempt: number) => Date.now() + wait(attempt) - started >= (options.retryWindowMs ?? JOURNAL_RETRY_WINDOW_MS);
  async function readRows(filters: Record<string, string>, read: { limit: number; page?: number; sort?: string; order?: 'asc' | 'desc' }) {
    const started = Date.now();
    for (let attempt = 0; ; attempt++) {
      const result = await client.readRows(JOURNAL_TABLE, filters, { ...read, fresh: true });
      if (result.ok === true || attempt >= JOURNAL_RETRIES || late(started, attempt) || !passingRead(result.status, result.error)) return result;
      await pause(attempt);
    }
  }
  async function insert(record: Record<string, unknown>): Promise<NocodebackendWrite> {
    const started = Date.now();
    for (let attempt = 0; ; attempt++) {
      const written = await client.insert(JOURNAL_TABLE, record);
      if (attempt >= JOURNAL_RETRIES || late(started, attempt) || !passingWrite(written)) return written;
      await pause(attempt);
    }
  }
  async function read(filters: Record<string, string>, options: { limit: number; page?: number; sort?: string; order?: 'asc' | 'desc' }) {
    const result = await readRows(filters, options);
    if (result.ok === false) fail(result.error, passingRead(result.status, result.error));
    return result.rows;
  }

  // Journal rows are only ever appended, so a commit's assembled state never changes. Only completed reads are kept, and
  // in-flight reads are shared within one query, never across requests.
  const states = new Map<string, string>();

  async function assembled(row: NocodebackendRow, loading = new Map<string, Promise<string>>()): Promise<Opened> {
    const key = String(row.record_key ?? '');
    const revision = Number(row.revision);
    const partCount = Number(row.part_count);
    if (!key || !Number.isSafeInteger(revision) || !Number.isInteger(partCount) || partCount < 1) throw invalid();
    if (partCount === 1) return { key, revision, state: typeof row.state_part === 'string' ? row.state_part : '', operation: String(row.operation ?? ''), entity: String(row.entity_key ?? '') };
    const groupKey = String(row.group_key ?? key);
    const cacheKey = `${groupKey}\0${revision}\0${partCount}`;
    let state = states.get(cacheKey);
    if (state === undefined) {
      let pending = loading.get(cacheKey);
      if (!pending) {
        pending = readState(groupKey, partCount);
        loading.set(cacheKey, pending);
      }
      state = await pending;
    }
    states.delete(cacheKey);
    states.set(cacheKey, state);
    if (states.size > STATE_CACHE_LIMIT) states.delete(states.keys().next().value!);
    return { key, revision, state, operation: String(row.operation ?? ''), entity: String(row.entity_key ?? '') };
  }

  async function readState(groupKey: string, partCount: number): Promise<string> {
    const pieces = new Map<number, string>();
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
    return state;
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
        const loading = new Map<string, Promise<string>>();
        const rows = await inTurns(selected, async row => {
          const item = await assembled(row, loading);
          return { State: item.state, Revision: item.revision };
        });
        return { rows };
      }
      const parts = partsSql.exec(sql);
      if (parts) {
        const keys = [...parts[1].matchAll(/'([^']*)'/g)].map(match => match[1]);
        if (!keys.length || keys.length > 81 || keys.some(key => !/^[A-Za-z0-9_.:-]{1,220}$/.test(key))) throw unsupported();
        const loading = new Map<string, Promise<string>>();
        const loaded = await inTurns(keys, async key => {
          const row = await byKey(key);
          if (!row) return;
          const item = await assembled(row, loading);
          return { Commit_Key: item.key, State: item.state };
        });
        return { rows: loaded.filter((row): row is { Commit_Key: string; State: string } => row !== undefined) };
      }
      const marker = markerSql.exec(sql);
      if (marker) {
        // A format marker, or the head row of one revision (`committedAt`).
        if (!/^(?:journal-format:[a-z0-9-]{1,40}|runtime:\d{1,7})$/.test(marker[1])) throw unsupported();
        const row = await byKey(marker[1]);
        if (!row) return { rows: [] };
        return { rows: [{ State: (await assembled(row)).state }] };
      }
      const completions = completionsSql.exec(sql);
      if (completions) {
        const entity = completions[1];
        // `after` reads only the completions saved above a revision the reader already holds.
        const after = completions[2] === undefined ? undefined : Number(completions[2]);
        const before = completions[3] === undefined ? undefined : Number(completions[3]);
        const limit = Number(completions[4]);
        const collected: NocodebackendRow[] = [];
        for (const operation of ['finish-invocation', 'rejected-attempt']) {
          const filters: Record<string, string> = { record_kind: 'runtime', operation };
          if (entity) filters.entity_key = entity;
          if (after !== undefined) filters['revision[gt]'] = String(after);
          if (before !== undefined) filters['revision[lt]'] = String(before);
          for (const row of await read(filters, { limit, sort: 'revision', order: 'desc' })) {
            if (row.operation !== operation || row.record_kind !== 'runtime' || !String(row.record_key ?? '').startsWith('runtime:')) continue;
            if (entity && row.entity_key !== entity) continue;
            if (after !== undefined && !(Number(row.revision) > after)) continue;
            if (before !== undefined && !(Number(row.revision) < before)) continue;
            collected.push(row);
          }
        }
        collected.sort((left, right) => Number(right.revision) - Number(left.revision));
        const loading = new Map<string, Promise<string>>();
        const rows = await inTurns(collected.slice(0, limit), async row => {
          const item = await assembled(row, loading);
          return { State: item.state, Revision: item.revision };
        });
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
      // An interrupted save can leave pieces behind. Each attempt writes its pieces under its own group, named by the head row
      // written last, so a later save of the same revision never assembles another attempt's pieces.
      const group = pieces.length === 1 ? key : `${key}~${randomUUID().slice(0, 8)}`;
      const records = pieces.map((piece, index) => ({
        record_key: index === 0 ? key : `${group}#${index}`,
        group_key: group,
        revision,
        operation,
        entity_key: entity,
        part_index: index,
        part_count: pieces.length,
        state_part: piece,
        record_kind: index === 0 ? visible : 'part',
      }));
      const refused = async (record: (typeof records)[number], written: NocodebackendWrite): Promise<never> => {
        if (written.reason === 'unavailable') stageTelemetryDeadLetter({ recordKey: record.record_key, tenantId: TRACEGRID_TENANT_ID, operation, record });
        const probe = await readRows({ record_key: record.record_key }, { limit: 1 });
        // Only the write's own failure says whether storage answered it.
        if (probe.ok === false) fail(probe.error, passingWrite(written));
        fail('', passingWrite(written));
      };
      // Pieces belong only to this attempt's group, so they can land in any order. The head row goes last; it alone makes the commit visible.
      let refusal: { record: (typeof records)[number]; written: NocodebackendWrite } | undefined;
      // Batches go first; a batch that is not confirmed in full is sent again row by row, where a row that already landed reads as a conflict.
      let unsent = records.slice(1);
      if (client.insertMany && unsent.length > 1) {
        const batches = Array.from({ length: Math.ceil(unsent.length / INSERT_BATCH) }, (_, index) => unsent.slice(index * INSERT_BATCH, (index + 1) * INSERT_BATCH));
        const confirmed = await inTurns(batches, batch => client.insertMany(JOURNAL_TABLE, batch));
        unsent = batches.flatMap((batch, index) => confirmed[index] ? [] : batch);
      }
      await inTurns(unsent, async record => {
        if (refusal) return;
        const written = await insert(record);
        if (!written.ok && written.reason !== 'conflict') refusal ??= { record, written };
      });
      if (refusal) await refused(refusal.record, refusal.written);
      const headWritten = await insert(records[0]);
      if (!headWritten.ok && headWritten.reason !== 'conflict') await refused(records[0], headWritten);
      const row = await byKey(key);
      if (!row) throw kept();
      if ((await assembled(row)).state !== state) throw kept();
      return { records: [{ fields }] };
    },
  };
}
