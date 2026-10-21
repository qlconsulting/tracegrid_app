'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { DEPTHS, DECISION_TYPES, ENTITY_TYPES, RECIPIENTS, SUBJECT_STATUSES, type EntitySearchEvent, type EntitySearchOutcome, type EntityType, type IntakeReview, type OptionalFacet, type ProgressEvent, type SubjectStatus } from '@/lib/tracegrid/analyst/entity-search/contract';
import { TERMINAL, type DeliveryView } from '@/lib/tracegrid/report-delivery/contract';
import type { sourceScopeGroups } from '@/lib/tracegrid/source-governance';

/*
 * The Entity Search page's run, kept outside the page (owner request, 2026-10-15): the analyst can open any other part
 * of TraceGrid while a run works and come back to its progress or its report. A run in the page belongs to the sign-in
 * that started it: it ends at sign-out or a reload, and a page opened for another sign-in starts clean. A run with email
 * delivery runs on TraceGrid's servers instead and goes on after sign-out; this page only follows it.
 */

export type Draft = {
  entityType: EntityType; socialSite: typeof sourceScopeGroups[0]['items'][number][0] | ''; subject: string; disambiguators: string; knownIdentifiers: string; locationContext: string; purpose: string;
  decisionType: keyof typeof DECISION_TYPES; recipient: keyof typeof RECIPIENTS; depth: keyof typeof DEPTHS; subjectStatus: SubjectStatus;
  relationshipMode: 'named' | 'discover'; relationshipNames: string;
  languages: string; sourceMode: 'open' | 'restricted'; include: string; exclude: string; facets: OptionalFacet[]; timeframeDays: number;
  verifyExpertContext: boolean; includeImages: boolean; emailWhenDone: boolean; emailTo: string;
};
export const EMPTY_DRAFT: Draft = {
  entityType: 'person', socialSite: '', subject: '', disambiguators: '', knownIdentifiers: '', locationContext: '', purpose: '', decisionType: 'due-diligence', recipient: 'analyst', depth: 'standard', subjectStatus: 'public-figure',
  relationshipMode: 'discover', relationshipNames: '', languages: '', sourceMode: 'open', include: '', exclude: '',
  facets: ['decision-profile', 'influence', 'sphere', 'recommendations'], timeframeDays: 30, verifyExpertContext: true, includeImages: false, emailWhenDone: false, emailTo: '',
};
/**
 * A run the Mission Conductor stopped on its intake (owner approval, 2026-10-15): what did not hold up, and the request
 * as sent, so the analyst can edit the intake or run the same request as an analysis of the claim.
 */
export type StoppedRun = { review: IntakeReview; body: Record<string, unknown>; subject: string; recipients?: string[] };
type RunState = {
  session: string;
  draft: Draft;
  busy: boolean; startedAt: number; subject: string; progress: ProgressEvent[]; notice: string; result: EntitySearchOutcome | null;
  stopped: StoppedRun | null;
  deliveries: DeliveryView[]; deliveryNotes: Record<string, string[]>;
};

const initial = (session: string, email = ''): RunState => ({ session, draft: { ...EMPTY_DRAFT, emailTo: email }, busy: false, startedAt: 0, subject: '', progress: [], notice: '', result: null, stopped: null, deliveries: [], deliveryNotes: {} });
let state: RunState = initial('');
let controller: AbortController | null = null;
let shown = 0;
const listeners = new Set<() => void>();
const emit = () => { for (const listener of listeners) listener(); };
const set = (change: Partial<RunState>) => { state = { ...state, ...change }; emit(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => state;

/** Another sign-in's run and form are dropped before anything of them is shown. */
export function claim(session: string, email: string) {
  if (state.session === session) return;
  controller?.abort();
  controller = null;
  state = initial(session, email);
}

/** The page's view of the run, for this sign-in. `email` fills the email field the first time. */
export function useEntitySearchRun(session: string, email: string) {
  claim(session, email);
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    shown += 1;
    return () => { shown -= 1; };
  }, []);
  return current;
}
export function updateDraft(change: Partial<Draft>) { set({ draft: { ...state.draft, ...change } }); }
/** The run as it stands, outside React (tests, and code that only reads it). */
export const runSnapshot = () => state;

/** A stop that lands while the analyst is elsewhere in TraceGrid is announced, since the decision is theirs to make. */
function announceStop() {
  if (!shown) toast.warning('Your Entity Search needs your decision.', { description: 'Public sources contradict the intake. Open Entity Search in the Analyst Workspace to edit the intake or run it as an analysis of the claim.' });
}
/** Starts a run in the page. It keeps going while the analyst uses the rest of TraceGrid. */
export async function startRun(body: Record<string, unknown>, subject: string) {
  if (state.busy) return;
  const run = new AbortController();
  controller = run;
  const session = state.session;
  set({ busy: true, startedAt: Date.now(), subject, progress: [], notice: '', result: null, stopped: null });
  const mine = () => controller === run && state.session === session;
  let outcome: { result: EntitySearchOutcome | null; error: string; review?: IntakeReview } = { result: null, error: '' };
  let signedOut = false;
  const check = async () => { if (!await stillSignedIn(session)) { signedOut = true; run.abort(); } };
  const watch = setInterval(() => { void check(); }, 60_000);
  try {
    const response = await fetch('/api/analyst/entity-search', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson, application/json' }, body: JSON.stringify(body), signal: run.signal });
    if (!(response.headers.get('content-type') ?? '').includes('ndjson') || !response.body) {
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || data.error) throw new Error(data?.error?.message ?? 'The analysis could not be completed.');
      outcome = { result: data as EntitySearchOutcome, error: '' };
    } else {
      const handle = (line: string) => {
        let event: EntitySearchEvent;
        try { event = JSON.parse(line) as EntitySearchEvent; } catch { return; }
        if (!mine()) return;
        if (event.type === 'progress') set({ progress: state.progress.length && state.progress[state.progress.length - 1].message === event.message ? [...state.progress.slice(0, -1), event] : [...state.progress, event].slice(-16) });
        else if (event.type === 'result') outcome.result = event.result;
        else if (event.type === 'error') { outcome.error = event.error?.message || 'The analysis could not be completed.'; if (event.error?.review) outcome.review = event.error.review; }
      };
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        for (let index = buffer.indexOf('\n'); index >= 0; index = buffer.indexOf('\n')) { const line = buffer.slice(0, index).trim(); buffer = buffer.slice(index + 1); if (line) handle(line); }
      }
      buffer += decoder.decode();
      if (buffer.trim()) handle(buffer.trim());
      // The Mission Conductor stopped the run on its intake: the page shows what did not hold up and what to do next.
      if (outcome.review && mine()) { set({ busy: false, progress: [], stopped: { review: outcome.review, body, subject } }); announceStop(); return; }
      if (outcome.error) throw new Error(outcome.error);
      if (!outcome.result) throw new Error('The connection closed before the analysis finished. A run in the page ends when the page is reloaded or you sign out; choose email delivery to have TraceGrid finish it on its servers.');
    }
    if (!mine()) return;
    if (!await stillSignedIn(session)) { signedOut = true; throw new Error('The sign-in that started this run has ended.'); }
    if (!mine()) return;
    set({ busy: false, result: outcome.result });
    if (!shown) toast.success('Your Entity Search is ready.', { description: 'Open Entity Search in the Analyst Workspace to view and download the report.' });
  } catch (failure) {
    if (!mine()) return;
    const notice = signedOut ? 'You signed out, so the run ended. Nothing was kept.' : run.signal.aborted ? 'The run was stopped. Nothing was kept, and credits already used are not returned.' : failure instanceof Error ? failure.message : 'The analysis could not be completed.';
    set({ busy: false, notice, progress: signedOut ? [] : state.progress });
    if (!shown && !run.signal.aborted && !signedOut) toast.error('Your Entity Search did not finish.', { description: notice });
  } finally { clearInterval(watch); if (controller === run) controller = null; }
}
export function stopRun() { controller?.abort(); }
/** Whether this sign-in is still the one open in the browser: false once it ended, or another account signed in. */
async function stillSignedIn(session: string) {
  try {
    const response = await fetch('/api/report-deliveries', { cache: 'no-store' });
    if (response.status === 401) return false;
    const data = await response.json().catch(() => null) as { account?: { session?: string } } | null;
    return !data?.account?.session || data.account.session === session;
  } catch { return true; /* no answer is not a sign-out; the next check asks again */ }
}

/** Hands a run to TraceGrid's servers, which email its report when it is complete. */
export async function queueEmailedRun(body: Record<string, unknown>, recipients: string[], subject = String(body.subject ?? '')) {
  const session = state.session;
  set({ stopped: null });
  const response = await fetch('/api/analyst/entity-search', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ...body, delivery: { email: recipients } }) });
  const data = await response.json().catch(() => null) as { delivery?: DeliveryView; notices?: string[]; error?: { message?: string; review?: IntakeReview } } | null;
  // The Mission Conductor reviews the intake before it is queued: a premise public sources contradict stops it here.
  if (data?.error?.review) { if (state.session === session) { set({ stopped: { review: data.error.review, body, subject, recipients } }); announceStop(); } return; }
  if (!response.ok || !data?.delivery) throw new Error(data?.error?.message ?? 'The analysis could not be queued for email delivery.');
  if (state.session !== session) return;
  const delivery = data.delivery;
  set({ deliveries: [delivery, ...state.deliveries.filter(item => item.id !== delivery.id)].slice(0, 3), deliveryNotes: { ...state.deliveryNotes, [delivery.id]: (data.notices ?? []).slice(0, 4) } });
}
/** Back to the form after a stop: the intake stays as it was, to edit. */
export function editIntake() { set({ stopped: null }); }
/** The stopped request again, as an analysis of the claim: the report treats the premise as unconfirmed or refuted, never as fact. */
export async function runAsClaim() {
  const stopped = state.stopped;
  if (!stopped) return;
  const body = { ...stopped.body, premise: 'claim' };
  set({ stopped: null });
  if (stopped.recipients) await queueEmailedRun(body, stopped.recipients, stopped.subject);
  else await startRun(body, stopped.subject);
}
function replace(delivery: DeliveryView) {
  if (state.deliveries.some(item => item.id === delivery.id)) set({ deliveries: state.deliveries.map(item => item.id === delivery.id ? delivery : item) });
}
export async function cancelEmailedRun(id: string) {
  const response = await fetch(`/api/report-deliveries?id=${encodeURIComponent(id)}`, { method: 'DELETE', cache: 'no-store' });
  const data = await response.json().catch(() => null) as { delivery?: DeliveryView; error?: { message?: string } } | null;
  if (!response.ok || !data?.delivery) throw new Error(data?.error?.message ?? 'The run could not be cancelled.');
  replace(data.delivery);
}
export function dismissEmailedRun(id: string) { set({ deliveries: state.deliveries.filter(item => item.id !== id) }); }

/** The account's emailed runs still going, found again after a reload or a new sign-in: once per sign-in. */
let listedFor = '';
export function useOpenDeliveries(session: string) {
  useEffect(() => {
    if (listedFor === session) return;
    listedFor = session;
    void fetch('/api/report-deliveries?open=1', { cache: 'no-store' })
      .then(response => { if (!response.ok) throw new Error('not listed'); return response.json(); })
      .then((data: { deliveries?: DeliveryView[] } | null) => {
        if (!data?.deliveries?.length || state.session !== session) return;
        const known = new Set(state.deliveries.map(item => item.id));
        set({ deliveries: [...state.deliveries, ...data.deliveries.filter(item => !known.has(item.id)).reverse()].slice(0, 3) });
      })
      .catch(() => { listedFor = ''; });
  }, [session]);
}

/** While the page is open, follows the emailed runs that have not finished, every ten seconds. */
export function useFollowDeliveries(deliveries: DeliveryView[]) {
  const open = deliveries.filter(item => !TERMINAL.includes(item.status)).map(item => item.id).join(',');
  useEffect(() => {
    if (!open) return;
    let stopped = false;
    const follow = async () => {
      for (const id of open.split(',')) {
        try {
          const response = await fetch(`/api/report-deliveries?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
          const data = await response.json().catch(() => null) as { delivery?: DeliveryView } | null;
          if (!stopped && response.ok && data?.delivery) replace(data.delivery);
        } catch { /* the next check tries again */ }
      }
    };
    void follow();
    const timer = setInterval(() => { void follow(); }, 10_000);
    return () => { stopped = true; clearInterval(timer); };
  }, [open]);
}

// Referenced for parity with the intake labels; keeps the enum imports meaningful to the store module.
export const ENTITY_TYPE_KEYS = Object.keys(ENTITY_TYPES) as EntityType[];
export const SUBJECT_STATUS_KEYS = Object.keys(SUBJECT_STATUSES) as SubjectStatus[];
