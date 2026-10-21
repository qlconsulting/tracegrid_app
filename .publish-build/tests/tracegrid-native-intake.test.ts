import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { nativeIntakeFixture } from './native-intake-fixtures';
import { administrator } from './runtime-fixtures';
import { traceGridCaller } from '../lib/tracegrid/conductor/auth';
import { createNativeSourceRetrievalService } from '../lib/tracegrid/source-retrieval/native-service';
import { curatedIntakeDataset, createNativeScraper, nativeScrapeSource } from '../lib/tracegrid/source-retrieval/native-scraper';
import { intakeCapabilityReview } from '../lib/tracegrid/intake/capabilities';
import { emptyMission } from '../lib/tracegrid/intelligence-types';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import { publicSourceRecovery } from '../lib/tracegrid/source-retrieval/presentation';
const url = 'https://www.reuters.com/world/transit-maintenance-2026-09-28/';
const text = 'Harbor Transit announced ferry maintenance in Vancouver on September 28, 2026. The agency said the work would improve passenger safety and advised commuters to use alternative routes while the terminal is closed.';
const caller = traceGridCaller(administrator);
const resolve = async () => ({ address: '93.184.216.34', family: 4 });
function environment() {
  const db = nativeIntakeFixture(); let starts = 0, polls = 0, ready = false;
  const native = { dataset: async () => 'reuter_news', start: async () => { starts++; return 's_native_test'; }, poll: async () => { polls++; return ready ? { status: 'ready' as const, data: [{ url, title: 'Transit maintenance', content: text }] } : { status: 'pending' as const }; } };
  const service = createNativeSourceRetrievalService({ store: db.store, native, resolve, direct: async () => { throw Error('No direct fallback for a supported native page'); } });
  return { ...db, native, service, get starts() { return starts; }, get polls() { return polls; }, ready() { ready = true; } };
}
test('native intake works with zero MCPs, persists one billed job, and resumes its snapshot across service instances', async () => {
  const env = environment(), id = randomUUID();
  const first = await env.service.retrievePublic(caller, id, 'body', url);
  assert.equal(first.native?.status, 'pending'); assert.equal(env.starts, 1); assert.equal(publicSourceRecovery(first).native?.status, 'pending');
  const state = (await env.journal.head()).state; assert.equal(state.sourceRetrievals?.[0].nativeJob?.snapshotId, 's_native_test');
  state.sourceRetrievals![0].deadline = new Date(Date.now() - 1000).toISOString(); env.rows.at(-1)!.state = state;
  env.ready(); const resumed = createNativeSourceRetrievalService({ store: env.store, native: env.native, resolve });
  const result = await resumed.retrievePublic(caller, id, 'body', url);
  assert.equal(result.status, 'retrieved'); assert.equal(result.native?.status, 'ready'); assert(result.source?.text.includes(text));
  assert.equal(env.starts, 1); assert.equal(env.polls, 2); assert.deepEqual(await resumed.retrievePublic(caller, id, 'body', url), result); assert.equal(env.polls, 2);
  const final = (await env.journal.head()).state;
  for (const key of ['connections', 'tools', 'grants', 'missions', 'tasks', 'invocations'] as const) assert.equal(final[key].length, 0, key);
});
test('parallel identical requests reserve at most one native trigger; uncertainty never retriggers', async () => {
  const env = environment(), id = randomUUID(); env.native.start = async () => { throw new Error('Unconfirmed transport'); };
  let calls = 0; const original = env.native.start; env.native.start = async () => { calls++; return original(); };
  const results = await Promise.all([env.service.retrievePublic(caller, id, 'body', url), env.service.retrievePublic(caller, id, 'body', url)]);
  assert(results.every(result => result.status === 'indeterminate')); assert.equal(calls, 1);
  assert.equal((await env.service.retrievePublic(caller, id, 'body', url)).status, 'indeterminate'); assert.equal(calls, 1);
  await assert.rejects(() => env.service.retrievePublic(caller, id, 'changed', url), /different signed body/);
});
test('uncovered pages use bounded built-in reading and private addresses stop before scraper selection', async () => {
  const db = nativeIntakeFixture(); let reads = 0, selections = 0;
  const native = { dataset: async () => { selections++; return null; }, start: async () => { throw Error('forbidden'); }, poll: async () => { throw Error('forbidden'); } };
  const direct = async () => { reads++; return { name: 'Transit', text, url, resolvedUrl: url, retrievedAt: new Date().toISOString() }; };
  const service = createNativeSourceRetrievalService({ store: db.store, native, resolve, direct });
  assert.equal((await service.retrievePublic(caller, randomUUID(), 'direct', url)).status, 'retrieved'); assert.equal(reads, 1);
  const blocked = createNativeSourceRetrievalService({ store: db.store, native, direct, resolve: async () => { throw new RuntimeFailure('destination_blocked', 'Private address', 400); } });
  assert.equal((await blocked.retrievePublic(caller, randomUUID(), 'private', url)).status, 'blocked'); assert.equal(selections, 1); assert.equal(reads, 1);
});
test('native results reject mismatched pages, extra records, empty metadata and access interstitials', () => {
  for (const data of [[{ url, title: 'Only metadata' }], [{ url: 'https://example.org/elsewhere', content: text }], [{ url, content: text }, { url, content: text }], [{ url, error: 'Denied', content: text }], [{url,title:'Access Denied',content:text}]]) assert.throws(() => nativeScrapeSource(data, url));
  assert.equal(curatedIntakeDataset(new URL('https://www.reuters.com/world/')), null);
  assert.equal(curatedIntakeDataset(new URL(url)), 'reuter_news');
  assert.equal(curatedIntakeDataset(new URL('https://reuters.com.attacker.test/world/story-2026-09-28/')), null);
});
test('native GitHub results accept only the exact file raw representation, with a matching input receipt',()=>{
 const file='https://github.com/example/project/blob/main/LICENSE';
 assert.equal(nativeScrapeSource([{url:file+'?raw=true',input:{url:file},code:[text]}],file).resolvedUrl,file+'?raw=true');
 for(const row of [{url:file+'?raw=true&other=1',code:text},{url:file.replace('/LICENSE','/README')+'?raw=true',code:text},{url:file+'?raw=true',input:{url:'https://example.org/other'},code:text}])assert.throws(()=>nativeScrapeSource([row],file));
});
test('intake capability review never traverses a connected-tool catalog', () => {
  const db = nativeIntakeFixture(); Object.defineProperty(db.state, 'connections', { get() { throw Error('MCP inventory accessed'); } }); Object.defineProperty(db.state, 'tools', { get() { throw Error('MCP inventory accessed'); } });
  const review = intakeCapabilityReview(db.state, structuredClone(emptyMission)); assert.deepEqual(review.connections, []); assert.deepEqual(review.agents.map(agent => agent.id), ['a1']); assert.match(review.execution, /approved mission execution/);
});
test('native trigger uses the app credential, exactly one URL and one billed record with no discovery or caller headers', async () => {
  const names = ['TEABLE_API_URL', 'TEABLE_APP_TOKEN', 'TEABLE_APP_ID', 'TEABLE_BASE_ID']; const saved = names.map(name => process.env[name]);
  Object.assign(process.env, { TEABLE_API_URL: 'https://native.example.test', TEABLE_APP_TOKEN: 'controlled-app-token', TEABLE_APP_ID: 'appbZgHbvZ5bQ0pmIeb', TEABLE_BASE_ID: 'bsefETWqluitbiLBUXL' });
  try {
    const client = createNativeScraper(async (input, init) => {
      assert.match(String(input), /\/api\/base\/bsefETWqluitbiLBUXL\/scrape\/trigger$/);
      assert.deepEqual(JSON.parse(String(init?.body)), { datasetId: 'reuter_news', inputs: [{ url }], limitPerInput: 1 });
      assert.deepEqual(init?.headers, { Authorization: 'Bearer controlled-app-token', 'Content-Type': 'application/json' }); assert.equal(init?.redirect, 'manual');
      return Response.json({ snapshotId: 'sd_controlled' });
    });
    assert.equal(await client.start('reuter_news', url, new AbortController().signal), 'sd_controlled');
  } finally { names.forEach((name, i) => { if (saved[i] === undefined) delete process.env[name]; else process.env[name] = saved[i]; }); }
});
