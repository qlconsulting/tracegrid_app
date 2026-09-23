import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNetlifyClient } from '../lib/tracegrid/netlify-client';
import { createNetlifyHandlers } from '../lib/tracegrid/netlify-handler';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { aliasSchema } from '../lib/tracegrid/runtime/validation';
import type { Identity } from '../lib/tracegrid/runtime/contracts';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import type { NetlifySource } from '../lib/tracegrid/netlify-settings';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';

const siteId = '1d77afce-570d-4309-8ec6-7ff9d0e64c47';
const otherSiteId = '8f3d409f-a56f-435d-a727-d4d9c00f9c15';
const source: NetlifySource = { siteId, context: 'production', scope: 'functions' };
const accessToken = 'controlled-netlify-pat';
function fixture() {
  const requests: URL[] = [];
  const site = { id: siteId, name: 'strats-sight', account_id: 'account-controlled', build_settings: { env: { PRIVATE_LEGACY_VALUE: 'never-return-this-value' } } };
  const otherSite = { ...site, id: otherSiteId, name: 'strats-sight-preview' };
  const state = { token: accessToken as string | undefined, failStatus: 0, sharedForbidden: false, time: 0 };
  const local = [
    { key: 'SERVICE_TOKEN', scopes: ['functions'], values: [{ context: 'all', value: 'site-default' }, { context: 'production', value: 'site-production' }] },
    { key: 'SHARED_FALLBACK', scopes: ['builds'], values: [{ context: 'all', value: 'site-build-only' }] },
    { key: 'SECRET_TOKEN', scopes: ['functions'], is_secret: true, values: [{ context: 'production', value: 'netlify-only-production-secret' }, { context: 'dev', value: 'local-dev-value' }] },
    { key: 'HIDDEN_SECRET', scopes: ['functions'], is_secret: true, values: [] },
    { key: 'PREVIEW_TOKEN', scopes: ['functions'], values: [{ context: 'deploy-preview', value: 'preview-only-value' }] },
    { key: 'EMPTY_VALUE', scopes: ['functions'], values: [{ context: 'all', value: '' }] },
  ];
  const shared = [
    { key: 'SERVICE_TOKEN', scopes: ['functions'], values: [{ context: 'all', value: 'shared-default' }] },
    { key: 'SHARED_FALLBACK', scopes: ['functions'], values: [{ context: 'production', value: 'shared-production' }] },
    { key: 'HIDDEN_SECRET', scopes: ['functions'], values: [{ context: 'all', value: 'do-not-fall-back-to-this' }] },
  ];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input)); requests.push(url);
    assert.equal(url.origin, 'https://api.netlify.com'); assert.equal(init?.method ?? 'GET', 'GET');
    assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${state.token}`);
    assert.equal(init?.redirect, 'error');
    if (state.failStatus) return Response.json({ error: `Untrusted provider echo ${accessToken}` }, { status: state.failStatus });
    if (url.pathname === '/api/v1/sites') { assert.equal(url.searchParams.get('name'), 'strats-sight'); return Response.json([otherSite, site, { ...otherSite, name: 'unrelated-project' }]); }
    if (url.pathname === `/api/v1/sites/${siteId}`) return Response.json(site);
    if (url.pathname === `/api/v1/sites/${otherSiteId}`) return Response.json(otherSite);
    if (url.pathname === '/api/v1/accounts/account-controlled/env') {
      if (url.searchParams.get('site_id')) { assert.equal(url.searchParams.get('site_id'), siteId); return Response.json(local); }
      if (state.sharedForbidden) return Response.json({ error: 'private-details' }, { status: 403 });
      return Response.json(shared);
    }
    throw new Error('Unexpected URL');
  };
  const client = createNetlifyClient({ token: () => state.token, fetch: fetcher, now: () => state.time });
  return { client, state, requests, local };
}

test('Netlify returns only site and variable metadata; API responses never contain credentials', async () => {
  const f = fixture();
  const sites = await f.client.listSites();
  assert.deepEqual(sites, [{ id: siteId, name: 'strats-sight', accountId: 'account-controlled' }]);
  const metadata = await f.client.metadata(source);
  const text = JSON.stringify({ sites, metadata });
  for (const secret of [accessToken, 'never-return-this-value', 'site-production', 'shared-default', 'netlify-only-production-secret', 'local-dev-value', 'preview-only-value']) assert(!text.includes(secret));
  assert.equal(metadata.variables.find(item => item.key === 'SERVICE_TOKEN')?.availability, 'available');
  assert.equal(metadata.variables.find(item => item.key === 'SECRET_TOKEN')?.availability, 'netlify-only');
  assert.equal(metadata.variables.find(item => item.key === 'HIDDEN_SECRET')?.availability, 'netlify-only');
  assert.equal(metadata.variables.find(item => item.key === 'PREVIEW_TOKEN')?.availability, 'not-set');
  assert.equal(metadata.variables.find(item => item.key === 'SHARED_FALLBACK')?.source, 'shared');
});

test('server-only resolution respects context, scope, site precedence, shared fallback and empty values', async () => {
  const f = fixture();
  assert.equal(await f.client.readVariable(source, 'SERVICE_TOKEN'), 'site-production');
  assert.equal(await f.client.readVariable({ ...source, context: 'deploy-preview' }, 'SERVICE_TOKEN'), 'site-default');
  assert.equal(await f.client.readVariable(source, 'SHARED_FALLBACK'), 'shared-production');
  assert.equal(await f.client.readVariable({ ...source, scope: 'builds' }, 'SHARED_FALLBACK'), 'site-build-only');
  assert.equal(await f.client.readVariable(source, 'EMPTY_VALUE'), '');
  await assert.rejects(() => f.client.readVariable(source, 'PREVIEW_TOKEN'), { code: 'not_configured' });
  await assert.rejects(() => f.client.readVariable(source, 'DOES_NOT_EXIST'), { code: 'not_configured' });
});

test('Netlify-only secrets cannot be read or bypassed through shared fallback; local dev values are supported', async () => {
  const f = fixture();
  for (const key of ['SECRET_TOKEN', 'HIDDEN_SECRET']) await assert.rejects(() => f.client.readVariable(source, key), { code: 'permission_denied' });
  assert.equal(await f.client.readVariable({ ...source, context: 'dev' }, 'SECRET_TOKEN'), 'local-dev-value');
});

test('shared-variable permission errors are explicit while accessible site variables remain available', async () => {
  const f = fixture(); f.state.sharedForbidden = true;
  const metadata = await f.client.metadata(source);
  assert.equal(metadata.sharedVariablesAvailable, false);
  assert.equal(await f.client.readVariable(source, 'SERVICE_TOKEN'), 'site-production');
  await assert.rejects(() => f.client.readVariable(source, 'SHARED_FALLBACK'), { code: 'permission_denied' });
});

test('Netlify caches reads briefly, deduplicates concurrent calls and isolates replacement tokens', async () => {
  const f = fixture();
  await Promise.all([f.client.metadata(source), f.client.metadata(source)]);
  assert.equal(f.requests.length, 3);
  await f.client.readVariable(source, 'SERVICE_TOKEN'); assert.equal(f.requests.length, 3);
  f.state.token = 'replacement-netlify-token';
  await f.client.metadata(source); assert.equal(f.requests.length, 6);
  f.state.time = 31000;
  await f.client.metadata(source); assert.equal(f.requests.length, 9);
});

test('missing credentials, unsafe identifiers, authentication and provider errors never leak remote bodies', async () => {
  const f = fixture(); f.state.token = undefined;
  await assert.rejects(() => f.client.listSites(), { code: 'authentication_required' }); assert.equal(f.requests.length, 0);
  await assert.rejects(() => f.client.metadata({ ...source, siteId: 'https://evil.example' }), { code: 'invalid_arguments' });
  assert(!aliasSchema.safeParse('NETLIFY_ACCESS_TOKEN').success);
  for (const status of [401, 403, 404, 429, 500]) {
    const item = fixture(); item.state.failStatus = status;
    await assert.rejects(() => item.client.listSites(), error => {
      assert(!String(error).includes(accessToken)); assert(!String(error).includes('Untrusted provider echo')); return true;
    });
  }
});

function handlerFixture(actor: Identity | null = administrator, initialSource: NetlifySource | null = null) {
  const provider = fixture(); let saved: NetlifySource | null = initialSource; let saves = 0;
  const handlers = createNetlifyHandlers({ client: provider.client, identity: { authenticate: async () => actor }, store: {
    netlifySource: async () => saved,
    saveNetlifySource: async source => { saves++; saved = source; return source; },
  } });
  return { ...provider, handlers, get saved() { return saved; }, get saves() { return saves; } };
}
const request = (path = '', sourceValue: unknown = source, origin = 'same-origin') => new Request(`https://tracegrid.example/api/netlify${path}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'sec-fetch-site': origin }, body: JSON.stringify({ source: sourceValue }) });

test('Netlify settings require the verified administrator and reject cross-origin writes or token payloads', async () => {
  for (const actor of [null, { ...administrator, role: 'worker' as const }]) {
    const f = handlerFixture(actor);
    assert([401, 403].includes((await f.handlers.GET(new Request('https://tracegrid.example/api/netlify?view=sites'))).status));
    assert([401, 403].includes((await f.handlers.PATCH(request())).status));
    assert.equal(f.requests.length, 0); assert.equal(f.saves, 0);
  }
  const f = handlerFixture();
  assert.equal((await f.handlers.PATCH(request('', source, 'cross-site'))).status, 403);
  assert.equal((await f.handlers.PATCH(request('', { ...source, accessToken }))).status, 400);
  assert.equal((await f.handlers.GET(new Request('https://tracegrid.example/api/netlify?view=values&key=SECRET_TOKEN'))).status, 400);
  assert.equal(f.requests.length, 0); assert.equal(f.saves, 0);
});

test('saving the worker source returns metadata only and clearing it keeps provider credentials intact', async () => {
  const f = handlerFixture();
  const response = await f.handlers.PATCH(request());
  assert.equal(response.status, 200); assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const body = await response.json(); assert.deepEqual(f.saved, source);
  assert.equal(body.environment.site.id, siteId);
  assert(!JSON.stringify(body).includes('site-production')); assert(!JSON.stringify(body).includes(accessToken));
  const read = await f.handlers.GET(new Request(`https://tracegrid.example/api/netlify?${new URLSearchParams({ view: 'variables', ...source })}`));
  assert.equal(read.status, 200); assert(!JSON.stringify(await read.json()).includes('netlify-only-production-secret'));
  assert.equal((await f.handlers.PATCH(request('', null))).status, 200);
  assert.equal(f.saved, null); assert.equal(f.state.token, accessToken);
});

test('other Netlify projects cannot be saved, inspected or restored from prior settings', async () => {
  const otherSource = { ...source, siteId: otherSiteId };
  const f = handlerFixture(administrator, otherSource);
  for (const view of ['status', 'sites']) {
    const response = await f.handlers.GET(new Request(`https://tracegrid.example/api/netlify?view=${view}`));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.source, null);
    assert(!JSON.stringify(body).includes(otherSiteId));
    if (view === 'sites') assert.deepEqual(body.sites.map(site => site.name), ['strats-sight']);
  }
  assert.equal((await f.handlers.PATCH(request('', otherSource))).status, 403);
  assert.equal((await f.handlers.GET(new Request(`https://tracegrid.example/api/netlify?${new URLSearchParams({ view: 'variables', ...otherSource })}`))).status, 403);
  await assert.rejects(() => f.client.readVariable(otherSource, 'SERVICE_TOKEN'), { code: 'permission_denied' });
  assert.equal(f.saves, 0);
  assert(f.requests.every(url => !url.pathname.endsWith('/env')));
});

test('selected Netlify source persists across store instances without storing tokens or variable values', async () => {
  const rows: Commit[] = [seedCommit()];
  const journal: Journal = {
    async head() { return structuredClone(rows.at(-1)!); },
    async append(commit) { rows.push(structuredClone(commit)); },
    async completions() { return []; },
  };
  const store = createDurableStore(journal);
  await store.saveNetlifySource(source, administrator);
  assert.deepEqual(await createDurableStore(journal).netlifySource(administrator), source);
  assert(!JSON.stringify(rows).includes(accessToken));
  await assert.rejects(() => store.saveNetlifySource(source, { ...administrator, role: 'worker' }), { code: 'permission_denied' });
  await store.saveNetlifySource(null, administrator);
  assert.equal(await createDurableStore(journal).netlifySource(administrator), null);
});
