import { createHmac } from 'node:crypto';
// Runs once a minute beside the mission scheduler. It does not step a mission.
// The signature matches lib/tracegrid/intelligence/teable-budget-auth.ts.
export const config = { schedule: '* * * * *' };
const PATH = '/api/teable-budget';
export default async function handler() {
  const secret = process.env.TEABLE_APP_TOKEN;
  const origin = process.env.URL;
  if (!secret || !origin) throw new Error('Teable budget drain configuration is unavailable.');
  const url = new URL(origin);
  if (url.protocol !== 'https:' || !['tracegrid.ai', 'www.tracegrid.ai', 'trace-grid.netlify.app'].includes(url.hostname) || url.username || url.password || url.port || url.pathname !== '/') throw new Error('Invalid Teable budget drain origin.');
  const body = '{"action":"drain"}';
  const timestamp = String(Date.now());
  const key = createHmac('sha256', secret).update('tracegrid-teable-budget/v1:appbZgHbvZ5bQ0pmIeb').digest();
  const signature = createHmac('sha256', key).update(`${timestamp}\nPOST\n${PATH}\n${body}`).digest('hex');
  const response = await fetch(`${url.origin}${PATH}`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { 'content-type': 'application/json', 'x-tracegrid-time': timestamp, 'x-tracegrid-signature': signature },
    body,
  });
  if (response.status !== 204) throw new Error('Teable budget drain was not acknowledged.');
  return new Response(null, { status: 204 });
}
