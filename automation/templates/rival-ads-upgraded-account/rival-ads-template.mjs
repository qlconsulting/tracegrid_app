// TraceGrid — upgraded Rival Ads account template. Saved disabled; no credentials are embedded.
// Duplicate the workflow AND its account-specific table for another workspace.
// BEGIN SETTINGS
const SETTINGS = {
  enabled: false,
  mode: 'validate', // validate | allocate | review
  expectedWorkspaceId: '',
  requestedMonitors: 150,
  verifiedMonitorCapacity: 0, // Enter the allowance confirmed in this account's plan dashboard.
  capacityConfirmedAt: '', // ISO timestamp of that confirmation; the public API does not expose plan limits.
  accountTableConfirmed: false,
  allocationAuthorizationExpiresAt: '', // Allocate only during a manually authorized window of at most one hour.
  maxChangesPerRun: 8,
  dailyReviewLimit: 8,
  excludedRegions: ['CU', 'RU', 'IR', 'KP'], // Historical Rival Ads serving-region rejections; revise only after confirmation.
  excludedSourceKeys: [], // Stable source identities, never row positions.
  timeZone: 'America/Los_Angeles',
  tableId: 'tblXRKE2RtsTUgqyALK',
  fields: {
    key: 'fldElNg1bX4JSvVY5BG', command: 'fldPrn2g3f66wscqo2a', country: 'fldLeFaNnF8sJcvuK4R',
    outlet: 'fldrrSpG9xOCSWnZAV8', domain: 'fldU0Aiq7cy8ZAqfQI7', region: 'fldfU3DRYhdpdkEgUIp',
    homepage: 'fld8Qk9FtCce4naGagD', monitor: 'fldgkOXulEh7dsOEW5K',
    pageCheck: 'fldGavedmZ5OvUUJMUs', ads: 'fld5hf1eeNiAaLvPvgG',
  },
};
// END SETTINGS

async function runTemplate() {
  if (!SETTINGS.enabled) return { status: 'setup-required', mode: SETTINGS.mode, requestedMonitors: SETTINGS.requestedMonitors, externalCalls: 0, message: 'Template disabled. Configure the account and grant its credentials before enabling validation.' };
  const rivalKey = process.env.RIVAL_ADDS_API_KEY;
  const auditKey = process.env.NOCODEBACKEND_API_KEY;
  const platformKey = process.env.AUTOMATION_TOKEN;
  if (![rivalKey, auditKey, platformKey].every(value => typeof value === 'string' && value.trim() && !/[\r\n]/.test(value))) throw new Error('Required credential grant is missing. Nothing was dispatched.');
  if (!globalThis.crypto?.randomUUID) throw new Error('A UUID-capable runtime is required. Nothing was dispatched.');
  const uuid = () => globalThis.crypto.randomUUID();
  const origin = new URL(process.env.PUBLIC_ORIGIN);
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/') throw new Error('Invalid platform origin. Nothing was dispatched.');
  if (!['validate', 'allocate', 'review'].includes(SETTINGS.mode)) throw new Error('Choose validate, allocate or review.');
  if (!/^tbl[a-zA-Z0-9]+$/.test(SETTINGS.tableId) || SETTINGS.tableId === 'tblcrgK1sk5tjJEqxLN') throw new Error('This template cannot target the follower catalogue. Use a dedicated Rival Ads table.');
  if (Object.values(SETTINGS.fields).some(id => !/^fld[a-zA-Z0-9]+$/.test(id)) || new Set(Object.values(SETTINGS.fields)).size !== Object.values(SETTINGS.fields).length) throw new Error('Configure distinct field IDs for this account table.');
  if (SETTINGS.requestedMonitors !== 150 || !Number.isInteger(SETTINGS.maxChangesPerRun) || SETTINGS.maxChangesPerRun < 1 || SETTINGS.maxChangesPerRun > 8 || !Number.isInteger(SETTINGS.dailyReviewLimit) || SETTINGS.dailyReviewLimit < 1 || SETTINGS.dailyReviewLimit > 8) throw new Error('The template requires a 150 target and batches of at most eight.');
  const mutating = SETTINGS.mode !== 'validate';
  if (mutating && (!SETTINGS.accountTableConfirmed || !SETTINGS.expectedWorkspaceId)) throw new Error('Confirm the workspace and its dedicated table in validate mode first.');
  if (SETTINGS.mode === 'allocate') {
    const expires = Date.parse(SETTINGS.allocationAuthorizationExpiresAt);
    if (!Number.isInteger(SETTINGS.verifiedMonitorCapacity) || SETTINGS.verifiedMonitorCapacity < SETTINGS.requestedMonitors || !Number.isFinite(Date.parse(SETTINGS.capacityConfirmedAt)) || Date.parse(SETTINGS.capacityConfirmedAt) > Date.now()) throw new Error('Confirm this account supports 150 monitors before allocation. No upgrade is performed by this template.');
    if (!Number.isFinite(expires) || expires <= Date.now() || expires > Date.now() + 3600000) throw new Error('Set a current allocation authorization window of at most one hour. Keep allocation manual.');
  }
  const secrets = [rivalKey, auditKey, platformKey];
  const sqlTime = value => new Date(value).toISOString().slice(0, 19).replace('T', ' ');
  const f = SETTINGS.fields;
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  let lastTeableDispatch = 0;
  let lastRivalDispatch = 0;
  const controlCache = new Map();

  async function bodyJson(response) {
    if (!response.body) return null;
    const reader = response.body.getReader(), chunks = []; let length = 0;
    try {
      for (;;) { const part = await reader.read(); if (part.done) break; length += part.value.byteLength; if (length > 2 * 1024 * 1024) throw new Error('Response exceeds the read limit.'); chunks.push(part.value); }
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    if (!length) return null;
    const bytes = new Uint8Array(length); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error('Response was not valid JSON.'); }
  }
  // Audit-store bookkeeping does not recursively audit itself. No write is retried.
  async function audit(method, path, body, expectedStatus = 200, query = {}) {
    const url = new URL(`https://data.tracegrid.ai/${path}`); url.searchParams.set('Instance', '777726_tracegrid_1');
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value));
    try {
      const response = await fetch(url.href, { method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${auditKey}`, Accept: 'application/json', 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      if (response.status !== expectedStatus) { await response.body?.cancel(); throw new Error('Audit acknowledgement missing.'); }
      return await bodyJson(response);
    } catch { throw new Error('NoCodeBackend could not confirm audit storage. No further provider or table request is permitted. Inspect the recorded job before continuing.'); }
  }
  async function createAudit(table, value) {
    const result = await audit('POST', `create/${table}`, value, 201);
    if (!Number.isInteger(result?.id) || result.id <= 0) throw new Error('NoCodeBackend did not confirm a numeric receipt ID. Nothing further may be dispatched.');
    return result.id;
  }
  async function newJob(provider, operation, state = 'dispatched') {
    const id = uuid(), at = sqlTime(Date.now());
    return { id: await createAudit('api_jobs', { job_id: id, idempotency_key: `invocation:${id}`, mission_id: 'api-call', task_id: operation, owner_id: '46898b96e8ed2dc6686aa0bc4b45f1c3', workspace_session_id: null, provider_id: provider, connection_id: provider, connection_revision: '1', tool_digest: operation, approval_ref: null, state, priority: 0, enqueued_at: at, changed_at: at }), startedAt: at };
  }
  async function finishJob(job, outcome, status = null, failureCode = null) {
    const at = sqlTime(Date.now());
    await createAudit('api_attempts', { attempt_id: uuid(), job_id: job.id, started_at: job.startedAt, ended_at: at, outcome, http_status: status, provider_request_ref: null, failure_code: failureCode, retry_after_at: null });
    await audit('PUT', `update/api_jobs/${job.id}`, { state: outcome === 'rate_limited' ? 'failed' : outcome, changed_at: at, lease_owner: null, lease_expires_at: null });
  }
  async function claim(connection, job, maxSlots = 1, releaseExpiredProviderSlots = false) {
    const result = await audit('GET', 'read/dispatch_leases', undefined, 200, { connection_id: connection, limit: 100, 'id[gt]': -1 - Math.floor(Math.random() * 2000000000) });
    if (!Array.isArray(result?.data)) throw new Error('Dispatch lease inventory could not be verified.');
    // An account/run lock requires explicit reconciliation. Provider cooldown slots may expire normally.
    const held = new Set();
    for (const row of result.data.filter(row => row.connection_id === connection)) {
      const expires = Date.parse(String(row.expires_at || '').replace(' ', 'T').replace(/Z?$/, 'Z'));
      if (releaseExpiredProviderSlots && Number.isInteger(row.id) && Number.isFinite(expires) && expires < Date.now()) await audit('DELETE', `delete/dispatch_leases/${row.id}`);
      else held.add(Number(row.slot));
    }
    let slot = 0; while (slot < maxSlots && held.has(slot)) slot++;
    if (slot >= maxSlots) throw new Error('A prior run or provider slot is still held. Reconcile it before continuing; nothing was sent.');
    const leaseId = uuid();
    const inserted = await audit('POST', 'bulk/create/dispatch_leases', { records: [{ lease_id: leaseId, connection_id: connection, slot, job_id: job.id, worker_id: 'rival-upgraded-template', expires_at: sqlTime(Date.now() + 600000) }] }, 207);
    if (inserted?.summary?.succeeded !== 1 || inserted.summary.failed) throw new Error('Dispatch lease was not confirmed. Nothing was sent.');
    const read = await audit('GET', 'read/dispatch_leases', undefined, 200, { connection_id: connection, lease_id: leaseId, limit: 2, 'id[gt]': -1 - Math.floor(Math.random() * 2000000000) });
    const row = read?.data?.find(item => item.lease_id === leaseId && Number(item.job_id) === job.id);
    if (!Number.isInteger(row?.id)) throw new Error('Dispatch lease readback failed. Nothing was sent.');
    return row.id;
  }
  async function controls(provider) {
    if (controlCache.has(provider)) return controlCache.get(provider);
    const result = await audit('GET', 'read/provider_limits', undefined, 200, { connection_id: provider, limit: 5 });
    if (!Array.isArray(result?.data)) throw new Error('Provider controls could not be verified. Nothing was sent.');
    const rows = result.data.filter(row => row.connection_id === provider);
    if (rows.length > 1) throw new Error('Conflicting provider controls require review.');
    const row = rows[0], active = Number(row?.enabled) === 1;
    const count = Number(row?.max_in_flight);
    if (active && (!Number.isInteger(count) || count < 1 || count > 64)) throw new Error('Invalid provider slot configuration.');
    const value = active ? { count, cooldown: Math.max(1, Math.min(3600, Number(row.cooldown_seconds) || 60)) } : null;
    controlCache.set(provider, value); return value;
  }
  async function request(provider, operation, url, init = {}) {
    const limit = await controls(provider), job = await newJob(provider, operation, limit ? 'queued' : 'dispatched');
    let lease = null, status = null, outcome = 'failed', failureCode = null, problem = null, data;
    try {
      if (limit) { lease = await claim(provider, job, limit.count, true); await audit('PUT', `update/api_jobs/${job.id}`, { state: 'dispatched', changed_at: sqlTime(Date.now()) }); }
      const last = provider === 'teable' ? lastTeableDispatch : lastRivalDispatch;
      await pause(Math.max(0, 300 - (Date.now() - last)));
      if (provider === 'teable') lastTeableDispatch = Date.now(); else lastRivalDispatch = Date.now();
      const response = await fetch(url, { ...init, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) }); status = response.status;
      if (!response.ok) { await response.body?.cancel(); failureCode = `http_${status}`; outcome = status === 429 ? 'rate_limited' : 'failed'; throw new Error(`${provider} returned HTTP ${status}. No retry was made.`); }
      data = await bodyJson(response); outcome = 'succeeded';
    } catch (error) {
      problem = error;
      if (!failureCode) { outcome = init.method && init.method !== 'GET' ? 'uncertain' : 'failed'; failureCode = status === null ? 'request_unconfirmed' : 'response_unconfirmed'; }
    }
    await finishJob(job, outcome, status, failureCode);
    if (lease !== null) {
      if (outcome === 'rate_limited') await audit('PUT', `update/dispatch_leases/${lease}`, { expires_at: sqlTime(Date.now() + limit.cooldown * 1000) });
      else await audit('DELETE', `delete/dispatch_leases/${lease}`);
    }
    if (problem) throw problem;
    return data;
  }
  const rival = (path, init = {}) => request('rival-ads', `rival-template-${(init.method || 'GET').toLowerCase()}-${path.split('?')[0]}`.slice(0, 128), `https://www.rivalads.io/api/v1${path}`, { ...init, headers: { Authorization: `Bearer ${rivalKey}`, Accept: 'application/json', 'Content-Type': 'application/json' } });
  const table = (suffix = '', init = {}) => request('teable', `rival-template-table-${(init.method || 'GET').toLowerCase()}`, new URL(`/api/table/${SETTINGS.tableId}/record${suffix}`, origin).href, { ...init, headers: { Authorization: `Bearer ${platformKey}`, Accept: 'application/json', 'Content-Type': 'application/json' } });
  const noEcho = value => { const text = JSON.stringify(value); if (secrets.some(secret => text.includes(secret))) throw new Error('Credential echo withheld. Nothing was written to the source table.'); return text; };
  const normalize = value => String(value || '').toLowerCase().replace(/^www\./, '');
  const workspace = (await rival('/workspace'))?.data;
  if (typeof workspace?.id !== 'string' || typeof workspace.name !== 'string') throw new Error('Workspace identity could not be verified.');
  noEcho(workspace);
  if (SETTINGS.expectedWorkspaceId && workspace.id !== SETTINGS.expectedWorkspaceId) throw new Error('The credential belongs to a different workspace. No table reads or changes were dispatched.');
  let lock = null, runJob = null;
  if (mutating) { runJob = await newJob(`rival-template:${workspace.id}`.slice(0, 128), 'rival-template-run', 'queued'); try { lock = await claim(`rival-template:${workspace.id}`, runJob); } catch (error) { await finishJob(runJob, 'failed', null, 'run_lock_unavailable'); throw error; } }
  try {
    const records = [];
    for (let skip = 0; skip <= SETTINGS.requestedMonitors; skip += 100) {
      const page = await table(`?fieldKeyType=id&returnAll=false&take=100&skip=${skip}`);
      if (!Array.isArray(page?.records)) throw new Error('Table page contract mismatch.');
      records.push(...page.records);
      if (records.length > SETTINGS.requestedMonitors) throw new Error('The dedicated account table exceeds the requested 150 rows.');
      if (page.records.length < 100) break;
    }
    noEcho(records);
    if (!records.length || new Set(records.map(row => row.id)).size !== records.length) throw new Error('The account table is empty or returned duplicate records.');
    const keys = new Set(), identities = new Set(), assigned = new Set();
    for (const row of records) {
      if (typeof row.id !== 'string' || !row.fields || typeof row.fields[f.key] !== 'string' || !row.fields[f.key].trim()) throw new Error('A source row is missing its identity.');
      const domain = normalize(row.fields[f.domain]), region = row.fields[f.region], key = row.fields[f.key], monitor = row.fields[f.monitor];
      if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain) || /^\d+(?:\.\d+){3}$/.test(domain) || /\.(?:local|localhost|internal|invalid|example|test)$/.test(domain) || !/^[A-Z]{2}$/.test(region || '') || !String(row.fields[f.outlet] || '').trim()) throw new Error('A source row needs a valid outlet, public domain and region.');
      if (keys.has(key) || identities.has(domain) || monitor && assigned.has(monitor)) throw new Error('Duplicate source keys, domains or monitor assignments require reconciliation.');
      keys.add(key); identities.add(domain); if (monitor) assigned.add(monitor);
    }
    const monitors = [], cursors = new Set(); let cursor = null;
    do {
      const page = await rival(`/monitors?${new URLSearchParams({ limit: '100', ...(cursor ? { cursor } : {}) })}`);
      if (!Array.isArray(page?.data) || !page.pagination || !('nextCursor' in page.pagination)) throw new Error('Monitor page contract mismatch.');
      monitors.push(...page.data); cursor = page.pagination.nextCursor;
      if (cursor !== null && (typeof cursor !== 'string' || !cursor || cursors.has(cursor) || cursors.size >= 19)) throw new Error('Monitor pagination did not complete. No allocation is permitted.');
      if (cursor) cursors.add(cursor);
    } while (cursor);
    noEcho(monitors);
    if (monitors.some(m => typeof m.id !== 'string' || !m.id || typeof m.active !== 'boolean' || !Array.isArray(m.regions)) || new Set(monitors.map(m => m.id)).size !== monitors.length) throw new Error('Monitor identities could not be verified.');
    const issues = [], plan = [];
    for (const row of records) {
      if (SETTINGS.excludedRegions.includes(row.fields[f.region]) || SETTINGS.excludedSourceKeys.includes(row.fields[f.key])) { issues.push({ sourceKey: row.fields[f.key], reason: 'excluded-source-or-serving-region' }); continue; }
      const matches = monitors.filter(m => m.channel === 'GOOGLE' && normalize(m.source?.domain) === normalize(row.fields[f.domain]));
      const saved = row.fields[f.monitor];
      if (matches.length > 1) { issues.push({ sourceKey: row.fields[f.key], reason: 'duplicate-provider-monitors' }); continue; }
      const match = matches[0];
      if (saved && (!match || match.id !== saved)) { issues.push({ sourceKey: row.fields[f.key], reason: 'saved-assignment-does-not-match-this-workspace' }); continue; }
      if (match && (!match.active || !match.regions.includes(row.fields[f.region]))) { issues.push({ sourceKey: row.fields[f.key], reason: 'inactive-or-different-serving-region' }); continue; }
      plan.push({ row, match, action: saved ? 'keep' : match ? 'link-existing' : 'create' });
    }
    const summary = { status: 'validated', mode: SETTINGS.mode, workspace: { id: workspace.id, name: workspace.name }, tableId: SETTINGS.tableId, requestedMonitors: SETTINGS.requestedMonitors, approvedRows: records.length, additionalRowsNeededForTarget: SETTINGS.requestedMonitors - records.length, accountMonitors: monitors.length, savedAssignments: assigned.size, missing: plan.filter(item => item.action === 'create').length, linkExisting: plan.filter(item => item.action === 'link-existing').length, verifiedMonitorCapacity: SETTINGS.verifiedMonitorCapacity || null, capacitySource: 'Operator confirmation; plan allowance is not returned by the public workspace API.', accountConfirmed: SETTINGS.expectedWorkspaceId === workspace.id && SETTINGS.accountTableConfirmed, issueCount: issues.length, issues: issues.slice(0, 30), monitorCreates: 0, monitorDeletes: 0, monitorUpdates: 0, tableUpdates: 0 };
    if (mutating && issues.length) throw new Error('Saved assignments or provider identities need reconciliation. Original values were preserved. Run validate to inspect the issues.');
    async function fresh(row) {
      const current = await table(`/${encodeURIComponent(row.id)}?fieldKeyType=id`);
      if (!current?.fields || [f.key, f.domain, f.region, f.monitor, f.ads].some(field => String(current.fields[field] ?? '') !== String(row.fields[field] ?? ''))) throw new Error('A source row changed during this run. Human edits were preserved; reconcile before continuing.');
      return current;
    }
    async function save(row, field, value) {
      await fresh(row);
      const body = { fieldKeyType: 'id', typecast: false, records: [{ id: row.id, fields: { [field]: value } }] };
      await table('', { method: 'PATCH', body: noEcho(body) });
      const readback = await table(`/${encodeURIComponent(row.id)}?fieldKeyType=id`);
      if (readback?.fields?.[field] !== value) throw new Error('A table write was not confirmed. Do not repeat it; reconcile the exact row first.');
      row.fields[field] = value; summary.tableUpdates++;
    }
    if (SETTINGS.mode === 'allocate') {
      const creates = plan.filter(item => item.action === 'create').length;
      if (monitors.length + creates > SETTINGS.verifiedMonitorCapacity) throw new Error('The requested additions exceed the confirmed account allowance. Unrelated monitors are preserved and no plan upgrade is attempted.');
      let changes = 0;
      for (const item of plan) {
        if (item.action === 'keep' || changes >= SETTINGS.maxChangesPerRun) continue;
        if (Date.now() >= Date.parse(SETTINGS.allocationAuthorizationExpiresAt)) throw new Error('Allocation authorization expired. Completed changes remain checkpointed.');
        await fresh(item.row);
        let monitor = item.match;
        if (!monitor) {
          const response = await rival('/monitors', { method: 'POST', body: noEcho({ channel: 'GOOGLE', name: `${item.row.fields[f.outlet]} (${item.row.fields[f.country] || item.row.fields[f.region]})`.slice(0, 100), googleDomain: normalize(item.row.fields[f.domain]), googleRegion: item.row.fields[f.region], regions: [item.row.fields[f.region]], defaultRegion: item.row.fields[f.region] }) });
          monitor = response?.data;
          if (typeof monitor?.id !== 'string' || !monitor.id || monitor.channel !== 'GOOGLE' || normalize(monitor.source?.domain) !== normalize(item.row.fields[f.domain]) || !monitor.regions?.includes(item.row.fields[f.region])) throw new Error('Created monitor identity is unconfirmed. Reconcile the account; do not repeat the create.');
          summary.monitorCreates++;
        }
        await save(item.row, f.monitor, monitor.id); changes++;
      }
      summary.remainingChanges = plan.filter(item => item.action !== 'keep').length - changes;
      summary.status = summary.remainingChanges ? 'partial-allocation-checkpointed' : 'approved-rows-allocated';
    }
    if (SETTINGS.mode === 'review') {
      const localDay = date => new Intl.DateTimeFormat('en-CA', { timeZone: SETTINGS.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(date));
      const today = localDay(Date.now());
      const note = row => { const raw = row.fields[f.ads]; if (!raw) return {}; try { const parsed = JSON.parse(raw); return parsed.origin === 'tracegrid-rival-template-v1' || typeof parsed.checkedAt === 'string' && typeof parsed.limitation === 'string' && (parsed.period === 'day' || parsed.status === 'unavailable') ? parsed : null; } catch { return null; } };
      const isToday = row => { const value = note(row)?.checkedAt; return value && Number.isFinite(Date.parse(value)) && localDay(value) === today; };
      const already = records.filter(isToday).length;
      const batch = plan.filter(item => item.action === 'keep' && note(item.row) !== null && !isToday(item.row)).sort((a, b) => String(note(a.row)?.checkedAt || '').localeCompare(String(note(b.row)?.checkedAt || ''))).slice(0, Math.max(0, SETTINGS.dailyReviewLimit - already));
      for (const { row, match } of batch) {
        const data = (await rival(`/monitors/${encodeURIComponent(match.id)}/ads?period=day`))?.data;
        if (data?.period !== 'day' || typeof data.sourcePartial !== 'boolean' || ![data.started, data.stopped, data.continued].every(Array.isArray) || typeof data.periodStart !== 'string' || typeof data.periodEnd !== 'string') throw new Error('Ad-movement response could not be validated. Existing notes were preserved.');
        const value = { origin: 'tracegrid-rival-template-v1', checkedAt: new Date().toISOString(), period: 'day', periodStart: data.periodStart, periodEnd: data.periodEnd, sourcePartial: data.sourcePartial, started: data.started.length, stopped: data.stopped.length, continued: data.continued.length, totals: data.totals, limitation: 'Provider-reported advertising movement; not verified claims, attribution or mission evidence.' };
        await save(row, f.ads, noEcho(value));
      }
      summary.status = batch.length ? 'reviewed' : 'nothing-due'; summary.reviewed = batch.length; summary.alreadyReviewedToday = already; summary.manualNotesPreserved = records.filter(row => note(row) === null).length;
    }
    if (runJob) { await finishJob(runJob, 'succeeded'); await audit('DELETE', `delete/dispatch_leases/${lock}`); }
    noEcho(summary); return summary;
  } catch (error) {
    // Retain the account lock after a failed write-mode run. Reconcile actual state before explicitly releasing it.
    if (runJob) await finishJob(runJob, 'uncertain', null, 'run_requires_reconciliation');
    throw error;
  }
}
try { output.set('rivalAds', await runTemplate()); }
catch (error) {
  let message = error instanceof Error ? error.message : 'Template stopped. Inspect the audit receipts before continuing.';
  for (const key of ['RIVAL_ADDS_API_KEY', 'NOCODEBACKEND_API_KEY', 'AUTOMATION_TOKEN']) if (process.env[key]) message = message.split(process.env[key]).join('[REDACTED]');
  throw new Error(message);
}
