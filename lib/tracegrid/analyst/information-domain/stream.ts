import type { InformationDomainEvent, InformationDomainOutcome, ProgressEvent } from './contract';

/** A pause longer than this repeats the last progress line, so the page's timer and every proxy see the run is alive. */
export const HEARTBEAT_MS = 15_000;
const PDF_MARKER = '\u0000PDF\u0000', PDF_SLICE = 1 << 20;
/**
 * The result line in pieces: the issued PDF's base64 goes out in slices, so a large report is never copied into one
 * line in memory. Base64 needs no escaping in JSON, so the pieces join into the same line JSON.stringify would write.
 */
export function* resultLine(result: InformationDomainOutcome): Generator<string> {
  const json = JSON.stringify({ type: 'result', result: { ...result, report: { ...result.report, base64: PDF_MARKER } } });
  const marker = JSON.stringify(PDF_MARKER).slice(1, -1), at = json.indexOf(marker), base64 = result.report.base64;
  yield json.slice(0, at);
  for (let index = 0; index < base64.length; index += PDF_SLICE) yield base64.slice(index, index + PDF_SLICE);
  yield `${json.slice(at + marker.length)}\n`;
}

/**
 * A run as newline-delimited JSON: progress lines while it works, then exactly one result line (the issued PDF and how
 * the run went, never the report's markup) or one error line. Cancelling the
 * stream (the page closed or the analyst pressed Stop) or the request's own abort stops the run; nothing is kept.
 */
export function streamRun(
  run: (emit: (event: ProgressEvent) => void, signal: AbortSignal) => Promise<InformationDomainOutcome>,
  failure: (error: unknown) => { code: string; message: string },
  options: { heartbeatMs?: number; signal?: AbortSignal } = {},
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder(), stop = new AbortController();
  const beat = options.heartbeatMs ?? HEARTBEAT_MS;
  let closed = false, sent = Date.now(), last: { event: ProgressEvent; at: number } | null = null, timer: ReturnType<typeof setInterval> | undefined;
  if (options.signal?.aborted) stop.abort(); else options.signal?.addEventListener('abort', () => stop.abort(), { once: true });
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: InformationDomainEvent) => {
        if (closed) return;
        let pieces: string[];
        try { pieces = event.type === 'result' && typeof event.result?.report?.base64 === 'string' ? [...resultLine(event.result)] : [`${JSON.stringify(event)}\n`]; }
        catch { pieces = [`${JSON.stringify({ type: 'error', error: { code: 'unavailable', message: 'The run finished, but its result could not be sent. Nothing was kept.' } })}\n`]; }
        try { for (const piece of pieces) controller.enqueue(encoder.encode(piece)); sent = Date.now(); } catch { closed = true; stop.abort(); }
      };
      // Checked often, sent only after `beat` of quiet, so the repeat comes within a few seconds of it.
      timer = setInterval(() => {
        if (last && Date.now() - sent >= beat) send({ ...last.event, elapsedMs: last.event.elapsedMs + Date.now() - last.at });
      }, Math.min(5_000, beat));
      run(event => { last = { event, at: Date.now() }; send(event); }, stop.signal)
        .then(result => send({ type: 'result', result }), error => send({ type: 'error', error: failure(error) }))
        .finally(() => {
          clearInterval(timer);
          if (closed) return;
          closed = true;
          try { controller.close(); } catch { /* the reader already cancelled */ }
        });
    },
    cancel() { closed = true; clearInterval(timer); stop.abort(); },
  });
}
