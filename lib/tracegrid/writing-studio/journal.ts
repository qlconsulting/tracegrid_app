import 'server-only';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createNocodebackendClient, nocodebackendConfiguration, type NocodebackendClient, type NocodebackendRow } from '@/lib/tracegrid/runtime/nocodebackend';
import { NCB_JOURNAL_UNAVAILABLE } from '@/lib/tracegrid/runtime/nocodebackend-journal';
import { TRACEGRID_APP_ID } from '@/lib/tracegrid/access-policy';

const TABLE = 'runtime_journal';
const PAGE = 500;
// The report-delivery collections hold the queue of reports TraceGrid emails when complete (lib/tracegrid/report-delivery/store.ts).
const COLLECTIONS = new Set(['assets', 'reports', 'profile', 'signals', 'connections', 'tombstones', 'report-delivery-queue', 'report-delivery-specs', 'report-deliveries', 'report-delivery-closures', 'report-delivery-sends']);
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const studioOwnerKey = (id: string) => hash(`${TRACEGRID_APP_ID}:writing-studio:${id}`);
/** The `operation` a record's rows carry: a digest of its key. */
export const studioRecordOperation = (key: string) => hash(key);
export class StudioStorageConflict extends Error {
  constructor() { super('This saved item changed in another request. Your current edits are preserved.'); }
}
function unavailable(): never { throw new Error(NCB_JOURNAL_UNAVAILABLE); }
function invalid(): never { throw new Error('The saved document is incomplete. Previously saved data was not read or deleted.'); }
async function bounded<T, R>(items: T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let offset = 0; offset < items.length; offset += 6) results.push(...await Promise.all(items.slice(offset, offset + 6).map(run)));
  return results;
}
export type StudioEntry<T> = { key: string; revision: number; savedAt: string; value: T };

/** Separate owner-scoped records in the existing journal. This never creates a table or touches mission heads. */
export function createStudioJournal(client: NocodebackendClient, owner: string) {
  if (!/^[a-f0-9]{64}$/.test(owner)) throw new Error('Document access unavailable.');
  function kind(collection: string) {
    if (!COLLECTIONS.has(collection)) throw new Error('Document storage group unavailable.');
    return `iir-${collection}`;
  }
  async function rows(filters: Record<string, string>, options: { limit: number; page?: number; sort?: string; order?: 'asc' | 'desc' }) {
    const result = await client.readRows(TABLE, { ...filters, entity_key: owner }, { ...options, fresh: true });
    if (!result.ok) unavailable();
    // Never trust upstream filtering as an authorization boundary.
    if (result.rows.some(row => row.entity_key !== owner || Object.entries(filters).some(([key, value]) => String(row[key]) !== value))) invalid();
    return result.rows;
  }
  async function open<T>(head: NocodebackendRow, collection: string): Promise<StudioEntry<T>> {
    const count = Number(head.part_count);
    if (head.record_kind !== kind(collection) || head.entity_key !== owner || head.part_index !== 0 || !Number.isSafeInteger(count) || count < 1 || count > 125000) invalid();
    const pieces = count === 1 ? [head] : (await bounded(Array.from({ length: Math.ceil(count / PAGE) }, (_, index) => index + 1), page => rows({ group_key: String(head.group_key) }, { limit: PAGE, page, sort: 'part_index', order: 'asc' }))).flat();
    const parts = new Map<number, string>();
    for (const row of pieces) {
      const index = Number(row.part_index);
      if (!Number.isInteger(index) || index < 0 || index >= count || parts.has(index) || typeof row.state_part !== 'string' || row.state_part.length > 240 || Number(row.part_count) !== count || Number(row.revision) !== Number(head.revision)) invalid();
      parts.set(index, row.state_part);
    }
    if (parts.size !== count) invalid();
    try {
      const encoded = Array.from({ length: count }, (_, index) => parts.get(index)).join('');
      const parsed = JSON.parse(gunzipSync(Buffer.from(encoded, 'base64'), { maxOutputLength: 32 * 1024 * 1024 }).toString('utf8'));
      if (parsed.owner !== owner || parsed.collection !== collection || parsed.revision !== Number(head.revision) || head.operation !== hash(parsed.key) || parsed.checksum !== hash(JSON.stringify(parsed.value))) invalid();
      return { key: parsed.key, revision: parsed.revision, savedAt: parsed.savedAt, value: parsed.value as T };
    } catch { invalid(); }
  }
  async function read<T>(collection: string, key: string, revision?: number): Promise<StudioEntry<T> | null> {
    const found = await rows({ record_kind: kind(collection), operation: hash(key), ...(revision === undefined ? {} : { revision: String(revision) }) }, { limit: 1, sort: 'revision', order: 'desc' });
    return found[0] ? open<T>(found[0], collection) : null;
  }
  return {
    owner, read,
    /** The newest saves, the latest version of each record once; `keep` opens only the records whose operation it accepts. */
    async list<T>(collection: string, limit = 12, keep?: (operation: string) => boolean): Promise<StudioEntry<T>[]> {
      const heads = await rows({ record_kind: kind(collection) }, { limit: Math.min(200, Math.max(1, limit)), sort: 'id', order: 'desc' });
      const unique = heads.filter((head, index) => heads.findIndex(item => item.operation === head.operation) === index && (!keep || keep(String(head.operation))));
      return bounded(unique, head => open<T>(head, collection));
    },
    /** The operations of the newest saves in a collection, newest first, read from their head rows without opening any record. */
    async operations(collection: string, limit = 200, page = 1): Promise<string[]> {
      const heads = await rows({ record_kind: kind(collection) }, { limit: Math.min(200, Math.max(1, limit)), page, sort: 'id', order: 'desc' });
      return heads.map(head => String(head.operation));
    },
    /** The latest version of the record whose operation this is, when only its operation is known. */
    async readOperation<T>(collection: string, operation: string): Promise<StudioEntry<T> | null> {
      if (!/^[a-f0-9]{64}$/.test(operation)) return null;
      const found = await rows({ record_kind: kind(collection), operation }, { limit: 1, sort: 'revision', order: 'desc' });
      return found[0] ? open<T>(found[0], collection) : null;
    },
    async write<T>(collection: string, key: string, value: T, expectedRevision: number): Promise<StudioEntry<T>> {
      const current = await read<T>(collection, key);
      if ((current?.revision || 0) !== expectedRevision) {
        if (current && JSON.stringify(current.value) === JSON.stringify(value)) return current;
        throw new StudioStorageConflict();
      }
      const revision = expectedRevision + 1;
      if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('Invalid document revision.');
      const savedAt = new Date().toISOString();
      const serialized = JSON.stringify({ owner, collection, key, revision, savedAt, checksum: hash(JSON.stringify(value)), value });
      if (Buffer.byteLength(serialized) > 32 * 1024 * 1024) throw new Error('This document is too large to archive.');
      const encoded = gzipSync(serialized).toString('base64');
      const pieces = encoded.match(/.{1,240}/g)!;
      const headKey = `iir:${owner}:${collection}:${hash(key)}:${revision}`;
      const commit = `${headKey}:${hash(encoded).slice(0, 24)}`;
      const records = pieces.map((state_part, index) => ({
        record_key: index ? `${commit}#${index}` : headKey, group_key: commit, revision,
        operation: hash(key), entity_key: owner, part_index: index, part_count: pieces.length,
        state_part, record_kind: index ? 'iir-part' : kind(collection),
      }));
      async function writePart(record: typeof records[number]) {
        const result = await client.insert(TABLE, record);
        if (result.ok) return;
        // Read recovery only: a rejected write is never retried.
        const kept = await rows({ record_key: record.record_key }, { limit: 2 });
        if (kept.length === 1 && Object.entries(record).every(([field, value]) => String(kept[0][field]) === String(value))) return;
        if (result.reason === 'conflict') throw new StudioStorageConflict();
        unavailable();
      }
      await bounded(records.slice(1), writePart);
      try { await writePart(records[0]); } // The unique head arbitrates concurrent writers; parts belong to their content hash.
      catch (error) {
        const recovered = await read<T>(collection, key, revision);
        if (recovered && JSON.stringify(recovered.value) === JSON.stringify(value)) return recovered;
        throw error;
      }
      const kept = await read<T>(collection, key, revision);
      if (!kept || JSON.stringify(kept.value) !== JSON.stringify(value)) invalid();
      return kept;
    },
  };
}
export async function studioJournal() {
  const { requireAuth } = await import('./auth');
  const user = await requireAuth();
  const config = nocodebackendConfiguration();
  if (!config) unavailable();
  return createStudioJournal(createNocodebackendClient(config), studioOwnerKey(user.id));
}
