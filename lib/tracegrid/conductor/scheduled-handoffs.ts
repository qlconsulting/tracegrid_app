import { TEABLE_BUDGET_PATH, teableBudgetSignature } from '../intelligence/teable-budget-auth';
import { REPORT_DELIVERY_PATH, deliverySignature } from '../report-delivery/runner-auth';
import { MISSION_RUNNER_PATH, missionRunnerOrigin, runnerSignature } from './runner-auth';

type ScheduledHandoff = {
  name: 'mission-sweep' | 'teable-budget-drain' | 'report-delivery-sweep';
  path: string;
  body: string;
  accepted: number;
  sign: (body: string, timestamp: string, secret: string) => string;
};

export type ScheduledHandoffResult = { name: ScheduledHandoff['name']; outcome: 'accepted' | 'unconfigured' | 'failed' | `http-${number}` };

export const SCHEDULED_HANDOFFS: readonly ScheduledHandoff[] = [
  { name: 'mission-sweep', path: MISSION_RUNNER_PATH, body: JSON.stringify({ action: 'sweep' }), accepted: 202, sign: runnerSignature },
  { name: 'teable-budget-drain', path: TEABLE_BUDGET_PATH, body: '{"action":"drain"}', accepted: 204, sign: teableBudgetSignature },
  // Reports TraceGrid emails when complete (owner request, 2026-10-15): the sweep answers once its drives finish.
  { name: 'report-delivery-sweep', path: REPORT_DELIVERY_PATH, body: '{"action":"sweep"}', accepted: 202, sign: deliverySignature },
];

export function scheduledHandoffRequest(handoff: ScheduledHandoff, origin: string, secret: string, now = Date.now()): Request {
  const timestamp = String(now);
  return new Request(new URL(handoff.path, origin), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-tracegrid-time': timestamp, 'x-tracegrid-signature': handoff.sign(handoff.body, timestamp, secret) },
    body: handoff.body,
  });
}

/** Runs on the Worker's minute trigger. Missing configuration sends nothing, so queued work waits for a later run. */
export async function runScheduledHandoffs(send: (request: Request) => Promise<Response>, env: { TEABLE_APP_TOKEN?: string; URL?: string }, now = Date.now()): Promise<ScheduledHandoffResult[]> {
  let origin = '';
  try { origin = env.URL ? missionRunnerOrigin({ URL: env.URL }) : ''; } catch { origin = ''; }
  const secret = env.TEABLE_APP_TOKEN;
  if (!secret || !origin) return SCHEDULED_HANDOFFS.map(handoff => ({ name: handoff.name, outcome: 'unconfigured' }));
  return Promise.all(SCHEDULED_HANDOFFS.map(async (handoff): Promise<ScheduledHandoffResult> => {
    try {
      const response = await send(scheduledHandoffRequest(handoff, origin, secret, now));
      return { name: handoff.name, outcome: response.status === handoff.accepted ? 'accepted' : `http-${response.status}` };
    } catch {
      return { name: handoff.name, outcome: 'failed' };
    }
  }));
}

const LOCAL_DELIVERY_SWEEP = Symbol.for('tracegrid.local-report-delivery-sweep');
/**
 * `next dev` drives the reports it queued for email the same way (scope local): never a delivery queued elsewhere.
 * Started once per server from `instrumentation.ts`; missing configuration sends nothing.
 */
export function startLocalDeliverySweep(options: { send?: (request: Request) => Promise<Response>; every?: number; env?: { TEABLE_APP_TOKEN?: string } } = {}) {
  const holder = globalThis as typeof globalThis & { [LOCAL_DELIVERY_SWEEP]?: ReturnType<typeof setInterval> };
  if (holder[LOCAL_DELIVERY_SWEEP]) return holder[LOCAL_DELIVERY_SWEEP];
  const send = options.send ?? (request => fetch(request, { signal: AbortSignal.timeout(900_000) }));
  const sweep = { ...SCHEDULED_HANDOFFS.find(handoff => handoff.name === 'report-delivery-sweep')!, body: JSON.stringify({ action: 'sweep', scope: 'local' }) };
  let sweeping = false;
  const timer = setInterval(async () => {
    const secret = (options.env ?? process.env).TEABLE_APP_TOKEN;
    if (sweeping || !secret) return;
    let origin: string;
    try { origin = missionRunnerOrigin(); } catch { return; }
    sweeping = true;
    try { await send(scheduledHandoffRequest(sweep, origin, secret)); } catch { /* The next minute sweeps again. */ } finally { sweeping = false; }
  }, options.every ?? LOCAL_SWEEP_MS);
  timer.unref?.();
  holder[LOCAL_DELIVERY_SWEEP] = timer;
  return timer;
}

/** How often `next dev` sends itself the mission sweep, as the Worker's minute trigger does. */
export const LOCAL_SWEEP_MS = 60_000;
/** A sweep answers once its drives finish; the server keeps driving after this, and the next minute's sweep skips missions still leased. */
const LOCAL_SWEEP_WAIT_MS = 55_000;
const LOCAL_SWEEP = Symbol.for('tracegrid.local-mission-sweep');

/**
 * `next dev` has no Cron Trigger, so this server did not continue its own lapsed steps. Started once per server
 * (`instrumentation.ts`), this sends the server the Worker's signed mission sweep, scoped to the missions this server has
 * run, so a development server never takes over a mission started elsewhere. Only the mission sweep runs here; the Teable
 * budget drain stays with the Worker. Missing configuration sends nothing.
 */
export function startLocalMissionSweep(options: { send?: (request: Request) => Promise<Response>; every?: number; env?: { TEABLE_APP_TOKEN?: string } } = {}) {
  const holder = globalThis as typeof globalThis & { [LOCAL_SWEEP]?: ReturnType<typeof setInterval> };
  if (holder[LOCAL_SWEEP]) return holder[LOCAL_SWEEP];
  const send = options.send ?? (request => fetch(request, { signal: AbortSignal.timeout(LOCAL_SWEEP_WAIT_MS) }));
  const sweep = { ...SCHEDULED_HANDOFFS.find(handoff => handoff.name === 'mission-sweep')!, body: JSON.stringify({ action: 'sweep', scope: 'local' }) };
  let sweeping = false;
  const timer = setInterval(async () => {
    const secret = (options.env ?? process.env).TEABLE_APP_TOKEN;
    if (sweeping || !secret) return;
    let origin: string;
    try { origin = missionRunnerOrigin(); } catch { return; }
    sweeping = true;
    try { await send(scheduledHandoffRequest(sweep, origin, secret)); } catch { /* The next minute sweeps again. */ } finally { sweeping = false; }
  }, options.every ?? LOCAL_SWEEP_MS);
  timer.unref?.();
  holder[LOCAL_SWEEP] = timer;
  return timer;
}
