import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
const code = readFileSync(new URL('./rival-ads-template.mjs', import.meta.url), 'utf8');
const settings = new Function(`return (${code.match(/const SETTINGS = ([\s\S]*?);\n\/\/ END SETTINGS/)[1]})`)();
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const f = settings.fields;
const workspaceId = '3921e7b8-dd56-4886-a01e-79ab7ffc770f';
const env = { RIVAL_ADDS_API_KEY: 'offline-rival-credential', NOCODEBACKEND_API_KEY: 'offline-audit-credential', AUTOMATION_TOKEN: 'offline-platform-credential', PUBLIC_ORIGIN: 'https://platform.test' };
const row = (index, assigned = true) => ({ id: `rec${index}`, fields: { [f.key]: `source-${index}`, [f.outlet]: `Public outlet ${index}`, [f.country]: 'United States', [f.domain]: `paper${index}.org`, [f.region]: 'US', [f.monitor]: assigned ? `monitor-${index}` : '', [f.ads]: '', [f.pageCheck]: 'preserved homepage history' } });
const monitor = index => ({ id: `monitor-${index}`, name: `Public outlet ${index}`, channel: 'GOOGLE', source: { domain: `paper${index}.org` }, regions: ['US'], active: true });
function harness(options = {}) {
  const rows = options.rows ?? [row(0)], monitors = options.monitors ?? [monitor(0)];
  const calls = [], jobs = new Map(), attempts = [], leases = [], patches = [], delays = [];
  let id = 0, latestJob = null, lastDispatched = null, outcome;
  const reply = (body, status = 200) => Response.json(body, { status });
  const fakeFetch = async (input, init = {}) => {
    const url = new URL(String(input)), method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ host: url.hostname, path: url.pathname, query: url.searchParams, method, body });
    assert(!url.href.includes('credential'));
    if (url.hostname === 'data.tracegrid.ai') {
      assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${env.NOCODEBACKEND_API_KEY}`);
      assert.equal(url.searchParams.get('Instance'), '777726_tracegrid_1');
      if (url.pathname === '/read/provider_limits') return reply({ data: options.providerLimits ?? [] });
      if (url.pathname === '/create/api_jobs') {
        if (options.failReceipt) return reply({ error: 'offline failure' }, 503);
        assert(!JSON.stringify(body).includes('credential')); const jobId = ++id; jobs.set(jobId, body); latestJob = jobId; return reply({ id: jobId }, 201);
      }
      if (url.pathname === '/create/api_attempts') { if (options.failOutcome) return reply({}, 503); attempts.push(body); return reply({ id: ++id }, 201); }
      if (url.pathname.startsWith('/update/api_jobs/')) { Object.assign(jobs.get(Number(url.pathname.split('/').pop())), body); return reply({ success: true }); }
      if (url.pathname === '/read/dispatch_leases') return reply({ data: leases.filter(lease => lease.connection_id === url.searchParams.get('connection_id') && (!url.searchParams.has('lease_id') || lease.lease_id === url.searchParams.get('lease_id'))) });
      if (url.pathname === '/bulk/create/dispatch_leases') { const value = body.records[0]; if (leases.some(lease => lease.connection_id === value.connection_id && lease.slot === value.slot)) return reply({ summary: { succeeded: 0, failed: 1 } }, 207); leases.push({ ...value, id: ++id }); return reply({ summary: { succeeded: 1, failed: 0 } }, 207); }
      if (url.pathname.startsWith('/delete/dispatch_leases/')) { const index = leases.findIndex(lease => lease.id === Number(url.pathname.split('/').pop())); assert(index >= 0); leases.splice(index, 1); return reply({ success: true }); }
      if (url.pathname.startsWith('/update/dispatch_leases/')) { Object.assign(leases.find(lease => lease.id === Number(url.pathname.split('/').pop())), body); return reply({ success: true }); }
      throw Error('Unexpected audit route');
    }
    assert(latestJob !== null && latestJob !== lastDispatched, 'each request needs its own prior receipt');
    assert.equal(jobs.get(latestJob).state, 'dispatched'); lastDispatched = latestJob;
    if (url.hostname === 'www.rivalads.io') {
      assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${env.RIVAL_ADDS_API_KEY}`);
      if (url.pathname.endsWith('/workspace')) return reply({ data: { id: options.workspaceId ?? workspaceId, name: 'Offline fixture workspace' } });
      if (url.pathname.endsWith('/monitors') && method === 'GET') { const offset = Number(url.searchParams.get('cursor') || 0); const data = monitors.slice(offset, offset + 100); return reply({ data, pagination: { nextCursor: offset + 100 < monitors.length ? String(offset + 100) : null } }); }
      if (url.pathname.endsWith('/monitors') && method === 'POST') {
        if (options.failCreate) throw new Error('Uncertain network outcome');
        if (options.rejectCreate) return reply({ error: 'Plan allowance unavailable' }, 402);
        const added = { id: `new-${monitors.length}`, name: body.name, channel: body.channel, source: { domain: body.googleDomain }, regions: body.regions, active: true };
        monitors.push(added); return reply({ data: added }, 201);
      }
      if (url.pathname.endsWith('/ads')) return reply({ data: { period: 'day', periodStart: '2026-10-14', periodEnd: '2026-10-15', sourcePartial: true, started: [{ example: 'not retained' }], stopped: [], continued: [], totals: { active: 1 } } });
      throw Error('Unexpected provider route; deletes and monitor patches are forbidden');
    }
    assert.equal(url.hostname, 'platform.test'); assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${env.AUTOMATION_TOKEN}`);
    assert(url.pathname.startsWith(`/api/table/${settings.tableId}/record`)); assert(!url.pathname.includes('tblcrgK1sk5tjJEqxLN'));
    if (method === 'PATCH') { assert.equal(body.fieldKeyType, 'id'); assert.equal(body.typecast, false); patches.push(body); for (const patch of body.records) Object.assign(rows.find(row => row.id === patch.id).fields, patch.fields); return reply({ records: body.records }); }
    if (url.pathname.endsWith('/record')) { assert.equal(url.searchParams.get('take'), '100'); assert.equal(url.searchParams.get('returnAll'), 'false'); const skip = Number(url.searchParams.get('skip')); return reply({ records: structuredClone(rows.slice(skip, skip + 100)) }); }
    const current = rows.find(row => row.id === url.pathname.split('/').pop());
    if (options.humanEdit) current.fields[f.ads] = 'Human note added during the run';
    return reply(structuredClone(current));
  };
  return {
    calls, jobs, attempts, leases, patches, delays, rows, monitors,
    async execute(overrides = {}, suppliedEnv = env) {
      const configured = { ...settings, enabled: true, ...overrides };
      const script = code.replace(/\/\/ BEGIN SETTINGS[\s\S]*?\/\/ END SETTINGS/, `const SETTINGS = ${JSON.stringify(configured)};`);
      await new AsyncFunction('process', 'output', 'fetch', 'setTimeout', script)({ env: suppliedEnv }, { set(_key, value) { outcome = value; } }, fakeFetch, (callback, delay) => { delays.push(delay); callback(); });
      return outcome;
    },
  };
}
const writeSettings = mode => ({ mode, expectedWorkspaceId: workspaceId, accountTableConfirmed: true, verifiedMonitorCapacity: 150, capacityConfirmedAt: new Date().toISOString(), allocationAuthorizationExpiresAt: new Date(Date.now() + 1800000).toISOString() });
test('saved template stays disabled without any grants or network calls', async () => {
  assert.equal(settings.enabled, false);
  assert.equal(settings.mode, 'validate');
  const h = harness(); const result = await h.execute({ enabled: settings.enabled }, {}); assert.equal(result.status, 'setup-required'); assert.equal(h.calls.length, 0);
});
test('missing credentials and the follower table are rejected before dispatch', async () => {
  const h = harness(); await assert.rejects(h.execute({}, {}), /credential grant is missing/); assert.equal(h.calls.length, 0);
  await assert.rejects(h.execute({ tableId: 'tblcrgK1sk5tjJEqxLN' }), /follower catalogue/); assert.equal(h.calls.length, 0);
});
test('receipt failure stops before the Rival Ads request', async () => {
  const h = harness({ failReceipt: true }); await assert.rejects(h.execute(), /NoCodeBackend/); assert(h.calls.every(call => call.host === 'data.tracegrid.ai'));
});
test('outcome storage failure prevents all subsequent external requests', async () => {
  const h = harness({ failOutcome: true }); await assert.rejects(h.execute(), /NoCodeBackend/); assert.equal(h.calls.filter(call => call.host !== 'data.tracegrid.ai').length, 1);
});
test('validation paginates 150 rows and monitors without modifying either', async () => {
  const h = harness({ rows: Array.from({ length: 150 }, (_, i) => row(i)), monitors: Array.from({ length: 150 }, (_, i) => monitor(i)) });
  const result = await h.execute(); assert.equal(result.approvedRows, 150); assert.equal(result.savedAssignments, 150); assert.equal(result.monitorCreates, 0); assert.equal(result.issueCount, 0); assert.equal(h.patches.length, 0);
  assert.equal(h.calls.filter(call => call.host === 'platform.test').length, 2); assert.equal(h.calls.filter(call => call.host === 'www.rivalads.io').length, 3);
  assert.equal(h.attempts.length, 5); assert(h.attempts.every(attempt => attempt.outcome === 'succeeded' && attempt.http_status === 200)); assert(h.delays.some(delay => delay > 0));
});
test('wrong account stops before table access and foreign saved IDs remain intact', async () => {
  const h = harness({ workspaceId: 'different-workspace' }); await assert.rejects(h.execute({ expectedWorkspaceId: workspaceId }), /different workspace/); assert(!h.calls.some(call => call.host === 'platform.test'));
  const h2 = harness({ monitors: [] }); const result = await h2.execute(); assert.equal(result.issueCount, 1); assert.equal(h2.rows[0].fields[f.monitor], 'monitor-0'); assert.equal(h2.patches.length, 0);
});
test('allocation requires a confirmed plan and current authorization before any call', async () => {
  const h = harness(); await assert.rejects(h.execute({ ...writeSettings('allocate'), verifiedMonitorCapacity: 77 }), /supports 150/); assert.equal(h.calls.length, 0);
  await assert.rejects(h.execute({ ...writeSettings('allocate'), allocationAuthorizationExpiresAt: '2000-01-01T00:00:00Z' }), /authorization window/); assert.equal(h.calls.length, 0);
});
test('allocation checkpoints at most eight monitors and never fills unspecified slots', async () => {
  const h = harness({ rows: Array.from({ length: 10 }, (_, i) => row(i, false)), monitors: [] }); const result = await h.execute(writeSettings('allocate'));
  assert.equal(result.monitorCreates, 8); assert.equal(result.tableUpdates, 8); assert.equal(result.remainingChanges, 2); assert.equal(result.additionalRowsNeededForTarget, 140);
  assert.equal(h.monitors.length, 8); assert.equal(h.leases.length, 0); assert(!h.calls.some(call => call.host === 'www.rivalads.io' && ['DELETE', 'PATCH'].includes(call.method)));
  for (const patch of h.patches) assert.deepEqual(Object.keys(patch.records[0].fields), [f.monitor]);
});
test('uncertain monitor writes are never retried and retain the account lock', async () => {
  const h = harness({ rows: [row(0, false)], monitors: [], failCreate: true }); await assert.rejects(h.execute(writeSettings('allocate')), /Uncertain/);
  assert.equal(h.calls.filter(call => call.host === 'www.rivalads.io' && call.method === 'POST').length, 1); assert.equal(h.patches.length, 0); assert.equal(h.leases.length, 1); assert(h.attempts.some(attempt => attempt.outcome === 'uncertain'));
});
test('provider quota rejection records its real status and makes no second attempt', async () => {
  const h = harness({ rows: [row(0, false)], monitors: [], rejectCreate: true }); await assert.rejects(h.execute(writeSettings('allocate')), /HTTP 402/);
  assert.equal(h.calls.filter(call => call.host === 'www.rivalads.io' && call.method === 'POST').length, 1); assert(h.attempts.some(attempt => attempt.http_status === 402 && attempt.outcome === 'failed')); assert.equal(h.patches.length, 0);
});
test('a human edit blocks allocation before creating a monitor', async () => {
  const h = harness({ rows: [row(0, false)], monitors: [], humanEdit: true }); await assert.rejects(h.execute(writeSettings('allocate')), /Human edits were preserved/);
  assert(!h.calls.some(call => call.host === 'www.rivalads.io' && call.method === 'POST')); assert.equal(h.patches.length, 0);
});
test('daily review preserves manual notes and homepage history', async () => {
  const manual = row(1); manual.fields[f.ads] = 'Keep this human assessment';
  const h = harness({ rows: [row(0), manual], monitors: [monitor(0), monitor(1)] }); const result = await h.execute(writeSettings('review'));
  assert.equal(result.reviewed, 1); assert.equal(result.manualNotesPreserved, 1); assert.equal(h.rows[1].fields[f.ads], 'Keep this human assessment'); assert.equal(h.rows[0].fields[f.pageCheck], 'preserved homepage history');
  assert.deepEqual(Object.keys(h.patches[0].records[0].fields), [f.ads]); assert(!h.rows[0].fields[f.ads].includes('not retained')); assert.equal(h.leases.length, 0);
});
test('review does not repeat work already recorded for the same local day', async () => {
  const first = row(0); first.fields[f.ads] = JSON.stringify({ origin: 'tracegrid-rival-template-v1', checkedAt: new Date().toISOString(), period: 'day', limitation: 'Fixture' });
  const h = harness({ rows: [first] }); const result = await h.execute(writeSettings('review')); assert.equal(result.reviewed, 0); assert.equal(result.alreadyReviewedToday, 1); assert(!h.calls.some(call => call.path.endsWith('/ads')));
});
test('historical source exclusions are identity based and prohibit allocation', async () => {
  const h = harness(); const result = await h.execute({ excludedSourceKeys: ['source-0'] }); assert.equal(result.issues[0].reason, 'excluded-source-or-serving-region'); assert.equal(h.patches.length, 0);
});
test('enabled provider limits claim and release a slot for each real dispatch', async () => {
  const h = harness({ providerLimits: [{ connection_id: 'rival-ads', enabled: 1, max_in_flight: 1, cooldown_seconds: 60 }] });
  const result = await h.execute(); assert.equal(result.issueCount, 0); assert.equal(h.leases.length, 0); assert.equal(h.calls.filter(call => call.path === '/bulk/create/dispatch_leases').length, 2);
});
