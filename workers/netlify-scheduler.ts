import { runScheduledHandoffs } from '../lib/tracegrid/conductor/scheduled-handoffs';

/**
 * Netlify scheduled function: each minute, the same signed hand-offs the Cloudflare Worker cron runs.
 * Work stays in the Next.js app routes; this function only posts the signed requests.
 * ESM default export avoids Lambda compatibility mode so site secrets are not capped at 4KB.
 */
export default async function missionScheduler() {
  const results = await runScheduledHandoffs(
    request => fetch(request, { redirect: 'error', signal: AbortSignal.timeout(55_000) }),
    process.env,
  );
  for (const result of results) {
    if (result.outcome !== 'accepted' && result.outcome !== 'unconfigured') {
      console.error(`[TraceGrid scheduler] ${result.name}: ${result.outcome}`);
    }
  }
  const failed = results.some(result => result.outcome !== 'accepted' && result.outcome !== 'unconfigured');
  return new Response(null, { status: failed ? 500 : 204 });
}
