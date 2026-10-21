'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import { runtimeCommand, useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { mcpBrowserOAuth } from '@/lib/tracegrid/mcp-oauth-providers';
import { type ProviderDefinition } from '@/lib/tracegrid/provider-catalog';
import { credentialGroup, type ProviderCredentialStatus } from '@/lib/tracegrid/provider-credential-status';
import type { Connection } from '@/lib/tracegrid/runtime/contracts';
type Item = ProviderDefinition & { connection: Connection | null; toolCount: number; credentialStatus: ProviderCredentialStatus };
type Filter = 'all' | ReturnType<typeof credentialGroup>;
export default function ProviderIntegrations() {
  const runtime = useRuntimeRegistry();
  const [providers, setProviders] = useState<Item[]>([]);
  const [pending, setPending] = useState<string[]>([]);
  const [checkedAt, setCheckedAt] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedProviderId, setSelectedProviderId] = useState('');
  const [busy, setBusy] = useState(''); const [message, setMessage] = useState('');
  const [loadError, setLoadError] = useState('');
  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    try {
      const response = await fetch('/api/provider-integrations', { cache: 'no-store' }); const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Could not load available connections.');
      if (!Array.isArray(body.providers) || body.providers.some((item: Item) => !item.credentialStatus)) throw new Error('Credential status is unavailable. Refresh after the app update.');
      if (version !== loadVersion.current) return;
      setProviders(body.providers); setPending(body.pendingCredentials ?? []); setCheckedAt(body.checkedAt ?? ''); setLoadError('');
    } catch (error) {
      if (version !== loadVersion.current) return;
      setProviders([]); setPending([]); setCheckedAt('');
      setLoadError(error instanceof Error ? error.message : 'Credential status is unavailable.');
      throw error;
    }
  }, []);
  useEffect(() => {
    if (!runtime.readiness?.canConfigure) return;
    const refresh = () => { if (document.visibilityState === 'visible') load().catch(() => undefined); };
    refresh(); window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { loadVersion.current++; window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [load, runtime.readiness?.canConfigure]);
  async function refreshCatalog() {
    setBusy('refresh'); setMessage('');
    try { await load(); setMessage('Catalog refreshed. No connections were added, tested or enabled.'); }
    catch { /* load displays the current metadata error without retaining stale statuses. */ }
    finally { setBusy(''); }
  }
  async function run(item: Item) {
    setBusy(item.id); setMessage('');
    try {
      if (item.connection) {
        if (!item.credentialStatus.canTest || !item.connection.enabled) throw new Error('Complete this connection’s credential setup and enable it before testing.');
        const result = await runtimeCommand({ action: 'check', connectionId: item.connection.id }); setMessage(`${item.name}: connection check passed. ${result.tools.length} tool contracts available.`);
      } else {
        const response = await fetch('/api/provider-integrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ providerId: item.id }) }); const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message ?? 'Could not configure provider.');
        setMessage(`${item.name} saved. ${item.credentialStatus.detail}`);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'The provider action failed.'); }
    finally { await Promise.all([load().catch(() => undefined), runtime.refresh()]); setBusy(''); }
  }
  if (!runtime.readiness?.canConfigure) return null;
  const filters: { id: Filter; label: string }[] = [{ id: 'all', label: 'All connections' }, { id: 'needed', label: 'Credentials needed' }, { id: 'supplied', label: 'Credentials supplied' }, { id: 'keyless', label: 'No key needed' }, { id: 'runtime', label: 'Runtime update needed' }];
  const visible = providers.filter(item => filter === 'all' || credentialGroup(item.credentialStatus) === filter);
  const selectedProvider = visible.find(item => item.id === selectedProviderId) ?? visible[0];
  return <GlassPanel className="overflow-hidden">
    <div className="flex flex-col justify-between gap-3 border-b border-slate-800 p-5 sm:flex-row"><div><h2 className="font-semibold text-white">Available connections · Admin</h2><p className="mt-1 text-xs text-slate-400">Live app grants show which credentials are supplied. Connection health reflects the last explicit test.</p></div><button type="button" disabled={Boolean(busy)} onClick={refreshCatalog} className="self-start rounded-md border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">{busy === 'refresh' ? 'Refreshing…' : 'Refresh catalog'}</button></div>
    <div className="space-y-4 p-5">
      {message && <p role="status" className="rounded-md border border-slate-700 p-3 text-sm text-slate-300">{message}</p>}
      {loadError && <p role="alert" className="rounded-md border border-amber-500/30 p-3 text-sm text-amber-200">{loadError}</p>}
      {!providers.length && !message && !loadError && <p role="status" className="text-xs text-slate-400">Loading connections…</p>}
      {providers.length > 0 && <><div aria-label="Filter connections by credentials" className="flex flex-wrap gap-2">{filters.map(option => <button type="button" key={option.id} aria-pressed={filter === option.id} onClick={() => setFilter(option.id)} className={`rounded-md border px-3 py-2 text-xs ${filter === option.id ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-200' : 'border-slate-700 text-slate-400'}`}>{option.label} · {providers.filter(item => option.id === 'all' || credentialGroup(item.credentialStatus) === option.id).length}</button>)}</div><p className="text-xs text-slate-500">{checkedAt && <>Checked {new Date(checkedAt).toLocaleString()}. </>}Refresh also runs when you return to this tab. A supplied credential still needs provider verification.</p></>}
      {providers.length > 0 && !visible.length && <p className="text-sm text-slate-400">No connections in this group.</p>}
      {visible.length > 0 && <label className="block text-xs text-slate-400">Available connection<select value={selectedProvider?.id ?? ''} disabled={Boolean(busy)} onChange={event => setSelectedProviderId(event.target.value)} className="mt-1.5 w-full min-w-0 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 disabled:opacity-50">{visible.map(item => <option key={item.id} value={item.id}>{item.name} · {item.credentialStatus.label}</option>)}</select></label>}
      {selectedProvider && (() => {
        const item = selectedProvider;
        const status = item.credentialStatus;
        const tone = credentialGroup(status) === 'supplied' || credentialGroup(status) === 'keyless' ? 'text-emerald-300' : 'text-amber-200';
        return <section key={item.id} aria-label={item.name} className="min-w-0 rounded-lg border border-slate-800 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-medium text-white">{item.name}</h3><span className="text-xs text-slate-400">Connection: {item.connection?.health ?? 'Not added'}</span></div>
          <p className={`mt-3 text-sm font-medium ${tone}`}>{status.label}</p><p className="mt-1 break-words text-xs leading-5 text-slate-300">{status.detail}</p>
          {status.relatedSecrets.length > 0 && <p className="mt-2 break-words text-xs text-amber-200">Related secrets present: {status.relatedSecrets.join(', ')}. {status.state === 'not-required' ? 'This public endpoint does not use them.' : 'These do not replace the separate access token.'}</p>}
          <p className="mt-3 text-xs text-slate-400">{item.description}</p><p className="mt-2 break-all font-mono text-[11px] text-slate-500">{item.endpoint}</p>
          <p className="mt-2 text-xs text-slate-500">Natural alignment (reference): {item.agentIds.map(id => runtime.registry.agents.find(agent => agent.id === id)?.name ?? id).join(', ')}</p>
          {item.connection?.lastCheckedAt && <p className="mt-2 text-xs text-slate-500">Last connection test: {new Date(item.connection.lastCheckedAt).toLocaleString()}</p>}
          {item.connection?.error && item.connection.lastCheckedAt && <p className="mt-2 text-xs text-amber-200">Previous check: {item.connection.error}</p>}
          {item.connection && <p className="mt-1 text-xs text-slate-500">{item.toolCount} current tool contracts · allocation is handled during mission preparation</p>}
          <div className="mt-3 flex flex-wrap items-center gap-4">{mcpBrowserOAuth(item.id) && <a href={`/mcp/authorize?providerId=${encodeURIComponent(item.id)}`} target="_blank" rel="noopener noreferrer" className="rounded-md bg-cyan-600 px-3 py-2 text-xs text-white">Connect with OAuth</a>}<button type="button" disabled={Boolean(busy) || Boolean(item.connection && (!status.canTest || !item.connection.enabled))} onClick={() => run(item)} className="rounded-md border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">{busy === item.id ? 'Working…' : item.connection ? item.checkLabel ?? 'Test connection' : 'Add connection'}</button><a href={item.docs} target="_blank" rel="noreferrer" className="text-xs text-slate-400 hover:text-slate-200">Provider docs</a></div>
        </section>;
      })()}
      {pending.length > 0 && <section className="rounded-lg border border-slate-800 p-4"><h3 className="text-sm font-medium text-white">Other granted secrets · no matching connection</h3><p className="mt-2 text-xs leading-5 text-slate-400">These exact aliases are granted to this app but have no reviewed mapping in this catalog. They do not satisfy another provider’s credential requirement.</p><ul className="mt-3 space-y-1 break-all font-mono text-xs text-slate-300">{pending.map(alias => <li key={alias}>{alias}</li>)}</ul></section>}
      <p className="text-xs text-slate-500">Refreshing the catalog or granting a secret does not connect a service. Tests check protocol or account access. Mission actions still require their existing permissions and approvals.</p>
    </div>
  </GlassPanel>;
}
