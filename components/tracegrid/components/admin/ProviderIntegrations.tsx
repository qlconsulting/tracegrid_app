'use client';
import { useCallback, useEffect, useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import { runtimeCommand, useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { directProviderAuth, keylessProvider, type ProviderDefinition } from '@/lib/tracegrid/provider-catalog';
import type { Connection } from '@/lib/tracegrid/runtime/contracts';
type Item = ProviderDefinition & { connection: Connection | null; toolCount: number };
export default function ProviderIntegrations() {
  const runtime = useRuntimeRegistry();
  const [providers, setProviders] = useState<Item[]>([]);
  const [granted, setGranted] = useState<string[]>([]);
  const [pending, setPending] = useState<string[]>([]);
  const [busy, setBusy] = useState(''); const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    const response = await fetch('/api/provider-integrations', { cache: 'no-store' }); const body = await response.json();
    if (!response.ok) throw new Error(body.error?.message ?? 'Could not load available connections.');
    setProviders(body.providers); setGranted(body.grantedSecrets ?? []); setPending(body.pendingCredentials ?? []);
  }, []);
  useEffect(() => { if (runtime.readiness?.canConfigure) load().catch(error => setMessage(error.message)); }, [load, runtime.readiness?.canConfigure]);
  async function refreshCatalog() {
    setBusy('refresh'); setMessage('');
    try { await load(); setMessage('Catalog refreshed. No connections were added, tested or enabled.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'The catalog could not be refreshed.'); }
    finally { setBusy(''); }
  }
  async function run(item: Item) {
    setBusy(item.id); setMessage('');
    try {
      if (item.connection) { const result = await runtimeCommand({ action: 'check', connectionId: item.connection.id }); setMessage(`${item.name}: connection check passed. ${result.tools.length} tool contracts available.`); }
      else {
        const response = await fetch('/api/provider-integrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ providerId: item.id }) }); const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message ?? 'Could not configure provider.');
        setMessage(`${item.name} saved. ${directProviderAuth(item.id) ? 'Test the direct connection using its Teable-granted key.' : keylessProvider(item.id) ? 'Test the connection; this public server needs no credential.' : item.setupNote ?? 'Add its OAuth access token under Configure Connection.'}`);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'The provider action failed.'); }
    finally { await Promise.all([load().catch(() => undefined), runtime.refresh()]); setBusy(''); }
  }
  if (!runtime.readiness?.canConfigure) return null;
  return <GlassPanel className="overflow-hidden">
    <div className="flex flex-col justify-between gap-3 border-b border-slate-800 p-5 sm:flex-row sm:items-center"><div><h2 className="font-semibold text-white">Available connections · Admin</h2><p className="mt-1 text-xs text-slate-400">Choose connections individually. API keys stay in Teable as secrets granted to this app; OAuth tokens are sealed in TraceGrid. Provider requests run directly from the app.</p></div><button type="button" disabled={Boolean(busy)} onClick={refreshCatalog} className="self-start rounded-md border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">{busy === 'refresh' ? 'Refreshing…' : 'Refresh catalog'}</button></div>
    <div className="space-y-4 p-5">
      {message && <p role="status" className="rounded-md border border-slate-700 p-3 text-sm text-slate-300">{message}</p>}
      {!providers.length && !message && <p role="status" className="text-xs text-slate-400">Loading connections…</p>}
      <div className="grid gap-3 md:grid-cols-2">{providers.map(item => {
        const auth = directProviderAuth(item.id);
        const credential = auth ? `Teable secret${auth.optional ? ' (optional)' : ''}: ${auth.alias} · ${granted.includes(auth.alias) ? 'granted' : auth.optional ? 'not granted, free tier' : 'not granted'}` : keylessProvider(item.id) ? 'Credential: none · public server' : 'Credential: Separate OAuth access token';
        return <section key={item.id} className="min-w-0 rounded-lg border border-slate-800 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-medium text-white">{item.name}</h3><span className="text-xs text-slate-400">{item.connection?.health ?? 'Not added'}</span></div>
          <p className="mt-2 text-xs text-slate-400">{item.description}</p><p className="mt-2 break-all font-mono text-[11px] text-slate-500">{item.endpoint}</p>
          <p className="mt-2 text-xs text-slate-400">{credential}</p>
          <p className="mt-1 text-xs text-slate-500">Natural alignment (reference): {item.agentIds.map(id => runtime.registry.agents.find(agent => agent.id === id)?.name ?? id).join(', ')}</p>
          {item.connection?.error && <p className="mt-2 text-xs text-amber-200">{item.connection.error}</p>}
          {item.connection && <p className="mt-2 text-xs text-slate-500">{item.toolCount} current tool contracts · allocation is handled during mission preparation</p>}
          <div className="mt-3 flex items-center gap-4"><button type="button" disabled={Boolean(busy)} onClick={() => run(item)} className="rounded-md border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">{busy === item.id ? 'Working…' : item.connection ? item.checkLabel ?? 'Test connection' : 'Add connection'}</button><a href={item.docs} target="_blank" rel="noreferrer" className="text-xs text-slate-400 hover:text-slate-200">Provider docs</a></div>
        </section>;
      })}</div>
      {pending.length > 0 && <section className="rounded-lg border border-slate-800 p-4"><h3 className="text-sm font-medium text-white">Granted credentials awaiting a reviewed connection</h3><p className="mt-2 text-xs leading-5 text-slate-400">These grants are recorded as potential integrations. Their exact service, endpoint and authentication must be verified before they can be added. An API key does not authorize a separate OAuth server.</p><ul className="mt-3 space-y-1 text-xs text-slate-300">{pending.map(alias => <li key={alias}>{alias.replace(/_API_KEY$/, '').replaceAll('_', ' ')} · awaiting connection review</li>)}</ul></section>}
      <p className="text-xs text-slate-500">Refreshing the catalog or granting a secret does not connect a service. Tests check protocol or account access. Mission actions still require their existing permissions and approvals.</p>
    </div>
  </GlassPanel>;
}
