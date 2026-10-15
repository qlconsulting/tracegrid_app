import 'server-only';
import { randomUUID } from 'node:crypto';
import { getConfig } from '@/lib/request';
import { createDispatchCoordinator } from '../runtime/dispatch-coordination';
import { takeTeableSlot } from '../runtime/teable-budget';
import type { Connection, DispatchContext, ToolDefinition } from '../runtime/contracts';
import type { NocodebackendClient } from '../runtime/nocodebackend';
import { frameworkSchema, type FrameworkPage } from './framework-catalog';

/** Every page has its own confirmed pre-dispatch receipt, actual HTTP outcome and confirmed finalization. */
export function createFrameworkPageReader(client: NocodebackendClient, owner: string, session: string, options: {
  fetch?: typeof fetch; credentials?: () => { baseUrl: string; token: string } | Promise<{ baseUrl: string; token: string }>; slot?: typeof takeTeableSlot;
} = {}): FrameworkPage {
  let blocked = false;
  const send = options.fetch ?? fetch, credentials = options.credentials ?? getConfig, slot = options.slot ?? takeTeableSlot;
  return async input => {
    const table = Object.values(frameworkSchema).find(table => table.tableId === input.tableId);
    if (!table || input.take !== 100 || input.skip < 0 || input.skip % 100 || ![table.activeView, ...(table === frameworkSchema.versions ? [table.curationView] : [])].includes(input.viewId)) throw new Error('Invalid framework reference read.');
    if (blocked) throw new Error('Framework audit finalization needs administrator review.');
    await slot();
    const writes: { table: string; method: string; ok: boolean }[] = [];
    const checked: NocodebackendClient = {
      ...client,
      async create(table, value) { const result = await client.create(table, value); writes.push({ table, method: 'create', ok: result.ok && Number.isSafeInteger(result.id) && Number(result.id) > 0 }); return result; },
      async update(table, id, value) { const ok = await client.update(table, id, value); writes.push({ table, method: 'update', ok }); return ok; },
      async remove(table, id) { const result = await client.remove(table, id); writes.push({ table, method: 'remove', ok: result !== 'failed' }); return result; },
    };
    const coordinator = createDispatchCoordinator(checked);
    const operation = `framework-read:${input.tableId}:${input.skip}`;
    const lease = await coordinator.acquire({
      connection: { id: 'teable', providerId: 'teable', kind: 'api', revision: 1 } as Connection,
      tool: { schemaDigest: operation } as ToolDefinition,
      dispatch: { invocationId: randomUUID(), missionId: 'api-call', taskId: operation, agentId: 'api-call', ownerId: owner, workspaceSessionId: session, deadlineAt: Date.now() + 60000 } as DispatchContext,
      signal: AbortSignal.timeout(60000),
    });
    if (!lease || writes.some(write => !write.ok)) { blocked = true; throw new Error('Framework request was not recorded. Nothing was sent.'); }
    let status: number | undefined, failure: unknown, result: Awaited<ReturnType<FrameworkPage>> | undefined;
    try {
      const { baseUrl, token } = await credentials();
      const url = new URL(`${baseUrl.replace(/\/$/, '')}/api/table/${input.tableId}/record`);
      for (const [key, value] of Object.entries({ viewId: input.viewId, take: 100, skip: input.skip, fieldKeyType: 'id' })) url.searchParams.set(key, String(value));
      const response = await send(url, { method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Accept-Encoding': 'identity' } });
      status = response.status;
      if (!response.ok) { await response.body?.cancel(); throw new Error('Framework reference storage did not accept the read.'); }
      const body = await response.text();
      if (Buffer.byteLength(body) > 8 * 1024 * 1024) throw new Error('Framework page exceeded its size bound.');
      result = JSON.parse(body);
      if (!Array.isArray(result?.records) || result.records.length > 100) throw new Error('Framework page was invalid.');
    } catch (error) { failure = error; }
    const before = writes.length;
    await coordinator.release(lease, {
      outcome: failure ? status === undefined ? 'uncertain' : status === 429 ? 'rate_limited' : 'failed' : 'succeeded',
      ...(status === undefined ? {} : { httpStatus: status }), ...(failure ? { failureCode: status === undefined ? 'transport_unconfirmed' : 'framework_read_failed' } : {}),
    });
    const final = writes.slice(before);
    if (final.some(write => !write.ok) || !final.some(write => write.table === 'api_attempts' && write.method === 'create') || !final.some(write => write.table === 'api_jobs' && write.method === 'update')) {
      blocked = true; throw new Error('Framework audit finalization needs administrator review. The request is not repeated.');
    }
    if (failure) throw new Error('Framework references are unavailable. The recorded request is not repeated.');
    return result!;
  };
}
