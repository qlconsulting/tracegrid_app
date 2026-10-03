import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { contradictionMethodNote } from '../lib/tracegrid/intelligence/contradiction-learning';
import { resetContradictionsForTests, type OperationalContradiction } from '../lib/tracegrid/intelligence/contradictions';
import { bindTelemetryReplay, pendingDeadLetters, replayParkedTelemetry, resetDeadLettersForTests, stageTelemetryDeadLetter } from '../lib/tracegrid/intelligence/dead-letter';
import { drainDeferredTeable, enqueueDeferredTeable, pendingDeferredTeable, resetDeferredTeableForTests } from '../lib/tracegrid/intelligence/deferred-teable';
import { deploymentConfiguration } from '../lib/tracegrid/runtime/deployment';
import { keepAlive } from '../lib/tracegrid/runtime/keep-alive';

const ENV_KEYS = ['NODE_TEST_CONTEXT', 'TEABLE_API_URL', 'TEABLE_APP_TOKEN', 'NOCODEBACKEND_API_KEY', 'NCB_SECRET_KEY'] as const;
const LIVE_FIELDS: { id: string; name: string; options?: { choices: { name: string; color: string }[] } }[] = [
  { id: 'fldId', name: 'Contradiction ID' }, { id: 'fldMission', name: 'Mission/Run Identifier' }, { id: 'fldTarget', name: 'Target Table Reference' },
  { id: 'fldKey', name: 'Field/Key Contradicted' }, { id: 'fldExisting', name: 'Existing Baseline Value' }, { id: 'fldProposed', name: 'Proposed Contradictory Value' },
  { id: 'fldAgent', name: 'Sourcing Agent/Task ID' }, { id: 'fldDate', name: 'Date and Time' },
  { id: 'fldReview', name: 'Review Status', options: { choices: [{ name: 'Pending Review', color: 'redBright' }, { name: 'Approved Override', color: 'green' }, { name: 'Rejected Flag', color: 'gray' }] } },
];
const row: OperationalContradiction = {
  id: 'oc_1', tenantId: 'tracegrid', organizationId: 'tracegrid', missionId: 'run-1', documentVersion: 'pmesii-pt-baseline:UKR', tenantHash: 'hash',
  targetTable: 'Country PMESII-PT', fieldKey: 'Ukraine:Military:Capabilities', existingBaseline: 'Cached figure', proposedValue: 'https://www.state.gov/example Newer figure',
  sourceAgent: 'a6', taskId: 'validation', observedAt: '2026-10-03T12:00:00.000Z', reviewStatus: 'Pending Review', criterion: 'official-documentation',
  criteriaLabel: 'New/More Recent Official Documentation Identified',
};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

/** Teable answers from the stub, and NoCodeBackend stays unconfigured so nothing reaches a real service. */
async function withTeable<T>(respond: (method: string, url: URL, body: unknown) => Response | undefined, run: () => Promise<T>): Promise<T> {
  const saved = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    return respond(init?.method ?? 'GET', url, init?.body ? JSON.parse(String(init.body)) : undefined) ?? json({}, 404);
  }) as typeof fetch;
  try {
    for (const key of ENV_KEYS) delete process.env[key];
    process.env.TEABLE_API_URL = 'https://teable.test';
    process.env.TEABLE_APP_TOKEN = 'test-token';
    return await run();
  } finally {
    globalThis.fetch = original;
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

function contradictionTable(created: unknown[], status = 200) {
  return (method: string, url: URL, body: unknown) => {
    if (method === 'GET' && url.pathname.endsWith('/table')) return json([{ id: 'tblContra', name: 'Operational Contradictions' }]);
    if (url.pathname === '/api/table/tblContra/field') return json(LIVE_FIELDS);
    if (url.pathname === '/api/table/tblContra/view' && method === 'GET') return json([{ id: 'viwRecency', name: 'Recency', type: 'grid' }]);
    if (url.pathname === '/api/table/tblContra/view/viwRecency') return json({});
    if (url.pathname === '/api/table/tblContra/record' && method === 'POST') {
      created.push(body);
      return json(status === 200 ? { records: [] } : { message: 'rejected' }, status);
    }
    return undefined;
  };
}

test('the minute drain writes a staged contradiction and drops one the live table cannot hold', async () => {
  process.env.NODE_TEST_CONTEXT = '1';
  resetDeferredTeableForTests();
  resetContradictionsForTests();
  await enqueueDeferredTeable({ id: 'contradiction:oc_1', kind: 'contradiction', payload: JSON.stringify(row) });
  await enqueueDeferredTeable({ id: 'contradiction:oc_2', kind: 'contradiction', payload: JSON.stringify({ ...row, id: 'oc_2', targetTable: 'Mission Tool Map' }) });
  const created: { records: { fields: Record<string, string> }[] }[] = [];
  await withTeable(contradictionTable(created), () => drainDeferredTeable());
  assert.equal(created.length, 1);
  assert.deepEqual(created[0].records[0].fields, {
    fldMission: 'run-1', fldTarget: 'Country PMESII-PT', fldKey: 'Ukraine:Military:Capabilities', fldExisting: 'Cached figure',
    fldProposed: 'https://www.state.gov/example Newer figure', fldAgent: 'a6 validation', fldDate: '2026-10-03T12:00:00.000Z', fldReview: 'Pending Review',
  });
  assert.deepEqual(pendingDeferredTeable(), []);
});

test('a staged contradiction Teable rejects stays queued for the next minute', async () => {
  process.env.NODE_TEST_CONTEXT = '1';
  resetDeferredTeableForTests();
  resetContradictionsForTests();
  await enqueueDeferredTeable({ id: 'contradiction:oc_1', kind: 'contradiction', payload: JSON.stringify(row) });
  const created: unknown[] = [];
  await withTeable(contradictionTable(created, 500), () => drainDeferredTeable());
  assert.equal(created.length, 1);
  assert.deepEqual(pendingDeferredTeable().map(job => job.id), ['contradiction:oc_1']);
  resetDeferredTeableForTests();
});

test('the post-mission note counts a contradiction once when memory and Teable both hold it', () => {
  const inMemory = { ...row, criteriaLabel: 'Outdated or Incorrect Country PMESII-PT Data' };
  const fromTeable = { ...inMemory, id: '17', criteriaLabel: '', observedAt: '2026-10-03T12:00:00Z' };
  const note = contradictionMethodNote([inMemory, fromTeable, { ...inMemory, id: 'oc_2', fieldKey: 'Ukraine:Economic:Inflation' }], 'run-1');
  assert.match(note, /recorded 2 pending baseline contradictions/);
  assert.match(note, /Criteria: Outdated or Incorrect Country PMESII-PT Data\./);
});

test('a rejected journal write is replayed until it lands', async () => {
  resetDeadLettersForTests();
  let calls = 0;
  bindTelemetryReplay(async record => {
    calls += 1;
    assert.equal('tenant_id' in record, false);
    return calls >= 2;
  });
  stageTelemetryDeadLetter({ recordKey: 'runtime:1', tenantId: 'tracegrid', operation: 'append', record: { record_key: 'runtime:1' } });
  await replayParkedTelemetry(Date.now() + 5_000);
  assert.equal(calls, 2);
  assert.deepEqual(pendingDeadLetters(), []);
});

test('journal writes still rejected when the window closes are dropped', async () => {
  resetDeadLettersForTests();
  bindTelemetryReplay(async () => false);
  stageTelemetryDeadLetter({ recordKey: 'runtime:2', tenantId: 'tracegrid', operation: 'append', record: { record_key: 'runtime:2' } });
  const errors: string[] = [];
  const original = console.error;
  console.error = (message: string) => { errors.push(message); };
  try {
    await replayParkedTelemetry(Date.now() + 300);
  } finally { console.error = original; }
  assert.deepEqual(pendingDeadLetters(), []);
  assert.match(errors[0] ?? '', /1 rejected journal writes were dropped/);
});

test('local-queue persistence is refused on Cloudflare, where nothing outlives a request', () => {
  const env = { TRACEGRID_DEGRADED_PERSISTENCE: 'local-queue', TRACEGRID_RECONCILIATION_DIRECTORY: '/var/tracegrid' };
  assert.throws(() => deploymentConfiguration(env, true), /Cloudflare Workers/);
  assert.equal(deploymentConfiguration(env, false).degraded, 'local-queue');
  assert.equal(deploymentConfiguration({}, true).degraded, 'retain-memory');
});

test('keepAlive outside a request lets the work run', async () => {
  let ran = false;
  keepAlive(Promise.resolve().then(() => { ran = true; }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ran, true);
});

/** Cloudflare gives each request its own empty /tmp and bundles no data files, so runtime code must not depend on the disk. */
const DISK_ALLOWED = new Map([
  ['lib/tracegrid/runtime/reconciliation.ts', 'local-queue mode only, which Cloudflare refuses'],
  ['lib/tracegrid/gridlock/evaluation.ts', 'calibration scripts only'],
  ['lib/tracegrid/gridlock/semantic.ts', 'the local embedding model, which Cloudflare cannot load'],
]);

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap(name => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|js|mjs)$/.test(name) ? [path.replaceAll('\\', '/')] : [];
  });
}

test('no runtime module touches the disk outside the allowed paths', () => {
  const disk = /from ['"](node:)?fs(\/promises)?['"]|require\(['"](node:)?fs|import\(['"](node:)?fs/;
  const offenders = ['lib', 'app', 'workers'].flatMap(sourceFiles).filter(file => disk.test(readFileSync(file, 'utf8')) && !DISK_ALLOWED.has(file));
  assert.deepEqual(offenders, []);
});
