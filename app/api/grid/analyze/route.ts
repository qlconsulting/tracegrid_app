import { createHash } from 'node:crypto';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { gridIdentity, gridFailure, gridHeaders, boundedBody } from '@/lib/tracegrid/grid/server';
import { gridAnalysisInput } from '@/lib/tracegrid/grid/analysis-contract';
import { analyzeGridMedia } from '@/lib/tracegrid/grid/analysis';
import type { GridAnalysis } from '@/lib/tracegrid/grid/contracts';
export const runtime = 'nodejs';
export const maxDuration = 120;
const pending = new Set<string>();
const receipts = new Map<string, { digest: string; expires: number; result?: GridAnalysis }>();
export const POST = withIdentityScope(async (request: Request) => {
  let subject: string | null = null;
  try {
    const actor = await gridIdentity(request); assertSameOriginBrowserRequest(request);
    const parsed = gridAnalysisInput.safeParse(await boundedBody(request, 7_000_000));
    if (!parsed.success) throw new RuntimeFailure('invalid_arguments', 'Supply a supported image, sampled video frames or transcript, and an analysis question.', 400);
    const input = parsed.data, id = `${actor.subject}:${input.requestId}`, digest = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    for (const [key, value] of receipts) if (value.expires < Date.now()) receipts.delete(key);
    const previous = receipts.get(id);
    if (previous) {
      if (previous.digest !== digest) throw new RuntimeFailure('invalid_arguments', 'This request ID belongs to different media.', 409);
      if (previous.result) return Response.json(previous.result, { headers: gridHeaders });
      throw new RuntimeFailure('task_busy', 'This analysis is still running or its result was not confirmed. It has not been repeated.', 409);
    }
    if (pending.has(actor.subject)) throw new RuntimeFailure('task_busy', 'Wait for your current media analysis to finish.', 409);
    if (receipts.size >= 128) throw new RuntimeFailure('task_busy', 'The media analysis service is busy. Please try later.', 429);
    subject = actor.subject; pending.add(subject); receipts.set(id, { digest, expires: Date.now() + 30 * 60_000 });
    const result = await analyzeGridMedia(input);
    receipts.set(id, { digest, expires: Date.now() + 30 * 60_000, result });
    return Response.json(result, { headers: gridHeaders });
  } catch (error) { return gridFailure(error); }
  finally { if (subject) pending.delete(subject); }
});
