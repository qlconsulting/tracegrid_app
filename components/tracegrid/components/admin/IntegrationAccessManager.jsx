'use client';

import React, { useState } from 'react';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import AgentConfigurationManager from '@/components/tracegrid/components/admin/AgentConfigurationManager';
import AgentSkillsManager from '@/components/tracegrid/components/admin/AgentSkillsManager';
import { MOCK_AGENTS } from '@/components/tracegrid/data/mockData';
import { RuntimeDependencyNotice, runtimeCommand, useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { ExecutionRecords } from '@/components/tracegrid/ExecutionRecords';

const EXAMPLE_LABELS = [
  { id: 'example-omnisignal', name: 'OmniSignal API', health: 'Not configured', kind: 'api' },
  { id: 'example-paperclip', name: 'Paperclip Conductor', health: 'Not configured', kind: 'mcp' },
  { id: 'example-xleadforge', name: 'XLeadForge Node', health: 'Not configured', kind: 'mcp' },
];
const CONFIGURATION_TABS = [
  { id: 'permissions', label: 'Tool Permissions', icon: 'Shield' },
  { id: 'skills', label: 'Agent Skills', icon: 'Zap' },
  { id: 'rag', label: 'RAG', icon: 'Database' },
  { id: 'specification', label: 'Agent Specification', icon: 'Clipboard' },
  { id: 'prompt', label: 'System Prompt', icon: 'MessageSquare' },
  { id: 'documentation', label: 'Behavioral Docs', icon: 'BookOpen' },
];
const inputClass = 'mt-1.5 w-full rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-200 focus:outline-hidden focus:border-cyan-500 disabled:opacity-50';

const IntegrationAccessManager = () => {
  const runtime = useRuntimeRegistry();
  const { registry, readiness } = runtime;
  const connections = registry.connections.length ? registry.connections : EXAMPLE_LABELS;
  const [selectedId, setSelectedId] = useState('');
  const [activeTab, setActiveTab] = useState('permissions');
  const [isConfigured, setIsConfigured] = useState(false);
  const [draft, setDraft] = useState({ name: '', kind: 'mcp', endpoint: '', auth: 'none', alias: '', provider: '', enabled: true });
  const [toolContract, setToolContract] = useState('');
  const [test, setTest] = useState({ missionId: '', agentId: '', toolId: '', arguments: '{}' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const selected = connections.find(connection => connection.id === selectedId) || connections[0];
  const persisted = registry.connections.find(connection => connection.id === selected.id);
  const tools = registry.tools.filter(tool => tool.connectionId === selected.id);
  const agents = registry.agents.length ? registry.agents : MOCK_AGENTS.map(({ id, name, role }) => ({ id, name, role }));
  const canConfigure = readiness?.canConfigure === true;
  const enabledCount = new Set(registry.grants.filter(grant => grant.connectionId === selected.id && grant.enabled && grant.connectionRevision === selected.revision && tools.some(tool => tool.id === grant.toolId && tool.schemaDigest === grant.schemaDigest)).map(grant => grant.agentId)).size;

  async function run(command) {
    setBusy(true);
    setMessage('');
    try {
      const result = await runtimeCommand(command);
      await runtime.refresh();
      if (result.connection) setSelectedId(result.connection.id);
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
  function testTool() {
    try { run({ action: 'harmless-test', task: { ...test, connectionId: selected.id, arguments: JSON.parse(test.arguments) } }); }
    catch { setMessage('Tool arguments must be valid JSON.'); }
  }

  return (
    <div className="space-y-5">
      <RuntimeDependencyNotice readiness={readiness} error={runtime.error} />
      {message && <div role="status" className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-300">{message}</div>}
      <div className="grid grid-cols-1 xl:grid-cols-[280px_1fr] gap-5">
        <GlassPanel className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h2 className="font-semibold text-white">Connections</h2>
            <p className="text-xs text-slate-500 mt-1">Choose a tool provider to manage access.</p>
          </div>
          <div className="p-2 space-y-1">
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
                <p className="text-sm text-slate-400 mt-1">{persisted ? selected.kind === 'mcp' ? 'Remote MCP · Streamable HTTP' : selected.kind === 'managed' ? 'Teable app-granted provider connection' : 'Registered HTTPS JSON API operations' : 'Example label only. No provider, account, or endpoint is connected.'}</p>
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
          <div className="px-5 pt-4 border-b border-slate-800 overflow-x-auto"><div className="flex items-center gap-1 min-w-max">{CONFIGURATION_TABS.map(tab => <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} className={`flex items-center gap-2 px-3 py-3 text-xs border-b-2 transition-colors ${activeTab === tab.id ? 'border-cyan-400 text-cyan-300' : 'border-transparent text-slate-500 hover:text-slate-300'}`}><SafeIcon name={tab.icon} size={14} />{tab.label}</button>)}</div></div>
          {activeTab === 'permissions' ? <>
            <div className="px-5 py-4 flex items-center justify-between border-b border-slate-800"><div><h3 className="text-sm font-medium text-white">Agent tool permissions</h3><p className="text-xs text-slate-500 mt-1">Only discovered or verified tools can be granted to agents.</p></div><Badge variant="cyan">{enabledCount} agents enabled</Badge></div>
            <div className="divide-y divide-slate-800">{agents.map(agent => <div key={agent.id} className="px-5 py-4">
              <div className="flex items-center justify-between gap-4 mb-3"><div><div className="text-sm font-medium text-slate-200">{agent.name}</div><div className="text-xs text-slate-500">{agent.role}</div></div><span className="text-xs text-slate-500">{registry.grants.filter(grant => grant.agentId === agent.id && grant.connectionId === selected.id && grant.enabled && grant.connectionRevision === selected.revision && tools.some(tool => tool.id === grant.toolId && tool.schemaDigest === grant.schemaDigest)).length} of {tools.length} tools</span></div>
              <div className="flex flex-wrap gap-2">{tools.length ? tools.map(tool => { const enabled = registry.grants.some(grant => grant.enabled && grant.agentId === agent.id && grant.toolId === tool.id && grant.connectionId === selected.id && grant.schemaDigest === tool.schemaDigest && grant.connectionRevision === selected.revision); return <button key={tool.id} disabled={!canConfigure || !tool.available || busy} onClick={() => run({ action: 'grant', grant: { agentId: agent.id, connectionId: selected.id, toolId: tool.id, enabled: !enabled } })} aria-pressed={enabled} className={`px-2.5 py-1.5 rounded-md text-xs border transition-colors disabled:opacity-50 ${enabled ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40' : 'bg-slate-900 text-slate-500 border-slate-700'}`}><SafeIcon name={enabled ? 'Check' : 'Plus'} size={12} className="inline mr-1" />{tool.title}</button>; }) : <span className="text-xs text-slate-500">No discovered or registered tools.</span>}</div>
            </div>)}</div>
            {tools.length > 0 && <div className="space-y-2 border-t border-slate-800 p-5"><h3 className="text-sm text-white">Tool contracts</h3>{tools.map(tool => <details key={tool.id} className="rounded-md border border-slate-800 p-3"><summary className="cursor-pointer text-xs text-slate-300">{tool.title} · {tool.effect} · {tool.available ? 'Available contract' : 'Unsupported contract'}</summary><p className="my-2 break-all text-xs text-slate-500">{tool.remoteName} · {tool.id}</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all text-xs text-slate-400">{JSON.stringify(tool.inputSchema, null, 2)}</pre></details>)}</div>}
            {selected.kind === 'api' && <fieldset disabled={!canConfigure || !persisted || busy} className="border-t border-slate-800 p-5"><label className="text-xs text-slate-400">Register real API tool and input contract (JSON)<textarea rows={6} value={toolContract} onChange={event => setToolContract(event.target.value)} className={inputClass} /></label><button onClick={registerTool} className="mt-3 rounded-md border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">Register tool</button></fieldset>}
            {selected.kind === 'mcp' && tools.length > 0 && <div className="space-y-3 border-t border-slate-800 p-5"><p className="text-xs text-slate-400">Review each discovered tool. Server descriptions and annotations never authorize execution.</p>{tools.map(tool => <div key={tool.id} className="flex flex-wrap items-center justify-between gap-3 text-xs"><span className="text-slate-300">{tool.title}</span><select aria-label={`Reviewed effect for ${tool.title}`} disabled={!canConfigure || !tool.available || busy} value={tool.effect} onChange={event => run({ action: 'review-mcp-tool', toolId: tool.id, effect: event.target.value, approvedForHarmlessTest: false })} className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-300"><option value="unknown">Unknown effect</option><option value="read">Reviewed read-only</option><option value="write">Mutates external data</option></select><label className="flex items-center gap-2 text-slate-400"><input type="checkbox" disabled={!canConfigure || !tool.available || tool.effect !== 'read' || busy} checked={tool.approvedForHarmlessTest} onChange={event => run({ action: 'review-mcp-tool', toolId: tool.id, effect: tool.effect, approvedForHarmlessTest: event.target.checked })} /> Approved harmless test</label></div>)}</div>}
            <fieldset disabled={!readiness?.canExecute || busy} className="space-y-3 border-t border-slate-800 p-5">
              <h3 className="text-sm text-white">Authorized agent test</h3><p className="text-xs text-slate-500">Runs a reviewed read-only tool through the real task executor and records its result for validation and QA/QC.</p>
              <div className="grid gap-3 md:grid-cols-3"><select aria-label="Test mission" value={test.missionId} onChange={event => setTest({ ...test, missionId: event.target.value })} className={inputClass}><option value="">Select mission</option>{registry.missions.map(mission => <option key={mission.id} value={mission.id}>{mission.name}</option>)}</select><select aria-label="Test agent" value={test.agentId} onChange={event => setTest({ ...test, agentId: event.target.value })} className={inputClass}><option value="">Select assigned agent</option>{registry.agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select><select aria-label="Test tool" value={test.toolId} onChange={event => setTest({ ...test, toolId: event.target.value })} className={inputClass}><option value="">Select reviewed tool</option>{tools.filter(tool => tool.available && tool.approvedForHarmlessTest && tool.effect === 'read').map(tool => <option key={tool.id} value={tool.id}>{tool.title}</option>)}</select></div>
              <textarea aria-label="Test tool arguments" value={test.arguments} onChange={event => setTest({ ...test, arguments: event.target.value })} rows={3} className={inputClass} />
              <button onClick={testTool} className="rounded-md bg-cyan-600 px-3 py-2 text-xs text-white disabled:opacity-50">Run harmless test</button>
            </fieldset>
          </> : <>
            <p className="border-b border-slate-800 px-5 py-3 text-xs text-amber-300">Agent context is saved to TraceGrid. Specifications and skills do not grant tool access or launch tasks; those permissions are managed separately.</p>
            <fieldset disabled={!canConfigure}>{activeTab === 'skills' ? <AgentSkillsManager /> : <AgentConfigurationManager key={activeTab} type={activeTab} />}</fieldset>
          </>}
        </GlassPanel>
      </div>
      <ExecutionRecords />
    </div>
  );
};
export default IntegrationAccessManager;
