import { createHmac } from 'node:crypto';
// Netlify invokes schedules only on the published deploy. All work stays in the Next.js application.
export const config = { schedule: '* * * * *' };
export default async function handler() {
  const secret = process.env.TEABLE_APP_TOKEN;
  const origin = process.env.URL;
  if (!secret || !origin) throw new Error('Mission scheduler configuration is unavailable.');
  const url = new URL(origin);
  if (url.protocol !== 'https:' || !['tracegrid.ai', 'www.tracegrid.ai', 'trace-grid.netlify.app'].includes(url.hostname) || url.username || url.password || url.port || url.pathname !== '/') throw new Error('Invalid mission scheduler origin.');
  const path = '/api/missions/worker.json', body = JSON.stringify({ action: 'sweep' }), timestamp = String(Date.now());
  const key = createHmac('sha256', secret).update('tracegrid-mission-runner/v1:appbZgHbvZ5bQ0pmIeb').digest();
  const signature = createHmac('sha256', key).update(`${timestamp}\nPOST\n${path}\n${body}`).digest('hex');
  const response = await fetch(`${url.origin}${path}`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json', 'x-tracegrid-time': timestamp, 'x-tracegrid-signature': signature }, body });
  if (response.status !== 202) throw new Error('Mission scheduler handoff was not acknowledged.');
  return new Response(null, { status: 204 });
}
