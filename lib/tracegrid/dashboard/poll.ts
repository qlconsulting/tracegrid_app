const liveStatus = new Set(['collecting', 'validating', 'consolidating', 'specifying']);

/** Live collection checks the saved journal often. Idle and hidden views wait, and a storage rejection waits longer. */
export function dashboardPollDelay(status: string | undefined, hidden: boolean, httpStatus = 0) {
  if (httpStatus === 429 || httpStatus === 503) return 15000;
  if (hidden) return 15000;
  return liveStatus.has(status ?? '') ? 2000 : 5000;
}
