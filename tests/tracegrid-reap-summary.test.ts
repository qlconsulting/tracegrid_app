import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INTAKE_SUMMARY_CHARS, INTAKE_SUMMARY_SENTENCES, intakeSummaryBrief, reapSummaries, reapSummaryCacheKey, resetReapSummaryState } from '../lib/tracegrid/reap-summary';

const url = 'https://news.example.org/report';
const id = '11111111-1111-4111-8111-111111111111';
const harness = { token: 'test-token', delay: async () => undefined, verify: async () => undefined };
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });

/** Scripts Reap's REST automation flow: create-transcription, get-project-status, get-project-details, and the presigned transcript. */
function reapFetch(options: { transcript?: string; createStatus?: string; statusSeq?: string[]; onCreate?: () => void } = {}) {
  const transcript = options.transcript ?? 'A derived summary of the public page.';
  const createStatus = options.createStatus ?? 'completed';
  const statusSeq = options.statusSeq ? [...options.statusSeq] : [];
  const calls: { kind: string; url?: string; id?: string | null }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const target = String(input);
    assert.equal(init?.redirect, 'manual');
    if (target.startsWith('https://media.reap.test/')) { calls.push({ kind: 'txt' }); return new Response(transcript, { status: 200 }); }
    assert.ok(target.startsWith('https://public.reap.video/api/v1/automation/'), target);
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test-token');
    const parsed = new URL(target); const path = parsed.pathname.replace('/api/v1/automation', '');
    if (path === '/create-transcription') {
      const body = JSON.parse(String(init?.body)) as { sourceUrl?: string };
      assert.equal(JSON.stringify(body).includes('test-token'), false);
      calls.push({ kind: 'create', url: body.sourceUrl }); options.onCreate?.();
      return json({ id, status: createStatus });
    }
    if (path === '/get-project-status') { calls.push({ kind: 'status', id: parsed.searchParams.get('projectId') }); return json({ projectId: id, status: statusSeq.length ? statusSeq.shift() : 'completed' }); }
    if (path === '/get-project-details') { calls.push({ kind: 'details', id: parsed.searchParams.get('projectId') }); return json({ id, urls: { transcription_txt: `https://media.reap.test/${id}.txt` } }); }
    throw new Error(`unexpected ${target}`);
  };
  return { fetchImpl, calls };
}
const created = (calls: { kind: string }[]) => calls.filter(call => call.kind === 'create').length;

test('a completed transcription is condensed to the brief, cached, and the same URL is not sent again', async () => {
  resetReapSummaryState();
  const { fetchImpl, calls } = reapFetch({ transcript: 'A derived summary of the public page.' });
  const first = await reapSummaries([{ url, kind: 'article' }, { url, kind: 'article' }, { kind: 'image', url: 'https://media.example.org/photo.jpg' }, { kind: 'article', url: 'http://news.example.org/insecure' }], { ...harness, fetch: fetchImpl });
  assert.deepEqual(first[url], { text: 'A derived summary of the public page.', pending: false });
  assert.equal(first['https://media.example.org/photo.jpg'], undefined);
  assert.equal(created(calls), 1);
  assert.equal(INTAKE_SUMMARY_CHARS, 280);
  assert.equal(INTAKE_SUMMARY_SENTENCES, 2);
  const createCall = calls.find(call => call.kind === 'create');
  assert.equal(createCall?.url, url);
  const second = await reapSummaries([{ url, kind: 'article' }], { ...harness, fetch: fetchImpl });
  assert.deepEqual(second[url], { text: 'A derived summary of the public page.', pending: false });
  assert.equal(created(calls), 1);
});

test('a processing project is polled with status and only transcribed once it completes', async () => {
  resetReapSummaryState();
  const { fetchImpl, calls } = reapFetch({ createStatus: 'processing', statusSeq: ['completed'], transcript: 'A derived summary of the public page.' });
  const result = await reapSummaries([{ url, kind: 'audio' }], { ...harness, fetch: fetchImpl });
  assert.deepEqual(result[url], { text: 'A derived summary of the public page.', pending: false });
  assert.equal(created(calls), 1);
  assert.equal(calls.filter(call => call.kind === 'status').length, 1);
  assert.equal(calls.filter(call => call.kind === 'details').length, 1);
});

test('a project still processing after polling stays pending and is not created twice', async () => {
  resetReapSummaryState();
  const { fetchImpl, calls } = reapFetch({ createStatus: 'processing', statusSeq: ['processing', 'processing'] });
  const first = await reapSummaries([{ url, kind: 'video' }], { ...harness, fetch: fetchImpl });
  assert.deepEqual(first[url], { text: null, pending: true });
  assert.equal(created(calls), 1);
  assert.equal(calls.filter(call => call.kind === 'status').length, 2);
});

test('an uncertain create is not repeated', async () => {
  resetReapSummaryState();
  const { fetchImpl, calls } = reapFetch({ onCreate: () => { throw new Error('socket closed'); } });
  const first = await reapSummaries([{ url, kind: 'video' }], { ...harness, fetch: fetchImpl });
  assert.deepEqual(first[url], { text: null, pending: false });
  await reapSummaries([{ url, kind: 'video' }], { ...harness, fetch: fetchImpl });
  assert.equal(created(calls), 1);
});

test('only eight public URLs are transcribed in one request', async () => {
  resetReapSummaryState();
  const { fetchImpl, calls } = reapFetch();
  const items = Array.from({ length: 9 }, (_, index) => ({ url: `https://news.example.org/story-${index}`, kind: 'article' }));
  await reapSummaries(items, { ...harness, fetch: fetchImpl });
  assert.equal(created(calls), 8);
});

test('new transcription creates stay inside a one-minute budget', async () => {
  resetReapSummaryState();
  const { fetchImpl, calls } = reapFetch();
  const items = Array.from({ length: 32 }, (_, index) => ({ url: `https://news.example.org/budget-${index}`, kind: 'article' as const }));
  for (let start = 0; start < items.length; start += 8) await reapSummaries(items.slice(start, start + 8), { ...harness, fetch: fetchImpl });
  assert.equal(created(calls), 30);
  const again = await reapSummaries([{ url: 'https://news.example.org/budget-extra', kind: 'article' }], { ...harness, fetch: fetchImpl });
  assert.deepEqual(again['https://news.example.org/budget-extra'], { text: null, pending: true });
  assert.equal(created(calls), 30);
});

test('a private destination is not sent to Reap', async () => {
  resetReapSummaryState();
  const { fetchImpl, calls } = reapFetch();
  const result = await reapSummaries([{ url, kind: 'article' }], { ...harness, fetch: fetchImpl, verify: async () => { throw new Error('private'); } });
  assert.deepEqual(result[url], { text: null, pending: false });
  assert.equal(created(calls), 0);
});

test('a long transcript becomes one short brief, and the cache key carries the brief version', () => {
  assert.equal(reapSummaryCacheKey(url), `brief-280:${url}`);
  assert.notEqual(reapSummaryCacheKey(url), url);
  const roundup = ['Key takeaways', '• A drone strike hit Riyadh airport.', '• Settlers gathered near Beita.', '• Fighting continued in Gaza.'].join('\n');
  assert.equal(intakeSummaryBrief(roundup), 'A drone strike hit Riyadh airport.');
  const prose = 'A drone strike hit Riyadh airport. The airport authority closed one runway. Settlers gathered near Beita.';
  assert.equal(intakeSummaryBrief(prose), 'A drone strike hit Riyadh airport. The airport authority closed one runway.');
  const overflow = `A drone strike hit Riyadh airport. ${'beta '.repeat(70).trim()}. Gamma follows later.`;
  const cut = intakeSummaryBrief(overflow);
  assert.ok(cut.length <= 280); assert.ok(cut.length >= 240);
  assert.equal(cut.startsWith('A drone strike hit Riyadh airport.'), true);
  assert.equal(cut.includes('Gamma'), false);
  assert.equal(intakeSummaryBrief('<ul><li>A drone strike hit Riyadh airport.</li><li>Settlers gathered near Beita.</li></ul>'), 'A drone strike hit Riyadh airport.');
  assert.equal(intakeSummaryBrief('   '), '');
  assert.equal(intakeSummaryBrief(intakeSummaryBrief(roundup)), intakeSummaryBrief(roundup));
});
