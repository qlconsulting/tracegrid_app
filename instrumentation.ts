/**
 * `next dev` has no Cron Trigger, so this server sends itself the Worker's minute mission sweep (2026-10-13). The deployed
 * Worker keeps its own trigger (`workers/cloudflare-worker.ts`); production builds and other runtimes start nothing here.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'development') {
    const { startLocalMissionSweep } = await import('./lib/tracegrid/conductor/scheduled-handoffs');
    startLocalMissionSweep();
  }
}
