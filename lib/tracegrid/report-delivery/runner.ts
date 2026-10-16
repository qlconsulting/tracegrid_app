import 'server-only';
import { randomBytes, randomUUID } from 'node:crypto';
import { RuntimeFailure, type Identity } from '@/lib/tracegrid/runtime/contracts';
import { withVerifiedIdentity } from '@/lib/tracegrid/runtime/identity-scope';
import type { ReportSurface } from '@/lib/tracegrid/report-pdf';
import type { DeliveryView, EmailOutcome } from './contract';
import { attachableBytes, emailFailure, emailReport, type EmailedReport } from './email';
import { DeliveryConflict, deliveryStore, deliveryView, isOpen, type DeliveryOwner, type DeliverySpec, type DeliveryState, type DeliveryStore, type UsageHold } from './store';

/*
 * Reports TraceGrid runs on its servers and emails when complete (owner request, 2026-10-15): the request is queued,
 * and the Worker's minute scheduler drives it in a connected request of its own (app/api/report-deliveries/worker.json),
 * so the run goes on when its requester closes the tab, moves around the app or signs out. It runs as its owner, whose
 * account is checked in the directory first, and the protected PDF it issues is emailed to the chosen recipients.
 *
 * A Cron Trigger invocation lasts at most 15 minutes. A run gets 12 of them (EMAILED_RUN_CEILING_MS) and stops by 12:30
 * at the latest; its email gets 45 seconds and one short retry; the rest is margin. A claim holds the delivery for
 * LEASE_MS, longer than the scheduler slot: a run whose server stopped is tried once more after that. Every change is
 * a compare-and-set on the delivery's state, so recipients are told of a failure once, and a delivery whose email may
 * already have gone is never sent again.
 *
 * The owner-only daily cap (docs/governance/usage-limits-lock.md) applies as it does in the page: a slot is reserved
 * when the run is queued, and the server that claims the run renews it when it has been held for more than ten minutes
 * (released, then reserved again as the owner), so a run that waited or is tried again is never dropped as abandoned
 * while it runs, and one over the cap does not start. When the delivery ends, the slot is kept if its report reached or
 * may have reached a recipient (owner decision, 2026-10-15), and released otherwise, as a failed run is. Nothing here
 * changes the caps, the exemptions or the counting; the runtime store applies them.
 */

export const MAX_ATTEMPTS = 2;
export const LEASE_MS = 16 * 60_000;
/** A delivery the scheduler has not started within two hours is given up, and its recipients are told. */
export const QUEUE_LIMIT_MS = 2 * 60 * 60_000;
/** Deliveries one minute's sweep starts, and finished or abandoned ones it settles; the rest wait for the next minute. */
export const DRIVES_PER_SWEEP = 2, SETTLED_PER_SWEEP = 5;
/** Open deliveries one account may have at a time, and all accounts together. */
export const OPEN_PER_ACCOUNT = 3;
export const OPEN_IN_ALL = 30;
/** Messages one account may send in an hour, emailed copies and emailed runs together. */
export const MESSAGES_PER_HOUR = 30;
/** How long a run's email may take, and the one retry after a pause. */
const EMAIL_MS = 45_000, RETRY_MS = 20_000, RETRY_PAUSE_MS = 10_000;
/** How often a running delivery checks whether its owner cancelled it. */
const CANCEL_CHECK_MS = 30_000;
/**
 * A slot held longer than this when its run starts is reserved afresh: the store stops counting a reservation after 30
 * minutes (usage-limits.ts), and a run with its email lasts under 15.
 */
const RENEW_AFTER_MS = 10 * 60_000;

export const SURFACE_OF: Record<DeliveryView['kind'], ReportSurface> = { 'information-domain': 'information-domain', 'entity-search': 'entity-search', 'social-research': 'social-research' };
/**
 * The kinds of delivery the owner-only daily cap applies to: the Information Domain cap to Information Domain
 * Analysis, and the Entity Search cap to Entity Search — each its own daily pool (usage-limits.ts). Another kind of
 * report added here is not counted against either; a cap of its own is the owner's to set.
 */
const CAPPED: ReadonlySet<DeliveryView['kind']> = new Set(['information-domain', 'entity-search']);
/** Runs a delivery's work as its owner and returns the report TraceGrid issued, ready to email. */
/**
 * A finished run's report to email, with what the run noted for its owner's page (never part of the email), and the
 * briefing deck it issued beside the report, which goes to each recipient in a message of its own.
 */
export type DeliveredReport = EmailedReport & { notices?: readonly string[]; deck?: EmailedReport };
/**
 * Thrown by a handler whose work waits on an outside service longer than one scheduler slot (Social Research waits up to
 * 30 minutes on its research): the delivery goes back in the queue with `checkpoint`, due again after `afterMs`, and its
 * next slot picks the work up from there. It uses no attempt; the run's own deadline lives in its checkpoint.
 */
export class DeliveryContinues extends Error {
  constructor(readonly checkpoint: unknown, readonly afterMs: number) { super('The run continues in a later scheduler slot.'); this.name = 'DeliveryContinues'; }
}
/** What a run gets: its stop signal, what an earlier slot of it kept, and a way to keep something before it goes on. */
export type DeliveryRun = { signal: AbortSignal; checkpoint?: unknown; saveCheckpoint: (checkpoint: unknown) => Promise<void> };
export type DeliveryHandler = (spec: DeliverySpec, run: DeliveryRun) => Promise<DeliveredReport>;
/** The run notices a delivery keeps for its owner's page: at most a dozen, each a line. */
const keptNotices = (notices: readonly string[] | undefined) => [...new Set((notices ?? []).map(notice => String(notice).trim().slice(0, 600)).filter(Boolean))].slice(0, 12);
export type DeliveryHandlers = Partial<Record<DeliveryView['kind'], DeliveryHandler>>;
/** A reservation under the daily cap, as the runtime store returns it. */
export type UsageReservation = { id: string | null; exempt: boolean };
/** The owner-only daily cap on Information Domain Analysis, applied by the runtime store (lib/tracegrid/governance/usage-limits.ts). */
export type UsageCap = {
  /** A slot for the account, or a rate_limited RuntimeFailure when it has none left today. */
  reserve: (actor: Identity) => Promise<UsageReservation>;
  settle: (reservation: UsageReservation, outcome: 'succeeded' | 'failed') => Promise<void>;
};
type Dependencies = {
  store?: DeliveryStore;
  usage?: UsageCap;
  lookupOwner?: (id: string) => Promise<{ id: string; email: string; role: 'Administrator' | 'User' } | null>;
  sendReport?: typeof emailReport;
  sendFailure?: typeof emailFailure;
  now?: () => number;
  pause?: (ms: number) => Promise<void>;
  /** How often a running delivery checks for a cancel (CANCEL_CHECK_MS). */
  cancelEvery?: number;
};
type Entry = { revision: number; value: DeliveryState };

const LOCAL = Symbol.for('tracegrid.local-report-deliveries');
/** Deliveries this server queued. The `next dev` sweep drives only these, never one queued elsewhere. */
export function localDeliveries(): Set<string> {
  const holder = globalThis as typeof globalThis & { [LOCAL]?: Set<string> };
  return holder[LOCAL] ??= new Set();
}
const iso = (ms: number) => new Date(ms).toISOString();
const reasonOf = (error: unknown) => error instanceof RuntimeFailure ? error.message : 'The run stopped unexpectedly.';
/**
 * Why a report was not completed, as its recipients are told: in general terms only. The full reason, which can name
 * TraceGrid's own setup, stays with the delivery for its owner to see in TraceGrid.
 */
export function publicReason(error: unknown): string {
  if (error instanceof RuntimeFailure && (error.code === 'timeout' || /ceiling|did not finish in time/i.test(error.message))) return 'The analysis did not finish within its time limit.';
  if (error instanceof RuntimeFailure && error.code === 'not_configured') return 'A TraceGrid service this report needs is not available at the moment.';
  return 'A service this report needs did not answer or could not complete the request.';
}
async function lookup(id: string) {
  const { findEnabledListedUserById } = await import('@/lib/tracegrid/runtime/listed-user');
  return findEnabledListedUserById(id);
}
/** The daily cap as the runtime store applies it, loaded only when a delivery needs it. Each capped kind draws on its own daily pool. */
async function runtimeCap(kind: DeliveryView['kind']): Promise<UsageCap> {
  const { durableStore } = await import('@/lib/tracegrid/runtime/bootstrap');
  if (kind === 'entity-search') return { reserve: actor => durableStore.reserveEntitySearchRun(actor), settle: (reservation, outcome) => durableStore.settleEntitySearchRun(reservation, outcome) };
  return { reserve: actor => durableStore.reserveInformationDomainRun(actor), settle: (reservation, outcome) => durableStore.settleInformationDomainRun(reservation, outcome) };
}
/**
 * What the daily cap keeps of a finished delivery: a report that reached a recipient, or may have (its email unconfirmed),
 * counts as a run that succeeded; one that reached no one (failed, cancelled, too large to attach, not sent) is released.
 */
export function usageOutcome(state: DeliveryState): 'succeeded' | 'failed' {
  if (state.email) return !state.email.oversized && (state.email.status === 'sent' || state.email.status === 'uncertain') ? 'succeeded' : 'failed';
  // Issued and marked as being sent, then no word of its email: it may have gone, unless it was too large to attach.
  return state.status === 'failed' && state.document && state.document.bytes <= attachableBytes() ? 'succeeded' : 'failed';
}
/** Settles a finished delivery's slot, best effort: a hold left unsettled stops counting once the store's TTL passes. */
async function settleUsage(state: DeliveryState, deps: Dependencies) {
  if (!state.usage?.id || state.usage.exempt) return;
  try { await (deps.usage ?? await runtimeCap(state.kind)).settle(state.usage, usageOutcome(state)); }
  catch { console.error('[TraceGrid report delivery] A finished delivery\'s daily allowance was not settled; its hold lapses on its own.'); }
}

/**
 * Queues a report to run on TraceGrid's servers and email when complete. `usage` is the slot the caller reserved under
 * the daily cap; it is held while the delivery waits.
 */
export async function queueDelivery(input: { kind: DeliveryView['kind']; owner: DeliveryOwner; recipients: string[]; title: string; input: unknown; ceilingMs: number; usage?: UsageReservation; messagesPerRecipient?: number }, deps: Pick<Dependencies, 'store' | 'now'> = {}): Promise<DeliveryView> {
  const store = deps.store ?? deliveryStore(), now = (deps.now ?? Date.now)();
  const open = (await store.open()).filter(isOpen);
  const mine = open.filter(state => state.owner === input.owner.id).length;
  if (mine >= OPEN_PER_ACCOUNT) throw new RuntimeFailure('task_busy', `You already have ${mine} reports running for email delivery. Wait for one to finish, then try again.`, 429);
  if (open.length >= OPEN_IN_ALL) throw new RuntimeFailure('task_busy', 'TraceGrid is running as many emailed reports as it can at the moment. Try again in a few minutes.', 429);
  if (!await store.reserveMessages(input.owner.id, input.recipients.length * Math.max(1, input.messagesPerRecipient ?? 1), MESSAGES_PER_HOUR, now)) throw new RuntimeFailure('task_busy', 'You have sent many report emails in the last hour. Try again later.', 429);
  const id = `rd_${randomBytes(16).toString('hex')}`, createdAt = iso(now);
  const spec: DeliverySpec = { id, kind: input.kind, owner: input.owner, recipients: input.recipients, title: input.title, input: input.input, createdAt, ceilingMs: input.ceilingMs };
  const state: DeliveryState = { id, kind: input.kind, owner: input.owner.id, title: input.title, recipients: input.recipients, createdAt, ceilingMs: input.ceilingMs, status: 'queued', attempts: 0, updatedAt: createdAt, ...(input.usage ? { usage: { id: input.usage.id, exempt: input.usage.exempt, at: createdAt } } : {}) };
  const entry = await store.create(spec, state);
  localDeliveries().add(id);
  return deliveryView(entry.value);
}

/** The owner's view of one delivery; another account's delivery reads as missing. */
export async function readDelivery(id: string, owner: string, deps: Pick<Dependencies, 'store'> = {}): Promise<DeliveryView | null> {
  const entry = await (deps.store ?? deliveryStore()).state(id);
  return entry && entry.value.owner === owner ? deliveryView(entry.value) : null;
}
/** The owner's deliveries still running or waiting, oldest first: what the page shows after a reload or a new sign-in. */
export async function openDeliveries(owner: string, deps: Pick<Dependencies, 'store'> = {}): Promise<DeliveryView[]> {
  return (await (deps.store ?? deliveryStore()).open()).filter(state => state.owner === owner && isOpen(state)).map(deliveryView);
}

/** Closes a finished delivery, best effort: a sweep closes one it finds finished but still open. */
async function closeQuietly(store: DeliveryStore, state: DeliveryState, now: number) {
  try { await store.close(state.id, state.status, iso(now)); } catch { console.error('[TraceGrid report delivery] A finished delivery will be closed by the next sweep.'); }
}

/**
 * Ends a delivery for good, only if `entry` is still its latest state, and returns the new state: null when another
 * server changed it first, which then decides what happens to it. The server that ends it settles its daily slot.
 */
async function settle(store: DeliveryStore, entry: Entry, change: Partial<DeliveryState> & { status: DeliveryState['status'] }, now: number, deps: Dependencies): Promise<Entry | null> {
  let next: Entry;
  try { next = await store.update(entry.value.id, entry.revision, { ...entry.value, ...change, leaseUntil: undefined, claim: undefined, finishedAt: iso(now), updatedAt: iso(now) }); }
  catch (error) { if (error instanceof DeliveryConflict) return null; throw error; }
  await settleUsage(next.value, deps);
  await closeQuietly(store, next.value, now);
  return next;
}
/**
 * Ends a delivery as failed and, only then and only once, tells its recipients that no report was issued. False when
 * another server changed the delivery first.
 */
async function failAndNotify(store: DeliveryStore, entry: Entry, error: string, reason: string, deps: Dependencies, now: number): Promise<boolean> {
  const failed = await settle(store, entry, { status: 'failed', error }, now, deps);
  if (!failed) return false;
  const { kind, recipients, createdAt } = failed.value;
  const notice = await (deps.sendFailure ?? emailFailure)({ surface: SURFACE_OF[kind], requestedAt: new Date(createdAt), reason }, recipients, { signal: AbortSignal.timeout(EMAIL_MS) })
    .catch((failure): EmailOutcome => ({ status: 'failed', at: iso(now), sent: [], notSent: recipients, message: reasonOf(failure) }));
  try { await store.update(failed.value.id, failed.revision, { ...failed.value, notice }); } catch { /* the notice went; only its record is missing */ }
  return true;
}

/** The owner cancels a delivery that has not been emailed yet; a running one stops at its next check and sends nothing. */
export async function cancelDelivery(id: string, owner: string, deps: Pick<Dependencies, 'store' | 'now' | 'usage'> = {}): Promise<DeliveryView | null> {
  const store = deps.store ?? deliveryStore(), now = (deps.now ?? Date.now)();
  for (let attempt = 0; attempt < 3; attempt++) {
    const entry = await store.state(id);
    if (!entry || entry.value.owner !== owner) return null;
    const state = entry.value;
    // A cancel already asked for is not written again, so it never stands in the way of the run that is stopping.
    if (!isOpen(state) || state.status === 'sending' || state.cancelRequested) return deliveryView(state);
    if (state.status === 'queued') {
      const cancelled = await settle(store, entry, { status: 'cancelled', error: state.checkpoint ? 'Cancelled while it ran. Nothing was sent.' : 'Cancelled before it ran. Nothing was sent.' }, now, deps);
      if (cancelled) return deliveryView(cancelled.value);
      continue;
    }
    try { return deliveryView((await store.update(id, entry.revision, { ...state, cancelRequested: true, updatedAt: iso(now) })).value); }
    catch (error) { if (!(error instanceof DeliveryConflict)) throw error; }
  }
  throw new RuntimeFailure('task_busy', 'This delivery changed while it was being cancelled. Try again.', 409);
}

/**
 * This minute's sweep: the deliveries to drive now, oldest first (queued ones, and claimed ones whose server stopped,
 * with an attempt left), and the work that settles the rest (given up, stopped for good, finished but not yet closed).
 * The route starts the drives before it settles, so settling never eats into a drive's time.
 */
export async function planSweep(options: { only?: ReadonlySet<string> } = {}, deps: Dependencies = {}): Promise<{ due: string[]; settle: () => Promise<void> }> {
  const store = deps.store ?? deliveryStore(), now = (deps.now ?? Date.now)();
  const due: string[] = [], later: DeliveryState[] = [];
  for (const state of await store.open()) {
    if (options.only && !options.only.has(state.id)) continue;
    const lapsed = (state.status === 'running' || state.status === 'sending') && Date.parse(state.leaseUntil ?? '') < now;
    const stale = state.status === 'queued' && (now - Date.parse(state.createdAt) > QUEUE_LIMIT_MS || Boolean(state.cancelRequested));
    // Settling is capped, so its notices (45 seconds each at most) always end well inside the scheduler's slot.
    if (!isOpen(state) || stale || lapsed && (state.status === 'sending' || state.cancelRequested || state.attempts >= MAX_ATTEMPTS)) { if (later.length < SETTLED_PER_SWEEP) later.push(state); }
    // A run waiting between slots (resumeAt) is due again only when its time comes.
    else if ((state.status === 'queued' && !(state.resumeAt && Date.parse(state.resumeAt) > now) || lapsed) && due.length < DRIVES_PER_SWEEP) due.push(state.id);
  }
  return {
    due,
    settle: async () => {
      for (const listed of later) {
        try {
          // Each change is made only on the state it was decided on, so two sweeps never both act on one delivery.
          const entry = await store.state(listed.id);
          if (!entry || entry.value.updatedAt !== listed.updatedAt) continue;
          const state = entry.value;
          // Finished but not closed: the server that ended it may have stopped before it settled the slot or closed it.
          if (!isOpen(state)) { await settleUsage(state, deps); await closeQuietly(store, state, now); }
          else if (state.cancelRequested && state.status !== 'sending') await settle(store, entry, { status: 'cancelled', error: state.status === 'queued' && !state.checkpoint ? 'Cancelled before it ran. Nothing was sent.' : 'Cancelled while it ran. Nothing was sent.' }, now, deps);
          else if (state.status === 'queued') await failAndNotify(store, entry, 'TraceGrid could not start this report within two hours, so it was given up.', 'TraceGrid could not start the report in time.', deps, now);
          else if (state.status === 'sending') await settle(store, entry, { status: 'failed', error: `The report was issued${state.document ? ` (${state.document.documentId})` : ''}, but TraceGrid could not confirm that its email was sent.` }, now, deps);
          else await failAndNotify(store, entry, 'The run stopped before it finished, twice.', 'The run stopped before it finished.', deps, now);
        } catch (error) { if (!(error instanceof DeliveryConflict)) console.error('[TraceGrid report delivery] A delivery will be settled by the next sweep.'); }
      }
    },
  };
}
/** The deliveries to drive this minute, once the rest are settled (planSweep, run in order). */
export async function dueDeliveries(options: { only?: ReadonlySet<string> } = {}, deps: Dependencies = {}): Promise<string[]> {
  const plan = await planSweep(options, deps);
  await plan.settle();
  return plan.due;
}

/**
 * Runs one delivery to its end in this request: claims it, runs its work as its owner, emails the report and closes
 * it. A delivery another server has claimed, or that is no longer due, is left alone.
 */
export async function driveDelivery(id: string, handlers: DeliveryHandlers, deps: Dependencies = {}): Promise<void> {
  const store = deps.store ?? deliveryStore(), clock = deps.now ?? Date.now;
  const pause = deps.pause ?? (ms => new Promise<void>(resolve => { setTimeout(resolve, ms); }));
  const found = await store.state(id);
  if (!found) return;
  const isDue = (state: DeliveryState) => !state.cancelRequested && (state.status === 'queued' && !(state.resumeAt && Date.parse(state.resumeAt) > clock()) || state.status === 'running' && Date.parse(state.leaseUntil ?? '') < clock() && state.attempts < MAX_ATTEMPTS);
  if (!isDue(found.value)) return;
  const spec = await store.spec(id);
  const handler = spec ? handlers[spec.kind] : undefined;
  if (!spec || !handler) return void await settle(store, found, { status: 'failed', error: 'This delivery could not be read, so it was not run.' }, clock(), deps);

  // The owner must still hold an enabled account: the run is theirs, and so is the report it issues. A directory that
  // does not answer changes nothing; the next sweep asks again.
  let listed: Awaited<ReturnType<NonNullable<Dependencies['lookupOwner']>>>;
  try { listed = await (deps.lookupOwner ?? lookup)(spec.owner.id); } catch { return; }
  if (!listed || listed.id !== spec.owner.id) return void await failAndNotify(store, found, 'The account that requested this report is no longer active, so it was not run.', 'The request could no longer be run.', deps, clock());
  const identity: Identity = { subject: listed.id, email: listed.email, role: listed.role === 'Administrator' ? 'administrator' : 'user' };

  // Each claim carries its own token: the journal admits one writer per revision, and two identical claims would both pass.
  const started = clock();
  let entry: Entry;
  try { entry = await store.update(id, found.revision, { ...found.value, status: 'running', attempts: found.value.attempts + 1, leaseUntil: iso(started + LEASE_MS), claim: randomUUID(), startedAt: found.value.checkpoint !== undefined && found.value.startedAt ? found.value.startedAt : iso(started), resumeAt: undefined, updatedAt: iso(started), error: undefined }); }
  catch (error) { if (error instanceof DeliveryConflict) return; throw error; }
  /** Whether the owner has asked to cancel; the state that says so becomes the one this server writes on. */
  const cancelled = async () => {
    const fresh = await store.state(id).catch(() => null);
    if (!fresh?.value.cancelRequested) return false;
    if (fresh.revision > entry.revision) entry = fresh;
    return true;
  };
  /** Ends the delivery as cancelled, on the latest state: only a cancel writes while a delivery runs. */
  const stopCancelled = async (document?: string) => {
    const change = { status: 'cancelled' as const, error: document ? `Cancelled while it ran; the report was issued (${document}) but not sent.` : 'Cancelled while it ran. Nothing was sent.' };
    for (let attempt = 0; attempt < 3; attempt++) {
      if (await settle(store, entry, change, clock(), deps)) return;
      const fresh = await store.state(id).catch(() => null);
      if (!fresh || !isOpen(fresh.value)) return;
      entry = fresh;
    }
  };

  // The daily cap (docs/governance/usage-limits-lock.md), applied by the server that claimed the run, so only the run
  // itself can be refused. A slot held longer than RENEW_AFTER_MS (the run waited, or is tried again) is released and
  // reserved again as the owner, so the store never drops it as abandoned while the run goes on. Over the cap, the run
  // does not start; a store that does not answer puts it back in the queue untouched.
  const held = entry.value.usage;
  if (CAPPED.has(spec.kind) && (!held || held.exempt || !held.id || clock() - Date.parse(held.at) > RENEW_AFTER_MS)) {
    const cap = deps.usage ?? await runtimeCap(spec.kind);
    let released = false, refused: RuntimeFailure | null = null, usage: UsageHold | null = null;
    try {
      if (held?.id && !held.exempt) { await cap.settle(held, 'failed'); released = true; }
      usage = { ...await cap.reserve(identity), at: iso(clock()) };
    } catch (error) { if (error instanceof RuntimeFailure && error.code === 'rate_limited') refused = error; }
    if (refused) {
      if (!await failAndNotify(store, entry, refused.message, 'The account that requested this report has reached its daily limit for this kind of report.', deps, clock()) && await cancelled()) await stopCancelled();
      return;
    }
    if (!usage) {
      // The store did not answer: the run goes back in the queue as it was, unless its owner cancelled it meanwhile.
      if (await cancelled()) return void await stopCancelled();
      try { await store.update(id, entry.revision, { ...entry.value, status: 'queued', attempts: found.value.attempts, leaseUntil: undefined, claim: undefined, startedAt: found.value.startedAt, updatedAt: iso(clock()), ...(released ? { usage: undefined } : {}) }); }
      catch (conflict) { if (!(conflict instanceof DeliveryConflict)) throw conflict; if (await cancelled()) await stopCancelled(); }
      return;
    }
    try { entry = await store.update(id, entry.revision, { ...entry.value, usage }); }
    catch (error) {
      if (usage.id) await cap.settle(usage, 'failed').catch(() => console.error('[TraceGrid report delivery] A daily slot was not given back; it lapses on its own.'));
      if (!(error instanceof DeliveryConflict)) throw error;
      if (await cancelled()) await stopCancelled();
      return;
    }
  }

  // The owner can cancel while it runs: checked every half minute, and again before anything is sent. A check still
  // reading when the run ends is waited for, so it never changes the state this server writes on afterwards.
  const stop = new AbortController();
  let checking: Promise<unknown> = Promise.resolve();
  const watch = setInterval(() => { checking = cancelled().then(yes => { if (yes) stop.abort(); }); }, deps.cancelEvery ?? CANCEL_CHECK_MS);
  const stopWatching = async () => { clearInterval(watch); await checking; };
  /** Keeps what the run needs to go on in a later slot, on the latest state: only a cancel writes while a delivery runs. */
  const saveCheckpoint = async (checkpoint: unknown) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try { entry = await store.update(id, entry.revision, { ...entry.value, checkpoint, updatedAt: iso(clock()) }); return; }
      catch (error) {
        if (!(error instanceof DeliveryConflict)) throw error;
        const fresh = await store.state(id).catch(() => null);
        if (!fresh || fresh.value.claim !== entry.value.claim) throw error;
        entry = fresh;
      }
    }
    throw new RuntimeFailure('storage_unavailable', 'TraceGrid could not keep this run\'s progress, so it stopped.', 503);
  };
  let report: DeliveredReport;
  try {
    report = await withVerifiedIdentity(identity, () => handler(spec, { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(spec.ceilingMs + 60_000)]), checkpoint: entry.value.checkpoint, saveCheckpoint }));
  } catch (error) {
    await stopWatching();
    if (stop.signal.aborted || await cancelled()) return void await stopCancelled();
    // The run waits on an outside service: back in the queue with what it kept, due again later, using no attempt.
    if (error instanceof DeliveryContinues) {
      try { await store.update(id, entry.revision, { ...entry.value, status: 'queued', attempts: found.value.attempts, leaseUntil: undefined, claim: undefined, checkpoint: error.checkpoint, resumeAt: iso(clock() + Math.max(0, error.afterMs)), updatedAt: iso(clock()), error: undefined }); }
      catch (conflict) { if (!(conflict instanceof DeliveryConflict)) throw conflict; if (await cancelled()) await stopCancelled(); }
      return;
    }
    // No answer from a service may not happen again: one more attempt, when one is left.
    if (error instanceof RuntimeFailure && error.unanswered && entry.value.attempts < MAX_ATTEMPTS) {
      try { await store.update(id, entry.revision, { ...entry.value, status: 'queued', leaseUntil: undefined, claim: undefined, updatedAt: iso(clock()), error: reasonOf(error) }); return; }
      catch (conflict) { if (!(conflict instanceof DeliveryConflict)) throw conflict; if (await cancelled()) return void await stopCancelled(); }
    }
    return void await failAndNotify(store, entry, reasonOf(error), publicReason(error), deps, clock());
  }
  await stopWatching();
  // A run asked to stop may still have finished (some steps cannot be interrupted): it is not sent either way.
  if (stop.signal.aborted || await cancelled()) return void await stopCancelled(report.documentId);

  // The report exists now: it is marked as being sent first, so a server that stops here never sends it twice.
  const document = { documentId: report.documentId, title: report.title, signed: report.signed, bytes: report.pdf.length };
  const deck = report.deck ? { documentId: report.deck.documentId, signed: report.deck.signed, bytes: report.deck.pdf.length } : undefined;
  const notices = keptNotices(report.notices);
  try { entry = await store.update(id, entry.revision, { ...entry.value, status: 'sending', title: report.title || entry.value.title, document, ...(deck ? { deck } : {}), ...(notices.length ? { notices } : {}), updatedAt: iso(clock()) }); }
  catch (error) {
    if (!(error instanceof DeliveryConflict)) throw error;
    // Only a cancel writes while a delivery runs.
    if (await cancelled()) return void await stopCancelled(report.documentId);
    return;
  }
  const sendReport = deps.sendReport ?? emailReport;
  let email = await sendReport(report, spec.recipients, { signal: AbortSignal.timeout(EMAIL_MS) }).catch((error): EmailOutcome => ({ status: 'failed', at: iso(clock()), sent: [], notSent: spec.recipients, message: reasonOf(error) }));
  // A service that did not answer may answer a moment later: the addresses not sent are tried once more, time permitting.
  if (email.status === 'failed' && email.notSent.length && clock() - started < spec.ceilingMs + 90_000) {
    await pause(RETRY_PAUSE_MS);
    const retry = await sendReport(report, email.notSent, { signal: AbortSignal.timeout(RETRY_MS) }).catch(() => null);
    if (retry && retry.status !== 'failed') email = retry;
  }
  // The briefing deck goes in a message of its own to each recipient the report reached; it is never sent twice either.
  let deckEmail: EmailOutcome | undefined;
  if (report.deck && email.sent.length) deckEmail = await sendReport(report.deck, email.sent, { signal: AbortSignal.timeout(EMAIL_MS) }).catch((error): EmailOutcome => ({ status: 'failed', at: iso(clock()), sent: [], notSent: email.sent, message: reasonOf(error) }));
  const delivered = email.status === 'sent' || email.status === 'too-large';
  await settle(store, entry, { status: delivered ? 'sent' : 'failed', email, ...(deckEmail ? { deckEmail } : {}), ...(delivered ? {} : { error: email.message ?? 'The report was issued, but its email was not sent.' }) }, clock(), deps);
}
