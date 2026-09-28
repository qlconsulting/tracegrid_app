import 'server-only';
import type { createDurableStore } from '../runtime/durable-store';
import type { Caller } from '../conductor/contracts';
import { safeFailure } from '../runtime/sanitize';
import { publicSourceUrl, resolvePublicSource } from './url';
import { retrievePublicSource } from './direct';
import { createNativeScraper, nativeScrapeSource, NativeScrapeRejected } from './native-scraper';
import type { BrowserSourceResponse, StoredSourceRetrieval } from './contracts';

/** Intake has no adapter, MCP catalog, tool grant, task or mission-execution dependency. */
export function createNativeSourceRetrievalService({ store, native = createNativeScraper(), direct = retrievePublicSource, resolve = resolvePublicSource }: {
  store: ReturnType<typeof createDurableStore>;
  native?: ReturnType<typeof createNativeScraper>;
  direct?: typeof retrievePublicSource;
  resolve?: typeof resolvePublicSource;
}) {
  async function poll(caller: Caller, record: StoredSourceRetrieval, signal: AbortSignal) {
    const snapshotId = record.nativeJob!.snapshotId!;
    let response: BrowserSourceResponse = { ...record.response, attempts: [], blockers: [] };
    try {
      const result = await native.poll(snapshotId, signal);
      if (result.status === 'pending') return store.sourceNativeCheckpoint(caller, record.id, snapshotId, { ...response, status: 'indeterminate', native: { status: 'pending' }, blockers: ['The source is still processing. Check this saved retrieval; no new scrape will start.'] }, false);
      if (result.status === 'error') response = { ...response, status: 'blocked', native: { status: 'error' }, blockers: ['Native extraction could not read this public source. Paste readable text or upload a document.'] };
      else response = { ...response, status: 'retrieved', native: { status: 'ready' }, direct: { status: 'retrieved' }, source: nativeScrapeSource(result.data, record.url) };
      return await store.sourceNativeCheckpoint(caller, record.id, snapshotId, response, true);
    } catch (error) {
      const failure = safeFailure(error);
      if (failure.code === 'invalid_arguments') return store.sourceNativeCheckpoint(caller, record.id, snapshotId, { ...record.response, status: 'blocked', native: { status: 'error' }, blockers: [failure.message], attempts: [] }, true);
      // Polling may be repeated, but the billed trigger is never retried.
      return { ...record.response, status: 'indeterminate' as const, native: { status: 'pending' as const }, blockers: ['The saved source job is not yet confirmed. Check its result again; no new scrape was started.'] };
    }
  }
  async function retrievePublic(caller: Caller, requestId: string, bodyDigest: string, value: string): Promise<BrowserSourceResponse> {
    const url = publicSourceUrl(value);
    const begun = await store.sourceBegin(caller, requestId, bodyDigest, url.href);
    const record = begun.record;
    const signal = AbortSignal.timeout(45000);
    if (!begun.acquired) {
      if (record.nativeJob?.snapshotId && (!record.settled || record.response.status === 'indeterminate')) return poll(caller, record, signal);
      return store.sourceRead(caller, record.id);
    }
    let reserved = false;
    try {
      // DNS/address validation precedes all native submissions. No sessions,
      // credentials, discovery modes or follow-up links enter the scraper body.
      await resolve(url);
      const dataset = await native.dataset(url, signal);
      if (dataset) {
        await store.sourceNativeReserve(caller, record.id, record.token, dataset); reserved = true;
        const snapshotId = await native.start(dataset, url.href, signal);
        await store.sourceNativeSnapshot(caller, record.id, record.token, snapshotId);
        record.nativeJob = { datasetId: dataset, reservedAt: new Date().toISOString(), snapshotId };
        return poll(caller, record, signal);
      }
      const source = await direct(url.href, { signal });
      return store.sourceCheckpoint(caller, record.id, record.token, { ...record.response, status: 'retrieved', direct: { status: 'retrieved' }, source, attempts: [], blockers: [] }, true);
    } catch (error) {
      const uncertain = reserved && !(error instanceof NativeScrapeRejected);
      const response: BrowserSourceResponse = { ...record.response, status: uncertain ? 'indeterminate' : 'blocked', attempts: [], blockers: [uncertain ? 'The source submission outcome is unconfirmed. The original request is retained and will not be submitted again.' : safeFailure(error).message.slice(0, 1000)], ...(reserved ? { native: { status: uncertain ? 'unconfirmed' : 'error' } } : { direct: { status: 'rejected' } }) };
      try { return await store.sourceCheckpoint(caller, record.id, record.token, response, true); }
      catch { return store.sourceRead(caller, record.id); }
    }
  }
  return { retrievePublic, retrieve: retrievePublic };
}
