import 'server-only';
import { z } from 'zod';
import { RuntimeFailure } from '../runtime/contracts';
import { withApiCoordination } from '../runtime/api-call';
import { publicSourceUrl } from '../source-retrieval/url';

/** Documented intake model. URL page reading uses this Gemini model. */
export const QOLABA_INTAKE_MODEL = 'google/gemini-2.5-flash';
export const QOLABA_CHAT_URL = 'https://api.platform.qolaba.ai/api/v1/chat/completions';

const completionSchema = z.object({
  choices: z.array(z.object({
    finish_reason: z.string().nullable().optional(),
    message: z.object({
      content: z.string().nullable().optional(),
      tool_calls: z.array(z.object({
        id: z.string(),
        function: z.object({ name: z.string(), arguments: z.union([z.string(), z.record(z.unknown())]) }),
      })).optional(),
    }),
  })).min(1),
});
export type QolabaCompletion = z.infer<typeof completionSchema>;

export function intakeSourcePage(mission?: { contentSource?: { kind?: string; url?: string } | null }) {
  const source = mission?.contentSource;
  if (source?.kind !== 'url' || !source.url) return null;
  try { return publicSourceUrl(source.url).href; } catch { return null; }
}

/** Leave one public page address visible. Every other address is removed so page reading cannot open it. */
export function isolateIntakePage(prompt: string, pageUrl: string) {
  const scrubbed = prompt.replace(/https?:\/\/[^\s<>"')\]]+/gi, found => found === pageUrl ? found : '[link omitted]');
  return `Read only this public page. Do not search the web, follow links, or open any other address. Quotes must be exact passages already present in the supplied source text.\n${pageUrl}\n\n${scrubbed}`;
}

/** Qolaba did not serve the request: no key, a rejected key, no model, capacity, an outage or no response at all. */
export class QolabaUnavailable extends RuntimeFailure {}

function intakeFailure(status: number) {
  if (status === 401 || status === 403) return new QolabaUnavailable('not_configured', 'TraceGrid intelligence rejected its credential. No generation was started.', status);
  if ([404, 408, 429].includes(status) || status >= 500) return new QolabaUnavailable('not_configured', 'TraceGrid intelligence models are currently unavailable. Please try again shortly.', status);
  return new RuntimeFailure('provider_error', `Intake review model request failed (HTTP ${status}). No retry was made.`, 502);
}

/** One intake chat completion. Page reading stays available only for the isolated public page. */
export async function postQolabaChat(body: Record<string, unknown>, signal: AbortSignal): Promise<QolabaCompletion> {
  const apiKey = process.env.QOLABA_API_KEY?.trim();
  if (!apiKey) throw new QolabaUnavailable('not_configured', 'TraceGrid intelligence is not configured. No generation was started.', 503);
  const payload = await withApiCoordination('qolaba', 'intake-completion', async () => {
    let response: Response;
    try {
      response = await fetch(QOLABA_CHAT_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
        signal,
      });
    } catch (error) {
      // A cancelled or timed-out request may have reached Qolaba, so it is never resent elsewhere.
      if (signal.aborted) throw error;
      throw new QolabaUnavailable('not_configured', 'TraceGrid intelligence models are currently unavailable. Please try again shortly.', 503);
    }
    if (!response.ok) { await response.arrayBuffer().catch(() => undefined); throw intakeFailure(response.status); }
    return response.json() as Promise<unknown>;
  }, { signal });
  const parsed = completionSchema.safeParse(payload);
  if (!parsed.success) throw new RuntimeFailure('provider_error', 'Intake review model request failed (HTTP 502). No retry was made.', 502);
  return parsed.data;
}
