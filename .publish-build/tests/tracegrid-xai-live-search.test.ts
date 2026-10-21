import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentReasoningClient, providerReasoningClient, xaiLiveSearchParameters } from '../lib/tracegrid/agents/provider-clients';
import { missionXaiLiveSearch } from '../lib/tracegrid/conductor/live-search-scope';

// Owner policy (2026-10-18): every Grok (xAI) surface pulls live posts directly from X via chat-completions Live Search.
// These tests pin the encoded search_parameters and prove the xAI client actually sends them on the wire.

function withEnv(vars: Record<string, string | undefined>, run: () => void) {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) { prev[k] = process.env[k]; if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  try { run(); } finally { for (const [k, v] of Object.entries(prev)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
}

test('xaiLiveSearchParameters: default is live X ON, X-only source, with citations', () => {
  withEnv({ XAI_LIVE_SEARCH_MODE: undefined, XAI_LIVE_SEARCH_MAX: undefined }, () => {
    const params = xaiLiveSearchParameters();
    assert.equal(params.mode, 'on', 'live X must be on by default');
    assert.equal(params.return_citations, true);
    assert.deepEqual(params.sources, [{ type: 'x' }], 'sources must be X only');
    assert.ok(!('from_date' in params) && !('to_date' in params) && !('max_search_results' in params));
  });
});

test('xaiLiveSearchParameters: included handles win over excluded and are validated + capped', () => {
  withEnv({ XAI_LIVE_SEARCH_MODE: undefined }, () => {
    const params = xaiLiveSearchParameters({
      includedHandles: ['SpaceX', 'bad handle!', 'x'.repeat(16), 'NASA'], // two valid, two invalid (space/!, >15 chars)
      excludedHandles: ['Tesla'],
    });
    const source = (params.sources as Array<Record<string, unknown>>)[0];
    assert.deepEqual(source.included_x_handles, ['SpaceX', 'NASA'], 'invalid handles dropped');
    assert.ok(!('excluded_x_handles' in source), 'excluded is ignored when included is present');
  });
});

test('xaiLiveSearchParameters: excluded handles apply only when no included handles', () => {
  const params = xaiLiveSearchParameters({ excludedHandles: ['Tesla', 'not ok'] });
  const source = (params.sources as Array<Record<string, unknown>>)[0];
  assert.deepEqual(source.excluded_x_handles, ['Tesla']);
  assert.ok(!('included_x_handles' in source));
});

test('xaiLiveSearchParameters: only well-formed YYYY-MM-DD dates are applied', () => {
  const ok = xaiLiveSearchParameters({ fromDate: '2026-09-28', toDate: '2026-10-01' });
  assert.equal(ok.from_date, '2026-09-28');
  assert.equal(ok.to_date, '2026-10-01');
  const bad = xaiLiveSearchParameters({ fromDate: '09/28/2026', toDate: '2026-10-01T00:00:00Z' });
  assert.ok(!('from_date' in bad) && !('to_date' in bad), 'malformed dates are dropped, never passed through');
});

test('xaiLiveSearchParameters: mode comes from options, then env, else on; bad env falls back to on', () => {
  assert.equal(xaiLiveSearchParameters({ mode: 'auto' }).mode, 'auto', 'explicit option wins');
  withEnv({ XAI_LIVE_SEARCH_MODE: 'off' }, () => assert.equal(xaiLiveSearchParameters().mode, 'off'));
  withEnv({ XAI_LIVE_SEARCH_MODE: 'bogus' }, () => assert.equal(xaiLiveSearchParameters().mode, 'on', 'invalid env is ignored'));
});

test('xaiLiveSearchParameters: max_search_results honored only within range', () => {
  withEnv({ XAI_LIVE_SEARCH_MAX: '10' }, () => assert.equal(xaiLiveSearchParameters().max_search_results, 10));
  withEnv({ XAI_LIVE_SEARCH_MAX: '999' }, () => assert.ok(!('max_search_results' in xaiLiveSearchParameters())));
  withEnv({ XAI_LIVE_SEARCH_MAX: 'abc' }, () => assert.ok(!('max_search_results' in xaiLiveSearchParameters())));
});

test('the xAI reasoning client actually sends search_parameters (sources: X) on the wire', async () => {
  const prevKey = process.env.XAI_API_KEY;
  const prevMode = process.env.XAI_LIVE_SEARCH_MODE;
  const original = globalThis.fetch;
  process.env.XAI_API_KEY = 'test-xai-key';
  delete process.env.XAI_LIVE_SEARCH_MODE; // exercise the default (on)
  let sentBody: Record<string, unknown> | null = null;
  let sentUrl = '';
  try {
    const { client, model } = await providerReasoningClient('xai');
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      sentUrl = request.url;
      sentBody = JSON.parse(await request.text());
      // Minimal valid OpenAI chat-completions response for the translator.
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    }) as typeof fetch;
    await client.messages.create({ model, max_tokens: 16, messages: [{ role: 'user', content: 'What is happening on X right now?' }] });
  } finally {
    globalThis.fetch = original;
    if (prevKey === undefined) delete process.env.XAI_API_KEY; else process.env.XAI_API_KEY = prevKey;
    if (prevMode === undefined) delete process.env.XAI_LIVE_SEARCH_MODE; else process.env.XAI_LIVE_SEARCH_MODE = prevMode;
  }
  assert.ok(sentUrl.includes('api.x.ai'), 'must call the xAI endpoint');
  assert.ok(sentBody, 'a request body was sent');
  const search = (sentBody as Record<string, unknown>).search_parameters as Record<string, unknown>;
  assert.ok(search, 'search_parameters must be present on the xAI request');
  assert.equal(search.mode, 'on');
  assert.deepEqual(search.sources, [{ type: 'x' }], 'the request pulls live data from X');
});

// Per-run scoping: a mission's date window + X handle targets narrow the Grok Live Search for that run.

test('missionXaiLiveSearch: date window maps to from_date and an inclusive (end+1) to_date', () => {
  assert.deepEqual(missionXaiLiveSearch({ start: '2026-09-28', end: '2026-09-30' }), { fromDate: '2026-09-28', toDate: '2026-10-01' });
  // month/year rollover is UTC-safe
  assert.equal(missionXaiLiveSearch({ end: '2026-01-31' }).toDate, '2026-02-01');
  assert.equal(missionXaiLiveSearch({ end: '2026-12-31' }).toDate, '2027-01-01');
  // only the date part of an ISO datetime is used
  assert.equal(missionXaiLiveSearch({ start: '2026-09-28T12:00:00Z' }).fromDate, '2026-09-28');
});

test('missionXaiLiveSearch: X handle targets come only from social-url entries on x.com / twitter.com', () => {
  const options = missionXaiLiveSearch({
    targets: [
      { kind: 'social-url', value: 'https://x.com/SpaceX' },
      { kind: 'social-url', value: 'https://twitter.com/NASA' },
      { kind: 'social-url', value: 'https://facebook.com/Meta' }, // not X -> ignored
      { kind: 'url', value: 'https://x.com/Ignored' },            // wrong kind -> ignored
      { kind: 'social-url', value: 'https://x.com/home' },        // reserved segment -> ignored
      { kind: 'social-url', value: 'https://x.com/SpaceX' },      // duplicate -> de-duped
    ],
  });
  assert.deepEqual(options.includedHandles, ['SpaceX', 'NASA']);
});

test('missionXaiLiveSearch: an empty or scopeless mission yields no narrowing (broad live X)', () => {
  assert.deepEqual(missionXaiLiveSearch(), {});
  assert.deepEqual(missionXaiLiveSearch({ start: '', end: '', targets: [] }), {});
});

test('agentReasoningClient threads per-run scope into the xAI request (a4 is Grok)', async () => {
  const prevKey = process.env.XAI_API_KEY;
  const original = globalThis.fetch;
  process.env.XAI_API_KEY = 'test-xai-key';
  let sentBody: Record<string, unknown> | null = null;
  try {
    const { client, model } = await agentReasoningClient('a4', undefined, undefined, { includedHandles: ['SpaceX'], fromDate: '2026-09-01', toDate: '2026-10-01' });
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      sentBody = JSON.parse(await request.text());
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    }) as typeof fetch;
    await client.messages.create({ model, max_tokens: 16, messages: [{ role: 'user', content: 'scan X' }] });
  } finally {
    globalThis.fetch = original;
    if (prevKey === undefined) delete process.env.XAI_API_KEY; else process.env.XAI_API_KEY = prevKey;
  }
  const search = (sentBody as Record<string, unknown>).search_parameters as Record<string, unknown>;
  const source = (search.sources as Array<Record<string, unknown>>)[0];
  assert.deepEqual(source.included_x_handles, ['SpaceX'], 'mission X handles scope the live pull');
  assert.equal(search.from_date, '2026-09-01');
  assert.equal(search.to_date, '2026-10-01');
});
