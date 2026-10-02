const liveStatus = new Set(['collecting', 'validating', 'consolidating', 'specifying']);
/** A live journal read that takes this long yields the idle interval so the dashboard stays responsive. */
const LATENCY_DOWNGRADE_MS = 8000;

/** Live collection checks the saved journal often. Idle and hidden views wait, and a storage rejection waits longer. */
export function dashboardPollDelay(status: string | undefined, hidden: boolean, httpStatus = 0, elapsedMs = 0) {
  if (httpStatus === 429 || httpStatus === 503) return 15000;
  if (hidden) return 15000;
  if (!liveStatus.has(status ?? '')) return 5000;
  return elapsedMs >= LATENCY_DOWNGRADE_MS ? 5000 : 2000;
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
