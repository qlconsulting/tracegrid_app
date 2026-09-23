'use client';

import { useEffect, useState } from 'react';
import { Cloud, KeyRound, LoaderCircle, RefreshCw } from 'lucide-react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import { STRATSIGHT_NETLIFY_SITE_NAME, type NetlifyEnvironmentMetadata, type NetlifySite, type NetlifySource } from '@/lib/tracegrid/netlify-settings';

const inputClass = 'mt-1.5 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-cyan-500 focus:outline-hidden disabled:opacity-50';
const contexts = [['production', 'Production'], ['deploy-preview', 'Deploy preview'], ['branch-deploy', 'Branch deploy'], ['dev', 'Local development'], ['dev-server', 'Development server']] as const;
const availability = { available: 'Available to TraceGrid', 'netlify-only': 'Use inside Netlify', 'not-set': 'Not set for this selection' };
const initialDraft: NetlifySource = { siteId: '', context: 'production', scope: 'functions' };

async function netlifyRequest(path = '', init?: RequestInit) {
  const response = await fetch(`/api/netlify${path}`, { ...init, cache: 'no-store' });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? 'The Netlify settings could not be loaded.');
  return result;
}

export default function NetlifyWorkerSettings() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [saved, setSaved] = useState<NetlifySource | null>(null);
  const [draft, setDraft] = useState<NetlifySource>(initialDraft);
  const [sites, setSites] = useState<NetlifySite[] | null>(null);
  const [environment, setEnvironment] = useState<NetlifyEnvironmentMetadata | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    netlifyRequest().then(result => {
      if (!active) return;
      setConfigured(result.configured); setSaved(result.source);
      if (result.source) setDraft(result.source);
    }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  async function loadSites() {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await netlifyRequest('?view=sites');
      const allowedSites = result.sites.filter((site: NetlifySite) => site.name === STRATSIGHT_NETLIFY_SITE_NAME);
      const source = allowedSites.some((site: NetlifySite) => site.id === result.source?.siteId) ? result.source : null;
      setConfigured(result.configured); setSites(allowedSites); setSaved(source);
      setDraft(source ?? { ...initialDraft, siteId: allowedSites.length === 1 ? allowedSites[0].id : '' });
      setEnvironment(null);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Netlify could not be reached.'); }
    finally { setBusy(false); }
  }
  async function checkVariables() {
    setBusy(true); setError(''); setMessage(''); setEnvironment(null);
    try { setEnvironment(await netlifyRequest(`?${new URLSearchParams({ view: 'variables', ...draft })}`)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Variable names could not be loaded.'); }
    finally { setBusy(false); }
  }
  async function saveSource(source: NetlifySource | null) {
    setBusy(true); setError(''); setMessage(''); setEnvironment(null);
    try {
      const result = await netlifyRequest('', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source }) });
      setSaved(result.source); setEnvironment(result.environment);
      if (!source) setDraft(initialDraft);
      setMessage(source ? 'StratSight worker source saved. Available values can be used by server-side integrations.' : 'Worker site selection cleared. Your Netlify token remains in secure storage.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The worker source could not be saved.'); }
    finally { setBusy(false); }
  }
  function changeDraft(next: NetlifySource) { setDraft(next); setEnvironment(null); setMessage(''); setError(''); }

  return <GlassPanel className="overflow-hidden">
    <div className="flex flex-col justify-between gap-4 border-b border-slate-800 p-5 sm:flex-row sm:items-center">
      <div className="flex items-start gap-3"><div className="rounded-lg bg-cyan-500/10 p-2 text-cyan-300"><Cloud size={20} /></div><div><h2 className="font-semibold text-white">Netlify · StratSight worker</h2><p className="mt-1 text-xs text-slate-400">Use your worker’s environment variables without copying their values into chat.</p></div></div>
      <span className="self-start rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300">{configured === null ? 'Checking access' : configured ? 'Token loaded securely' : 'Authorization not loaded'}</span>
    </div>
    <div className="space-y-4 p-5">
      <p className="flex items-start gap-2 text-xs text-slate-400"><KeyRound size={14} className="mt-0.5 shrink-0" /><span>Enter your Netlify Personal Access Token in the secure credential card in chat. Manage or replace it in Teable Settings › Integrations. Token and variable values stay hidden here.</span></p>
      {configured === false && <p className="rounded-md border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-200">If you have already authorized Netlify, restart Preview to load the new credential binding, then refresh access.</p>}
      {error && <p role="alert" className="rounded-md border border-amber-500/20 p-3 text-sm text-amber-200">{error}</p>}
      {message && <p role="status" className="text-sm text-cyan-300">{message}</p>}
      <button type="button" onClick={loadSites} disabled={busy} className="inline-flex items-center gap-2 rounded-md border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />}{sites ? 'Refresh Netlify access' : 'Choose StratSight site'}</button>
      {(sites || saved) && <fieldset disabled={busy} className="space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          <label className="text-xs text-slate-400">Netlify site<select aria-label="Netlify site" value={draft.siteId} onChange={event => changeDraft({ ...draft, siteId: event.target.value })} className={inputClass}><option value="">Select strats-sight</option>{sites ? sites.map(site => <option key={site.id} value={site.id}>{site.name}</option>) : saved && <option value={saved.siteId}>{STRATSIGHT_NETLIFY_SITE_NAME}</option>}</select></label>
          <label className="text-xs text-slate-400">Deploy context<select aria-label="Deploy context" value={draft.context} onChange={event => changeDraft({ ...draft, context: event.target.value as NetlifySource['context'] })} className={inputClass}>{contexts.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="text-xs text-slate-400">Variable scope<select aria-label="Variable scope" value={draft.scope} onChange={event => changeDraft({ ...draft, scope: event.target.value as NetlifySource['scope'] })} className={inputClass}><option value="functions">Functions</option><option value="runtime">Runtime / edge</option><option value="builds">Builds</option></select></label>
        </div>
        {sites?.length === 0 && <p className="text-xs text-slate-400">The strats-sight project is not accessible to this Netlify token.</p>}
        <div className="flex flex-wrap gap-3"><button type="button" disabled={!draft.siteId} onClick={() => saveSource(draft)} className="rounded-md bg-cyan-600 px-3 py-2 text-xs text-white disabled:opacity-50">Save worker source</button><button type="button" disabled={!draft.siteId} onClick={checkVariables} className="rounded-md border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-50">Check variable access</button>{saved && <button type="button" onClick={() => saveSource(null)} className="px-1 py-2 text-xs text-slate-400">Clear site selection</button>}</div>
      </fieldset>}
      {environment && <div className="space-y-3 border-t border-slate-800 pt-4"><div><h3 className="text-sm font-medium text-white">{environment.site.name} · {environment.variables.length} variables</h3><p className="mt-1 text-xs text-slate-500">Names and access status only. Netlify-only secrets remain available to your worker.</p></div>{!environment.sharedVariablesAvailable && <p className="text-xs text-amber-200">This token cannot read shared team variables. The list includes site variables only.</p>}{environment.variables.length ? <ul className="divide-y divide-slate-800 rounded-md border border-slate-800">{environment.variables.map(variable => <li key={variable.key} className="flex flex-col justify-between gap-2 px-3 py-3 sm:flex-row sm:items-center"><div className="min-w-0"><p className="break-all font-mono text-xs text-slate-200">{variable.key}</p><p className="mt-1 text-[11px] text-slate-500">{variable.source === 'site' ? 'Site' : 'Shared team'} · {variable.scopes.join(', ')}</p></div><span className={`shrink-0 text-xs ${variable.availability === 'available' ? 'text-emerald-300' : 'text-slate-400'}`}>{availability[variable.availability]}</span></li>)}</ul> : <p className="text-xs text-slate-400">No environment variables were returned for this site.</p>}</div>}
    </div>
  </GlassPanel>;
}
