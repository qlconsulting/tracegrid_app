import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readTubeOnToolResult, resetTubeOnSummaryState, tubeonContentType, tubeonSummaries } from '../lib/tracegrid/tubeon-summary';

const url = 'https://news.example.org/report';
const id = '11111111-1111-4111-8111-111111111111';
const summary = 'A derived summary of the public page.';

function envelope(data: Record<string, unknown>, isError = false) {
  return { jsonrpc: '2.0', id: 4, result: { content: [{ type: 'text', text: JSON.stringify({ success: !isError, data, usage: { remaining_credits: 3 } }) }], isError } };
}

function scripted(onCall?: (body: { method?: string; params?: { name?: string; arguments?: Record<string, unknown> } }) => unknown) {
  const calls: { method?: string; params?: { name?: string; arguments?: Record<string, unknown> } }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const target = String(input);
    assert.equal(target, 'https://app.tubeonai.com/mcp');
    assert.equal(init?.redirect, 'manual');
    const body = JSON.parse(String(init?.body)) as { method?: string; params?: { name?: string; arguments?: Record<string, unknown> } };
    calls.push(body);
    assert.equal(JSON.stringify(body).includes('test-token'), false);
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('authorization'), 'Bearer test-token');
    const payload = body.method === 'initialize' ? { result: { protocolVersion: '2025-03-26' } }
      : body.method === 'tools/list' ? { result: { tools: [{ name: 'summarize' }, { name: 'search' }] } }
      : body.method === 'tools/call' ? (onCall?.(body) ?? envelope({ id, status: 'completed', summary, transcription: 'Spoken words stay out of the summary.' }))
      : {};
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json', 'mcp-session-id': 'session-1' } });
  };
  return { fetchImpl, calls };
}

const harness = { token: 'test-token', delay: async () => undefined, verify: async () => undefined };

test('summarize results keep the summary text and drop transcripts and credit fields', () => {
  const job = readTubeOnToolResult(envelope({ id, status: 'completed', summary: `  ${summary}\nSecond line.  `, transcription: 'full transcript', thumbnail: 'https://cdn.example/t.jpg' }));
  assert.equal(job.summary, `${summary} Second line.`);
  assert.equal(JSON.stringify(job).includes('transcript'), false);
  assert.equal(JSON.stringify(job).includes('remaining_credits'), false);
  assert.deepEqual(readTubeOnToolResult(envelope({ id, status: 'processing' })), { id, status: 'processing', summary: undefined });
});

test('content type stays inside the listed summarize types', () => {
  assert.equal(tubeonContentType(url, 'article'), 'article');
  assert.equal(tubeonContentType('https://www.youtube.com/watch?v=abcdefghijk', 'video'), 'youtube');
  assert.equal(tubeonContentType('https://rumble.com/v/example.html', 'video'), 'rumble');
  assert.equal(tubeonContentType('https://open.spotify.com/episode/abc', 'audio'), 'podcast');
  assert.equal(tubeonContentType('https://media.example.org/clip.mp3', 'audio'), 'audio');
});

test('a completed summary is cached and the same URL is not sent again', async () => {
  resetTubeOnSummaryState();
  const { fetchImpl, calls } = scripted();
  const first = await tubeonSummaries([{ url, kind: 'article' }, { url, kind: 'article' }, { kind: 'image', url: 'https://media.example.org/photo.jpg' }, { kind: 'article', url: 'http://news.example.org/insecure' }], { ...harness, fetch: fetchImpl });
  assert.deepEqual(first[url], { text: summary, pending: false });
  assert.equal(first['https://media.example.org/photo.jpg'], undefined);
  assert.equal(calls.filter(call => call.method === 'tools/call').length, 1);
  const created = calls.find(call => call.method === 'tools/call');
  assert.equal(created?.params?.name, 'summarize');
  assert.deepEqual(created?.params?.arguments, { action: 'create', url, options: { type: 'article', detail_level: 'simple' } });
  const second = await tubeonSummaries([{ url, kind: 'article' }], { ...harness, fetch: fetchImpl });
  assert.deepEqual(second[url], { text: summary, pending: false });
  assert.equal(calls.filter(call => call.method === 'tools/call').length, 1);
});

test('an uncertain create is not repeated', async () => {
  resetTubeOnSummaryState();
  const { fetchImpl, calls } = scripted(() => { throw new Error('socket closed'); });
  const first = await tubeonSummaries([{ url, kind: 'video' }], { ...harness, fetch: fetchImpl });
  assert.deepEqual(first[url], { text: null, pending: false });
  await tubeonSummaries([{ url, kind: 'video' }], { ...harness, fetch: fetchImpl });
  assert.equal(calls.filter(call => call.method === 'tools/call').length, 1);
  assert.equal((calls.find(call => call.method === 'tools/call')?.params?.arguments as { options?: { type?: string } }).options?.type, 'video');
});

test('a processing summary is polled with status and not created twice', async () => {
  resetTubeOnSummaryState();
  let callsToTool = 0;
  const { fetchImpl, calls } = scripted(() => {
    callsToTool += 1;
    return callsToTool === 1 ? envelope({ id, status: 'processing' }) : envelope({ id, status: 'completed', summary });
  });
  const result = await tubeonSummaries([{ url, kind: 'audio' }], { ...harness, fetch: fetchImpl });
  assert.deepEqual(result[url], { text: summary, pending: false });
  const toolCalls = calls.filter(call => call.method === 'tools/call');
  assert.equal(toolCalls.length, 2);
  assert.equal(toolCalls[0].params?.arguments?.action, 'create');
  assert.deepEqual(toolCalls[1].params?.arguments, { action: 'status', id });
  assert.equal((toolCalls[0].params?.arguments as { options?: { type?: string } }).options?.type, 'audio');
});

test('only eight public URLs are summarized in one request', async () => {
  resetTubeOnSummaryState();
  const { fetchImpl, calls } = scripted();
  const items = Array.from({ length: 9 }, (_, index) => ({ url: `https://news.example.org/story-${index}`, kind: 'article' }));
  await tubeonSummaries(items, { ...harness, fetch: fetchImpl });
  assert.equal(calls.filter(call => call.method === 'tools/call').length, 8);
});

test('new summary creates stay inside a one-minute budget', async () => {
  resetTubeOnSummaryState();
  const { fetchImpl, calls } = scripted();
  const items = Array.from({ length: 32 }, (_, index) => ({ url: `https://news.example.org/budget-${index}`, kind: 'article' as const }));
  for (let start = 0; start < items.length; start += 8) await tubeonSummaries(items.slice(start, start + 8), { ...harness, fetch: fetchImpl });
  assert.equal(calls.filter(call => call.method === 'tools/call').length, 30);
  const again = await tubeonSummaries([{ url: 'https://news.example.org/budget-extra', kind: 'article' }], { ...harness, fetch: fetchImpl });
  assert.deepEqual(again['https://news.example.org/budget-extra'], { text: null, pending: true });
  assert.equal(calls.filter(call => call.method === 'tools/call').length, 30);
});

test('a private destination is not sent to TubeOn', async () => {
  resetTubeOnSummaryState();
  const { fetchImpl, calls } = scripted();
  const result = await tubeonSummaries([{ url, kind: 'article' }], { ...harness, fetch: fetchImpl, verify: async () => { throw new Error('private'); } });
  assert.deepEqual(result[url], { text: null, pending: false });
  assert.equal(calls.some(call => call.method === 'tools/call'), false);
});
