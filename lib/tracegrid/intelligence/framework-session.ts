import 'server-only';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import type { NocodebackendClient, NocodebackendRow } from '../runtime/nocodebackend';
import { NCB_JOURNAL_UNAVAILABLE } from '../runtime/nocodebackend-journal';
import type { FrameworkDictionary } from './framework-types';

const TABLE = 'runtime_journal';
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const unavailable = () => new Error('This session’s framework references are incomplete or still loading. An administrator can review the saved receipt.');
/** Immutable, session-scoped snapshots survive server restarts; the unique claim prevents repeated Teable loads. */
export function createFrameworkSessionStore(client: NocodebackendClient) {
  async function rows(scope: string, filters: Record<string, string>, page = 1, limit = 100) {
    const result = await client.readRows(TABLE, { ...filters, entity_key: scope }, { fresh: true, limit, page, sort: 'part_index', order: 'asc' });
    if (!result.ok) throw new Error(NCB_JOURNAL_UNAVAILABLE);
    if (result.rows.some(row => row.entity_key !== scope || Object.entries(filters).some(([key, value]) => String(row[key]) !== value))) throw unavailable();
    return result.rows;
  }
  async function open(scope: string, head: NocodebackendRow): Promise<FrameworkDictionary> {
    let manifest: { state: string; group: string; sha: string; parts: number };
    try { manifest = JSON.parse(String(head.state_part)); } catch { throw unavailable(); }
    if (manifest.state !== 'ready' || !/^[a-f0-9]{64}$/.test(manifest.group) || !/^[a-f0-9]{64}$/.test(manifest.sha) || !Number.isSafeInteger(manifest.parts) || manifest.parts < 1 || manifest.parts > 6000) throw unavailable();
    const pieces: NocodebackendRow[] = [];
    for (let page = 1; pieces.length < manifest.parts; page++) {
      const batch = await rows(scope, { group_key: manifest.group, record_kind: 'framework-part' }, page);
      if (!batch.length || batch.length > 100) throw unavailable();
      pieces.push(...batch);
      if (pieces.length > manifest.parts) throw unavailable();
    }
    const parts = new Map<number, string>();
    for (const row of pieces) {
      const index = Number(row.part_index);
      if (!Number.isInteger(index) || index < 0 || index >= manifest.parts || parts.has(index) || Number(row.part_count) !== manifest.parts || Number(row.revision) !== 1 || typeof row.state_part !== 'string' || row.state_part.length > 240) throw unavailable();
      parts.set(index, row.state_part);
    }
    if (parts.size !== manifest.parts) throw unavailable();
    try {
      const encoded = Array.from({ length: manifest.parts }, (_, index) => parts.get(index)).join('');
      if (hash(encoded) !== manifest.sha) throw unavailable();
      const value = JSON.parse(gunzipSync(Buffer.from(encoded, 'base64'), { maxOutputLength: 8 * 1024 * 1024 }).toString());
      if (value.revision !== 'framework-reference-v1' || !Array.isArray(value.baselines) || !Array.isArray(value.records) || !Array.isArray(value.awaitingActivation)) throw unavailable();
      return value;
    } catch { throw unavailable(); }
  }
  return {
    async get(identity: string, load: () => Promise<FrameworkDictionary>): Promise<FrameworkDictionary> {
      const scope = hash(`framework-reference-v1:${identity}`), key = `framework-session:${scope}`;
      const filters = { record_key: key, record_kind: 'framework-session' };
      const existing = await rows(scope, filters, 1, 2);
      if (existing.length > 1) throw unavailable();
      if (existing[0]) return open(scope, existing[0]);
      const claim = await client.insert(TABLE, { record_key: key, group_key: scope, entity_key: scope, operation: 'framework-session', revision: 1, part_index: 0, part_count: 1, record_kind: 'framework-session', state_part: '{"state":"loading"}' });
      // Read recovery only. An uncertain or refused claim never triggers another write or another Teable load.
      const found = await rows(scope, filters, 1, 2);
      if (found.length !== 1) throw unavailable();
      if (!claim.ok) return open(scope, found[0]);
      const head = found[0];
      try {
        const value = await load();
        const json = JSON.stringify(value);
        if (Buffer.byteLength(json) > 8 * 1024 * 1024) throw unavailable();
        const encoded = gzipSync(json).toString('base64'), sha = hash(encoded), group = hash(`${scope}:${sha}`);
        const pieces = encoded.match(/.{1,240}/g)!;
        if (pieces.length > 6000) throw unavailable();
        const records = pieces.map((state_part, part_index) => ({ record_key: `framework-part:${group}:${part_index}`, group_key: group, entity_key: scope, operation: 'framework-snapshot', revision: 1, part_index, part_count: pieces.length, record_kind: 'framework-part', state_part }));
        for (let index = 0; index < records.length; index += 100) if (!await client.insertMany(TABLE, records.slice(index, index + 100))) throw unavailable();
        const state_part = JSON.stringify({ state: 'ready', group, sha, parts: pieces.length });
        if (state_part.length > 240 || !await client.update(TABLE, head.id, { state_part })) throw unavailable();
        const saved = await rows(scope, filters, 1, 2);
        if (saved.length !== 1 || saved[0].state_part !== state_part) throw unavailable();
        return await open(scope, saved[0]);
      } catch (error) {
        // The loading marker also blocks a repeat if this final state cannot be saved.
        await client.update(TABLE, head.id, { state_part: '{"state":"failed"}' });
        throw error;
      }
    },
  };
}
