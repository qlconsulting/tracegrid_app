import { SOURCE_TEXT_LIMIT, sourceCoverageSchema } from '../intake/source-content';
import { z } from 'zod';
import type { Caller } from '../conductor/contracts';
import { PROTOCOL } from '../conductor/protocol';

const id = z.string().min(1).max(200);
export const browserAttemptSchema = z.object({
  provider: z.enum(['notte', 'rtrvr', 'search1api', 'customjs']), status: z.enum(['succeeded', 'failed', 'unavailable', 'indeterminate']),
  detail: z.string().max(1000).optional(), connectionId: id.optional(), toolId: id.optional(), agentId: id.optional(), taskId: id.optional(), invocationId: id.optional(),
  startedAt: z.string().datetime().optional(), finishedAt: z.string().datetime().optional(),
}).strict().superRefine((attempt, ctx) => {
  if (attempt.status !== 'unavailable' && (!attempt.connectionId || !attempt.toolId || !attempt.agentId || !attempt.taskId || !attempt.invocationId || !attempt.startedAt)) ctx.addIssue({ code: 'custom', message: 'Executed retrieval requires persisted invocation provenance.' });
  if (['succeeded', 'failed'].includes(attempt.status) && !attempt.finishedAt) ctx.addIssue({ code: 'custom', message: 'A finished invocation requires its completion time.' });
  if (attempt.status === 'unavailable' && (attempt.invocationId || attempt.startedAt || attempt.finishedAt)) ctx.addIssue({ code: 'custom', message: 'An unavailable provider was not executed.' });
});
/** Browser readers first, then independent single-page extraction capabilities. */
export const webBrowserOrder = ['rtrvr', 'notte', 'search1api', 'customjs'] as const;
function orderedAttempts(order: readonly (typeof webBrowserOrder[number])[]) {
  return z.array(browserAttemptSchema).max(order.length).superRefine((items, ctx) => {
    if (items.some((item, index) => item.provider !== order[index]) || items.slice(0, -1).some(item => ['succeeded', 'indeterminate'].includes(item.status))) ctx.addIssue({ code: 'custom', message: 'Providers run once in order; success or uncertainty stops recovery.' });
  });
}
const attempts = orderedAttempts(webBrowserOrder);
export const retrievalParticipantSchema = browserAttemptSchema.innerType().pick({ status:true, agentId:true, invocationId:true, startedAt:true, finishedAt:true });
export const browserProvenanceSchema = z.object({ requestId: z.string().uuid(), attempts: attempts.default([]), receipt: z.string().regex(/^[a-f0-9]{64}$/).optional(), participants: z.array(retrievalParticipantSchema).max(4).optional() }).strict().superRefine((value,ctx)=>{
  const valid=value.receipt ? value.attempts.length===0 && Boolean(value.participants?.length) : !value.participants && value.attempts.length>=1 && value.attempts.at(-1)?.status==='succeeded' && value.attempts.filter(item=>item.status==='succeeded').length===1;
  if(!valid)ctx.addIssue({code:'custom',message:'Source provenance requires a saved receipt or one successful retrieval.'});
});
export const retrievedSourceSchema = z.object({
  name: z.string().trim().min(1).max(300), text: z.string().trim().min(20).max(SOURCE_TEXT_LIMIT), coverage: sourceCoverageSchema.optional(), url: z.string().url(), resolvedUrl: z.string().url(), retrievedAt: z.string().datetime(),
  mimeType: z.string().max(150).optional(), publishedAt: z.string().datetime().optional(), pageType: z.enum(['article', 'collection', 'page', 'document', 'text']).optional(),
}).strict();
function sourceResponseSchema(attempts: ReturnType<typeof orderedAttempts>) { return z.object({
  protocol: z.literal(PROTOCOL), requestId: z.string().uuid(), status: z.enum(['retrieved', 'failed', 'blocked', 'indeterminate']),
  // reader: which system reader ran the job — the Teable native scraper (default) or TubeOnAI for media links (owner direction, 2026-10-16).
  native: z.object({ status: z.enum(['pending', 'ready', 'error', 'unconfirmed']), reader: z.enum(['native', 'tubeon']).optional() }).strict().optional(),
  direct: z.object({ status: z.enum(['retrieved', 'unreadable', 'rejected']), detail: z.string().max(1000).optional() }).strict().optional(),
  attempts, blockers: z.array(z.string().min(1).max(1000)).max(10), source: retrievedSourceSchema.optional(),
}).strict().superRefine((result, ctx) => {
  const succeeded = result.attempts.filter(attempt => attempt.status === 'succeeded');
  if (result.status === 'retrieved') {
    if (result.direct?.status === 'retrieved') {
      if (!result.source || result.attempts.length) ctx.addIssue({ code: 'custom', message: 'Direct retrieval requires source content and no browser invocation.' });
    } else if (!result.source || succeeded.length !== 1 || result.attempts.at(-1)?.status !== 'succeeded' || result.attempts.some(attempt => attempt.status === 'indeterminate')) ctx.addIssue({ code: 'custom', message: 'Retrieved content requires one confirmed successful invocation.' });
  } else if (result.source || succeeded.length) ctx.addIssue({ code: 'custom', message: 'Unsuccessful retrieval cannot contain a source or successful invocation.' });
  if (result.status === 'failed' && (![2, webBrowserOrder.length].includes(result.attempts.length) || result.attempts.some(attempt => attempt.status !== 'failed'))) ctx.addIssue({ code: 'custom', message: 'Final failure requires confirmed failures from both providers.' });
  if (result.status === 'blocked' && (!result.blockers.length || result.attempts.some(attempt => attempt.status === 'indeterminate'))) ctx.addIssue({ code: 'custom', message: 'Blocked retrieval needs a prerequisite; uncertain execution stays indeterminate.' });
}); }
export const browserSourceResponseSchema = sourceResponseSchema(attempts);
/** Read-only projection accepts the previous order without rewriting saved provenance or permitting new dispatch. */
export const savedBrowserSourceResponseSchema = z.union([browserSourceResponseSchema, sourceResponseSchema(orderedAttempts(['notte', 'rtrvr']))]);
export type BrowserSourceResponse = z.infer<typeof browserSourceResponseSchema>;
export type BrowserAttempt = z.infer<typeof browserAttemptSchema>;
export type RetrievedSource = z.infer<typeof retrievedSourceSchema>;
export type SourceProvider = BrowserAttempt['provider'];
export type RetrievalSelection = { provider: SourceProvider; agentId: string; connectionId: string; toolId: string; connectionRevision: number; schemaDigest: string; arguments: Record<string, unknown> };
export type StoredSourceRetrieval = {
  id: string; caller: Caller; bodyDigest: string; url: string; token: string; createdAt: string; deadline: string; settled: boolean;
  response: BrowserSourceResponse; activeTask?: RetrievalSelection & { taskId: string; dispatchedAt?: string };
  directFallback?: { reservedAt:string; reason:string };
  nativeJob?: { datasetId: string; reservedAt: string; snapshotId?: string };
  taskIds: string[]; agentIds: string[]; dispatchedTasks: string[];
};
export const SOURCE_BUDGET_MS = 180000;
export const SOURCE_INVOCATION_MS = 60000;
