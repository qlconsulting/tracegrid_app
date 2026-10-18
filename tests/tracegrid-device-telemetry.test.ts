import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clickhouseSqlTarget, latestDevicePositions } from '../lib/tracegrid/geo/device-telemetry';

const env = {
  CLICKHOUSE_HOST: 't69got5ubd.us-east-2.aws.clickhouse.cloud',
  CLICKHOUSE_PORT: '8443',
  CLICKHOUSE_SQL_USER: 'default',
  CLICKHOUSE_SQL_PASSWORD: 'test-password',
};

test('device telemetry is not requested when the ClickHouse host or password is missing', async () => {
  let calls = 0;
  const fetch: typeof globalThis.fetch = async () => { calls += 1; throw new Error('fetch must not run'); };
  assert.equal(clickhouseSqlTarget({}), null);
  assert.equal(clickhouseSqlTarget({ ...env, CLICKHOUSE_HOST: 'queries.clickhouse.cloud' }), null);
  assert.equal(clickhouseSqlTarget({ ...env, CLICKHOUSE_HOST: 'https://t69got5ubd.us-east-2.aws.clickhouse.cloud' }), null);
  assert.equal(clickhouseSqlTarget({ ...env, CLICKHOUSE_PORT: '8123' }), null);
  assert.equal(clickhouseSqlTarget({ ...env, CLICKHOUSE_SQL_USER: 'default:extra' }), null);
  assert.deepEqual(await latestDevicePositions({}, { fetch }), []);
  assert.equal(calls, 0);
});

test('latest device positions use one fixed read and drop coordinates that cannot be plotted', async () => {
  const seen: { url: string; authorization: string; body: string }[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    seen.push({ url: String(input), authorization: headers.get('authorization') ?? '', body: String(init?.body ?? '') });
    return new Response([
      '{"device_id":"tracker-1","timestamp":"2026-10-17 21:00:00","latitude":47.6,"longitude":-122.3,"speed":4.5}',
      '{"device_id":"bad place","timestamp":"2026-10-17 21:00:00","latitude":47.6,"longitude":-122.3,"speed":1}',
      '{"device_id":"tracker-2","timestamp":"2026-10-17 21:00:00","latitude":91,"longitude":0,"speed":1}',
    ].join('\n'), { status: 200 });
  };
  const target = clickhouseSqlTarget(env);
  assert.equal(target?.origin, 'https://t69got5ubd.us-east-2.aws.clickhouse.cloud:8443/');
  const positions = await latestDevicePositions(env, { fetch });
  assert.deepEqual(positions, [{
    id: 'device:tracker-1',
    deviceId: 'tracker-1',
    lat: 47.6,
    lng: -122.3,
    speed: 4.5,
    timestamp: '2026-10-17 21:00:00',
    label: 'tracker-1',
    sourceGroup: 'telemetry',
  }]);
  assert.equal(seen.length, 1);
  const url = new URL(seen[0].url);
  assert.equal(url.username, '');
  assert.equal(url.password, '');
  assert.equal(seen[0].authorization, `Basic ${btoa('default:test-password')}`);
  assert.equal(seen[0].body.includes('test-password'), false);
  assert.match(seen[0].body, /^SELECT device_id/);
  assert.match(seen[0].body, /FROM geo_streams\.device_telemetry/);
  assert.equal(seen[0].body.includes(';'), false);
  assert.deepEqual(await latestDevicePositions(env, { fetch: async () => new Response('Code: 516', { status: 401 }) }), []);
});
