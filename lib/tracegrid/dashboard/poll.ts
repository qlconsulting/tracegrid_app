/** Live dashboard cadence. Active collection is 2s, steady state is 5s, and a hidden tab or a rate limit waits 15s. */
export const POLL_ACTIVE_MS = 2000;
export const POLL_IDLE_MS = 5000;
export const POLL_BACKOFF_MS = 15000;

const ACTIVE = new Set(["collecting", "validating", "specifying", "consolidating"]);

export type PollIntervals = { activeMs: number; idleMs: number; backoffMs: number };

function readMs(value: string | undefined, fallback: number) {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1000 || parsed > 60000) return fallback;
  return parsed;
}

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

/** One delay for the next dashboard read. A read that took 8s or longer steps back to the steady interval. */
export function dashboardPollDelay(input: {
  hidden?: boolean;
  httpStatus?: number;
  missionStatus?: string;
  elapsedMs?: number;
  ok?: boolean;
}, intervals: PollIntervals = pollIntervals()): number {
  if (input.hidden || input.httpStatus === 429 || input.httpStatus === 503) return intervals.backoffMs;
  if ((input.elapsedMs ?? 0) >= 8000) return intervals.idleMs;
  if (input.ok && input.missionStatus && ACTIVE.has(input.missionStatus)) return intervals.activeMs;
  return intervals.idleMs;
}
