import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { emptyDashboard } from '../lib/tracegrid/dashboard/projection';
import { withCompletionCopy } from '../lib/tracegrid/geo/completion-copy';
import { accelerateDashboard } from '../lib/tracegrid/geo/clickhouse-sidecar';
import { withClickhouseCopy } from '../lib/tracegrid/geo/telemetry-copy';
import type { Commit, Completion, Journal } from '../lib/tracegrid/runtime/persistence-types';

const env = {
  CLICKHOUSE_HOST: 't69got5ubd.us-east-2.aws.clickhouse.cloud',
  CLICKHOUSE_PORT: '8443',
  CLICKHOUSE_SQL_USER: 'default',
  CLICKHOUSE_SQL_PASSWORD: 'test-password',
};

function snapshot() {
  const base = emptyDashboard();
  return {
    ...base,
    mission: { id: 'mission-1' } as NonNullable<typeof base.mission>,
    performanceSeries: [{ time: '20:00', value: 5 }, { time: '21:00', value: 0 }],
    collected24h: 5,
    feedEvents: [{ id: 'feed-existing', label: 'Saved', agent: 'Ada', source: 'journal', kind: 'task' as const, timestamp: '2026-10-17T20:00:00.000Z', time: '20:00', date: '2026-10-17', status: 'finished', action: 'View mission', href: '/mission', agentId: 'agent-1' }],
    mapSignals: [{ id: 'existing', lat: 49.28, lng: -123.12, type: 'web', sourceGroup: 'media', label: 'Known report', source: 'bbc', sourceUrl: 'https://www.bbc.com/news/known', timestamp: '2026-10-17T20:00:00.000Z', volume: 1 }],
  };
}

function respond(body: string): typeof fetch {
  return async (input, init) => {
    const sql = String(init?.body ?? '');
    const url = String(input);
    if (sql.startsWith('SELECT device_id')) return new Response('{"device_id":"tracker-1","timestamp":"2026-10-17 21:00:00","latitude":47.6,"longitude":-122.3,"speed":4.5}', { status: 200 });
    if (sql.includes('evidence_points')) return new Response([
      '{"id":"existing","lat":49.28,"lng":-123.12,"source_group":"media","label":"duplicate","source":"bbc","source_url":"https://www.bbc.com/news/known","timestamp":"2026-10-17 20:00:00","volume":1}',
      '{"id":"point-2","lat":47.6,"lng":-122.3,"source_group":"official","label":"Port notice","source":"port","source_url":"javascript:alert(1)","timestamp":"2026-10-17 21:00:00","volume":2}',
      '{"id":"point-3","lat":91,"lng":0,"source_group":"other","label":"bad","source":"x","source_url":"","timestamp":"2026-10-17 21:00:00","volume":1}',
    ].join('\n'), { status: 200 });
    if (sql.includes('task_events')) return new Response('{"id":"feed-2","kind":"evidence","label":"Collected","agent":"Ada","source":"port","timestamp":"2026-10-17T21:05:00.000Z","status":"collected","agent_id":"agent-1"}', { status: 200 });
    if (sql.includes('performance_hours')) return new Response('{"time":"20:00","value":2}\n{"time":"21:00","value":4}', { status: 200 });
    return new Response(body, { status: 500 });
  };
}

test('an unconfigured ClickHouse leaves the dashboard snapshot untouched', async () => {
  let calls = 0;
  const fetch: typeof globalThis.fetch = async () => { calls += 1; throw new Error('fetch must not run'); };
  const original = snapshot();
  assert.equal(await accelerateDashboard(original, { administrator: true, env: {}, fetch }), original);
  assert.equal(calls, 0);
});

test('ClickHouse rows fill the existing globe, feed, and performance arrays', async () => {
  const seen: string[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const sql = String(init?.body ?? '');
    const url = new URL(String(input));
    seen.push(sql);
    assert.equal(url.username, '');
    assert.equal(url.password, '');
    assert.equal(sql.includes('test-password'), false);
    assert.equal(sql.includes(';'), false);
    if (sql.includes('evidence_points') || sql.includes('task_events') || sql.includes('performance_hours')) assert.equal(url.searchParams.get('param_mission'), 'mission-1');
    return respond('')(input, init);
  };
  const original = snapshot();
  const result = await accelerateDashboard(original, { administrator: true, env, fetch });
  assert.equal('devicePositions' in result, false);
  assert.deepEqual(result.mapSignals.map(item => item.id), ['existing', 'point-2', 'device:tracker-1']);
  assert.equal(result.mapSignals[0], original.mapSignals[0]);
  assert.deepEqual(result.mapSignals[1], { id: 'point-2', lat: 47.6, lng: -122.3, type: 'web', sourceGroup: 'official', label: 'Port notice', source: 'port', sourceUrl: '', timestamp: '2026-10-17 21:00:00', volume: 2 });
  assert.equal(result.mapSignals[2].sourceGroup, 'other');
  assert.equal(result.mapSignals[2].label, 'tracker-1');
  assert.equal(result.mapZones.length > 0, true);
  assert.deepEqual(result.feedEvents.map(item => item.id), ['feed-2', 'feed-existing']);
  assert.equal(result.feedEvents[0].href, '/evidence');
  assert.deepEqual(result.performanceSeries, [{ time: '20:00', value: 5 }, { time: '21:00', value: 4 }]);
  assert.equal(result.collected24h, 9);
  assert.equal(seen.some(sql => sql.startsWith('SELECT device_id')), true);
});

test('a signed-in user does not receive device coordinates, and a ClickHouse failure keeps the snapshot', async () => {
  const original = snapshot();
  let deviceReads = 0;
  const quiet: typeof fetch = async (_input, init) => {
    if (String(init?.body ?? '').startsWith('SELECT device_id')) deviceReads += 1;
    return new Response('', { status: 200 });
  };
  const unchanged = await accelerateDashboard(original, { administrator: false, env, fetch: quiet });
  assert.equal(deviceReads, 0);
  assert.equal(unchanged.mapSignals, original.mapSignals);
  const failed = await accelerateDashboard(original, { administrator: true, env, fetch: async () => { throw new Error('timeout'); } });
  assert.equal(failed, original);
});

function commit(): Commit {
  return {
    version: 2,
    commitId: 'commit-1',
    state: { tasks: [
      { id: 'task-1', missionId: 'mission-1', agentId: 'agent-1', connectionId: 'connection-1', status: 'finished' },
      { id: 'task-2', missionId: 'other-mission', agentId: 'agent-2', connectionId: 'connection-2', status: 'queued' },
    ] } as Commit['state'],
    completion: {
      invocation: { missionId: 'mission-1' } as Commit['completion'] extends infer T ? T extends { invocation: infer I } ? I : never : never,
      evidence: [
        { id: 'ev-1', missionId: 'mission-1', collectedAt: '2026-10-17T21:00:00.000Z', connectionId: 'connection-1', data: { location: { lat: 47.6, lng: -122.3 } } },
        { id: 'ev-2', missionId: 'mission-1', collectedAt: '2026-10-17T21:00:00.000Z', connectionId: 'connection-1', data: { note: 'no coordinates' } },
      ] as Commit['completion'] extends infer T ? T extends { evidence: infer E } ? E : never : never,
      handoff: {} as NonNullable<Commit['completion']>['handoff'],
    },
  };
}

function journal(append: Journal['append']): Journal {
  return { head: async () => commit(), completions: async () => [], append };
}

test('the journal copy runs only after a successful append and never fails that append', async () => {
  const bodies: string[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const body = String(init?.body ?? '');
    assert.equal(url.username, '');
    assert.equal(url.password, '');
    assert.equal(body.includes('test-password'), false);
    bodies.push(body);
    throw new Error('ClickHouse unavailable');
  };
  let saved = false;
  await withClickhouseCopy(journal(async () => { saved = true; }), env, fetch).append(commit(), 'append:evidence');
  assert.equal(saved, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(bodies.map(body => body.split('\n')[0]), [
    'INSERT INTO geo_streams.evidence_points FORMAT JSONEachRow',
    'INSERT INTO geo_streams.task_events FORMAT JSONEachRow',
    'INSERT INTO geo_streams.performance_hours FORMAT JSONEachRow',
  ]);
  assert.equal(bodies[0].includes('ev-1'), true);
  assert.equal(bodies[0].includes('ev-2'), false);
  assert.equal(bodies[1].includes('task-1'), true);
  assert.equal(bodies[1].includes('task-2'), false);
  let calls = 0;
  await assert.rejects(withClickhouseCopy(journal(async () => { throw new Error('journal down'); }), env, async () => { calls += 1; return new Response(''); }).append(commit(), 'append:evidence'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 0);
  await withClickhouseCopy(journal(async () => undefined), {}, async () => { calls += 1; return new Response(''); }).append(commit(), 'append:evidence');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 0);
});

const storedCompletion = {
  invocation: { id: 'inv-1', missionId: 'mission-1', finishedAt: '2026-10-17T21:00:00.000Z', status: 'succeeded' },
  evidence: [{ id: 'ev-1', collectedAt: '2026-10-17T21:00:00.000Z' }],
  handoff: { outcome: 'collected', evidenceIds: ['ev-1'] },
} as Completion;

function completionJournal(rows: Completion[]): Journal & { reads: number } {
  const journal = {
    reads: 0,
    head: async () => commit(),
    completions: async () => { journal.reads += 1; return rows; },
    append: async () => undefined,
  };
  return journal;
}

test('a ready ClickHouse batch replaces the completions read with the same completion object', async () => {
  const saved = [{ invocation: { id: 'journal-only', missionId: 'mission-1' }, evidence: [], handoff: { outcome: 'collected' } }] as Completion[];
  const backing = completionJournal(saved);
  const seen: { sql: string; mission: string | null }[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const sql = String(init?.body ?? '');
    seen.push({ sql, mission: url.searchParams.get('param_mission') });
    assert.equal(url.username, '');
    assert.equal(url.password, '');
    assert.equal(sql.includes('test-password'), false);
    assert.equal(sql.includes(';'), false);
    return new Response(JSON.stringify({ payload: JSON.stringify(storedCompletion) }), { status: 200 });
  };
  const result = await withCompletionCopy(backing, env, fetch).completions(undefined, { missionId: 'mission-1' });
  assert.equal(backing.reads, 0);
  assert.deepEqual(result, [storedCompletion]);
  assert.deepEqual(Object.keys(result[0]).sort(), ['evidence', 'handoff', 'invocation']);
  assert.equal(result[0].invocation.id, 'inv-1');
  assert.equal(result[0].evidence[0].id, 'ev-1');
  assert.equal(result[0].handoff.outcome, 'collected');
  assert.match(seen[0].sql, /^SELECT payload FROM geo_streams\.completions WHERE mission_id = \{mission:String\}/);
  assert.equal(seen[0].mission, 'mission-1');
});

test('a ClickHouse failure or an unreadable batch returns the journal completions unchanged', async () => {
  const saved = [{ invocation: { id: 'journal-only', missionId: 'mission-1' }, evidence: [], handoff: { outcome: 'collected' } }] as Completion[];
  const failed = completionJournal(saved);
  const down = await withCompletionCopy(failed, env, async () => { throw new Error('timeout'); }).completions();
  assert.equal(down, saved);
  assert.equal(failed.reads, 1);
  const corrupt = completionJournal(saved);
  const fallback = await withCompletionCopy(corrupt, env, async () => new Response('{"payload":"{"', { status: 200 })).completions();
  assert.equal(fallback, saved);
  assert.equal(corrupt.reads, 1);
  let calls = 0;
  const quiet = completionJournal(saved);
  const skipped = await withCompletionCopy(quiet, {}, async () => { calls += 1; throw new Error('fetch must not run'); }).completions();
  assert.equal(calls, 0);
  assert.equal(skipped, saved);
});

test('the completion copy waits for a successful append and does not change the journal result when it fails', async () => {
  const bodies: string[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const body = String(init?.body ?? '');
    assert.equal(url.password, '');
    assert.equal(body.includes('test-password'), false);
    bodies.push(body);
    throw new Error('ClickHouse unavailable');
  };
  const record = commit();
  record.completion = storedCompletion;
  let saved = false;
  await withCompletionCopy(journal(async () => { saved = true; }), env, fetch).append(record, 'append:evidence');
  assert.equal(saved, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(bodies[0], /^INSERT INTO geo_streams\.completions FORMAT JSONEachRow/);
  assert.equal(bodies[0].includes('inv-1'), true);
  assert.equal(bodies[0].includes('ev-1'), true);
  let calls = 0;
  await assert.rejects(withCompletionCopy(journal(async () => { throw new Error('journal down'); }), env, async () => { calls += 1; return new Response(''); }).append(record, 'append:evidence'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 0);
});

test('the dashboard route uses the wrapped completions read', () => {
  const route = readFileSync(new URL('../app/api/dashboard/route.ts', import.meta.url), 'utf8');
  const bootstrap = readFileSync(new URL('../lib/tracegrid/runtime/bootstrap.ts', import.meta.url), 'utf8');
  assert.match(route, /completions:\(\)=>journalCompletions\(\)/);
  assert.equal(route.includes('teableJournal.completions'), false);
  assert.match(bootstrap, /withCompletionCopy\(teableJournal\)/);
});
