// TraceGrid Command Source Reference weekly scrub.
// This job does not use the advertising account or the 77-slot media table.
// Schedule it daily. Each run checks the rows that have not been confirmed in the last seven days,
// so the open directory is fully scrubbed every week without holding one long request open.
const table = 'tblxJ17aow4CuFJ7xCT';
const fields = { url: 'fldB5jikVGqtPQRy3Gg', checked: 'fldsC3fh4kWyRSVtowd', status: 'fldOPEDN1enc25qEtjy', country: 'fldI10Y07cuwtTcf1uf' };
const conductorAgents = ['a2', 'a3', 'a4', 'a5', 'a7', 'a8', 'a9', 'a10', 'a6', 'a11', 'a12'];
const week = 7 * 24 * 60 * 60 * 1000;
const blocked = ['facebook.com', 'instagram.com', 'tiktok.com', 'twitter.com', 'x.com', 'youtube.com', 'youtu.be', 'google.com', 'wikipedia.org', 'reddit.com', 'linkedin.com', 'apple.com', 'microsoft.com', 'amazonaws.com', 'cloudfront.net', 't.co', 'bit.ly'];
function hostOf(value) {
  try { return new URL(value).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}
function allowed(value) {
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = hostOf(value);
  if (!host.includes('.') || /(^|\.)(localhost|local|internal|home|lan|test|invalid)$/.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return false;
  if (blocked.some(item => host === item || host.endsWith(`.${item}`))) return false;
  if ([...url.searchParams.keys()].some(key => /token|secret|password|api.?key/i.test(key))) return false;
  return true;
}
async function json(url, init = {}) {
  const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!response.ok) { await response.body?.cancel(); throw new Error(`Upstream HTTP ${response.status}`); }
  return response.json();
}
const token = process.env.AUTOMATION_TOKEN;
const origin = process.env.PUBLIC_ORIGIN;
if (!token || !origin) throw new Error('Grant AUTOMATION_TOKEN and PUBLIC_ORIGIN before the source-directory scrub. No rows were changed.');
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
const dailyLimit = Math.min(120, Math.max(80, Math.ceil(rows.length / 7)));
const due = rows.filter(row => {
  const stamp = String(row.fields?.[fields.checked] || '').split(' ')[0];
  const parsed = Date.parse(stamp);
  return !Number.isFinite(parsed) || now - parsed >= week;
}).sort((left, right) => {
  const checkedAt = row => Date.parse(String(row.fields?.[fields.checked] || '').split(' ')[0]) || 0;
  return checkedAt(left) - checkedAt(right);
}).slice(0, dailyLimit);
const updates = [];
await Promise.all(due.map(async row => {
  const url = String(row.fields?.[fields.url] || '');
  let page = { ok: false, status: null };
  if (allowed(url)) {
    try {
      const response = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { Accept: 'text/html,text/plain', 'User-Agent': 'TraceGrid/1.0 (source reference check)' } });
      await response.body?.cancel();
      const type = response.headers.get('content-type') || '';
      page = { ok: response.ok && /text\/html|text\/plain|application\/xhtml/.test(type), status: response.status };
    } catch { page = { ok: false, status: null }; }
  }
  const at = new Date().toISOString();
  updates.push({ id: row.id, fields: { [fields.checked]: `${at} ${page.ok ? 'reachable' : 'unreachable'} ${page.status ?? 'no-status'}`, [fields.status]: page.ok ? 'reachable' : 'unreachable' } });
}));
for (let index = 0; index < updates.length; index += 20) {
  await json(`${origin}/api/table/${table}/record`, { method: 'PATCH', headers, body: JSON.stringify({ fieldKeyType: 'id', typecast: true, records: updates.slice(index, index + 20) }) });
}
const oldest = new Map();
for (const row of rows) {
  const country = String(row.fields?.[fields.country] || '');
  if (!country) continue;
  const stamp = Date.parse(String(row.fields?.[fields.checked] || '').split(' ')[0]);
  const age = Number.isFinite(stamp) ? stamp : 0;
  const prior = oldest.get(country);
  if (prior === undefined || age < prior) oldest.set(country, age);
}
const conductor = [...oldest.entries()].sort((a, b) => a[1] - b[1]).slice(0, 5).map(([country]) => ({
  country,
  table: 'command-source-reference',
  agents: conductorAgents,
  mission: `Automation table: command-source-reference\nUpdate ${country} from public sources. The Mission Conductor tailors each assigned agent as a ${country} country expert and a strategic intelligence agent through Axiom Forge, inside that agent's standing contract.`,
}));
output.set('review', { checked: updates.length, waiting: Math.max(0, rows.filter(row => {
  const stamp = String(row.fields?.[fields.checked] || '').split(' ')[0];
  const parsed = Date.parse(stamp);
  return !Number.isFinite(parsed) || now - parsed >= week;
}).length - updates.length), directory: rows.length, advertisingAccount: false, conductor });
