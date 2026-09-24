import type { RivalAdsClient } from './combatant-media';

const origin = 'https://www.rivalads.io';

/** Reviewed Rival Ads reads and Google-domain monitor creates. The key stays in Authorization. */
export function rivalAdsClient(env: NodeJS.ProcessEnv = process.env): RivalAdsClient | null {
  const key = env.RIVAL_ADS_API_KEY;
  if (!key) return null;
  const call = async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${origin}${path}`, { ...init, headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers }, redirect: 'error' });
    if (!response.ok) throw new Error(`Rival Ads ${response.status}`);
    const text = await response.text();
    return text ? JSON.parse(text) : {};
  };
  return {
    async listMonitors() {
      const body = await call('/api/v1/monitors?limit=100') as { data?: { id?: string; name?: string; googleDomain?: string }[]; monitors?: { id?: string; name?: string; googleDomain?: string }[] };
      const rows = body.data ?? body.monitors ?? [];
      return rows.flatMap(item => item.id && item.name ? [{ id: item.id, name: item.name, domain: item.googleDomain }] : []);
    },
    async createMonitor(input) {
      const body = await call('/api/v1/monitors', { method: 'POST', body: JSON.stringify({ channel: 'GOOGLE', name: input.name, googleDomain: input.googleDomain, googleRegion: input.googleRegion }) }) as { id?: string; data?: { id?: string } };
      const id = body.id ?? body.data?.id;
      if (!id) throw new Error('Rival Ads did not return a monitor id');
      return { id };
    },
    async deleteMonitor(monitorId) {
      await call(`/api/v1/monitors/${encodeURIComponent(monitorId)}`, { method: 'DELETE' });
    },
    async monitorAds(monitorId) {
      return call(`/api/v1/monitors/${encodeURIComponent(monitorId)}/ads?period=day`);
    },
  };
}
