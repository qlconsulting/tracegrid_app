'use client';
import React,{useEffect,useRef,useState} from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight,Cpu,Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { requestIntelligence,useWorkspace } from '@/components/tracegrid/WorkspaceProvider';
import { missionSchema } from '@/lib/tracegrid/intelligence-types';
import { WorkspaceHistory } from '@/components/tracegrid/WorkspaceHistory';
import { MissionConsole,missionCommand } from '@/components/tracegrid/MissionConsole';
import { GroundedRequest } from '@/components/tracegrid/GroundedRequest';
import { FeatureScope } from '@/components/tracegrid/intake/FeatureScope';
import { MissionSettings } from '@/components/tracegrid/intake/MissionSettings';
import { SourceScope } from '@/components/tracegrid/intake/SourceScope';
import { prefillFields } from '@/lib/tracegrid/intake/prefill-contracts';
import { missionRequestText } from '@/lib/tracegrid/intake/qualification';
import { missionReadinessErrors } from '@/lib/tracegrid/intake/draft';

export default function MissionIntake(){
 const router=useRouter();const {workspace,updateDraft,saveDraft,savePlan,resetWorkspace,ready,saving}=useWorkspace();const mission=workspace.draft;
 const [pendingSubmission,setPendingSubmission]=useState(false);
 const [isGenerating,setIsGenerating]=useState(false),[error,setError]=useState(''),[showRequirements,setShowRequirements]=useState(false);
 const [runId,setRunId]=useState(''),[autoStart,setAutoStart]=useState(false),[history,setHistory]=useState([]),[preflight,setPreflight]=useState(null),[intakeBusy,setIntakeBusy]=useState(false);
 const [keywordText,setKeywordText]=useState((mission.keywords||[]).join(', '));
 const preparation=useRef(null),launching=useRef(false),pendingStart=useRef(null),lastWorkspaceRevision=useRef(-1);
 const keywordValues=JSON.stringify(mission.keywords||[]);
 useEffect(()=>{setKeywordText(JSON.parse(keywordValues).join(', '));},[keywordValues]);
 useEffect(()=>{if(lastWorkspaceRevision.current===workspace.revision)return;lastWorkspaceRevision.current=workspace.revision;setError('');},[workspace.revision]);
 useEffect(()=>{setRunId(new URL(window.location.href).searchParams.get('run')||'');},[]);
 useEffect(()=>{if(runId)return;let cancelled=false;fetch('/api/missions',{cache:'no-store'}).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error?.message||'Saved missions could not be loaded.');if(!cancelled){setHistory(data.missions);setPreflight(data.capabilities);}}).catch(failure=>{if(!cancelled)setError(failure.message);});return()=>{cancelled=true;};},[runId]);
 const openRun=(id,start=false)=>{setAutoStart(start);setRunId(id);window.history.replaceState(null,'',id?`/mission?run=${encodeURIComponent(id)}`:'/mission');};
 const updateField=(key,value)=>updateDraft(current=>({...current,[key]:value,...(prefillFields.includes(key)?{intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,humanFields:[...new Set([...(current.intake?.humanFields||[]),key])]}}:{})}));
 const setKeywords=value=>{setKeywordText(value);updateField('keywords',[...new Set(value.split(',').map(item=>item.trim()).filter(Boolean))]);};
 const hasDraft=Boolean(mission.name||mission.description||mission.supportingMaterial||mission.keywords?.length||mission.focus?.length||mission.sourceScope?.explicit||mission.intake);
 const requirements=missionReadinessErrors(mission);
 async function initializeCollection(event,planOnly=false){
  event.preventDefault();if(launching.current||intakeBusy||saving||!ready)return;setShowRequirements(true);setError('');
  if(requirements.length&&!pendingStart.current)return;
  launching.current=true;setIsGenerating(true);
  try{
   if(planOnly){const parsed=missionSchema.parse(mission.intake?{...mission,description:missionRequestText(mission)}:mission);const plan=await requestIntelligence('plan',parsed);await savePlan(plan);toast.success('Plan ready. Collection has not started.');router.push('/planner');return;}
   const checkingPrevious=Boolean(pendingStart.current);
   if(!pendingStart.current){const prepared=await preparation.current.prepare();const issues=missionReadinessErrors(prepared);if(issues.length)throw new Error(issues.join(' '));const parsed=missionSchema.parse(prepared);updateDraft(parsed,'system');await saveDraft();pendingStart.current={action:'start',requestId:crypto.randomUUID(),mission:parsed,revision:workspace.revision+1};setPendingSubmission(true);}
   const started=await missionCommand(pendingStart.current);pendingStart.current=null;setPendingSubmission(false);
   window.dispatchEvent(new Event('tracegrid-workspace-updated'));window.dispatchEvent(new Event('tracegrid-runtime-updated'));openRun(started.run.id,!checkingPrevious);
  }catch(failure){setError(pendingStart.current?'Submission could not be confirmed. Check the original submission or open its saved mission; a second mission will not be created. '+failure.message:failure.message);}
  finally{launching.current=false;setIsGenerating(false);}
 }
 if(!runId&&workspace.activeMissionId)return <div className="rounded-xl border border-slate-800 p-6"><h1 className="text-xl text-white">Active mission workspace</h1><p className="my-3 text-sm text-slate-400">Finish, cancel or reconcile the saved mission before starting a new one.</p><button onClick={()=>openRun(workspace.activeMissionId)} className="text-sm text-violet-300">Open active mission</button></div>;
 if(runId)return <MissionConsole key={runId} runId={runId} autoStart={autoStart} onClose={()=>openRun('')}/>;
 return <div className="mx-auto max-w-5xl space-y-6">
  <header className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="mb-2 text-2xl font-bold text-white">Mission Conductor</h1><p className="text-sm text-slate-400">Run a mission directly in TraceGrid. The Conductor selects agents and tools, applies individual AxiomForge specifications, and returns reviewed intelligence.</p></div>{hasDraft&&<button type="button" onClick={async()=>{try{await resetWorkspace();pendingStart.current=null;setPendingSubmission(false);setShowRequirements(false);toast.success('New mission workspace ready.');}catch(failure){setError(failure.message);}}} disabled={!ready||saving||isGenerating||intakeBusy} className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 disabled:opacity-50">New mission</button>}</header>
  <WorkspaceHistory/>
  {history.length>0&&<section className="rounded-3xl border border-slate-700/50 bg-slate-950/40 p-5"><h2 className="mb-3 font-medium text-white">Saved missions</h2><div className="space-y-2">{history.map(run=><button key={run.id} type="button" onClick={()=>openRun(run.id)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 p-3 text-left"><span className="text-sm text-slate-200">{run.name}</span><span className="text-xs text-slate-400">{run.status} · {new Date(run.updatedAt).toLocaleString()}</span></button>)}</div></section>}
  {preflight?.blockers?.length>0&&<div role="status" className="rounded-xl border border-amber-500/30 p-4 text-sm text-amber-200">{preflight.blockers.map((blocker,index)=><p key={index}>{blocker}</p>)}</div>}
  <form onSubmit={initializeCollection}>
   <fieldset disabled={saving||isGenerating||!ready} className="min-w-0 space-y-6">
    <GroundedRequest ref={preparation} disabled={isGenerating||saving} onBusyChange={setIntakeBusy}/>
    <FeatureScope mission={mission} onChange={features=>updateField('features',features)}/>
    <MissionSettings mission={mission} updateField={updateField} updateDraft={updateDraft} keywordText={keywordText} setKeywords={setKeywords}/>
    <SourceScope/>
    <div className="flex flex-wrap items-center justify-between gap-4 p-2"><div className="flex items-center gap-3"><Cpu className="h-4 w-4 text-violet-400/50"/><span className="text-[10px] font-black uppercase tracking-widest text-slate-500">TraceGrid Intelligence</span></div><div className="flex flex-wrap items-center gap-3"><button type="button" disabled={!ready||saving||isGenerating||intakeBusy} onClick={async()=>{try{await saveDraft();toast.success('Draft saved to TraceGrid.');}catch(failure){setError(failure.message);}}} className="rounded-lg px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50">Save Draft</button><button type="button" disabled={isGenerating||intakeBusy||saving||!ready||pendingSubmission} onClick={event=>initializeCollection(event,true)} className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300 disabled:opacity-50">Generate plan only</button><button type="submit" disabled={isGenerating||intakeBusy||saving||!ready} aria-busy={isGenerating} aria-describedby="mission-readiness" className="group flex items-center gap-3 rounded-xl bg-violet-600 px-8 py-4 font-black text-white transition-colors hover:bg-violet-500 disabled:cursor-wait disabled:opacity-50"><span className="text-xs uppercase tracking-[0.2em]">{isGenerating?'Checking mission request…':pendingSubmission?'Check original submission':'Run mission'}</span>{isGenerating?<Loader2 className="h-4 w-4 animate-spin"/>:<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1"/>}</button></div></div>
   </fieldset>
   <div id="mission-readiness" aria-live="polite" className={`mt-6 space-y-3 rounded-xl border p-4 text-xs leading-relaxed ${error||showRequirements&&requirements.length?'border-amber-500/25 bg-amber-500/5 text-amber-200':'border-slate-700/50 text-slate-400'}`}>
    {error&&<p role="alert">{error}</p>}{showRequirements&&requirements.length>0&&<div role="alert"><p className="font-semibold">Complete these mission requirements:</p><ul className="mt-2 list-disc space-y-1 pl-5">{requirements.map(message=><li key={message}>{message}</li>)}</ul></div>}
    <p>{isGenerating?'Checking your current objective, source, and scope before native submission. Your inputs are preserved.':intakeBusy?'Your source or request is being prepared. You can keep writing while automatic review completes.':'Click Run mission to check the current request and optional AxiomForge prompt, then start in TraceGrid. A mission name, description, collection focus, analytical output, clear objective and three grounded descriptors are required. Save Draft preserves your work; Generate plan only does not collect evidence.'}</p>
   </div>
  </form>
 </div>;
}
