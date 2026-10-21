import 'server-only';
import { z } from 'zod';
import type { RivalAdsClient } from './combatant-media';
import { createSafeTransport } from './runtime/network';
import { withApiCoordination } from './runtime/api-call';
import { RuntimeFailure } from './runtime/contracts';
import { sanitize } from './runtime/sanitize';

export const RIVAL_ADS_SECRET_ALIAS = 'RIVAL_ADDS_API_KEY';
const origin = 'https://www.rivalads.io';
const monitorSchema = z.object({ id: z.string().min(1), name: z.string(), channel: z.enum(['GOOGLE','META','TIKTOK','LINKEDIN']), source: z.object({ domain: z.string().optional() }).passthrough(), regions: z.array(z.string()), active: z.boolean() }).passthrough();

/** Uses the already granted app alias. No credential migration, redirects or automatic retries. */
export function rivalAdsClient(env: Record<string, string | undefined> = process.env, transportFactory = createSafeTransport): RivalAdsClient | null {
  const key = env[RIVAL_ADS_SECRET_ALIAS];
  if (!key || /[\r\n]/.test(key)) return null;
  const call = async (path: string, init: RequestInit = {}) => {
    const transport = transportFactory(origin, [origin], { Authorization: `Bearer ${key}`, Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) }, 15000);
    try {
      const response = await withApiCoordination('rival-ads', path.slice(0, 64), () => transport.fetch(`${origin}${path}`, { ...init, redirect: 'manual' }));
      if (!response.ok) { const body=await response.json().catch(()=>null) as {error?:{code?:string;message?:string}}|null; const detail=typeof body?.error?.message==='string'?String(sanitize(body.error.message,[key])).slice(0,350):'The provider rejected the operation.';throw new RuntimeFailure('provider_error', `Rival Ads returned HTTP ${response.status}: ${detail} No retry was made.`, response.status === 401 || response.status === 403 ? 403 : 502); }
      const text = await response.text();
      return text ? sanitize(JSON.parse(text), [key]) : {};
    } catch (error) {
      if (error instanceof RuntimeFailure) throw error;
      throw new RuntimeFailure('provider_error', 'The Rival Ads result could not be confirmed. Inspect the account before repeating a monitor change.', 502);
    } finally { await transport.close(); }
  };
  return {
    async workspace() { const body = z.object({ data: z.object({ id: z.string(), name: z.string(), timezone: z.string() }) }).parse(await call('/api/v1/workspace')); return {id:body.data.id!,name:body.data.name!,timezone:body.data.timezone!}; },
    async listMonitors() {
      const monitors = []; const cursors = new Set<string>(); let cursor: string | null = null;
      do {
        const query = new URLSearchParams({ limit: '100', ...(cursor ? { cursor } : {}) });
        const body = z.object({ data: z.array(monitorSchema), pagination: z.object({ nextCursor: z.string().nullable() }) }).parse(await call(`/api/v1/monitors?${query}`));
        monitors.push(...body.data.map(item => ({ id: item.id, name: item.name, channel: item.channel, domain: item.source.domain, regions: item.regions, active: item.active })));
        cursor = body.pagination.nextCursor;
        if (cursor && (cursors.has(cursor) || cursors.size >= 10)) throw new RuntimeFailure('provider_error', 'Rival Ads pagination did not complete. No monitor changes are permitted.', 502);
        if (cursor) cursors.add(cursor);
      } while (cursor);
      if (new Set(monitors.map(item=>item.id)).size !== monitors.length) throw new RuntimeFailure('provider_error', 'Rival Ads returned duplicate monitor IDs. No changes are permitted.', 502);
      return monitors;
    },
    async createMonitor(input) {
      const body = z.object({ data: monitorSchema }).parse(await call('/api/v1/monitors', { method: 'POST', body: JSON.stringify({ channel: 'GOOGLE', name: input.name, googleDomain: input.googleDomain, googleRegion: input.googleRegion, regions: [input.googleRegion], defaultRegion: input.googleRegion }) }));
      if (body.data.channel !== 'GOOGLE' || body.data.source.domain?.toLowerCase() !== input.googleDomain.toLowerCase()) throw new RuntimeFailure('provider_error', 'The created monitor does not match the requested domain. Reconcile before continuing.', 502);
      return { id: body.data.id };
    },
    async deleteMonitor(monitorId) { await call(`/api/v1/monitors/${encodeURIComponent(monitorId)}`, { method: 'DELETE' }); },
    async activateMonitor(monitorId, region) { await call(`/api/v1/monitors/${encodeURIComponent(monitorId)}`, { method: 'PATCH', body: JSON.stringify({ isActive: true, regions: [region], defaultRegion: region }) }); },
    async monitorAds(monitorId) {
      const body = z.object({ data: z.object({ period: z.literal('day'), periodStart: z.string(), periodEnd: z.string(), sourcePartial: z.boolean(), started: z.array(z.unknown()), stopped: z.array(z.unknown()), continued: z.array(z.unknown()), totals: z.object({ active: z.number(), allTime: z.number(), allLocations: z.number() }) }) }).parse(await call(`/api/v1/monitors/${encodeURIComponent(monitorId)}/ads?period=day`));
      const { started, stopped, continued, ...data } = body.data;
      return { ...data, started: started.length, stopped: stopped.length, continued: continued.length, limitation: 'Provider-reported advertising movement; not verified claims, attribution or mission evidence.' };
    },
  };
}
