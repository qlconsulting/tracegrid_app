import { createHmac, timingSafeEqual } from 'node:crypto';
export const MISSION_RUNNER_PATH = '/api/missions/worker.json';
const context = 'tracegrid-mission-runner/v1:appbZgHbvZ5bQ0pmIeb';
export function runnerSignature(body: string, timestamp: string, secret: string) {
  const key = createHmac('sha256', secret).update(context).digest();
  return createHmac('sha256', key).update(`${timestamp}\nPOST\n${MISSION_RUNNER_PATH}\n${body}`).digest('hex');
}
export function verifiedRunnerRequest(body: string, headers: Headers, secret: string | undefined, now = Date.now()) {
  const timestamp = headers.get('x-tracegrid-time') ?? '', signature = headers.get('x-tracegrid-signature') ?? '';
  if (!secret || !/^\d{13}$/.test(timestamp) || Math.abs(now - Number(timestamp)) > 60000 || !/^[a-f0-9]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(runnerSignature(body, timestamp, secret), 'hex'));
}
/** Hosting-controlled origins only; request Host/Forwarded headers cannot redirect signed work. */
export function missionRunnerOrigin(env: { DEPLOY_PRIME_URL?:string; URL?:string; NETLIFY?:string } = {DEPLOY_PRIME_URL:process.env.DEPLOY_PRIME_URL,URL:process.env.URL,NETLIFY:process.env.NETLIFY}) {
  const configured = env.DEPLOY_PRIME_URL || env.URL;
  if (configured) {
    const url = new URL(configured);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash
      || !['tracegrid.ai', 'www.tracegrid.ai', 'trace-grid.netlify.app'].includes(url.hostname) && !url.hostname.endsWith('--trace-grid.netlify.app')) throw new Error('Invalid mission runner origin.');
    return url.origin;
  }
  // The platform-managed Preview uses this server. Production Netlify supplies URL.
  if (env.NETLIFY === 'true') throw new Error('Mission runner origin is unavailable.');
  return 'http://127.0.0.1:3000';
}
