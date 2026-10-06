import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isStorageRateLimitMessage } from '../lib/tracegrid/api-response';
import { createHeadCache } from '../lib/tracegrid/runtime/head-cache';
import { createRuntimeRecord, queryRuntimeRows, resetNativeStorageForTests, storageRetryWait } from '../lib/tracegrid/runtime/native-data';

process.env.TEABLE_API_URL ??= 'https://teable.example.test';
process.env.TEABLE_APP_TOKEN ??= 'test-token';

test('storage retry waits for Retry-After and otherwise backs off', () => {
  const now = Date.parse('2026-10-02T00:00:00.000Z');
  assert.equal(storageRetryWait('1', 0, now), 1000);
  assert.equal(storageRetryWait('0', 0, now), 0);
  assert.equal(storageRetryWait('-5', 0, now), 0);
  assert.equal(storageRetryWait('100', 0, now), 4000);
  assert.equal(storageRetryWait('Fri, 02 Oct 2026 00:00:02 GMT', 0, now), 2000);
  assert.equal(storageRetryWait('not-a-date', 0, now), 400);
  assert.equal(storageRetryWait(null, 1, now), 800);
  assert.equal(storageRetryWait(null, 2, now), 1600);
  assert.equal(isStorageRateLimitMessage('Teable storage rejected the request (HTTP 429).'), true);
  assert.equal(isStorageRateLimitMessage('NoCodeBackend journal storage is not available. Previously saved data was not read or deleted.'), true);
  assert.equal(isStorageRateLimitMessage('The runtime is unavailable.'), false);
});

test('a recent journal head is shared until it expires or a save clears it', async () => {
  const cache = createHeadCache<{ n: number }>(1000);
  let loads = 0;
  const first = await cache.read(async () => ({ n: ++loads }), 0);
  first.n = 9;
  const second = await cache.read(async () => ({ n: ++loads }), 500);
  assert.equal(loads, 1);
  assert.equal(second.n, 1);
  assert.notEqual(first, second);
  const third = await cache.read(async () => ({ n: ++loads }), 1000);
  assert.equal(third.n, 2);
  let release: (value: { n: number }) => void = () => undefined;
  const pending = cache.read(() => new Promise(resolve => { release = resolve; }), 2000);
  cache.clear();
  release({ n: 7 });
  assert.equal((await pending).n, 7);
  const fresh = await cache.read(async () => ({ n: ++loads }), 2000);
  assert.equal(fresh.n, 3);
  let joined = 0;
  let open: (value: { n: number }) => void = () => undefined;
  const left = cache.read(() => { joined++; return new Promise(resolve => { open = resolve; }); }, 3000);
  const right = cache.read(async () => { joined++; return { n: 0 }; }, 3000);
  assert.equal(joined, 1);
  open({ n: 4 });
  const [a, b] = await Promise.all([left, right]);
  assert.equal(a.n, 4);
  assert.equal(b.n, 4);
  assert.notEqual(a, b);
});

test('a head read that overlaps a save is neither shared nor kept after the save', async () => {
  const cache = createHeadCache<{ revision: number }>(2000);
  let stored = 1;
  assert.equal((await cache.read(async () => ({ revision: stored }))).revision, 1);
  let land: () => void = () => undefined;
  const saving = cache.write(() => new Promise<void>(resolve => { land = () => { stored = 2; resolve(); }; }));
  // A status poll starts while the save is still writing, so storage still answers with the earlier head.
  let answerPoll: () => void = () => undefined;
  const poll = cache.read(() => new Promise(resolve => { answerPoll = () => resolve({ revision: 1 }); }));
  land();
  await saving;
  // The step that saved reads next and must see its own commit.
  const afterSave = cache.read(async () => ({ revision: stored }));
  answerPoll();
  assert.equal((await poll).revision, 1);
  assert.equal((await afterSave).revision, 2);
  assert.equal((await cache.read(async () => ({ revision: -1 }))).revision, 2, 'only the head read after the save is kept');
  await assert.rejects(cache.write(async () => { stored = 3; throw new Error('uncertain'); }), /uncertain/);
  assert.equal((await cache.read(async () => ({ revision: stored }))).revision, 3, 'a failed save still forces the next read to storage');
});

test('storage reads wait out HTTP 429 and writes are not repeated', async () => {
  const original = globalThis.fetch;
  const calls: { url: string; method: string; at: number; body: string }[] = [];
  try {
    resetNativeStorageForTests();
    let mode: 'retry' | 'reject' | 'write' | 'invalid' | 'share' = 'retry';
    globalThis.fetch = async (input, init) => {
      calls.push({ url: String(input), method: init?.method ?? 'GET', at: Date.now(), body: String(init?.body ?? '') });
      const headers = new Headers(init?.headers);
      assert.equal(headers.get('accept-encoding'), 'identity');
      assert.equal(headers.get('authorization'), `Bearer ${process.env.TEABLE_APP_TOKEN}`);
      if (mode === 'reject') return new Response('', { status: 500 });
      if (mode === 'write') return new Response('', { status: 429, headers: { 'retry-after': '0' } });
      if (mode === 'invalid') return Response.json({ rows: null });
      if (mode === 'share') {
        await new Promise(resolve => setTimeout(resolve, 20));
        return Response.json({ rows: [{ a: 1 }] });
      }
      if (calls.length === 1) return new Response('', { status: 429, headers: { 'retry-after': '0.3' } });
      return Response.json({ rows: [{ ok: true }] });
    };

    const rows = await queryRuntimeRows('SELECT 1');
    assert.deepEqual(rows.rows, [{ ok: true }]);
    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /\/api\/base\/.+\/sql-query$/);
    assert.match(calls[0].body, /SELECT 1/);
    assert.ok(calls[1].at - calls[0].at >= 280, `retry followed in ${calls[1].at - calls[0].at}ms`);

    const before = calls.length;
    const started = Date.now();
    await queryRuntimeRows('SELECT 2');
    assert.equal(calls.length, before + 1);
    assert.ok(Date.now() - started >= 90, 'the next read waited for the shared spacing');

    mode = 'reject';
    const failed = calls.length;
    await assert.rejects(() => queryRuntimeRows('SELECT 3'), { code: 'storage_unavailable', message: 'Teable storage rejected the request (HTTP 500).' });
    assert.equal(calls.length, failed + 1);

    mode = 'write';
    const writes = calls.length;
    await assert.rejects(() => createRuntimeRecord({ a: 1 }), { code: 'permission_denied' });
    assert.equal(calls.length, writes, 'a live journal row is not sent to Teable');
    await assert.rejects(() => createRuntimeRecord({ fldR06bQwcmpKsAWp2U: 'verification-rate' }), { code: 'storage_unavailable', message: 'Teable storage rejected the request (HTTP 429).' });
    assert.equal(calls.length, writes + 1);
    assert.equal(calls.at(-1)?.method, 'POST');
    assert.match(calls.at(-1)?.url ?? '', /\/record$/);

    mode = 'invalid';
    await assert.rejects(() => queryRuntimeRows('SELECT 4'), { message: 'The storage query returned an invalid result.' });

    mode = 'share';
    resetNativeStorageForTests();
    calls.length = 0;
    const [left, right] = await Promise.all([queryRuntimeRows('SELECT shared'), queryRuntimeRows('SELECT shared')]);
    assert.equal(calls.length, 1);
    assert.deepEqual(left.rows, [{ a: 1 }]);
    assert.notEqual(left.rows, right.rows);
    await queryRuntimeRows('SELECT shared');
    assert.equal(calls.length, 2);
  } finally {
    globalThis.fetch = original;
    resetNativeStorageForTests();
  }
});

test('a confirmed save becomes the cached head; a failed save still sends the next read to storage', async () => {
  const cache = createHeadCache<{ revision: number }>(2000);
  let loads = 0;
  await cache.write(async () => undefined, () => ({ revision: 5 }));
  assert.equal((await cache.read(async () => { loads++; return { revision: 4 }; })).revision, 5);
  assert.equal(loads, 0);
  await assert.rejects(cache.write(async () => { throw new Error('uncertain'); }, () => ({ revision: 6 })), /uncertain/);
  assert.equal((await cache.read(async () => { loads++; return { revision: 6 }; })).revision, 6);
  assert.equal(loads, 1);
  await cache.write(async () => undefined, () => { throw new Error('unparsable'); });
  assert.equal((await cache.read(async () => { loads++; return { revision: 7 }; })).revision, 7, 'an unusable kept value is not served');
});