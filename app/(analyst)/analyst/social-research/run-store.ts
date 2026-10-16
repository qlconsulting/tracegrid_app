'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { DEFAULT_LIMIT, type ProgressEvent, type ResearchDepth, type ResearchMode, type ResearchPlatform, type SocialResearchEvent, type SocialResearchOutcome } from '@/lib/tracegrid/analyst/social-research/contract';
import { TERMINAL, type DeliveryView } from '@/lib/tracegrid/report-delivery/contract';

/*
 * The Social Research page's run, kept outside the page (owner direction, 2026-10-16): research can take up to 30
 * minutes, and the analyst can switch tabs or open any other part of TraceGrid while it works and come back to its
 * progress or its report. A run in the page belongs to the sign-in that started it: it ends when the window is closed
 * or reloaded, or at sign-out, and a page opened for another sign-in starts clean. A run with email delivery runs on
 * TraceGrid's servers instead and goes on after the window closes; this page only follows it.
 */

export type Draft = {
  mode: ResearchMode; platform: ResearchPlatform; query: string; url: string; depth: ResearchDepth; limit: number;
  briefingDeck: boolean; includeMedia: boolean; emailWhenDone: boolean; emailTo: string;
};
export const EMPTY_DRAFT: Draft = { mode: 'discover', platform: 'web', query: '', url: '', depth: 'quick', limit: DEFAULT_LIMIT, briefingDeck: false, includeMedia: false, emailWhenDone: false, emailTo: '' };
type RunState = {
  session: string;
  draft: Draft;
  busy: boolean; startedAt: number; subject: string; progress: ProgressEvent[]; notice: string; result: SocialResearchOutcome | null;
  deliveries: DeliveryView[];
};

const initial = (session: string, email = ''): RunState => ({ session, draft: { ...EMPTY_DRAFT, emailTo: email }, busy: false, startedAt: 0, subject: '', progress: [], notice: '', result: null, deliveries: [] });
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

export function useSocialResearchRun(session: string, email: string) {
  claim(session, email);
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    shown += 1;
    return () => { shown -= 1; };
  }, []);
  return current;
}
export function updateDraft(change: Partial<Draft>) { set({ draft: { ...state.draft, ...change } }); }
export const runSnapshot = () => state;

/** While a run works in the page, closing or reloading the window asks first: it would end the run. */
const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };

/** Starts a run in the page. It keeps going while the analyst switches tabs or uses the rest of TraceGrid. */
export async function startRun(body: Record<string, unknown>, subject: string) {
  if (state.busy) return;
  const run = new AbortController();
  controller = run;
  const session = state.session;
  set({ busy: true, startedAt: Date.now(), subject, progress: [], notice: '', result: null });
  const mine = () => controller === run && state.session === session;
  let outcome: { result: SocialResearchOutcome | null; error: string } = { result: null, error: '' };
  let signedOut = false;
  const check = async () => { if (!await stillSignedIn(session)) { signedOut = true; run.abort(); } };
  const watch = setInterval(() => { void check(); }, 60_000);
  window.addEventListener('beforeunload', guard);
  try {
    const response = await fetch('/api/analyst/social-research', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson, application/json' }, body: JSON.stringify(body), signal: run.signal });
    if (!(response.headers.get('content-type') ?? '').includes('ndjson') || !response.body) {
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || data.error) throw new Error(data?.error?.message ?? 'The research could not be completed.');
      outcome = { result: data as SocialResearchOutcome, error: '' };
    } else {
      const handle = (line: string) => {
        let event: SocialResearchEvent;
        try { event = JSON.parse(line) as SocialResearchEvent; } catch { return; }
        if (!mine()) return;
        if (event.type === 'progress') set({ progress: state.progress.length && state.progress[state.progress.length - 1].message === event.message ? [...state.progress.slice(0, -1), event] : [...state.progress, event].slice(-16) });
        else if (event.type === 'result') outcome.result = event.result;
        else if (event.type === 'error') outcome.error = event.error?.message || 'The research could not be completed.';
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
      if (outcome.error) throw new Error(outcome.error);
      if (!outcome.result) throw new Error('The connection closed before the research finished. A run in the page ends when its window is closed or reloaded, or at sign-out; choose email delivery to have TraceGrid finish it on its servers.');
    }
    if (!mine()) return;
    if (!await stillSignedIn(session)) { signedOut = true; throw new Error('The sign-in that started this run has ended.'); }
    if (!mine()) return;
    set({ busy: false, result: outcome.result });
    if (!shown) toast.success('Your Social Research is ready.', { description: 'Open Social Research in the Analyst Workspace to view and download the report.' });
  } catch (failure) {
    if (!mine()) return;
    const notice = signedOut ? 'You signed out, so the run ended. Nothing was kept.' : run.signal.aborted ? 'The run was stopped. Nothing was kept; research already started is still charged.' : failure instanceof Error ? failure.message : 'The research could not be completed.';
    set({ busy: false, notice, progress: signedOut ? [] : state.progress });
    if (!shown && !run.signal.aborted && !signedOut) toast.error('Your Social Research did not finish.', { description: notice });
  } finally { clearInterval(watch); window.removeEventListener('beforeunload', guard); if (controller === run) controller = null; }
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

/** Hands a run to TraceGrid's servers, which email its report (and its briefing deck, when chosen) when it is complete. */
export async function queueEmailedRun(body: Record<string, unknown>, recipients: string[]) {
  const session = state.session;
  const response = await fetch('/api/analyst/social-research', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ...body, delivery: { email: recipients } }) });
  const data = await response.json().catch(() => null) as { delivery?: DeliveryView; error?: { message?: string } } | null;
  if (!response.ok || !data?.delivery) throw new Error(data?.error?.message ?? 'The research could not be queued for email delivery.');
  if (state.session !== session) return;
  const delivery = data.delivery;
  set({ deliveries: [delivery, ...state.deliveries.filter(item => item.id !== delivery.id)].slice(0, 3) });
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

/** The account's emailed Social Research runs still going, found again after a reload or a new sign-in: once per sign-in. */
let listedFor = '';
export function useOpenDeliveries(session: string) {
  useEffect(() => {
    if (listedFor === session) return;
    listedFor = session;
    void fetch('/api/report-deliveries?open=1', { cache: 'no-store' })
      .then(response => { if (!response.ok) throw new Error('not listed'); return response.json(); })
      .then((data: { deliveries?: DeliveryView[] } | null) => {
        const mine = (data?.deliveries ?? []).filter(item => item.kind === 'social-research');
        if (!mine.length || state.session !== session) return;
        const known = new Set(state.deliveries.map(item => item.id));
        set({ deliveries: [...state.deliveries, ...mine.filter(item => !known.has(item.id)).reverse()].slice(0, 3) });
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
