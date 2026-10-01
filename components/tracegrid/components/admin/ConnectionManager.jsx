'use client';

import React, { useEffect, useState } from 'react';
import { mcpBrowserOAuth } from '@/lib/tracegrid/mcp-oauth-providers';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import { providerAccountTool } from '@/lib/tracegrid/provider-account-tools';
import { directProviderAuth, keylessProvider } from '@/lib/tracegrid/provider-catalog';
import { RuntimeDependencyNotice, runtimeCommand, useRuntimeRegistry } from '@/components/tracegrid/runtime-state';


const inputClass = 'mt-1.5 w-full rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-200 focus:outline-hidden focus:border-cyan-500 disabled:opacity-50';

const emptyDraft = () => ({ name: '', kind: 'mcp', endpoint: '', accessToken: '', auth: 'none', alias: '', provider: '', enabled: true });

const ConnectionManager = () => {
  const runtime = useRuntimeRegistry();
  const { registry, readiness } = runtime;
  const connections = registry.connections;
  const [selectedId, setSelectedId] = useState('');
  const [selectedToolId, setSelectedToolId] = useState('');
  const [isConfigured, setIsConfigured] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [toolContract, setToolContract] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const selected = (selectedId === '__new__' ? null : connections.find(connection => connection.id === selectedId) || connections[0]) || { id: '', name: 'New connection', kind: 'mcp', health: 'Not configured' };
  const persisted = registry.connections.find(connection => connection.id === selected.id);
  const directAuth = persisted?.credential.kind === 'oauth' && persisted.credential.hasAccessToken ? undefined : directProviderAuth(persisted?.providerId ?? '');
  const tools = registry.tools.filter(tool => tool.connectionId === selected.id);
  const selectedTool = tools.find(tool => tool.id === selectedToolId) ?? tools[0];
  const pendingFunction = tools.some(tool => tool.source === 'declared-mcp-function' && !tool.available);
  const canConfigure = readiness?.canConfigure === true;
  const canKeepToken = persisted?.kind === 'mcp' && persisted.credential.kind === 'oauth' && persisted.credential.hasAccessToken && persisted.endpoint === draft.endpoint.trim();
  useEffect(() => {
    if (!canConfigure) return;
    const refresh = () => { runtime.refresh().catch(() => undefined); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [canConfigure, runtime.refresh]);

  async function run(command) {
    setBusy(true);
    setMessage('');
    let connectionSaved = false;
    try {
      const result = await runtimeCommand(command);
      if (result.connection) { connectionSaved = true; setSelectedId(result.connection.id); setIsConfigured(false); setDraft(emptyDraft()); }
      if (result.deleted) { setSelectedId(''); setIsConfigured(false); setDraft(emptyDraft()); }
      if (command.action === 'configure-mcp') {
        const checked = await runtimeCommand({ action: 'check', connectionId: result.connection.id });
        setMessage(`MCP connected. ${checked.tools.length} tools discovered. Mission allocation remains automatic.`);
      } else {
        setMessage(result.status ? `Execution ${result.status}: ${result.id}` : command.action === 'check' ? `Capability check succeeded at ${result.lastCheckedAt}.` : 'Saved to the durable registry.');
      }
    } catch (error) { setMessage(`${connectionSaved ? 'Connection saved. ' : ''}${error.message}`); }
    finally { setDraft(value => ({ ...value, accessToken: '' })); await runtime.refresh(); setBusy(false); }
  }
  function configure() {
    setDraft({ name: persisted?.name || '', kind: selected.kind, endpoint: persisted?.endpoint || '', accessToken: '', auth: persisted?.credential.kind || 'none', alias: persisted?.credential.alias || '', provider: persisted?.credential.provider || '', enabled: persisted?.enabled ?? true });
    setIsConfigured(value => !value);
  }
  function saveConnection(event) {
    event.preventDefault();
    if (draft.kind === 'mcp') {
      run({ action: 'configure-mcp', ...(persisted ? { connectionId: persisted.id } : {}), endpoint: draft.endpoint.trim(), ...(draft.accessToken.trim() ? { accessToken: draft.accessToken } : {}) });
      return;
    }
    run({ action: 'configure', ...(persisted ? { connectionId: persisted.id } : {}), connection: {
      name: draft.name, kind: draft.kind, transport: { mcp: 'streamable-http', api: 'https-json', managed: 'teable-managed' }[draft.kind], endpoint: draft.kind === 'managed' ? '' : draft.endpoint,
      enabled: draft.enabled, credential: draft.auth === 'none' ? { kind: 'none' } : { kind: draft.auth, alias: draft.alias, ...(draft.provider ? { provider: draft.provider } : {}) },
    } });
  }
  function registerTool() {
    try { run({ action: 'register-api-tool', connectionId: selected.id, tool: JSON.parse(toolContract) }); }
    catch { setMessage('Enter the actual tool definition and input contract as valid JSON.'); }
  }


  if (!canConfigure) return null;
  return (
    <div className="space-y-5">
      <RuntimeDependencyNotice readiness={readiness} error={runtime.error} />
      {message && <div role="status" className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-300">{message}</div>}
      <div className="space-y-5">
        <GlassPanel className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <div className="flex justify-between gap-3"><h2 className="font-semibold text-white">Connections</h2><button disabled={busy || !canConfigure} onClick={() => { setSelectedId('__new__'); setSelectedToolId(''); setDraft(emptyDraft()); setIsConfigured(true); }} className="text-xs text-cyan-300">Add connection</button></div>
            <p className="text-xs text-slate-500 mt-1">Manage shared connections. Mission tooling is allocated automatically.</p>
          </div>
          <div className="p-5">
            {!connections.length && <p className="text-xs text-slate-500">No MCP or API connections configured.</p>}
            {connections.length > 0 && <label className="block text-xs text-slate-400">MCP or API connection<select value={selected.id || '__new__'} disabled={busy} onChange={event => { setSelectedId(event.target.value); setSelectedToolId(''); setIsConfigured(false); setDraft(emptyDraft()); setMessage(''); }} className={inputClass}>
              {!selected.id && <option value="__new__" disabled>New connection</option>}
              {connections.map(item => <option key={item.id} value={item.id}>{item.name} · {item.health}</option>)}
            </select></label>}
            {persisted && <p className="mt-2 text-xs text-slate-500">{selected.lastCheckedAt ? `Checked ${new Date(selected.lastCheckedAt).toLocaleString()}` : 'Never checked'} · {tools.length} exposed {tools.length === 1 ? 'tool' : 'tools'}</p>}
          </div>
        </GlassPanel>
        <GlassPanel className="overflow-hidden">
          <div className="p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-purple-500/10 text-purple-300"><SafeIcon name={selected.kind === 'mcp' ? 'Cpu' : 'Link'} size={20} /></div>
              <div>
                <div className="flex items-center gap-2"><h2 className="font-semibold text-white">{selected.name}</h2><Badge variant={selected.health === 'Connected' ? 'green' : 'warning'}>{selected.health}</Badge></div>
                <p className="text-sm text-slate-400 mt-1">{pendingFunction ? 'Public function metadata only · Execution unavailable' : persisted ? directAuth ? `Direct connection · Teable secret ${directAuth.alias}${directAuth.optional ? ' (optional)' : ''}` : keylessProvider(persisted.providerId ?? '') ? 'Direct connection · Public server, no credential' : persisted.credential.kind === 'worker' ? 'Direct provider setup requires a reviewed app-secret mapping' : selected.kind === 'mcp' ? 'Remote MCP · OAuth access token' : selected.kind === 'managed' ? 'Teable app-granted provider connection' : 'Registered HTTPS JSON API operations' : 'Add your MCP or API connection to get started.'}</p>
                {persisted?.error && <p className="mt-2 text-xs text-amber-300">{persisted.error}</p>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">{mcpBrowserOAuth(persisted?.providerId) && <a href={`/mcp/authorize?providerId=${encodeURIComponent(persisted.providerId)}`} target="_blank" rel="noopener noreferrer" className="rounded-md bg-cyan-600 px-3 py-2 text-xs text-white">Connect with OAuth</a>}
            {(directAuth || persisted?.credential.kind === 'worker') ? <button type="button" disabled={busy || !canConfigure} onClick={() => run({ action: 'check', connectionId: selected.id })} className="rounded-lg border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">{pendingFunction ? 'Inspect function' : 'Test Connection'}</button> : <button type="button" disabled={busy || !canConfigure} onClick={configure} className="px-3 py-2 rounded-lg text-xs font-medium text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 hover:bg-cyan-500/20 transition-colors"><SafeIcon name="Settings" size={13} className="inline mr-1.5" />{isConfigured ? 'Hide Connection' : 'Configure Connection'}</button>}</div>
          </div>
          {isConfigured && <form onSubmit={saveConnection} autoComplete="off">
            <fieldset disabled={!canConfigure || busy} className="p-5 border-b border-slate-800 bg-slate-950/20 grid grid-cols-1 md:grid-cols-2 gap-4">
              {!persisted && <div className="md:col-span-2 flex flex-wrap gap-2" aria-label="Connection type">{[['mcp', 'MCP'], ['api', 'HTTPS API'], ['managed', 'Managed provider']].map(([kind, label]) => <button key={kind} type="button" aria-pressed={draft.kind === kind} onClick={() => setDraft({ ...emptyDraft(), kind, auth: kind === 'managed' ? 'managed' : 'none' })} className={`rounded-md border px-3 py-2 text-xs ${draft.kind === kind ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300' : 'border-slate-700 text-slate-400'}`}>{label}</button>)}</div>}
              {draft.kind === 'mcp' ? <>
                <div className="md:col-span-2"><h3 className="text-sm font-medium text-white">Connect an MCP server</h3><p className="mt-1 text-xs text-slate-400">OAuth access-token authentication</p></div>
                <label className="text-xs text-slate-400">Server URL<input type="url" required value={draft.endpoint} onChange={event => setDraft({ ...draft, endpoint: event.target.value })} placeholder="https://your-server.com/mcp" className={inputClass} /></label>
                <label className="text-xs text-slate-400">Access token<input type="password" required={!canKeepToken} autoComplete="new-password" spellCheck={false} value={draft.accessToken} onChange={event => setDraft({ ...draft, accessToken: event.target.value })} placeholder={canKeepToken ? 'Saved securely · enter to replace' : 'Paste your OAuth access token'} maxLength={16010} className={inputClass} /></label>
                <p className="md:col-span-2 text-xs text-slate-500">Use the access token issued by your MCP provider. It is encrypted when saved. Replace it here when it expires.{canKeepToken ? ' Leave the token blank to keep the saved token for this URL.' : ''}</p>
              </> : <>
                <label className="text-xs text-slate-400">Name<input required value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} className={inputClass} /></label>
                {draft.kind !== 'managed' && <label className="text-xs text-slate-400">Endpoint<input type="url" required value={draft.endpoint} onChange={event => setDraft({ ...draft, endpoint: event.target.value })} placeholder="Approved HTTPS destination" className={inputClass} /></label>}
                <label className="text-xs text-slate-400">Authentication<select value={draft.auth} onChange={event => setDraft({ ...draft, auth: event.target.value })} className={inputClass}>{draft.kind === 'managed' ? <option value="managed">App-granted managed connection</option> : <><option value="none">No authentication</option><option value="token">App-granted OAuth bearer token</option><option value="secret">App-granted bearer secret</option></>}</select></label>
                {draft.auth !== 'none' && <label className="text-xs text-slate-400">Credential reference<input required value={draft.alias} onChange={event => setDraft({ ...draft, alias: event.target.value })} placeholder="Granted alias only" className={inputClass} /></label>}
                {draft.kind === 'managed' && <label className="text-xs text-slate-400">Provider<input required value={draft.provider} onChange={event => setDraft({ ...draft, provider: event.target.value })} placeholder="Provider selected through Teable" className={inputClass} /></label>}
                <label className="flex items-center gap-2 text-xs text-slate-400"><input type="checkbox" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} /> Connection enabled</label>
                <p className="md:col-span-2 text-xs text-slate-500">Authorize this TraceGrid app through Teable’s secure credential flow and enter the returned alias.</p>
              </>}
              <div className="md:col-span-2 flex flex-wrap gap-3">{draft.kind === 'api' && <button type="button" disabled={!draft.endpoint || !canConfigure || busy} onClick={() => run({ action: 'approve-origin', endpoint: draft.endpoint })} className="rounded-md border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-50">Approve destination</button>}<button type="submit" className="rounded-md bg-cyan-600 px-3 py-2 text-xs text-white disabled:opacity-50">{busy ? 'Working…' : draft.kind === 'mcp' ? 'Save and connect' : 'Save configuration'}</button><button type="button" disabled={!persisted || !canConfigure || busy} onClick={() => run({ action: 'check', connectionId: selected.id })} className="rounded-md border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-50">Test Connection</button></div>
            </fieldset>
          </form>}
          {persisted && <div className="border-b border-slate-800 p-4"><button disabled={busy || !canConfigure} onClick={() => { if (window.confirm('Delete this connection and revoke its tool permissions? Execution history and learning records will remain.')) run({ action: 'delete-connection', connectionId: selected.id }); }} className="text-xs text-red-300 disabled:opacity-50">Delete connection</button></div>}
            {selectedTool ? <div className="space-y-4 border-t border-slate-800 p-5">
              <label className="block text-xs text-slate-400">Exposed tool<select value={selectedTool.id} disabled={busy} onChange={event => setSelectedToolId(event.target.value)} className={inputClass}>{tools.map(tool => <option key={tool.id} value={tool.id}>{tool.title}</option>)}</select></label>
              <div aria-label="Selected tool contract" className="min-w-0 rounded-md border border-slate-800 p-3">
                <h3 className="break-words text-sm font-medium text-slate-200">{selectedTool.title}</h3>
                <p className="mt-1 text-xs text-slate-400">{selectedTool.effect} · {providerAccountTool(selectedTool) ? 'Administrators only · ' : ''}{selectedTool.available ? 'Available contract' : selectedTool.source === 'declared-mcp-function' ? 'Pending function verification' : 'Unavailable until its result can be rendered here'}</p>
                <p className="my-2 break-all text-xs text-slate-500">{selectedTool.remoteName} · {selectedTool.id}</p>
                <details key={selectedTool.id}><summary className="cursor-pointer text-xs text-slate-300">Input contract</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all text-xs text-slate-400">{JSON.stringify(selectedTool.inputSchema, null, 2)}</pre></details>
              </div>
              {selected.kind === 'mcp' && <div className="space-y-3"><p className="text-xs text-slate-400">Review the selected tool. Account, credit, usage and billing tools remain administrator-only, regardless of read-only or harmless-test settings.</p><div className="flex flex-wrap items-center gap-3 text-xs"><select aria-label={`Reviewed effect for ${selectedTool.title}`} disabled={!canConfigure || !selectedTool.available || busy} value={selectedTool.effect} onChange={event => run({ action: 'review-mcp-tool', toolId: selectedTool.id, effect: event.target.value, approvedForHarmlessTest: false })} className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-300"><option value="unknown">Unknown effect</option><option value="read">Reviewed read-only</option><option value="write">Mutates external data</option></select><label className="flex items-center gap-2 text-slate-400"><input type="checkbox" disabled={!canConfigure || !selectedTool.available || selectedTool.effect !== 'read' || busy} checked={selectedTool.approvedForHarmlessTest} onChange={event => run({ action: 'review-mcp-tool', toolId: selectedTool.id, effect: selectedTool.effect, approvedForHarmlessTest: event.target.checked })} /> Approved harmless test</label></div></div>}
            </div> : persisted && <p className="border-t border-slate-800 p-5 text-xs text-slate-500">No exposed tools are available for this connection. Run a connection test to check its capabilities.</p>}
            {selected.kind === 'api' && persisted?.credential.kind !== 'worker' && <fieldset disabled={!canConfigure || !persisted || busy} className="border-t border-slate-800 p-5"><label className="text-xs text-slate-400">Register real API tool and input contract (JSON)<textarea rows={6} value={toolContract} onChange={event => setToolContract(event.target.value)} className={inputClass} /></label><button onClick={registerTool} className="mt-3 rounded-md border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">Register tool</button></fieldset>}
        </GlassPanel>
      </div>
    </div>
  );
};
export default ConnectionManager;
