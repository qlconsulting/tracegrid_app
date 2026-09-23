'use client';

import React, { useState } from 'react';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import { RuntimeDependencyNotice, runtimeCommand, useRuntimeRegistry } from '@/components/tracegrid/runtime-state';


const inputClass = 'mt-1.5 w-full rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-200 focus:outline-hidden focus:border-cyan-500 disabled:opacity-50';

const ConnectionManager = () => {
  const runtime = useRuntimeRegistry();
  const { registry, readiness } = runtime;
  const connections = registry.connections;
  const [selectedId, setSelectedId] = useState('');
  const [isConfigured, setIsConfigured] = useState(false);
  const [draft, setDraft] = useState({ name: '', kind: 'mcp', endpoint: '', auth: 'none', alias: '', provider: '', enabled: true });
  const [toolContract, setToolContract] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const selected = (selectedId === '__new__' ? null : connections.find(connection => connection.id === selectedId) || connections[0]) || { id: '', name: 'New connection', kind: 'mcp', health: 'Not configured' };
  const persisted = registry.connections.find(connection => connection.id === selected.id);
  const tools = registry.tools.filter(tool => tool.connectionId === selected.id);
  const canConfigure = readiness?.canConfigure === true;

  async function run(command) {
    setBusy(true);
    setMessage('');
    try {
      const result = await runtimeCommand(command);
      await runtime.refresh();
      if (result.connection) { setSelectedId(result.connection.id); setIsConfigured(false); }
      if (result.deleted) { setSelectedId(''); setIsConfigured(false); }
      setMessage(result.status ? `Execution ${result.status}: ${result.id}` : command.action === 'check' ? `Capability check succeeded at ${result.lastCheckedAt}.` : 'Saved to the durable registry.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  function configure() {
    setDraft({ name: selected.name, kind: selected.kind, endpoint: persisted?.endpoint || '', auth: persisted?.credential.kind || 'none', alias: persisted?.credential.alias || '', provider: persisted?.credential.provider || '', enabled: persisted?.enabled ?? true });
    setIsConfigured(value => !value);
  }
  function saveConnection() {
    run({ action: 'configure', ...(persisted ? { connectionId: persisted.id } : {}), connection: {
      name: draft.name, kind: draft.kind, transport: { mcp: 'streamable-http', api: 'https-json', managed: 'teable-managed' }[draft.kind], endpoint: draft.kind === 'managed' ? '' : draft.endpoint,
      enabled: draft.enabled, credential: draft.auth === 'none' ? { kind: 'none' } : { kind: draft.auth, alias: draft.alias, ...(draft.provider ? { provider: draft.provider } : {}) },
    } });
  }
  function registerTool() {
    try { run({ action: 'register-api-tool', connectionId: selected.id, tool: JSON.parse(toolContract) }); }
    catch { setMessage('Enter the actual tool definition and input contract as valid JSON.'); }
  }


  return (
    <div className="space-y-5">
      <RuntimeDependencyNotice readiness={readiness} error={runtime.error} />
      {message && <div role="status" className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-300">{message}</div>}
      <div className="grid grid-cols-1 xl:grid-cols-[280px_1fr] gap-5">
        <GlassPanel className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <div className="flex justify-between gap-3"><h2 className="font-semibold text-white">Connections</h2><button disabled={busy || !canConfigure} onClick={() => { setSelectedId('__new__'); setDraft({ name: '', kind: 'mcp', endpoint: '', auth: 'none', alias: '', provider: '', enabled: true }); setIsConfigured(true); }} className="text-xs text-cyan-300">Add connection</button></div>
            <p className="text-xs text-slate-500 mt-1">Manage shared providers; tailor each agent below.</p>
          </div>
          <div className="p-2 space-y-1">
            {!connections.length && <p className="p-3 text-xs text-slate-500">No MCP or API connections configured.</p>}
            {connections.map(item => <button key={item.id} type="button" onClick={() => { setSelectedId(item.id); setIsConfigured(false); setMessage(''); }} className={`w-full text-left p-3 rounded-lg transition-colors ${item.id === selected.id ? 'bg-cyan-500/10 border border-cyan-500/30' : 'border border-transparent hover:bg-slate-800/50'}`}>
              <div className="flex items-center justify-between gap-3"><span className="text-sm font-medium text-slate-100">{item.name}</span><Badge variant={item.health === 'Connected' ? 'green' : 'warning'}>{item.kind === 'mcp' ? 'MCP' : 'API'}</Badge></div>
              <div className="text-xs text-slate-500 mt-1">{item.health}</div>
              <div className="text-[10px] text-slate-500 mt-1">{item.lastCheckedAt ? `Checked ${new Date(item.lastCheckedAt).toLocaleString()}` : 'Never checked'}</div>
            </button>)}
          </div>
        </GlassPanel>
        <GlassPanel className="overflow-hidden">
          <div className="p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-purple-500/10 text-purple-300"><SafeIcon name={selected.kind === 'mcp' ? 'Cpu' : 'Link'} size={20} /></div>
              <div>
                <div className="flex items-center gap-2"><h2 className="font-semibold text-white">{selected.name}</h2><Badge variant={selected.health === 'Connected' ? 'green' : 'warning'}>{selected.health}</Badge></div>
                <p className="text-sm text-slate-400 mt-1">{persisted ? selected.kind === 'mcp' ? 'Remote MCP · Streamable HTTP' : selected.kind === 'managed' ? 'Teable app-granted provider connection' : 'Registered HTTPS JSON API operations' : 'Add your MCP or API connection to get started.'}</p>
                {persisted?.error && <p className="mt-2 text-xs text-amber-300">{persisted.error}</p>}
              </div>
            </div>
            <button type="button" onClick={configure} className="px-3 py-2 rounded-lg text-xs font-medium text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 hover:bg-cyan-500/20 transition-colors"><SafeIcon name="Settings" size={13} className="inline mr-1.5" />{isConfigured ? 'Hide Connection' : 'Configure Connection'}</button>
          </div>
          {isConfigured && <fieldset disabled={!canConfigure || busy} className="p-5 border-b border-slate-800 bg-slate-950/20 grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="text-xs text-slate-400">Name<input value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} className={inputClass} /></label>
            <label className="text-xs text-slate-400">Connection type<select value={draft.kind} onChange={event => setDraft({ ...draft, kind: event.target.value, auth: event.target.value === 'managed' ? 'managed' : 'none' })} className={inputClass}><option value="mcp">Remote MCP · Streamable HTTP</option><option value="api">HTTPS JSON API</option><option value="managed">Teable managed provider</option></select></label>
            {draft.kind !== 'managed' && <label className="text-xs text-slate-400">Endpoint<input type="url" value={draft.endpoint} onChange={event => setDraft({ ...draft, endpoint: event.target.value })} placeholder="Approved HTTPS destination" className={inputClass} /></label>}
            <label className="text-xs text-slate-400">Authentication<select value={draft.auth} onChange={event => setDraft({ ...draft, auth: event.target.value })} className={inputClass}>{draft.kind === 'managed' ? <option value="managed">App-granted managed connection</option> : <><option value="none">No authentication</option><option value="token">App-granted OAuth bearer token</option><option value="secret">App-granted bearer secret</option></>}</select></label>
            {draft.auth !== 'none' && <label className="text-xs text-slate-400">Credential reference<input value={draft.alias} onChange={event => setDraft({ ...draft, alias: event.target.value })} placeholder="Granted alias only" className={inputClass} /></label>}
            {draft.kind === 'managed' && <label className="text-xs text-slate-400">Provider<input value={draft.provider} onChange={event => setDraft({ ...draft, provider: event.target.value })} placeholder="Provider selected through Teable" className={inputClass} /></label>}
            <label className="flex items-center gap-2 text-xs text-slate-400"><input type="checkbox" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} /> Connection enabled</label>
            <p className="md:col-span-2 text-xs text-slate-500">Authorize this TraceGrid app through Teable’s secure credential flow. Enter only the returned alias. Local processes, legacy SSE, interactive MCP OAuth, and redirects are unsupported.</p>
            <div className="md:col-span-2 flex flex-wrap gap-3">{draft.kind !== 'managed' && <button disabled={!draft.endpoint || !canConfigure || busy} onClick={() => run({ action: 'approve-origin', endpoint: draft.endpoint })} className="rounded-md border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-50">Approve destination</button>}<button onClick={saveConnection} className="rounded-md bg-cyan-600 px-3 py-2 text-xs text-white disabled:opacity-50">Save configuration</button><button disabled={!persisted || !canConfigure || busy} onClick={() => run({ action: 'check', connectionId: selected.id })} className="rounded-md border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-50">Test Connection</button></div>
          </fieldset>}
          {persisted && <div className="border-b border-slate-800 p-4"><button disabled={busy || !canConfigure} onClick={() => { if (window.confirm('Delete this connection and revoke its tool permissions? Execution history and learning records will remain.')) run({ action: 'delete-connection', connectionId: selected.id }); }} className="text-xs text-red-300 disabled:opacity-50">Delete connection</button></div>}
            {tools.length > 0 && <div className="space-y-2 border-t border-slate-800 p-5"><h3 className="text-sm text-white">Tool contracts</h3>{tools.map(tool => <details key={tool.id} className="rounded-md border border-slate-800 p-3"><summary className="cursor-pointer text-xs text-slate-300">{tool.title} · {tool.effect} · {tool.available ? 'Available contract' : 'Unsupported contract'}</summary><p className="my-2 break-all text-xs text-slate-500">{tool.remoteName} · {tool.id}</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all text-xs text-slate-400">{JSON.stringify(tool.inputSchema, null, 2)}</pre></details>)}</div>}
            {selected.kind === 'api' && <fieldset disabled={!canConfigure || !persisted || busy} className="border-t border-slate-800 p-5"><label className="text-xs text-slate-400">Register real API tool and input contract (JSON)<textarea rows={6} value={toolContract} onChange={event => setToolContract(event.target.value)} className={inputClass} /></label><button onClick={registerTool} className="mt-3 rounded-md border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">Register tool</button></fieldset>}
            {selected.kind === 'mcp' && tools.length > 0 && <div className="space-y-3 border-t border-slate-800 p-5"><p className="text-xs text-slate-400">Review each discovered tool. Server descriptions and annotations never authorize execution.</p>{tools.map(tool => <div key={tool.id} className="flex flex-wrap items-center justify-between gap-3 text-xs"><span className="text-slate-300">{tool.title}</span><select aria-label={`Reviewed effect for ${tool.title}`} disabled={!canConfigure || !tool.available || busy} value={tool.effect} onChange={event => run({ action: 'review-mcp-tool', toolId: tool.id, effect: event.target.value, approvedForHarmlessTest: false })} className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-300"><option value="unknown">Unknown effect</option><option value="read">Reviewed read-only</option><option value="write">Mutates external data</option></select><label className="flex items-center gap-2 text-slate-400"><input type="checkbox" disabled={!canConfigure || !tool.available || tool.effect !== 'read' || busy} checked={tool.approvedForHarmlessTest} onChange={event => run({ action: 'review-mcp-tool', toolId: tool.id, effect: tool.effect, approvedForHarmlessTest: event.target.checked })} /> Approved harmless test</label></div>)}</div>}
        </GlassPanel>
      </div>
    </div>
  );
};
export default ConnectionManager;
