import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clickhouseConfiguration, clickhouseSelectOne, createClickhouseClient } from '../lib/tracegrid/runtime/clickhouse';

const SERVICE = '41c35ac1-2948-447a-9ee9-5446c26cd1ab';
const QUERY_URL = `https://queries.clickhouse.cloud/service/${SERVICE}/run?format=JSONEachRow`;
const KEY_ID = 'test-key-id';
const KEY_SECRET = 'test-key-secret';

function env(extra: Record<string, string> = {}) {
  return { CLICKHOUSE_QUERY_URL: QUERY_URL, CLICKHOUSE_DEVELOPER_KEY_ID: KEY_ID, CLICKHOUSE_DEVELOPER_KEY: KEY_SECRET, ...extra };
}

test('ClickHouse query is not sent when configuration is missing or the host is not the Query API', async () => {
  let calls = 0;
  const fetch: typeof globalThis.fetch = async () => { calls += 1; throw new Error('fetch must not run'); };
  for (const missing of [
    {},
    { CLICKHOUSE_QUERY_URL: QUERY_URL },
    { CLICKHOUSE_DEVELOPER_KEY_ID: KEY_ID, CLICKHOUSE_DEVELOPER_KEY: KEY_SECRET },
    { CLICKHOUSE_HOST: 'fow5824vfp.us-west-2.aws.clickhouse.cloud', CLICKHOUSE_DEVELOPER_KEY_ID: KEY_ID, CLICKHOUSE_DEVELOPER_KEY: KEY_SECRET },
    { ...env(), CLICKHOUSE_QUERY_URL: 'http://queries.clickhouse.cloud/service/' + SERVICE + '/run' },
    { ...env(), CLICKHOUSE_QUERY_URL: `https://user:${KEY_SECRET}@queries.clickhouse.cloud/service/${SERVICE}/run` },
    { ...env(), CLICKHOUSE_QUERY_URL: `https://queries.clickhouse.cloud:8443/service/${SERVICE}/run` },
    { ...env(), CLICKHOUSE_QUERY_URL: `https://evil.example/service/${SERVICE}/run` },
    { ...env(), CLICKHOUSE_QUERY_URL: `https://queries.clickhouse.cloud/run/${SERVICE}` },
    { ...env(), CLICKHOUSE_DEVELOPER_KEY_ID: 'two words' },
    { ...env(), CLICKHOUSE_DEVELOPER_KEY: '' },
  ]) {
    assert.equal(clickhouseConfiguration(missing), null);
    const result = await clickhouseSelectOne(missing, { fetch });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 0);
  }
  assert.equal(calls, 0);
});

test('ClickHouse client posts one read to the Query API and keeps the key out of the URL', async () => {
  const seen: { url: string; method: string; authorization: string; body: string; headers: Headers }[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    seen.push({ url: String(input), method: init?.method ?? '', authorization: headers.get('authorization') ?? '', body: String(init?.body ?? ''), headers });
    return new Response('{"1":1}\n', { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
  };
  const config = clickhouseConfiguration(env());
  assert.ok(config);
  assert.equal(config.serviceId, SERVICE);
  assert.equal(config.endpoint, `https://queries.clickhouse.cloud/service/${SERVICE}/run`);
  assert.equal(config.keySecret, KEY_SECRET);
  const result = await createClickhouseClient(config, { fetch }).query('SELECT 1');
  assert.deepEqual(result, { ok: true, rows: [{ 1: 1 }] });
  assert.equal(seen.length, 1);
  const request = seen[0];
  const url = new URL(request.url);
  assert.equal(request.method, 'POST');
  assert.equal(url.origin, 'https://queries.clickhouse.cloud');
  assert.equal(url.pathname, `/service/${SERVICE}/run`);
  assert.equal(url.searchParams.get('format'), 'JSONEachRow');
  assert.equal(url.username, '');
  assert.equal(url.password, '');
  assert.equal(request.authorization, `Basic ${btoa(`${KEY_ID}:${KEY_SECRET}`)}`);
  assert.equal(request.url.includes(KEY_SECRET), false);
  assert.equal(request.url.includes(KEY_ID), false);
  assert.equal(request.headers.get('auth-provider'), 'custom');
  assert.equal(request.headers.get('x-service-type'), 'clickhouse');
  assert.equal(request.headers.get('wake-service'), null);
  const body = JSON.parse(request.body) as { sql: string; runId: string };
  assert.equal(body.sql, 'SELECT 1');
  assert.match(body.runId, /^[0-9a-f-]{36}$/);
  const refused = await createClickhouseClient(config, { fetch }).query('SELECT 1; DROP TABLE t');
  assert.equal(refused.ok, false);
  assert.equal(seen.length, 1);
  const write = await createClickhouseClient(config, { fetch }).query('INSERT INTO t VALUES (1)');
  assert.equal(write.ok, false);
  assert.equal(seen.length, 1);
});

test('an idle ClickHouse service is confirmed once', async () => {
  const wakes: Array<string | null> = [];
  const fetch: typeof globalThis.fetch = async (_input, init) => {
    const headers = new Headers(init?.headers);
    wakes.push(headers.get('wake-service'));
    if (wakes.length === 1) return new Response('{"data":"Confirm wake service"}', { status: 206 });
    return new Response('{"1":1}\n', { status: 200 });
  };
  const config = clickhouseConfiguration({ ...env(), CLICKHOUSE_DEVELOPER_KEY: `${KEY_ID}:${KEY_SECRET}` });
  assert.equal(config?.keySecret, KEY_SECRET);
  const short = clickhouseConfiguration({ ...env(), CLICKHOUSE_DEVELOPER_KEY_ID: '11111111-1111-1111-1111-111111111111', CLICKHOUSE_KEY_ID: 'short-key-id', CLICKHOUSE_DEVELOPER_KEY: `short-key-id:${KEY_SECRET}` });
  assert.equal(short?.keyId, 'short-key-id');
  assert.equal(short?.keySecret, KEY_SECRET);
  const fallback = clickhouseConfiguration({ CLICKHOUSE_QUERY_URL: QUERY_URL, CLICKHOUSE_DEVELOPER_KEY_ID: '11111111-1111-1111-1111-111111111111', CLICKHOUSE_DEVELOPER_KEY: 'not a single token', CLICKHOUSE_KEY_ID: 'short-key-id', CLICKHOUSE_KEY: KEY_SECRET, CLICKHOUSE_ADMIN_KEY: 'admin-secret', CLICKHOUSE_ADMIN_KEY_ID: 'admin-id' });
  assert.equal(fallback?.keyId, 'short-key-id');
  assert.equal(fallback?.keySecret, KEY_SECRET);
  assert.equal(clickhouseConfiguration({ CLICKHOUSE_QUERY_URL: QUERY_URL, CLICKHOUSE_ADMIN_KEY_ID: 'admin-id', CLICKHOUSE_ADMIN_KEY: 'admin-secret' }), null);
  const result = await clickhouseSelectOne(env({ CLICKHOUSE_DEVELOPER_KEY: `${KEY_ID}:${KEY_SECRET}` }), { fetch });
  assert.deepEqual(result, { ok: true, rows: [{ 1: 1 }] });
  assert.deepEqual(wakes, [null, 'true']);
});
