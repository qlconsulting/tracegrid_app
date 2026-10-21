// @ts-ignore `opennextjs-cloudflare build` generates this module before Wrangler bundles this entry.
import handler from '../.open-next/worker.js';
import { runScheduledHandoffs } from '../lib/tracegrid/conductor/scheduled-handoffs';

// @ts-ignore Keeps any Durable Object classes the generated worker defines.
export * from '../.open-next/worker.js';

type WorkerEnv = { TEABLE_APP_TOKEN?: string; URL?: string };
type WorkerContext = { waitUntil(promise: Promise<unknown>): void };

// Same ceiling as MAX_PDF_BYTES in lib/tracegrid/report-pdf.ts. Applied here so OpenNext cannot buffer a larger upload first.
const VERIFY_PATH = '/api/reports/verify';
const MAX_VERIFY_BYTES = 24 * 1024 * 1024;

function verifyTooLarge(): Response {
  return Response.json(
    { error: { code: 'invalid_arguments', message: 'Choose a PDF of 24 MB or less.' } },
    { status: 413, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } },
  );
}

/** Reads a verification upload only up to 24 MB. A larger body never reaches the app. */
async function limitVerificationUpload(request: Request): Promise<Request | Response> {
  const url = new URL(request.url);
  if (request.method !== 'POST' || url.pathname !== VERIFY_PATH) return request;
  const declared = request.headers.get('content-length');
  if (declared !== null && Number(declared) > MAX_VERIFY_BYTES) return verifyTooLarge();
  if (!request.body) return request;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_VERIFY_BYTES) {
      await reader.cancel().catch(() => undefined);
      return verifyTooLarge();
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new Request(request, { body });
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: WorkerContext) {
    const gated = await limitVerificationUpload(request);
    if (gated instanceof Response) return gated;
    return handler.fetch(gated, env, ctx);
  },
  async scheduled(_controller: unknown, env: WorkerEnv, ctx: WorkerContext) {
    const results = await runScheduledHandoffs(request => handler.fetch(request, env, ctx), env);
    for (const result of results) if (result.outcome !== 'accepted') console.error(`[TraceGrid scheduler] ${result.name}: ${result.outcome}`);
  },
};
