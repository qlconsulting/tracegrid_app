import assert from 'node:assert/strict';
import { test } from 'node:test';
import { claim, runSnapshot, startRun, updateDraft } from '../app/(analyst)/analyst/information-domain/run-store';

/* The Information Domain Analysis run outside its page (owner request, 2026-10-15). */

const RESULT = { report: { base64: 'JVBERi0=', filename: 'aqaba.pdf', documentId: 'TG-AAAA-BBBB-CCCC', title: 'Aqaba port reports', signed: false }, run: { rounds: [], stop: null, readInFull: 0, durationMs: 1000, ceilingMs: 900_000 }, sources: 3, readInFull: 1, collectedAt: '2026-10-15T13:42:00.000Z' };
const tick = () => new Promise(resolve => setTimeout(resolve, 10));

/** The IDA route as a stream: one progress line, then the result once `release` is called; it stops when aborted. */
function streamingFetch() {
  let release = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  const calls: string[] = [];
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push(String(url));
    if (!String(url).includes('/api/analyst/information-domain')) return Response.json({ account: { email: 'a@example.org', configured: true } });
    const encoder = new TextEncoder();
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        init?.signal?.addEventListener('abort', () => controller.error(new DOMException('The operation was aborted.', 'AbortError')), { once: true });
        controller.enqueue(encoder.encode(`${JSON.stringify({ type: 'progress', stage: 'collect', message: 'Collecting sources', elapsedMs: 10 })}\n`));
        void gate.then(() => { try { controller.enqueue(encoder.encode(`${JSON.stringify({ type: 'result', result: RESULT })}\n`)); controller.close(); } catch { /* aborted */ } });
      },
    }), { headers: { 'content-type': 'application/x-ndjson; charset=utf-8' } });
  }) as typeof globalThis.fetch;
  return { fetch, release: () => release(), calls };
}

test('a run started in the page keeps going without the page, and its report waits for the analyst', async () => {
  const original = globalThis.fetch;
  const server = streamingFetch();
  globalThis.fetch = server.fetch;
  try {
    claim('session-a', 'a@example.org');
    assert.equal(runSnapshot().draft.emailTo, 'a@example.org', 'the email field starts with the account\'s own address');
    updateDraft({ subject: 'Aqaba port reports' });
    const running = startRun({ subject: 'Aqaba port reports' }, 'Aqaba port reports');
    await tick();
    // No page is mounted here at all: the run is the store's, not the page's.
    assert.equal(runSnapshot().busy, true);
    assert.deepEqual(runSnapshot().progress.map(event => event.message), ['Collecting sources']);
    server.release();
    await running;
    assert.deepEqual([runSnapshot().busy, runSnapshot().result?.report.documentId, runSnapshot().draft.subject], [false, 'TG-AAAA-BBBB-CCCC', 'Aqaba port reports']);
    // The same sign-in finds it all again.
    claim('session-a', 'a@example.org');
    assert.equal(runSnapshot().result?.report.documentId, 'TG-AAAA-BBBB-CCCC');
  } finally { globalThis.fetch = original; }
});

test('another sign-in never sees the last one\'s run, and a run still going is stopped', async () => {
  const original = globalThis.fetch;
  const server = streamingFetch();
  globalThis.fetch = server.fetch;
  try {
    claim('session-b', 'b@example.org');
    assert.deepEqual([runSnapshot().result, runSnapshot().draft.subject, runSnapshot().draft.emailTo], [null, '', 'b@example.org']);
    const running = startRun({ subject: 'x' }, 'x');
    await tick();
    assert.equal(runSnapshot().busy, true);
    claim('session-c', 'c@example.org');
    await running;
    server.release();
    await tick();
    assert.deepEqual([runSnapshot().busy, runSnapshot().result, runSnapshot().progress, runSnapshot().draft.emailTo], [false, null, [], 'c@example.org']);
  } finally { globalThis.fetch = original; }
});
