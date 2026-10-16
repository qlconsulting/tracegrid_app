import type { ProgressEvent, RunError, SocialResearchEvent, SocialResearchOutcome } from './contract';

/** A pause longer than this repeats the last progress line, so the page's timer and every proxy see the run is alive. */
export const HEARTBEAT_MS = 15_000;
const REPORT_MARKER = '\u0000PDF\u0000', DECK_MARKER = '\u0000DECK\u0000', SLICE = 1 << 20;

/**
 * The result line in pieces: each issued PDF's base64 goes out in slices, so a large document is never copied into one
 * line in memory. Base64 needs no escaping in JSON, so the pieces join into the same line JSON.stringify would write.
 */
export function* resultLine(result: SocialResearchOutcome): Generator<string> {
  const json = JSON.stringify({ type: 'result', result: { ...result, report: { ...result.report, base64: REPORT_MARKER }, ...(result.deck ? { deck: { ...result.deck, base64: DECK_MARKER } } : {}) } });
  const pieces: { marker: string; base64: string }[] = [{ marker: JSON.stringify(REPORT_MARKER).slice(1, -1), base64: result.report.base64 }];
  if (result.deck) pieces.push({ marker: JSON.stringify(DECK_MARKER).slice(1, -1), base64: result.deck.base64 });
  let rest = json;
  for (const piece of pieces.sort((a, b) => json.indexOf(a.marker) - json.indexOf(b.marker))) {
    const at = rest.indexOf(piece.marker);
    yield rest.slice(0, at);
    for (let index = 0; index < piece.base64.length; index += SLICE) yield piece.base64.slice(index, index + SLICE);
    rest = rest.slice(at + piece.marker.length);
  }
  yield `${rest}\n`;
}

/**
 * A run as newline-delimited JSON: progress lines while it works, then exactly one result line (the issued PDFs and how
 * the run went, never the report's markup) or one error line. Cancelling the stream (the window closed or the analyst
 * pressed Stop) or the request's own abort stops the run; nothing is kept.
 */
export function streamRun(
  run: (emit: (event: ProgressEvent) => void, signal: AbortSignal) => Promise<SocialResearchOutcome>,
  failure: (error: unknown) => RunError,
  options: { heartbeatMs?: number; signal?: AbortSignal } = {},
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder(), stop = new AbortController();
  const beat = options.heartbeatMs ?? HEARTBEAT_MS;
  let closed = false, sent = Date.now(), last: { event: ProgressEvent; at: number } | null = null, timer: ReturnType<typeof setInterval> | undefined;
  if (options.signal?.aborted) stop.abort(); else options.signal?.addEventListener('abort', () => stop.abort(), { once: true });
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: SocialResearchEvent) => {
        if (closed) return;
        let pieces: string[];
        try { pieces = event.type === 'result' && typeof event.result?.report?.base64 === 'string' ? [...resultLine(event.result)] : [`${JSON.stringify(event)}\n`]; }
        catch { pieces = [`${JSON.stringify({ type: 'error', error: { code: 'unavailable', message: 'The run finished, but its result could not be sent. Nothing was kept.' } })}\n`]; }
        try { for (const piece of pieces) controller.enqueue(encoder.encode(piece)); sent = Date.now(); } catch { closed = true; stop.abort(); }
      };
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
