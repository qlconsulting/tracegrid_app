import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createReferenceNewsReader, referenceNewsFromRows } from '../lib/tracegrid/grid/reference-news';
const now = Date.parse('2026-10-13T22:00:00.000Z');
const row = { Command: 'USEUCOM', Country: 'Ukraine', Article_URL: 'https://news.example.org/article', Title: 'Public source report', Text: 'Source excerpt', Observed_At: '2026-10-13T12:00:00.000Z' };

test('country references preserve source geography and never invent publication dates or mission ownership', () => {
  const [article] = referenceNewsFromRows([row], now);
  assert.equal(article.origin, 'reference');
  assert.equal(article.publishedAt, null);
  assert.equal(article.collectedAt, row.Observed_At);
  assert.deepEqual(article.commands, ['USEUCOM']);
  assert.deepEqual(article.countries, ['Ukraine']);
  assert.equal(article.missionId, undefined);
  assert.equal(article.outlet, 'news.example.org');
});

test('invalid, stale, future, or unassigned references never enter the Grid', () => {
  const rejected = [
    { ...row, Article_URL: 'https://news.example.org/a?api_key=secret' },
    { ...row, Article_URL: 'javascript:alert(1)' },
    { ...row, Country: '' }, { ...row, Command: 'USCYBERCOM' },
    { ...row, Observed_At: '2026-10-01T00:00:00Z' },
    { ...row, Observed_At: '2026-10-14T00:00:00Z' },
    { ...row, Observed_At: 'unknown' }, { ...row, Title: '' },
  ];
  assert.deepEqual(referenceNewsFromRows(rejected, now), []);
});

test('duplicate article URLs retain all explicit country/command assignments and latest observation', () => {
  const [article] = referenceNewsFromRows([row, { ...row, Command: 'USINDOPACOM', Country: 'Japan', Title: 'Latest captured title', Observed_At: '2026-10-13T18:00:00Z' }], now);
  assert.deepEqual(article.commands, ['USEUCOM', 'USINDOPACOM']);
  assert.deepEqual(article.countries, ['Ukraine', 'Japan']);
  assert.equal(article.title, 'Latest captured title');
  assert.equal(article.publishedAt, null);
});

test('bounded plain-text excerpts cannot introduce markup or imply extra command assignments', () => {
  const [article] = referenceNewsFromRows([{ ...row, Title: '<b>Report</b>', Text: '<script>USAFRICOM</script>' + 'x'.repeat(3000) }], now);
  assert.equal(article.title, 'Report');
  assert.equal(article.summary.length, 600);
  assert(!article.summary.includes('<'));
  assert.deepEqual(article.commands, ['USEUCOM']);
});

test('concurrent reference reads share one request and returned data cannot mutate the cache', async () => {
  let calls = 0, clock = now;
  const read = createReferenceNewsReader(async () => { calls++; return [row]; }, () => clock);
  const [first, second] = await Promise.all([read(), read()]);
  assert.equal(calls, 1);
  first[0].title = 'local edit'; first[0].commands.push('USNORTHCOM');
  assert.equal(second[0].title, row.Title);
  assert.deepEqual((await read())[0].commands, ['USEUCOM']);
  clock += 15 * 60_000 + 1;
  await read(); assert.equal(calls, 2);
});

test('failed reference reads stay visible, use a short cooldown, and are not retried automatically', async () => {
  let calls = 0, clock = now;
  const read = createReferenceNewsReader(async () => { calls++; throw new Error('storage unavailable'); }, () => clock);
  await assert.rejects(read, /storage unavailable/);
  await assert.rejects(read, /storage unavailable/);
  assert.equal(calls, 1);
  clock += 30_001;
  await assert.rejects(read, /storage unavailable/);
  assert.equal(calls, 2);
});
