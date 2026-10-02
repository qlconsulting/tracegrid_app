const liveStatus = new Set(['collecting', 'validating', 'consolidating', 'specifying']);
/** A live journal read that takes this long yields the idle interval so the dashboard stays responsive. */
const LATENCY_DOWNGRADE_MS = 8000;

export const POLL_ACTIVE_MS = 2000;
export const POLL_IDLE_MS = 5000;
export const POLL_BACKOFF_MS = 15000;

export type PollIntervals = { activeMs: number; idleMs: number; backoffMs: number };

function readMs(value: string | undefined, fallback: number) {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1000 || parsed > 60000) return fallback;
  return parsed;
}

/** Worker variables can tune the same 2s / 5s / 15s cadence. Unsafe values stay on the defaults. */
export function pollIntervals(env: {
  TRACEGRID_POLL_ACTIVE_MS?: string;
  TRACEGRID_POLL_IDLE_MS?: string;
  TRACEGRID_POLL_BACKOFF_MS?: string;
} = {}): PollIntervals {
  return {
    activeMs: readMs(env.TRACEGRID_POLL_ACTIVE_MS, POLL_ACTIVE_MS),
    idleMs: readMs(env.TRACEGRID_POLL_IDLE_MS, POLL_IDLE_MS),
    backoffMs: readMs(env.TRACEGRID_POLL_BACKOFF_MS, POLL_BACKOFF_MS),
  };
}

/** Live collection checks the saved journal often. Idle and hidden views wait, and a storage rejection waits longer. */
export function dashboardPollDelay(status: string | undefined, hidden: boolean, httpStatus = 0, elapsedMs = 0, intervals: PollIntervals = pollIntervals()) {
  if (httpStatus === 429 || httpStatus === 503) return intervals.backoffMs;
  if (hidden) return intervals.backoffMs;
  if (!liveStatus.has(status ?? '')) return intervals.idleMs;
  return elapsedMs >= LATENCY_DOWNGRADE_MS ? intervals.idleMs : intervals.activeMs;
}

export type DashboardPollArrival = { action: 'check' } | { action: 'queue' } | { action: 'wait'; delay: number };

/** One checker owns the loop. A hidden tab only waits, and a check already running is remembered once. */
export function dashboardPollArrival(hidden: boolean, inFlight: boolean): DashboardPollArrival {
  if (inFlight) return { action: 'queue' };
  if (hidden) return { action: 'wait', delay: dashboardPollDelay(undefined, true) };
  return { action: 'check' };
}

/** After a check, the same timer schedules the next read. A remembered check runs at once unless the tab is hidden or storage asked for a longer wait. */
export function dashboardPollResume(status: string | undefined, hidden: boolean, httpStatus: number, queued: boolean, elapsedMs = 0) {
  if (queued && !hidden && httpStatus !== 429 && httpStatus !== 503 && elapsedMs < LATENCY_DOWNGRADE_MS) return 0;
  return dashboardPollDelay(status, hidden, httpStatus, elapsedMs);
}
