import { randomUUID } from 'node:crypto';
import type { BaseCall, Evidence } from '../runtime/contracts';
import { digest } from '../runtime/validation';
import type { InitialCall } from '../agents/public-page-initial';
import type { SocialCrawlCall } from '../agents/signal-monitor-base';
import { enrichmentBrief, type EntityEnrichment } from '../intake/entity-enrichment';
import { collectionKey, type ConcurrentTask } from './collection-concurrency';
import { SEARCH_AGAIN_DIRECTIVE } from './search-policy';

/** A tool call's own budget. It starts at dispatch. */
export const CALL_BUDGET_MS = 30000;
/** Room kept at the end of a step window for the saves that close the step. */
export const STEP_MARGIN_MS = 8000;
/**
 * Room a collection step keeps before its calls' last start time, for the saves each call makes before dispatch (grant,
 * reservation, learning receipt). They wait their turn in the journal behind the other replicas of the wave.
 */
export const DISPATCH_ALLOWANCE_MS = 15000;
/** Base reads for one task run several provider calls. A step starts them only when this much of its window is left. */
export const BASE_BUDGET_MS = 60000;
/** Connection id that marks base reads, which run on the platform's own base APIs rather than a granted tool. */
export const BASE_CONNECTION = 'base-api';

type Slot = ConcurrentTask & { sourceRef?: string };
const intent = (task: Slot) => task.task.replace(SEARCH_AGAIN_DIRECTIVE, '').trim();

/**
 * A plan slot's identity for its exhaustion attempts and search counters. A position in the plan shifts when replicas
 * are inserted before it, and the search-again note changes the task text, so neither may key per-slot state.
 * It includes the agent and tool; when exhaustion moves the slot to another tool, its state is carried to the new key.
 */
export function slotKey(task: Slot) {
  return collectionKey({ ...task, task: intent(task) });
}

/**
 * The key that records a slot's base reads. It leaves out the tool, so moving the slot to another tool of the same agent
 * never sends the same base reads again, and coverage copies of one proposal share one run of base reads.
 */
export function baseKey(task: Slot) {
  return `base:${task.agentId}:${task.duty ?? ''}:${task.sourceRef ?? ''}:${intent(task)}`;
}

/** Short reference for a slot, safe to use in record ids. */
export function slotReference(task: Slot) {
  return digest(baseKey(task)).slice(0, 16);
}

/**
 * True for an extract replica the conductor opened from a source a search claimed, a page link, a retask, or a scope
 * return: their task text is the conductor's own "Own only this source" text. The primary task already ran the base
 * reads for that source, so the replica runs only its assigned tool. A planned extract is a primary task.
 */
export function baseCapturedByPrimary(task: Slot) {
  return task.duty === 'extract' && Boolean(task.sourceRef) && task.task.startsWith(`Own only this source: ${task.sourceRef}.`);
}

/** The record saved before base reads start. The slot's marker is saved with it, so an interrupted run is not repeated. */
export function runningBaseCall(input: { missionId: string; agentId: string; slot: string; taskId: string }): BaseCall {
  return { id: `base-${randomUUID()}`, kind: 'base', taskId: input.taskId, missionId: input.missionId, agentId: input.agentId, connectionId: BASE_CONNECTION, toolId: 'base:reads', provider: 'base', slot: input.slot, startedAt: new Date().toISOString(), finishedAt: null, durationMs: null, status: 'running', externalRequestReference: null, error: null };
}

type Outcome = { collected: boolean; kept: unknown; error: BaseCall['error']; status?: 'blocked' | 'indeterminate' };

function finished(running: BaseCall, provider: string, method: string, outcome: Outcome, finishedAt: string): { call: BaseCall; evidence?: Evidence } {
  const id = `base-${randomUUID()}`;
  const evidence: Evidence | undefined = outcome.collected && outcome.kept && typeof outcome.kept === 'object'
    ? { id: randomUUID(), invocationId: id, missionId: running.missionId, taskId: running.taskId, agentId: running.agentId, connectionId: BASE_CONNECTION, toolId: `base:${provider}`, collectedAt: finishedAt, digest: digest(outcome.kept), data: outcome.kept, validation: 'pending' }
    : undefined;
  const status: BaseCall['status'] = evidence ? 'succeeded' : outcome.status ?? 'failed';
  const call: BaseCall = { ...running, id, toolId: `base:${provider}`, provider, method, finishedAt, durationMs: null, status, error: evidence ? null : outcome.error ?? { code: 'unavailable', message: 'The provider answered with nothing to collect.' }, ...(evidence ? { evidenceIds: [evidence.id] } : {}) };
  return { call, evidence };
}

function httpError(status: number): BaseCall['error'] {
  return { code: 'provider_error', message: `The provider answered HTTP ${status}. The call is not repeated.` };
}

const MISSED: Record<Exclude<NonNullable<InitialCall['reason']>, 'not-started'>, { error: NonNullable<BaseCall['error']>; status?: 'blocked' | 'indeterminate' }> = {
  'no-credential': { error: { code: 'not_configured', message: 'No granted credential for this base API, so nothing was sent.' }, status: 'blocked' },
  refused: { error: { code: 'permission_denied', message: 'Mission tool containment refused this base call, so nothing was sent.' }, status: 'blocked' },
  timeout: { error: { code: 'timeout', message: 'The base call had no confirmed answer in time. It is not repeated.' }, status: 'indeterminate' },
  failed: { error: { code: 'provider_error', message: 'The base call failed before it was sent, or the provider answered with a failure. It is not repeated.' } },
  dropped: { error: { code: 'provider_error', message: 'The connection ended without a confirmed answer, possibly after the request was sent. It is not repeated.' }, status: 'indeterminate' },
};

/**
 * One finished record per Browser Collector base call, replacing the running record, and evidence for each call that
 * collected something. Duration is per job, not per call, so it is left empty.
 */
export function publicPageBaseCalls(running: BaseCall, calls: readonly InitialCall[]) {
  const at = new Date().toISOString();
  // A call the step window had no room for was never attempted, so it is not a retrieval and gets no record.
  const results = calls.filter(item => item.reason !== 'not-started').map(item => {
    const missed = item.status === 0 ? MISSED[item.reason === undefined || item.reason === 'not-started' ? 'failed' : item.reason] : undefined;
    const ok = item.status >= 200 && item.status < 300;
    return finished(running, item.provider, item.method, { collected: item.collected, kept: item.kept, error: missed?.error ?? (ok ? null : httpError(item.status)), status: missed?.status }, at);
  });
  return { calls: results.map(item => item.call), evidence: results.flatMap(item => item.evidence ? [item.evidence] : []) };
}

/**
 * The same for Signal Monitor's SocialCrawl crawl. Posts it returned become evidence, even when a later page failed.
 * The last page's failure, and a request that failed without an answer, each get their own record.
 */
export function socialCrawlBaseCalls(running: BaseCall, calls: readonly SocialCrawlCall[]) {
  const at = new Date().toISOString();
  const results = calls.flatMap(item => {
    const posts = Array.isArray(item.posts) ? item.posts : [];
    const answered = item.status !== 0;
    const ok = answered && item.status >= 200 && item.status < 300 && item.success !== false;
    const records: ReturnType<typeof finished>[] = [];
    if (posts.length) records.push(finished(running, 'socialcrawl', item.path, { collected: true, kept: { provider: 'socialcrawl', platform: item.platform, path: item.path, posts }, error: null }, at));
    if (answered && (!ok || !posts.length)) records.push(finished(running, 'socialcrawl', item.path, { collected: false, kept: null, error: ok ? null : item.status >= 200 && item.status < 300 ? { code: 'provider_error', message: `The provider answered ${item.errorType ? `with ${item.errorType}` : 'without success'}. The call is not repeated.` } : httpError(item.status) }, at));
    if (item.failure) records.push(finished(running, 'socialcrawl', item.path, { collected: false, kept: null, error: MISSED[item.failure].error, status: MISSED[item.failure].status }, at));
    return records;
  });
  return { calls: results.map(item => item.call), evidence: results.flatMap(item => item.evidence ? [item.evidence] : []) };
}

/** Base reads that stopped with an error before their results came back: some calls may have been sent, so the outcome is uncertain. */
/**
 * The mission's start-of-execution enrichment (owner direction, 2026-10-16): each entity the analyst confirmed at intake is
 * enriched once, billed, through the system-embedded people/business base, and becomes base evidence that goes through
 * validation like any other — context until it clears, never asserted. A failed or empty pull is a failed call with its
 * reason, so the people/company category is handed back to the agents and nothing is repeated.
 */
export function entityBaseCalls(running: BaseCall, enrichments: readonly EntityEnrichment[]) {
  const at = new Date().toISOString();
  const results = enrichments.map(item => item.record
    ? finished(running, 'leadocean', 'enrich', { collected: true, kept: { provider: 'leadocean', kind: item.kind, label: item.label, status: 'unverified base context', record: item.record, sourceLinks: item.sourceLinks, coveredMediums: item.coveredMediums, brief: enrichmentBrief(item) }, error: null }, at)
    : finished(running, 'leadocean', 'enrich', { collected: false, kept: null, error: item.failure ?? { code: 'unavailable', message: item.notice } }, at));
  return { calls: results.map(item => item.call), evidence: results.flatMap(item => item.evidence ? [item.evidence] : []) };
}

export function interruptedBaseCalls(running: BaseCall) {
  const call: BaseCall = { ...running, finishedAt: new Date().toISOString(), status: 'indeterminate', error: { code: 'provider_error', message: 'The base reads stopped before their results were saved. Their outcome is not confirmed, and they are not repeated.' } };
  return { calls: [call], evidence: [] as Evidence[] };
}

type Counters = Record<string, number> | undefined;
type Attempts = Record<string, { toolId: string; agentId: string; reason: string }[]> | undefined;

/**
 * Missions saved before slot keys used plan positions: `toolAttempts['3']`, `toolAttempts['base:3']`, and
 * `searchAgain['a3:3']`. They are moved to the slot now at that position, the same reading the earlier code gave
 * them, so an in-flight mission keeps its tried tools, its base markers and its counters. Idempotent.
 */
export function migrateSlotKeys(flow: { plan?: { tasks: Slot[] }; toolAttempts?: Attempts; searchAgain?: Counters; searchContinuations?: Counters }) {
  const tasks = flow.plan?.tasks;
  if (!tasks) return;
  const at = (index: string) => tasks[Number(index)];
  if (flow.toolAttempts) {
    for (const [key, value] of Object.entries(flow.toolAttempts)) {
      const position = /^(\d+)$/.exec(key)?.[1], basePosition = /^base:(\d+)$/.exec(key)?.[1];
      const task = position !== undefined ? at(position) : basePosition !== undefined ? at(basePosition) : undefined;
      if (!task) continue;
      const next = position !== undefined ? `slot:${slotKey(task)}` : baseKey(task);
      flow.toolAttempts[next] ??= value;
      delete flow.toolAttempts[key];
    }
  }
  for (const [field, prefix] of [['searchAgain', 'again'], ['searchContinuations', 'continue']] as const) {
    const counters = flow[field];
    if (!counters) continue;
    for (const [key, value] of Object.entries(counters)) {
      const match = /^([^:]+):(\d+)$/.exec(key);
      const task = match ? at(match[2]) : undefined;
      if (!match || !task || task.agentId !== match[1]) continue;
      counters[`${prefix}:${slotKey(task)}`] ??= value;
      delete counters[key];
    }
  }
}
