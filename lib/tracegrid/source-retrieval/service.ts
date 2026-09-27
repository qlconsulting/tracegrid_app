import 'server-only';
import type { createDurableStore } from '../runtime/durable-store';
import { createAgentRuntime } from '../runtime/engine';
import { RuntimeFailure, type Identity, type ToolAdapter } from '../runtime/contracts';
import { deadline, safeFailure, sanitize } from '../runtime/sanitize';
import type { Caller } from '../conductor/contracts';
import { SOURCE_BUDGET_MS, SOURCE_INVOCATION_MS, webBrowserOrder, type BrowserAttempt, type BrowserSourceResponse, type RetrievedSource } from './contracts';
import { inspectPublicSource, publicSourceUrl } from './url';
import { parseBrowserPage, selectPublicReader, UnreadablePage } from './readers';
import { sourceRecord } from './store';
import { retrievePublicSource, RecoverableSourceError } from './direct';

type Store = ReturnType<typeof createDurableStore>;
export function createSourceRetrievalService({ store, adapters, inspect = inspectPublicSource, select = selectPublicReader, parse = parseBrowserPage, direct = retrievePublicSource, invocationMs = SOURCE_INVOCATION_MS }: {
  store: Store; adapters: Record<'mcp' | 'api' | 'managed', ToolAdapter>;
  /** Server-only injection for controlled contract tests; never supplied by a request. */
  direct?: typeof retrievePublicSource;
  inspect?: typeof inspectPublicSource; select?: typeof selectPublicReader; parse?: typeof parseBrowserPage; invocationMs?: number;
}) {
  async function retrieve(caller: Caller, requestId: string, bodyDigest: string, value: string, directFirst = false): Promise<BrowserSourceResponse> {
    let normalized = ''; let urlError: unknown;
    try { normalized = publicSourceUrl(value).href; } catch (error) { urlError = error; }
    const begun = await store.sourceBegin(caller, requestId, bodyDigest, normalized);
    if (!begun.acquired) return store.sourceRead(caller, begun.record.id);
    const record = begun.record; const { id, token } = record;
    let response: BrowserSourceResponse = { ...record.response, attempts: [], blockers: [] };
    const signal = AbortSignal.timeout(Math.min(SOURCE_BUDGET_MS, Math.max(1, Date.parse(record.deadline) - Date.now())));
    const save = (settled: boolean) => store.sourceCheckpoint(caller, id, token, response, settled);
    if (urlError) { response.status = 'blocked'; response.blockers = [safeFailure(urlError).message.slice(0, 1000)]; return await save(true); }
    try {
      if (directFirst) {
        try {
          const source = await direct(normalized, { signal });
          response = { ...response, status: 'retrieved', source, direct: { status: 'retrieved' } };
        } catch (error) {
          if (!(error instanceof RecoverableSourceError)) {
            response = { ...response, status: 'blocked', direct: { status: 'rejected' }, blockers: [safeFailure(error).message.slice(0, 1000)] };
            return await save(true);
          }
          response.direct = { status: 'unreadable', detail: error.message.slice(0, 1000) };
          await save(false);
        }
        if (response.source) return await save(true);
      }
      for (const provider of webBrowserOrder) {
        signal.throwIfAborted();
        const state = await store.conductorSnapshot(caller);
        let selection = select(state, provider, normalized);
        if (typeof selection === 'string') {
          response.attempts.push({ provider, status: 'unavailable', detail: selection.slice(0, 1000) });
          response.blockers.push(selection.slice(0, 1000)); await save(false); continue;
        }
        // Validate DNS and every HTTP redirect before creating a provider task.
        const destination = await inspect(normalized, signal);
        selection = select(await store.conductorSnapshot(caller), provider, destination.resolvedUrl);
        if (typeof selection === 'string') {
          response.attempts.push({ provider, status: 'unavailable', detail: selection.slice(0, 1000) }); response.blockers.push(selection.slice(0, 1000)); await save(false); continue;
        }
        const taskId = await store.sourceTask(caller, id, token, selection);
        const actor: Identity = { subject: caller.subject, email: '', role: 'worker', missionId: id, taskId };
        let dispatched = false;
        const guarded = Object.fromEntries(Object.entries(adapters).map(([kind, adapter]) => [kind, {
          check: adapter.check,
          async execute(connection, tool, args, permit) {
            try {
              const output = await adapter.execute(connection, tool, args, { ...permit, beforeDispatch: async () => {
                const checked = await inspect(normalized, permit.signal);
                if (checked.resolvedUrl !== destination.resolvedUrl) throw new RuntimeFailure('destination_blocked', 'The source redirect destination changed before dispatch.', 400);
                await permit.beforeDispatch(); await store.sourceDispatched(caller, id, token, taskId); dispatched = true;
              } });
              if (!dispatched) throw new RuntimeFailure('timeout', 'The adapter did not confirm its dispatch reservation. Reconcile before any new attempt.', 504);
              const source = await parse(sanitize(output.data, output.secretValues), normalized, destination.resolvedUrl, undefined, provider);
              permit.signal.throwIfAborted(); signal.throwIfAborted();
              return { ...output, data: { source } };
            } catch (error) {
              if (!dispatched || error instanceof UnreadablePage) throw error;
              if (error instanceof RuntimeFailure && ['authentication_required', 'permission_denied', 'destination_blocked'].includes(error.code)) throw error;
              const confirmed = error instanceof RuntimeFailure && (error.message === 'The MCP tool returned isError=true. The task was not successful.' || error.message === 'The provider returned an explicit operation failure.' || /^The API operation returned HTTP 4\d\d\.$/.test(error.message));
              if (confirmed) throw error;
              throw new RuntimeFailure('timeout', 'The browser provider outcome could not be confirmed. No retry or second provider was dispatched.', 504);
            }
          },
        } satisfies ToolAdapter])) as Record<'mcp' | 'api' | 'managed', ToolAdapter>;
        const remaining = Math.min(invocationMs, SOURCE_INVOCATION_MS, Date.parse(record.deadline) - Date.now());
        if (remaining <= 0) throw new RuntimeFailure('timeout', 'Source recovery exhausted its execution budget.', 504);
        let failure: unknown;
        try { await deadline(createAgentRuntime({ store, adapters: guarded, identity: { authenticate: async () => actor }, timeoutMs: remaining, signal }).execute(taskId), remaining); }
        catch (error) { failure = error; }
        const latest = await store.conductorSnapshot(caller); const saved = sourceRecord(latest, caller, id);
        const invocation = latest.invocations.find(item => item.taskId === taskId);
        // A transport/learning flush timeout does not erase an already committed terminal outcome.
        const completed = invocation?.finishedAt && ['succeeded', 'failed', 'blocked'].includes(invocation.status);
        if ((!completed && failure && ['audit_unavailable', 'timeout', 'storage_unavailable'].includes(safeFailure(failure).code)) || invocation?.status === 'running' || invocation?.status === 'indeterminate') {
          if (invocation) response.attempts.push({ provider, status: 'indeterminate', detail: 'The reserved provider outcome is uncertain. No further provider will run.', connectionId: invocation.connectionId, toolId: invocation.toolId, agentId: invocation.agentId, taskId, invocationId: invocation.id, startedAt: invocation.startedAt });
          response.status = 'indeterminate'; response.blockers = ['Reconcile this existing request and invocation before any new recovery.']; return await save(true);
        }
        if (!invocation || !saved.dispatchedTasks.includes(taskId)) {
          const detail = (invocation?.error?.message ?? (failure ? safeFailure(failure).message : 'Provider dispatch prerequisites were not satisfied.')).slice(0, 1000);
          response.attempts.push({ provider, status: 'unavailable', detail, connectionId: selection.connectionId, toolId: selection.toolId, agentId: selection.agentId, taskId }); response.blockers.push(detail); await save(false); continue;
        }
        const attempt: BrowserAttempt = { provider, status: invocation.status === 'succeeded' ? 'succeeded' : 'failed', connectionId: invocation.connectionId, toolId: invocation.toolId, agentId: invocation.agentId, taskId, invocationId: invocation.id, startedAt: invocation.startedAt, finishedAt: invocation.finishedAt!, ...(invocation.error ? { detail: invocation.error.message.slice(0, 1000) } : {}) };
        response.attempts.push(attempt);
        if (invocation.status === 'succeeded') {
          // Replay reads the durable completion, never regenerates or re-scrapes content.
          const source = (await store.sourceResult(caller,id,invocation.id) as { source: RetrievedSource }).source;
          response = { ...response, status: 'retrieved', blockers: [], source }; return await save(true);
        }
        if (signal.aborted || ['destination_blocked', 'permission_denied', 'learning_unavailable', 'learning_conflict', 'approval_required'].includes(invocation.error?.code ?? '')) {
          response.status = 'blocked'; response.blockers.push(invocation.error?.message.slice(0, 1000) ?? 'The retrieval budget ended after the saved provider outcome.'); return await save(true);
        }
        await save(false);
      }
      response.status = response.attempts.length === webBrowserOrder.length && response.attempts.every(item => item.status === 'failed') ? 'failed' : 'blocked';
      if (response.status === 'blocked' && !response.blockers.length) response.blockers = ['No authorized public-page reader could complete recovery.'];
      return await save(true);
    } catch (error) {
      const failure = safeFailure(error); const current = await store.sourceRead(caller, id);
      if(current.status==='retrieved')return current;
      const uncertain = current.attempts.some(item => item.status === 'indeterminate') || ['timeout', 'audit_unavailable', 'storage_unavailable'].includes(failure.code);
      response = { ...response, ...(uncertain ? { attempts: current.attempts } : {}), status: uncertain ? 'indeterminate' : 'blocked', blockers: [failure.message.slice(0, 1000)] }; delete response.source;
      try { return await save(true); } catch { return store.sourceRead(caller, id); }
    }
  }
  return { retrieve, retrievePublic: (caller: Caller, requestId: string, bodyDigest: string, value: string) => retrieve(caller, requestId, bodyDigest, value, true) };
}
