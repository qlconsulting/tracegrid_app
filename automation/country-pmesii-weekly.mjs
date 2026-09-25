// TraceGrid Country PMESII weekly review.
// This job does not use the advertising account or the 77-slot media table.
// Schedule it daily. Each run reviews cells that have not been checked in seven days.
// A sourced cell older than seven days is marked stale. The guideline and the assessment text stay in place.
const table = 'tblXUbv1nuRZxla9LFy';
const fields = { assessment: 'fld5whfbz8bswQZbF8e', asOf: 'fldJPeBYmlS1PbZOd2M', reviewed: 'fldPaOAqc7PMymAhKh4', status: 'fldXHaV3ag3M2Bg3gfp' };
const week = 7 * 24 * 60 * 60 * 1000;
async function json(url, init = {}) {
  const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!response.ok) { await response.body?.cancel(); throw new Error(`Upstream HTTP ${response.status}`); }
  return response.json();
}
const token = process.env.AUTOMATION_TOKEN;
const origin = process.env.PUBLIC_ORIGIN;
if (!token || !origin) throw new Error('Grant AUTOMATION_TOKEN and PUBLIC_ORIGIN before the country PMESII review. No rows were changed.');
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const rows = [];
const seen = new Set();
for (let skip = 0; skip < 20000; skip += 1000) {
  const result = await json(`${origin}/api/table/${table}/record?fieldKeyType=id&take=1000&skip=${skip}`, { headers });
  const page = Array.isArray(result.records) ? result.records : [];
  const fresh = page.filter(row => row?.id && !seen.has(row.id));
  if (!fresh.length) break;
  for (const row of fresh) seen.add(row.id);
  rows.push(...fresh);
  if (page.length < 1000) break;
}
const now = Date.now();
const due = rows.filter(row => {
  const stamp = String(row.fields?.[fields.reviewed] || '').split(' ')[0];
  const parsed = Date.parse(stamp);
  return !Number.isFinite(parsed) || now - parsed >= week;
}).slice(0, 180);
const at = new Date().toISOString();
const updates = due.map(row => {
  const assessment = String(row.fields?.[fields.assessment] || '').trim();
  const asOf = Date.parse(String(row.fields?.[fields.asOf] || ''));
  const fresh = assessment.length > 0 && Number.isFinite(asOf) && now - asOf < week;
  const prior = String(row.fields?.[fields.status] || '');
  const status = assessment ? (fresh ? (prior === 'corrected' ? 'corrected' : 'current') : 'stale') : 'unassessed';
  return { id: row.id, fields: { [fields.reviewed]: `${at} ${status}`, [fields.status]: status } };
});
for (let index = 0; index < updates.length; index += 20) {
  await json(`${origin}/api/table/${table}/record`, { method: 'PATCH', headers, body: JSON.stringify({ fieldKeyType: 'id', typecast: true, records: updates.slice(index, index + 20) }) });
}
output.set('review', {
  checked: updates.length,
  waiting: Math.max(0, rows.filter(row => {
    const stamp = String(row.fields?.[fields.reviewed] || '').split(' ')[0];
    const parsed = Date.parse(stamp);
    return !Number.isFinite(parsed) || now - parsed >= week;
  }).length - updates.length),
  directory: rows.length,
  advertisingAccount: false,
});
