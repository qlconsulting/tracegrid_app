import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { planEnvironment, beginReview, toReview, acceptReview, ownerCaller } from './plan-review-fixtures';
import { cachedReferenceRead } from '../lib/tracegrid/reference-cache';
import { scrubReferenceUrl, outletsToRemember } from '../lib/tracegrid/command-source-reference';
import { COUNTRY_PMESII, pmesiiCorrections } from '../lib/tracegrid/country-pmesii';
import { intakeSkillIds } from '../lib/tracegrid/skills';

test('reference reads share concurrent requests, expire and release failures', async () => {
  let now = 0, calls = 0, fail = false;
  const read = cachedReferenceRead(async () => { calls++; if (fail) throw Error('Unavailable'); return calls; }, () => now, 60);
  const first = read(), concurrent = read();
  assert.equal(first, concurrent);
  assert.equal(await first, 1);
  assert.equal(await read(), 1);
  now = 60;
  assert.equal(await read(), 2);
  now = 120; fail = true;
  await assert.rejects(read(), /Unavailable/);
  fail = false;
  assert.equal(await read(), 4);
});

test('directory scrubs and new outlets reject private or credential-bearing addresses', async () => {
  let dispatched = 0;
  const fetchPage: typeof fetch = async () => { dispatched++; return new Response('public', { headers: { 'content-type': 'text/html' } }); };
  for (const url of ['https://127.0.0.1/private', 'https://[::1]/', 'https://localhost/private', 'https://user:password@example.org/', 'https://example.org/?api_key=private-value']) {
    assert.deepEqual(await scrubReferenceUrl(url, fetchPage), { ok: false, status: null });
    assert.deepEqual(outletsToRemember('Assess Ukraine', [{ url, category: 'foreign-media' }]), []);
  }
  assert.equal(dispatched, 0);
  assert.deepEqual(await scrubReferenceUrl('https://apnews.com/', fetchPage), { ok: true, status: 200 });
  assert.equal(dispatched, 1);
});

test('country corrections reject future publication dates and findings naming only another country', () => {
  const row = { ...COUNTRY_PMESII.find(item => item.key === 'Ukraine:Military:Areas')!, id: 'controlled-cell' };
  const quote = 'Ukraine reports that the area of interest and the remaining safe havens were described in a public briefing.';
  const sourceUrl = 'https://www.pravda.com.ua/story', now = new Date('2026-09-25T00:00:00.000Z');
  assert.equal(pmesiiCorrections('Assess Ukraine', [{ quote, sourceUrl, publishedAt: '2026-09-24T00:00:00.000Z' }], [row], now).length, 1);
  assert.deepEqual(pmesiiCorrections('Assess Ukraine', [{ quote, sourceUrl, publishedAt: '2027-01-01T00:00:00.000Z' }], [row], now), []);
  assert.deepEqual(pmesiiCorrections('Assess Ukraine', [{ quote: quote.replace('Ukraine', 'Canada'), sourceUrl }], [row], now), []);
  assert.deepEqual(pmesiiCorrections('Assess Ukraine', [{ quote, sourceUrl: 'https://127.0.0.1/' }], [row], now), []);
});

test('the bounded directory schedule covers the current catalog within seven daily runs', async () => {
  const code = readFileSync(new URL('../automation/command-source-reference-weekly.mjs', import.meta.url), 'utf8');
  const execute = new Function('process', 'fetch', 'output', 'Date', `return (async()=>{${code}\n})()`);
  const urlField = 'fldB5jikVGqtPQRy3Gg', checkedField = 'fldsC3fh4kWyRSVtowd';
  const rows = Array.from({ length: 687 }, (_, index) => ({ id: `row-${index}`, fields: { [urlField]: `https://outlet-${index}.example.org/`, [checkedField]: '' } }));
  let now = Date.parse('2026-01-01T00:00:00.000Z');
  class Clock extends Date { constructor(value?: string | number) { super(value ?? now); } static now() { return now; } }
  const visits = new Set<string>();
  const fetchPage = async (url: string, init: RequestInit = {}) => {
    if (url.startsWith('https://teable.example.test/api/table/')) {
      if (init.method === 'PATCH') {
        for (const update of JSON.parse(String(init.body)).records) Object.assign(rows.find(row => row.id === update.id)!.fields, update.fields);
        return Response.json({});
      }
      return Response.json({ records: rows });
    }
    assert.equal(init.redirect, 'manual');
    assert.equal(new Headers(init.headers).get('authorization'), null);
    visits.add(url);
    return new Response('public', { headers: { 'content-type': 'text/html' } });
  };
  for (let day = 0; day < 7; day++) {
    let checked = 0;
    await execute({ env: { AUTOMATION_TOKEN: 'controlled', PUBLIC_ORIGIN: 'https://teable.example.test' } }, fetchPage, { set(_key: string, result: { checked: number }) { checked = result.checked; } }, Clock);
    assert(checked <= 120);
    now += 24 * 60 * 60 * 1000;
  }
  assert.equal(visits.size, rows.length);
  assert(rows.every(row => row.fields[checkedField]));
});

test('an invalid Conductor report settles as blocked instead of leaving a live execution lease', async () => {
  const env = planEnvironment(phase => phase === 'report' ? { passed: true, issues: [], evidenceIds: ['outside-package'] } : undefined);
  const id = await beginReview(env);
  await toReview(env, id); await acceptReview(env, id);
  let view = await env.service.view(ownerCaller, id);
  for (let step = 0; step < 30 && view.execution === 'ready'; step++) view = await env.service.advance(ownerCaller, id, randomUUID());
  assert.equal(view.run.status, 'blocked');
  assert.equal(view.run.result?.qa.status, 'failed');
  assert.match(view.run.blockers.join(' '), /outside this package/);
  assert.equal(env.state.conductorRuns![0].workflow?.activeCommand, undefined);
});

test('incomplete source drafts do not silently select research skills', () => {
  assert.deepEqual(intakeSkillIds('a4', { sourceScope: { sources: ['tiktok'] } }), []);
  assert(intakeSkillIds('a4', { sourceScope: { mode: 'selected', sources: ['tiktok'] } }).includes('tiktok-creator-research'));
});
