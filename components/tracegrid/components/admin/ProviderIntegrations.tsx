'use client';
import { useCallback, useEffect, useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import { runtimeCommand, useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import type { ProviderDefinition } from '@/lib/tracegrid/provider-catalog';
import type { Connection } from '@/lib/tracegrid/runtime/contracts';
type Item = ProviderDefinition & { connection: Connection | null; toolCount: number };
const TRACEGRID_SECRETS: Record<string, string> = { 'paperguide-api': 'PAPER_GUIDE_API_KEY', 'creator-insights-mcp': 'CREATOR_INSIGHTS_API_KEY', 'search1api-mcp': 'SEARCH_ONE_API_KEY', 'customjs-api': 'CUSTOM_JS_API_KEY', 'customjs-pages': 'CUSTOM_JS_API_KEY', 'customjs-mcp': 'CUSTOM_JS_API_KEY' };
export default function ProviderIntegrations() {
  const runtime = useRuntimeRegistry();
  const [providers, setProviders] = useState<Item[]>([]);
  const [busy, setBusy] = useState(''); const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    const response = await fetch('/api/provider-integrations', { cache: 'no-store' }); const body = await response.json();
    if (!response.ok) throw new Error(body.error?.message ?? 'Could not load supplied integrations.'); setProviders(body.providers);
  }, []);
  useEffect(() => { load().catch(error => setMessage(error.message)); }, [load]);
  async function syncNetlify() {
    setBusy('sync'); setMessage('');
    try {
      const response = await fetch('/api/provider-integrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'sync-netlify' }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message ?? 'Could not sync Netlify connections.');
      const added = data.installed?.length ?? 0;
      const present = data.alreadyPresent?.length ?? 0;
      const unmapped = Array.isArray(data.unmapped) ? data.unmapped as string[] : [];
      const coverage = data.sharedVariablesAvailable === false ? ' Shared Netlify variable names were unavailable; this sync covers accessible variables only.' : '';
      setMessage(`Synced ${added + present} supplied connections (${added} added). ${unmapped.length ? `No supplied endpoint for: ${unmapped.join(', ')}.` : 'All accessible non-platform variable names match supplied connections.'}${coverage}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'The Netlify sync failed.'); }
    finally { await Promise.all([load().catch(() => undefined), runtime.refresh()]); setBusy(''); }
  }
  async function run(item: Item) {
    setBusy(item.id); setMessage('');
    try {
      if (item.connection) { const result = await runtimeCommand({ action: 'check', connectionId: item.connection.id }); setMessage(`${item.name}: connection check passed. ${result.tools.length} tool contracts available.`); }
      else {
        const response = await fetch('/api/provider-integrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ providerId: item.id }) }); const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message ?? 'Could not configure provider.');
        setMessage(`${item.name} saved. ${item.setupNote ?? (TRACEGRID_SECRETS[item.id]?'Test the direct connection using its app-granted key.':item.credentialKey ? 'Test after the signed worker route is deployed.' : 'Add its OAuth access token under Configure Connection below.')}`);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'The provider action failed.'); }
    finally { await Promise.all([load().catch(() => undefined), runtime.refresh()]); setBusy(''); }
  }
  return <GlassPanel className="overflow-hidden">
    <div className="flex flex-col justify-between gap-3 border-b border-slate-800 p-5 sm:flex-row sm:items-center"><div><h2 className="font-semibold text-white">Supplied tool integrations</h2><p className="mt-1 text-xs text-slate-400">Browser, research, media and lead intelligence · Credentials stay server-side in TraceGrid or the configured worker.</p></div><button type="button" disabled={Boolean(busy) || !runtime.readiness?.canConfigure} onClick={syncNetlify} className="self-start rounded-md border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">{busy === 'sync' ? 'Syncing…' : 'Sync Netlify connections'}</button></div>
    <div className="space-y-4 p-5">
      {message && <p role="status" className="rounded-md border border-slate-700 p-3 text-sm text-slate-300">{message}</p>}
      {!providers.length && !message && <p role="status" className="text-xs text-slate-400">Loading integrations…</p>}
      <div className="grid gap-3 md:grid-cols-2">{providers.map(item => <section key={item.id} className="min-w-0 rounded-lg border border-slate-800 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-medium text-white">{item.name}</h3><span className="text-xs text-slate-400">{item.connection?.health ?? 'Not added'}</span></div>
        <p className="mt-2 text-xs text-slate-400">{item.description}</p><p className="mt-2 break-all font-mono text-[11px] text-slate-500">{item.endpoint}</p>
        <p className="mt-2 text-xs text-slate-400">{TRACEGRID_SECRETS[item.id] ? `Direct connection · TraceGrid secret: ${TRACEGRID_SECRETS[item.id]}` : item.id === 'pressranger-mcp' ? 'Credential: Press Ranger access token' : item.id === 'viralsky-mcp' ? 'Credential: ViralSky API key' : item.credentialKey ? `Netlify variable: ${item.credentialKey}` : 'Credential: Paperguide OAuth access token'}</p>
        <p className="mt-1 text-xs text-slate-500">Suggested agents: {item.agentIds.map(id => runtime.registry.agents.find(agent => agent.id === id)?.name ?? id).join(', ')}</p>
        {item.connection?.error && <p className="mt-2 text-xs text-amber-200">{item.connection.error}</p>}
        {item.connection && <p className="mt-2 text-xs text-slate-500">{item.toolCount} current tool contracts · assign permissions below</p>}
        <div className="mt-3 flex items-center gap-4"><button type="button" disabled={Boolean(busy) || !runtime.readiness?.canConfigure} onClick={() => run(item)} className="rounded-md border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">{busy === item.id ? 'Working…' : item.connection ? item.checkLabel ?? 'Test connection' : 'Add integration'}</button><a href={item.docs} target="_blank" rel="noreferrer" className="text-xs text-slate-400 hover:text-slate-200">Provider docs</a></div>
      </section>)}</div>
      <p className="text-xs text-slate-500">Tests check protocol or account access. Collection runs may use provider credits and require agent permissions. rtrvr account-wide skills are external context; they do not replace each agent’s mandatory Success and Failure tables.</p>
    </div>
  </GlassPanel>;
}
