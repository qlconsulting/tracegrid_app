import 'server-only';
import { randomUUID } from 'node:crypto';
import { assertCaller } from '../conductor/auth';
import type { Caller } from '../conductor/contracts';
import { PROTOCOL } from '../conductor/protocol';
import type { AtomicStore } from '../runtime/durable-store';
import type { Journal, RuntimeState } from '../runtime/persistence-types';
import { grantCalledTool } from '../runtime/call-grant';
import { RuntimeFailure } from '../runtime/contracts';
import { authorizeDestination } from '../runtime/network';
import { digest, validateArguments } from '../runtime/validation';
import { publicReaderTimeoutRevision } from './methodology';
import { reviewedPublicPageRead } from './public-read-contract';
import { agentMayUse, connectionScope } from '../tool-access';
import { browserSourceResponseSchema, savedBrowserSourceResponseSchema, SOURCE_BUDGET_MS, webBrowserOrder, type BrowserSourceResponse, type RetrievalSelection, type StoredSourceRetrieval } from './contracts';

export function sourceRecord(state: RuntimeState, caller: Caller, id: string) {
  assertCaller(caller);
  const record = state.sourceRetrievals?.find(item => item.id === id && item.caller.subject === caller.subject && item.caller.appId === caller.appId && item.caller.baseId === caller.baseId);
  if (!record) throw new RuntimeFailure('permission_denied', 'This source retrieval is unavailable to this caller.', 404);
  return record;
}
export function assertSourceSelection(state: RuntimeState, selection: RetrievalSelection) {
  const connection = state.connections.find(item => item.id === selection.connectionId);
  const tool = state.tools.find(item => item.id === selection.toolId);
  const agent = state.agents.find(item => item.id === selection.agentId);
  const grant = state.grants.find(item => item.agentId === selection.agentId && item.connectionId === selection.connectionId && item.toolId === selection.toolId && item.enabled);
  if (connection) authorizeDestination(connection.endpoint, state.approvedOrigins);
  if (!connection?.enabled || connection.health !== 'Connected' || !connection.lastCheckedAt || !tool?.available || (tool.effect !== 'read' && !reviewedPublicPageRead(connection,tool,selection.arguments)) || !agent?.enabled || !agentMayUse(connectionScope(connection),selection.agentId,state.toolAccess) || !grant || state.grants.some(item => item.agentId === selection.agentId && item.connectionId === selection.connectionId && item.toolId === selection.toolId && !item.enabled) || connection.revision !== selection.connectionRevision || tool.connectionId !== connection.id || tool.connectionRevision !== connection.revision || tool.schemaDigest !== selection.schemaDigest || digest(tool.inputSchema) !== selection.schemaDigest || grant.connectionRevision !== connection.revision || grant.schemaDigest !== tool.schemaDigest) throw new RuntimeFailure('permission_denied', 'The existing public-page grant, read contract, agent or connection is unavailable or changed.', 403);
  validateArguments(tool.inputSchema, selection.arguments);
}
function active(record: StoredSourceRetrieval, token: string) {
  if (record.token !== token || record.settled || Date.now() >= Date.parse(record.deadline)) throw new RuntimeFailure('timeout', 'Source recovery is settled or its execution lease expired. No replay is allowed.', 409);
}
export function projectedSource(state: RuntimeState, record: StoredSourceRetrieval): BrowserSourceResponse {
  // Saved records may carry an earlier version tag; projections always report the current one.
  const result = { ...structuredClone(record.response), protocol: PROTOCOL };
  if (!record.settled && record.activeTask && !result.attempts.some(item => item.provider === record.activeTask!.provider)) {
    const invocation = state.invocations.find(item => item.missionId === record.id && item.taskId === record.activeTask!.taskId && record.taskIds.includes(item.taskId));
    if (invocation) result.attempts.push({ provider: record.activeTask.provider, status: 'indeterminate', detail: 'A durable invocation reservation exists. Its final recovery outcome has not been committed; no provider will be retried.', connectionId: invocation.connectionId, toolId: invocation.toolId, agentId: invocation.agentId, taskId: invocation.taskId, invocationId: invocation.id, startedAt: invocation.startedAt });
  }
  const hadUncertainty = result.attempts.some(attempt => attempt.status === 'indeterminate');
  if (record.settled || Date.now() >= Date.parse(record.deadline)) {
    // A settled/expired request may have finished after its outer timeout. Read the
    // durable invocation; do not dispatch, rewrite history, or invent a completion.
    result.attempts = result.attempts.map(attempt => {
      if (attempt.status !== 'indeterminate') return attempt;
      const invocation = state.invocations.find(item => item.id === attempt.invocationId && item.missionId === record.id && item.taskId === attempt.taskId && item.agentId === attempt.agentId && item.connectionId === attempt.connectionId && item.toolId === attempt.toolId && item.startedAt === attempt.startedAt && record.taskIds.includes(item.taskId));
      if (!invocation?.finishedAt || !['failed', 'blocked'].includes(invocation.status)) return attempt;
      const detail = invocation.error?.message.slice(0, 1000) ?? 'The provider finished without readable source text.';
      if (!record.dispatchedTasks.includes(invocation.taskId)) return { provider: attempt.provider, status: 'unavailable' as const, detail, connectionId: invocation.connectionId, toolId: invocation.toolId, agentId: invocation.agentId, taskId: invocation.taskId };
      return { ...attempt, status: 'failed' as const, finishedAt: invocation.finishedAt, detail };
    });
    if (result.status === 'indeterminate' && hadUncertainty && !result.attempts.some(attempt => attempt.status === 'indeterminate')) {
      result.status = 'blocked';
      result.blockers = result.attempts.filter(attempt => attempt.detail).map(attempt => attempt.detail!).slice(-10);
      if (!result.blockers.length) result.blockers = ['The saved retrieval finished without readable source text.'];
      return savedBrowserSourceResponseSchema.parse(result);
    }
    if (record.settled) return result;
  }
  result.status = 'indeterminate'; result.blockers = ['Source recovery is in progress or interrupted. Recover this request ID to read its saved outcome; no invocation is replayed.'];
  return savedBrowserSourceResponseSchema.parse(result);
}
export function createSourceStore(journal: Journal, atomic: AtomicStore) {
  return {
    async sourceBegin(caller: Caller, requestId: string, bodyDigest: string, url: string) {
      assertCaller(caller); const id = `source_${randomUUID()}`; const now = new Date().toISOString();
      return atomic<{ acquired: boolean; record: StoredSourceRetrieval }>('source-retrieval-reserved', state => {
        if (state.conductorRuns?.some(item => item.caller.subject === caller.subject && item.run.requestId === requestId)) throw new RuntimeFailure('invalid_arguments', 'This request ID already belongs to a mission command.', 409);
        const existing = state.sourceRetrievals?.find(item => item.caller.subject === caller.subject && item.response.requestId === requestId);
        if (existing) { if (existing.bodyDigest !== bodyDigest) throw new RuntimeFailure('invalid_arguments', 'This request ID was already used with a different signed body.', 409); return { changed: false, value: { acquired: false, record: existing } }; }
        const record: StoredSourceRetrieval = { id, caller, bodyDigest, url, token: randomUUID(), createdAt: now, deadline: new Date(Date.now() + SOURCE_BUDGET_MS).toISOString(), settled: false, taskIds: [], agentIds: [], dispatchedTasks: [], response: { protocol: PROTOCOL, requestId, status: 'indeterminate', attempts: [], blockers: ['Source recovery has been reserved; its outcome is not yet available.'] } };
        (state.sourceRetrievals ??= []).push(record); return { value: { acquired: true, record }, entityKey: `${caller.subject}:${requestId}` };
      });
    },
    async sourceNativeReserve(caller: Caller, id: string, token: string, datasetId: string) {
      return atomic('native-source-reserved', state => {
        const record = sourceRecord(state, caller, id); active(record, token);
        if (record.nativeJob || record.taskIds.length || record.activeTask) throw new RuntimeFailure('permission_denied', 'This source already has a reserved operation. Read its saved result.', 409);
        record.nativeJob = { datasetId, reservedAt: new Date().toISOString() };
        record.response.native = { status: 'unconfirmed' };
        return { value: undefined };
      });
    },
    async sourceDirectFallbackReserve(caller:Caller,id:string,snapshotId:string|undefined,reason:string){
      return atomic('source-direct-fallback-reserved',state=>{
        const record=sourceRecord(state,caller,id);
        if(!record.nativeJob||record.nativeJob.snapshotId!==snapshotId||record.taskIds.length)throw new RuntimeFailure('permission_denied','Direct reading does not match the saved source.',409);
        if(record.settled||record.directFallback)return {changed:false,value:false};
        record.directFallback={reservedAt:new Date().toISOString(),reason};
        record.response={...record.response,native:{status:'error'},status:'indeterminate',blockers:[reason,'The public-page reader is checking this same URL.']};
        return {value:true};
      });
    },
    async sourceNativeSnapshot(caller: Caller, id: string, token: string, snapshotId: string) {
      return atomic('native-source-snapshot', state => {
        const record = sourceRecord(state, caller, id);
        if (record.token !== token || !record.nativeJob || record.nativeJob.snapshotId && record.nativeJob.snapshotId !== snapshotId) throw new RuntimeFailure('permission_denied', 'The native source reservation changed.', 409);
        record.nativeJob.snapshotId = snapshotId; record.response.native = { status: 'pending' };
        return { value: undefined };
      });
    },
    async sourceNativeCheckpoint(caller: Caller, id: string, snapshotId: string, response: BrowserSourceResponse, settled: boolean) {
      const checked = browserSourceResponseSchema.parse(response);
      return atomic('native-source-completed', state => {
        const record = sourceRecord(state, caller, id);
        if (record.nativeJob?.snapshotId !== snapshotId || record.response.requestId !== checked.requestId || record.taskIds.length || checked.attempts.length || checked.source && checked.source.url !== record.url) throw new RuntimeFailure('permission_denied', 'The native source result does not match its reservation.', 409);
        if (record.directFallback || record.settled && record.response.status !== 'indeterminate') return { changed: false, value: record.response };
        record.response = checked; record.settled = settled; return { value: checked };
      });
    },
    async sourceRead(caller: Caller, id: string) {
      const state=(await journal.head()).state;const record=sourceRecord(state,caller,id);
      // Recover a fully persisted success after interruption between invocation completion and the final checkpoint. This performs no dispatch or write.
      const uncertain=record.response.attempts.findLast(item=>item.status==='indeterminate');
      const task=record.activeTask??(uncertain?.taskId?{provider:uncertain.provider,taskId:uncertain.taskId}:undefined);const invocation=(!record.settled||record.response.status==='indeterminate')&&task&&record.taskIds.includes(task.taskId)&&record.dispatchedTasks.includes(task.taskId)?state.invocations.find(item=>item.missionId===record.id&&item.taskId===task.taskId&&item.status==='succeeded'&&item.finishedAt&&Date.parse(item.finishedAt)<=Date.parse(record.deadline)):undefined;
      if(invocation&&task){const completion=(await journal.completions(invocation.id))[0];const source=(completion?.invocation.result as {source?:unknown}|undefined)?.source;const recovered=browserSourceResponseSchema.safeParse({...record.response,status:'retrieved',blockers:[],source,attempts:[...record.response.attempts.filter(item=>item.provider!==task.provider),{provider:task.provider,status:'succeeded',connectionId:invocation.connectionId,toolId:invocation.toolId,agentId:invocation.agentId,taskId:invocation.taskId,invocationId:invocation.id,startedAt:invocation.startedAt,finishedAt:invocation.finishedAt}]});if(recovered.success&&recovered.data.source?.url===record.url)return recovered.data;}
      return projectedSource(state,record);
    },
    async sourceResult(caller: Caller, id: string, invocationId: string) {
      const state=(await journal.head()).state;const record=sourceRecord(state,caller,id);const invocation=state.invocations.find(item=>item.id===invocationId&&item.missionId===id&&record.taskIds.includes(item.taskId));
      if(!invocation)throw new RuntimeFailure('permission_denied','The invocation does not belong to this source retrieval.',403);
      const completion=(await journal.completions(invocationId))[0];if(!completion)throw new RuntimeFailure('audit_unavailable','The source completion record is unavailable; no replay is allowed.',503);
      return completion.invocation.result;
    },
    async sourceTask(caller: Caller, id: string, token: string, selection: RetrievalSelection) {
      const taskId = randomUUID();
      return atomic('source-retrieval-task', state => {
        const record = sourceRecord(state, caller, id); active(record, token); grantCalledTool(state, selection.agentId, selection.connectionId, selection.toolId); assertSourceSelection(state, selection);
        if (record.activeTask || record.response.attempts.length >= webBrowserOrder.length || selection.provider !== webBrowserOrder[record.response.attempts.length] || record.response.attempts.some(item => ['succeeded', 'indeterminate'].includes(item.status))) throw new RuntimeFailure('permission_denied', 'Source recovery cannot replay, reorder or extend its provider attempts.', 409);
        const connection=state.connections.find(item=>item.id===selection.connectionId)!;
        const tool=state.tools.find(item=>item.id===selection.toolId)!;
        const methodology=selection.provider==='rtrvr'&&reviewedPublicPageRead(connection,tool,selection.arguments)?publicReaderTimeoutRevision:undefined;
        state.tasks.push({ id: taskId, missionId: id, agentId: selection.agentId, connectionId: selection.connectionId, toolId: selection.toolId, arguments: selection.arguments, ...(methodology?{methodology}:{}), purpose: 'source-retrieval', writeApproval: null, status: 'queued' });
        record.activeTask = { ...selection, taskId }; record.taskIds.push(taskId); record.agentIds = [...new Set([...record.agentIds, selection.agentId, 'a1'])];
        return { value: taskId, entityKey: taskId };
      });
    },
    async sourceDispatched(caller: Caller, id: string, token: string, taskId: string) {
      await atomic('source-retrieval-dispatch', state => {
        const record = sourceRecord(state, caller, id); active(record, token);
        if (record.activeTask?.taskId !== taskId || record.dispatchedTasks.includes(taskId)) throw new RuntimeFailure('permission_denied', 'A source invocation cannot dispatch more than once.', 409);
        assertSourceSelection(state, record.activeTask);
        const task = state.tasks.find(item => item.id === taskId); const invocation = state.invocations.find(item => item.taskId === taskId && item.status === 'running');
        if (!task || digest(task.arguments) !== digest(record.activeTask.arguments) || !invocation?.learningReview) throw new RuntimeFailure('permission_denied', 'The source arguments or mandatory learning reservation changed.', 409);
        record.activeTask.dispatchedAt = new Date().toISOString(); record.dispatchedTasks.push(taskId); return { value: undefined };
      });
    },
    async sourceCheckpoint(caller: Caller, id: string, token: string, response: BrowserSourceResponse, settled: boolean) {
      const checked = browserSourceResponseSchema.parse(response);
      const success = checked.attempts.find(item => item.status === 'succeeded');
      const completion = success ? (await journal.completions(success.invocationId))[0] : undefined;
      if (success && (!completion || completion.invocation.status !== 'succeeded' || digest((completion.invocation.result as { source?: unknown })?.source) !== digest(checked.source))) throw new RuntimeFailure('audit_unavailable', 'The retrieved text has no matching durable provider result.', 503);
      return atomic('source-retrieval-checkpoint', state => {
        const record = sourceRecord(state, caller, id);
        if (record.token !== token || record.settled || checked.requestId !== record.response.requestId) throw new RuntimeFailure('permission_denied', 'The retrieval reservation changed.', 409);
        for (const attempt of checked.attempts.filter(item => item.status !== 'unavailable')) {
          const invocation = state.invocations.find(item => item.id === attempt.invocationId && item.missionId === id && item.taskId === attempt.taskId && item.connectionId === attempt.connectionId && item.toolId === attempt.toolId && item.agentId === attempt.agentId && item.startedAt === attempt.startedAt);
          if (!invocation || !record.taskIds.includes(invocation.taskId) || attempt.status !== 'indeterminate' && (!record.dispatchedTasks.includes(invocation.taskId) || invocation.finishedAt !== attempt.finishedAt) || attempt.status === 'succeeded' && invocation.status !== 'succeeded' || attempt.status === 'failed' && !['failed', 'blocked'].includes(invocation.status)) throw new RuntimeFailure('audit_unavailable', 'Browser attempt provenance does not match the saved invocation.', 503);
        }
        if (checked.source && checked.source.url !== record.url) throw new RuntimeFailure('audit_unavailable', 'Retrieved content does not match the requested URL.', 503);
        record.response = checked; record.settled = settled; record.activeTask = undefined; return { value: checked };
      });
    },
  };
}
