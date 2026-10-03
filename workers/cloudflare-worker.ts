// @ts-ignore `opennextjs-cloudflare build` generates this module before Wrangler bundles this entry.
import handler from '../.open-next/worker.js';
import { runScheduledHandoffs } from '../lib/tracegrid/conductor/scheduled-handoffs';

// @ts-ignore Keeps any Durable Object classes the generated worker defines.
export * from '../.open-next/worker.js';

type WorkerEnv = { TEABLE_APP_TOKEN?: string; URL?: string };
type WorkerContext = { waitUntil(promise: Promise<unknown>): void };

export default {
  fetch: handler.fetch,
  async scheduled(_controller: unknown, env: WorkerEnv, ctx: WorkerContext) {
    const results = await runScheduledHandoffs(request => handler.fetch(request, env, ctx), env);
    for (const result of results) if (result.outcome !== 'accepted') console.error(`[TraceGrid scheduler] ${result.name}: ${result.outcome}`);
  },
};
