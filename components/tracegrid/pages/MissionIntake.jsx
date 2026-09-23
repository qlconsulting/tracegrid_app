'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { requestIntelligence, useWorkspace } from '@/components/tracegrid/WorkspaceProvider';
import { missionSchema } from '@/lib/tracegrid/intelligence-types';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import { MissionSkills } from '@/components/tracegrid/MissionSkills';
import { WorkspaceHistory } from '@/components/tracegrid/WorkspaceHistory';
import { MissionConsole, missionCommand } from '@/components/tracegrid/MissionConsole';
import { defaultMissionFeatures } from '@/lib/tracegrid/conductor/local-input';
import { featureIds } from '@/lib/tracegrid/conductor/contracts';
import { descriptorKeys } from '@/lib/tracegrid/intake/contracts';
import { sourceScopeGroups, sourceScopeExplanation } from '@/lib/tracegrid/source-governance';

const MissionIntake = () => {
  const router = useRouter();
  const { workspace, updateDraft, saveDraft, savePlan, resetWorkspace, ready, saving } = useWorkspace();
  const mission = workspace.draft;
  const confidence = mission.confidence;
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [runId, setRunId] = useState('');
  const [autoStart, setAutoStart] = useState(false);
  const [history, setHistory] = useState([]);
  const [preflight, setPreflight] = useState(null);
  const [intakeBusy, setIntakeBusy] = useState(false);
  const [intakeResult, setIntakeResult] = useState(null);
  const [referenceType, setReferenceType] = useState('text');
  const [referenceError, setReferenceError] = useState('');
  const [keywordText,setKeywordText]=useState((mission.keywords||[]).join(', '));
  const lastWorkspaceRevision=useRef(-1);
  useEffect(()=>{if(lastWorkspaceRevision.current===workspace.revision)return;lastWorkspaceRevision.current=workspace.revision;setKeywordText((workspace.draft.keywords||[]).join(', '));setIntakeResult(null);setError('');setReferenceError('');setReferenceType('text');},[workspace.revision,workspace.draft.keywords]);
  const detailLabels = {who:'Who',what:'What',when:'When',where:'Where',why:'Why'};
  const sourceScope = mission.sourceScope || { mode:'all', sources:[], explicit:false };
  const setSourceScope = value => updateField('sourceScope', value);
  const toggleSource = id => { const selected = sourceScope.sources.includes(id); const sources = selected ? sourceScope.sources.filter(item => item !== id) : [...sourceScope.sources, id]; setSourceScope({ mode:sources.length ? 'selected' : 'all', sources, explicit:true }); };
  const clearSourceScope = () => setSourceScope({ mode:'all', sources:[], explicit:false });
  const selectAllSources = () => setSourceScope({ mode:'all', sources:[], explicit:true });
  const setKeywords = value => {setKeywordText(value);updateField('keywords', [...new Set(value.split(',').map(item => item.trim()).filter(Boolean))]);};
  const hasDraft = Boolean(mission.name || mission.description || mission.supportingMaterial || mission.keywords?.length || mission.focus?.length || mission.sourceScope?.explicit || mission.intake?.qualificationId);
  useEffect(() => { setRunId(new URL(window.location.href).searchParams.get('run') || ''); }, []);
  useEffect(() => {
    if (runId) return;
    let cancelled = false;
    fetch('/api/missions', { cache: 'no-store' }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error?.message || 'Saved missions could not be loaded.'); if (!cancelled) { setHistory(data.missions); setPreflight(data.capabilities); } }).catch(failure => { if (!cancelled) setError(failure.message); });
    return () => { cancelled = true; };
  }, [runId]);
  const openRun = (id, start = false) => { setAutoStart(start); setRunId(id); window.history.replaceState(null, '', id ? `/mission?run=${encodeURIComponent(id)}` : '/mission'); };
  const updateField = (key, value) => updateDraft({ ...mission, [key]: value });

  const initializeCollection = async (event, planOnly = false) => {
    event.preventDefault();
    if (isGenerating || !ready) return;
    const parsed = missionSchema.safeParse(mission);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setError('');
    setIsGenerating(true);
    try {
      if (!planOnly && !mission.intake?.qualificationId) throw new Error('Review the grounded mission details before running the mission.');
      if (planOnly) {
        const plan = await requestIntelligence('plan', parsed.data);
        await savePlan(plan);
        toast.success('Plan ready. Collection has not started.');
        router.push('/planner');
      } else {
        await saveDraft();
        const started = await missionCommand({ action: 'start', requestId: crypto.randomUUID(), mission: parsed.data,revision:workspace.revision+1 });
        window.dispatchEvent(new Event('tracegrid-workspace-updated'));window.dispatchEvent(new Event('tracegrid-runtime-updated'));
        openRun(started.run.id, true);
      }
    } catch (failure) {
      setError(failure.name === 'TimeoutError' ? 'The response timed out. Check saved missions before starting again; an operation may already have been accepted.' : failure.message);
    } finally {
      setIsGenerating(false);
    }
  };

  if(!runId&&workspace.activeMissionId)return <div className="rounded-xl border border-slate-800 p-6"><h1 className="text-xl text-white">Active mission workspace</h1><p className="my-3 text-sm text-slate-400">Finish, cancel or reconcile the saved mission before starting a new one.</p><button onClick={()=>openRun(workspace.activeMissionId)} className="text-sm text-cyan-300">Open active mission</button></div>;
  if (runId) return <MissionConsole key={runId} runId={runId} autoStart={autoStart} onClose={() => openRun('')} />;

  return (
    <div className="max-w-4xl mx-auto">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold text-white mb-2">Mission Conductor</h1>
        <p className="text-slate-400 text-sm">Run a mission directly in TraceGrid. The Conductor selects agents and tools, applies individual AxiomForge specifications, and returns reviewed intelligence.</p></div>
        {hasDraft&&<button type="button" onClick={async()=>{try{await resetWorkspace();toast.success('New mission workspace ready.')}catch(failure){setError(failure.message)}}} disabled={!ready||saving||isGenerating} className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 disabled:opacity-50">New mission</button>}
      </header>
      <WorkspaceHistory />

      {history.length > 0 && <section className="mb-6 rounded-xl border border-slate-800 p-5"><h2 className="mb-3 font-medium text-white">Saved missions</h2><div className="space-y-2">{history.map(run => <button key={run.id} type="button" onClick={() => openRun(run.id)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 p-3 text-left"><span className="text-sm text-slate-200">{run.name}</span><span className="text-xs text-slate-400">{run.status} · {new Date(run.updatedAt).toLocaleString()}</span></button>)}</div></section>}
      {preflight?.blockers?.length > 0 && <div role="status" className="mb-5 rounded-lg border border-amber-500/30 p-4 text-sm text-amber-200">{preflight.blockers.map((blocker, index) => <p key={index}>{blocker}</p>)}</div>}
      <GlassPanel className="p-8">
        <form className="space-y-8" onSubmit={event => initializeCollection(event)}>
          {error && <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
          <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-medium text-white">Ground the request</h2><p className="mt-1 text-xs text-slate-400">TraceGrid needs a clear objective and at least three grounded details across Who, What, When, Where and Why.</p></div><button type="button" disabled={intakeBusy||!ready} onClick={async()=>{setIntakeBusy(true);setReferenceError('');try{const result=await fetch('/api/intake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'review',requestId:crypto.randomUUID(),mission})});const data=await result.json();if(!result.ok||data.status!=='completed')throw new Error(data.error||data.qualification?.answer||'The request still needs clarification.');setIntakeResult(data.qualification);updateDraft({...mission,intake:{...(mission.intake||{}),qualificationId:data.id}});toast.success(data.qualification?.ready?'Request grounded.':'Add the requested clarifications.');}catch(failure){setReferenceError(failure.message)}finally{setIntakeBusy(false)}}} className="rounded-lg bg-cyan-600 px-4 py-2 text-sm text-white disabled:opacity-50">{intakeBusy?'Reviewing…':'Review request'}</button></div>
            <div className="grid gap-3 md:grid-cols-2">{descriptorKeys.map(key=><label key={key} className="text-xs uppercase tracking-wide text-slate-400">{detailLabels[key]}<input aria-label={detailLabels[key]} value={mission.intake?.details?.[key]||''} onChange={event=>updateField('intake',{...(mission.intake||{}),details:{...(mission.intake?.details||{}),[key]:event.target.value},qualificationId:undefined})} placeholder="Optional explicit detail" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2 text-sm normal-case tracking-normal text-white" /></label>)}</div>
            {intakeResult&&<div className="mt-4 rounded-lg border border-slate-700 p-3 text-sm text-slate-300"><p>{intakeResult.answer}</p>{intakeResult.clarifications?.map(item=><p key={item} className="mt-1 text-amber-200">{item}</p>)}</div>}
            {referenceError&&<p role="alert" className="mt-3 text-sm text-red-300">{referenceError}</p>}
            <div className="mt-5 border-t border-slate-700/70 pt-4"><div className="mb-3 flex flex-wrap gap-2">{['text','url','file'].map(type=><button key={type} type="button" onClick={()=>setReferenceType(type)} className={`rounded-md border px-3 py-1.5 text-xs ${referenceType===type?'border-cyan-400 text-cyan-200':'border-slate-700 text-slate-400'}`}>{type==='text'?'Paste text':type==='url'?'Public URL':'Upload file'}</button>)}</div>{referenceType==='text'&&<textarea aria-label="Reference text" value={mission.supportingMaterial||''} onChange={event=>updateField('supportingMaterial',event.target.value)} maxLength={60000} rows={4} className="w-full rounded-lg border border-slate-700 bg-slate-900/60 p-3 text-sm text-white" placeholder="Paste public reference text (20–60,000 characters)." />}{referenceType==='url'&&<div className="flex gap-2"><input aria-label="Public reference URL" value={mission.contentSource?.url||''} onChange={event=>updateField('contentSource',{name:event.target.value,kind:'url',url:event.target.value,text:'Pending public retrieval',inputPurpose:'source-material'})} className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2 text-sm text-white" placeholder="https://example.org/public-page" /><button type="button" disabled={intakeBusy||!mission.contentSource?.url} onClick={async()=>{setIntakeBusy(true);try{const response=await fetch('/api/intake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'source-url',requestId:crypto.randomUUID(),url:mission.contentSource.url})});const data=await response.json();if(!response.ok)throw new Error(data.error||data.recovery?.blockers?.[0]);updateDraft({...mission,contentSource:data.source,supportingMaterial:data.source.text});toast.success('Reference loaded into the draft.')}catch(failure){setReferenceError(failure.message)}finally{setIntakeBusy(false)}}} className="rounded-lg border border-cyan-500/30 px-3 py-2 text-sm text-cyan-200 disabled:opacity-50">{intakeBusy?'Loading…':'Load reference'}</button></div>}{referenceType==='file'&&<input aria-label="Reference file" type="file" accept=".pdf,.docx,.pptx,.txt,.md,.csv" onChange={async event=>{const file=event.target.files?.[0];if(!file)return;setIntakeBusy(true);try{const body=new FormData();body.append('file',file);const response=await fetch('/api/intake',{method:'POST',body});const data=await response.json();if(!response.ok)throw new Error(data.error);updateDraft({...mission,contentSource:data.source,supportingMaterial:data.source.text});toast.success('Reference extracted into the draft.')}catch(failure){setReferenceError(failure.message)}finally{setIntakeBusy(false)}}} className="block w-full text-sm text-slate-300" />}</div>
            <label className="mt-4 flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={Boolean(mission.intake?.axiomEnabled)} onChange={event=>updateField('intake',{...(mission.intake||{}),axiomEnabled:event.target.checked,qualificationId:undefined,prompt:undefined})} />Generate optional AxiomForge master prompt, task and rubric</label>{mission.intake?.axiomEnabled&&<button type="button" disabled={!mission.intake?.qualificationId||intakeBusy} onClick={async()=>{setIntakeBusy(true);try{const response=await fetch('/api/intake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'prompt',requestId:crypto.randomUUID(),mission})});const data=await response.json();if(!response.ok||data.status!=='completed'||!data.prompt)throw new Error(data.error||'AxiomForge did not return a prompt artifact.');updateDraft({...mission,intake:{...(mission.intake||{}),qualificationId:data.id,prompt:data.prompt}});toast.success('AxiomForge prompt ready.')}catch(failure){setReferenceError(failure.message)}finally{setIntakeBusy(false)}}} className="mt-3 rounded-lg border border-violet-400/30 px-3 py-2 text-sm text-violet-200">Generate AxiomForge prompt</button>}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4 md:col-span-2">
              <label className="block text-sm font-medium text-slate-300">Mission Name</label>
              <input type="text" aria-label="Mission Name" maxLength={160} value={mission.name} onChange={(event) => updateField('name', event.target.value)} className="w-full bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-hidden focus:border-cyan-500 transition-colors" placeholder="Enter a mission name" />
            </div>

            <div className="space-y-4 md:col-span-2">
              <label className="block text-sm font-medium text-slate-300">Mission Description</label>
              <textarea aria-label="Mission Description" maxLength={6000} value={mission.description} onChange={(event) => updateField('description', event.target.value)} className="w-full h-32 bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-3 text-white focus:outline-hidden focus:border-cyan-500 transition-colors" placeholder="Define objective boundaries and specific intelligence requirements..." />
            </div>

            <div className="space-y-4">
              <label className="block text-sm font-medium text-slate-300">Priority Level</label>
              <select aria-label="Priority Level" value={mission.priority} onChange={(event) => updateField('priority', event.target.value)} className="w-full bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-hidden focus:border-cyan-500 appearance-none">
                <option>Low</option>
                <option>Medium</option>
                <option>High</option>
                <option>Critical</option>
              </select>
            </div>

            <div className="space-y-4">
              <label className="block text-sm font-medium text-slate-300">Time Window</label>
              <div className="flex gap-2">
                <input type="date" aria-label="Start date" value={mission.startDate} onChange={(event) => updateField('startDate', event.target.value)} className="w-full bg-slate-900/50 border border-slate-700 rounded-lg px-3 py-2.5 text-slate-300 focus:outline-hidden focus:border-cyan-500" />
                <span className="flex items-center text-slate-500">to</span>
                <input type="date" aria-label="End date" value={mission.endDate} min={mission.startDate || undefined} onChange={(event) => updateField('endDate', event.target.value)} className="w-full bg-slate-900/50 border border-slate-700 rounded-lg px-3 py-2.5 text-slate-300 focus:outline-hidden focus:border-cyan-500" />
              </div>
            </div>

            <div className="space-y-4 md:col-span-2">
              <label className="block text-sm font-medium text-slate-300">Collection Focus</label>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {['News', 'Social Media', 'Government', 'Corporate', 'Academic', 'Dark Web', 'Documents', 'Images'].map(type => (
                  <label key={type} className="flex items-center gap-2 p-3 rounded-lg border border-slate-700/50 bg-slate-800/30 cursor-pointer hover:bg-slate-800/80 transition-colors">
                    <input type="checkbox" checked={mission.focus.includes(type)} onChange={(event) => updateField('focus', event.target.checked ? [...mission.focus, type] : mission.focus.filter((item) => item !== type))} className="rounded-sm border-slate-600 text-cyan-500 focus:ring-cyan-500/50 bg-slate-900" />
                    <span className="text-sm text-slate-300">{type}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-4 md:col-span-2 rounded-xl border border-slate-700/70 bg-slate-900/30 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><label className="block text-sm font-medium text-slate-300">Source Scope</label><p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">{sourceScopeExplanation}</p></div><div className="flex gap-2"><button type="button" onClick={selectAllSources} className={`rounded-md border px-3 py-1.5 text-xs ${sourceScope.mode==='all'&&sourceScope.explicit?'border-cyan-400 text-cyan-200':'border-slate-700 text-slate-400'}`}>All Sources</button><button type="button" onClick={clearSourceScope} className="rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-400">Clear Sources</button></div></div>
              <p className="text-xs text-slate-500">{sourceScope.mode==='selected'?`${sourceScope.sources.length} source categories selected.`:sourceScope.explicit?'All authorized and available source categories will be considered.':'No user preference; the Conductor will use authorized and available sources appropriate to the mission.'}</p>
              <div className="grid gap-5 md:grid-cols-2">{sourceScopeGroups.map(group=><fieldset key={group.id}><legend className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">{group.label}</legend><div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{group.items.map(([id,label])=><label key={id} className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={sourceScope.sources.includes(id)} onChange={()=>toggleSource(id)} className="rounded-sm border-slate-600 bg-slate-950 text-cyan-500" />{label}</label>)}</div></fieldset>)}</div>
            </div>

            <div className="space-y-4 md:col-span-2">
              <label className="flex items-center justify-between text-sm font-medium text-slate-300">
                Required Confidence Threshold
                <span className="text-cyan-400 font-bold">{confidence}%</span>
              </label>
              <input
                type="range" min="50" max="100"
                aria-label="Required Confidence Threshold"
                value={confidence} onChange={(event) => updateField('confidence', Number(event.target.value))}
                className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
              />
              <div className="flex justify-between text-xs text-slate-500">
                <span>Broader Net (50%)</span>
                <span>High Certainty (100%)</span>
              </div>
            </div>
            <div className="space-y-2 md:col-span-2"><label className="block text-sm font-medium text-slate-300">Optional keyword search</label><input aria-label="Optional keyword search" value={keywordText} onChange={event=>setKeywords(event.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900/50 px-4 py-2.5 text-white" placeholder="Enter keywords separated by commas" /><p className="text-xs text-slate-500">Keywords guide authorized source searches and remain separate from evidence validation.</p></div>
          </div>

          <div className="space-y-5">
            <label className="block text-sm text-slate-300">Output language<select aria-label="Output language" value={mission.outputLanguage?.mode==='translated'?mission.outputLanguage.language:'original'} onChange={event=>updateField('outputLanguage',{mode:event.target.value==='original'?'original':'translated',language:event.target.value==='original'?'en':event.target.value})} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 p-3"><option value="original">Original language</option><option value="en">Translated · English</option><option value="es">Translated · Spanish</option><option value="fr">Translated · French</option><option value="ar">Translated · Arabic</option></select><span className="mt-1 block text-xs text-slate-500">Original quotations are preserved. Translated execution requires a reviewed translation integration.</span></label>
            <label className="block text-sm text-slate-300">Time zone<input aria-label="Mission time zone" value={mission.timeZone || 'America/Los_Angeles'} onChange={event => updateField('timeZone', event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900/50 px-4 py-2.5 text-white" /><span className="mt-1 block text-xs text-slate-500">Calendar dates use this time zone, including daylight saving time.</span></label>
            <fieldset><legend className="mb-3 text-sm font-medium text-slate-300">Requested intelligence outputs</legend><div className="grid grid-cols-2 gap-3 md:grid-cols-3">{featureIds.filter(id => id !== 'export').map(id => <label key={id} className="flex items-center gap-2 rounded-lg border border-slate-700/50 p-3 text-sm capitalize text-slate-300"><input type="checkbox" checked={Boolean((mission.features || defaultMissionFeatures)[id])} onChange={event => updateField('features', { ...(mission.features || defaultMissionFeatures), [id]: event.target.checked })} />{id}</label>)}</div></fieldset>
            <label className="block text-sm text-slate-300">Supporting material <span className="text-slate-500">(optional)</span><textarea aria-label="Supporting material" value={mission.supportingMaterial || ''} onChange={event => updateField('supportingMaterial', event.target.value)} maxLength={60000} rows={4} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900/50 px-4 py-3 text-white" placeholder="Source text or context for the agents. Supporting material is not a substitute for collected evidence." /></label>
          </div>

          <MissionSkills value={mission.skillAssignments} onChange={value => updateField('skillAssignments', value)} disabled={!ready || isGenerating || saving} />

          <div className="pt-6 border-t border-slate-700/50 flex flex-wrap items-center justify-end gap-4">
            <p className="mr-auto max-w-xs text-xs text-slate-500">TraceGrid intelligence can prepare a plan and optional AxiomForge prompt. Tools are assigned per mission; write or unknown effects pause for exact approval.</p>
            <button type="button" disabled={!ready || saving || isGenerating} onClick={async () => { try { await saveDraft(); toast.success('Draft saved to TraceGrid.'); } catch (failure) { setError(failure.message); } }} className="px-6 py-2.5 rounded-lg font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors">
              Save Draft
            </button>
            <button type="button" disabled={isGenerating || saving || !ready} onClick={event => initializeCollection(event, true)} className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300 disabled:opacity-50">Generate plan only</button>
            <button type="submit" disabled={isGenerating || saving || !ready} className="px-6 py-2.5 rounded-lg font-medium bg-cyan-600 hover:bg-cyan-500 text-white shadow-[0_0_15px_rgba(139,92,246,0.3)] transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-wait">
              <SafeIcon name={isGenerating ? 'Loader' : 'Play'} size={16} className={isGenerating ? 'animate-spin' : ''} />
              {isGenerating ? 'Preparing mission…' : 'Run mission'}
            </button>
          </div>
        </form>
      </GlassPanel>
    </div>
  );
};

export default MissionIntake;
