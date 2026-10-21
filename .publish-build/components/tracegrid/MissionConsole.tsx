'use client';
import { MissionQuestions } from './MissionQuestions';
import { PlanRefinements } from './PlanRefinements';
import { pendingPlanDiscussion } from '@/lib/tracegrid/conductor/plan-discussion-state';
import { agentConcept } from '@/lib/tracegrid/conductor/plan-brief';
import { ConductorConfiguration } from './ConductorConfiguration';
import { MissionPreparationProgress } from './MissionPreparationProgress';
import { RenderedToolResult } from './RenderedToolResult';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, LoaderCircle, Play, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { MissionReport } from './MissionReport';
import type { MissionView } from '@/lib/tracegrid/conductor/interactive';
import { missionStatusMessage } from '@/lib/tracegrid/conductor/public-status';
import { hasReviewedMissionResult } from '@/lib/tracegrid/conductor/outcome';
import { MissionCancelControl } from './MissionCancelControl';
import { missionCommand } from './mission-command';
import { readApiJson } from '@/lib/tracegrid/api-response';
export { missionCommand } from './mission-command';
const panel='rounded-xl border border-slate-800 bg-slate-950/30 p-5';
// The server continues preparation; the page offers to continue it only when saved progress has not moved for this long.
const PREPARATION_STALL_MS=90000;
export function MissionConsole({runId,autoStart=false,onClose,closeLabel='Mission intake'}:{runId:string;autoStart?:boolean;onClose:()=>void;closeLabel?:string}) {
  const [view,setView]=useState<MissionView|null>(null);const [error,setError]=useState('');const [driving,setDriving]=useState(false);const [clarification,setClarification]=useState('');
  const [closure,setClosure]=useState(''),[closureStatus,setClosureStatus]=useState<'blocked'|'conditional'|'escalated'>('escalated');
  const [checkedAt,setCheckedAt]=useState(0);const stalledSince=view&&checkedAt-Date.parse(view.run.updatedAt)>=PREPARATION_STALL_MS?view.run.updatedAt:null;
  const alive=useRef(true);const running=useRef(false);const stopRequested=useRef(false);const started=useRef(false);const notified=useRef(false);
  const accept=useCallback((next:MissionView)=>{if(alive.current)setView(current=>current&&(current.run.updatedAt>next.run.updatedAt||current.run.updatedAt===next.run.updatedAt&&(current.execution==='terminal'&&next.execution!=='terminal'||current.cancellation&&!next.cancellation))?current:next);},[]);
  const refresh=useCallback(async()=>{
    const response=await fetch(`/api/missions?runId=${encodeURIComponent(runId)}`,{cache:'no-store',signal:AbortSignal.timeout(20000)});
    const next=await readApiJson<MissionView>(response,'Live mission status is unavailable.');accept(next);return next;
  },[runId,accept]);
  const drive=useCallback(async()=>{
    if(running.current)return;running.current=true;stopRequested.current=false;setDriving(true);setError('');
    try {
      let next=await refresh();
      // Preparation keeps going while a step is still saving on the server, including after the browser stops waiting for its reply.
      while(alive.current&&!stopRequested.current&&!next.planReview?.accepted&&(next.execution==='ready'||next.execution==='running'&&Boolean(next.preparation))) {
        if(next.execution==='running'){await new Promise(resolve=>setTimeout(resolve,3000));next=await refresh();continue;}
        try{next=await missionCommand({action:'advance',runId,commandId:crypto.randomUUID()});accept(next);}
        catch(failure){if(!(failure instanceof DOMException&&failure.name==='TimeoutError'))throw failure;next=await refresh();}
      }
      if(alive.current&&hasReviewedMissionResult(next.run)&&!notified.current){notified.current=true;toast.success('Mission completed. Reviewed intelligence is ready below.');}
      window.dispatchEvent(new Event('tracegrid-runtime-updated'));window.dispatchEvent(new Event('tracegrid-workspace-updated'));
    }catch(failure){if(alive.current)setError(`${failure instanceof Error?failure.message:'Execution could not be confirmed.'} Saved status will continue to refresh. Reconcile an interrupted operation before launching another mission.`);}
    finally{running.current=false;if(alive.current)setDriving(false);}
  },[runId,refresh,accept]);
  useEffect(()=>{
    alive.current=true;let stopped=false;let timer:ReturnType<typeof setTimeout>|undefined;
    const poll=async()=>{let again=true;try{const next=await refresh();setCheckedAt(Date.now());again=Boolean((next.planReview?.accepted||next.preparation&&next.preparation.phase!=='approval')&&!next.lifecycle?.ended&&next.execution!=='terminal')||next.execution==='running'||next.execution==='cancelling'&&!next.canReconcile&&next.run.status!=='indeterminate'||next.learning?.status==='running'||running.current;}catch(failure){if(!stopped)setError(failure instanceof Error?failure.message:'Live updates are temporarily unavailable.');}finally{if(!stopped&&again)timer=setTimeout(poll,3000);}};
    const changed=()=>{void refresh().catch(failure=>setError(failure.message));};window.addEventListener('tracegrid-mission-updated',changed);
    void poll();return()=>{stopped=true;alive.current=false;clearTimeout(timer);window.removeEventListener('tracegrid-mission-updated',changed);};
  },[refresh,driving,view?.execution]);
  useEffect(()=>{if(autoStart&&!started.current){started.current=true;void refresh().catch(()=>undefined);}},[autoStart,refresh]);
  useEffect(()=>{if(view?.lifecycle?.workspaceResetAt){window.dispatchEvent(new Event('tracegrid-workspace-updated'));window.dispatchEvent(new Event('tracegrid-runtime-updated'));}},[view?.lifecycle?.workspaceResetAt]);
  async function acceptPlan(){
    if(!view?.planReview||view.planReview.accepted||running.current)return;setDriving(true);setError('');
    try{accept(await missionCommand({action:'accept-plan',runId,commandId:crypto.randomUUID(),revision:view.planReview.revision,digest:view.planReview.digest,accepted:true}));window.dispatchEvent(new Event('tracegrid-runtime-updated'));}
    catch(failure){setError(failure instanceof Error?failure.message:'Plan acceptance could not be confirmed.');}
    finally{setDriving(false);}
  }
  async function approveRefinement(refinementId:string){
    if(!view?.planReview?.accepted||running.current)return;setDriving(true);setError('');
    try{accept(await missionCommand({action:'approve-refinement',runId,commandId:crypto.randomUUID(),refinementId}));}
    catch(failure){setError(failure instanceof Error?failure.message:'The refinement could not be applied.');}
    finally{setDriving(false);}
  }
  async function clarifyPlan(){
    if(!view?.planReview?.accepted||running.current||clarification.trim().length<1)return;setDriving(true);setError('');
    try{accept(await missionCommand({action:'clarify-plan',runId,commandId:crypto.randomUUID(),message:clarification.trim()}));setClarification('');}
    catch(failure){setError(failure instanceof Error?failure.message:'The scope clarification could not be applied.');}
    finally{setDriving(false);}
  }
  async function ignoreRefinements(){
    if(!view?.planReview?.accepted||running.current)return;setDriving(true);setError('');
    try{accept(await missionCommand({action:'ignore-refinements',runId,commandId:crypto.randomUUID()}));}
    catch(failure){setError(failure instanceof Error?failure.message:'The gaps could not be left disclosed.');}
    finally{setDriving(false);}
  }
  async function retryLearning(){if(running.current)return;setDriving(true);setError('');try{accept(await missionCommand({action:'review-learning',runId}));await drive();}catch(failure){setError(failure instanceof Error?failure.message:'Learning review could not be confirmed.');}finally{setDriving(false);}}
  async function approve() {
    if(!view?.approval||running.current)return;setDriving(true);setError('');
    try {accept(await missionCommand({action:'approve',runId,taskId:view.approval.taskId,digest:view.approval.digest,approved:true}));await drive();}
    catch(failure){setError(failure instanceof Error?failure.message:'Approval could not be recorded.');}
    finally{setDriving(false);}
  }
  async function resumeDefinitions(){
    if(!view||running.current)return;setDriving(true);setError('');
    try{accept(await missionCommand({action:'resume-definitions',runId,commandId:crypto.randomUUID(),revision:view.workspaceRevision}));await drive();}
    catch(failure){setError(failure instanceof Error?failure.message:'Accepted definitions could not be resumed.');}
    finally{setDriving(false);}
  }
  async function replan() {
    if(running.current)return;setDriving(true);setError('');
    try {accept(await missionCommand({action:'replan',runId,commandId:crypto.randomUUID()}));await drive();}
    catch(failure){setError(failure instanceof Error?failure.message:'The planning revision could not be confirmed.');}
    finally{setDriving(false);}
  }
  async function reconcile(){if(running.current)return;setDriving(true);try{accept(await missionCommand({action:'reconcile',runId,reason:closure}));setError('');window.dispatchEvent(new Event('tracegrid-workspace-updated'));}catch(failure){setError(failure instanceof Error?failure.message:'The expired mission could not be reconciled.');}finally{setDriving(false);}}
  async function conclude(){if(running.current)return;setDriving(true);setError('');try{accept(await missionCommand({action:'conclude',runId,status:closureStatus,reason:closure}));window.dispatchEvent(new Event('tracegrid-workspace-updated'));window.dispatchEvent(new Event('tracegrid-runtime-updated'));}catch(failure){setError(failure instanceof Error?failure.message:'The mission outcome could not be saved.');}finally{setDriving(false);}}
  if(!view)return <div className={panel}>{autoStart?<MissionPreparationProgress phase="conductor" detail="Your mission is saved. Loading preparation status…"/>:<p role="status" className="text-sm text-slate-300">Loading the saved mission…</p>}{error&&<p role="alert" className="mt-3 text-sm text-amber-300">{error}</p>}<button onClick={onClose} className="mt-4 text-sm text-cyan-300">Back to mission intake</button></div>;
  const complete=hasReviewedMissionResult(view.run);
  const active=view.execution==='running'||driving||Boolean(view.planReview?.accepted&&view.execution==='ready');
  return <div className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="mb-1 text-xs text-purple-300">Mission Conductor · {view.origin}</p><h1 className="text-2xl font-semibold text-white">{view.name}</h1><p role="status" className="mt-2 flex items-center gap-2 text-sm text-slate-400">{active&&<LoaderCircle size={15} className="animate-spin"/>}{complete?'Completed · reviewed intelligence available':view.execution==='cancelling'?'Cancellation requested · preserving the current outcome':view.run.status==='completed'?'Completion could not be verified':view.execution==='conductor-configuration'?'Waiting for your Conductor configuration':view.execution==='plan-review'?'Planning · waiting for human plan review':view.execution==='approval'?'Awaiting exact task approval':view.execution==='ready'&&!driving?(view.planReview?.accepted?'Queued for the next mission step':'Ready for mission preparation'):view.run.status}</p></div><button onClick={onClose} disabled={driving} className="text-sm text-slate-400 disabled:opacity-50">{closeLabel}</button></header>
    {view.preparation&&<MissionPreparationProgress {...view.preparation} detail={view.preparation.detail?missionStatusMessage(view.preparation.detail,view.canResumePreparation):undefined} paused={view.execution==='terminal'||view.execution==='cancelling'||view.execution==='ready'&&!active}/>}
    {view.specificationSetup&&view.specificationSetup.status!=='accepted'&&!view.lifecycle?.ended&&!view.cancellation&&<ConductorConfiguration view={view} onSaved={accept} onStandard={drive} refresh={refresh}/>}
    {view.learning&&view.learning.status!=='legacy'&&<section aria-label="Conductor learning" className={panel}><p role="status" className="text-sm text-slate-300">{view.learning.status==='deferred'?'Learning for all agents runs after this mission ends. No mission stage waits on it.':view.learning.status==='pending'?'This mission has ended. Learning for all agents has not finished yet.':view.learning.status==='running'?'Learning for all agents is running now that this mission has ended.':view.learning.status==='completed'?'This mission ended with learning for all agents.':'Learning for all agents needs attention. The mission result is saved.'}</p>{['pending','failed','indeterminate'].includes(view.learning.status)&&view.lifecycle?.ended&&<button disabled={active} onClick={()=>void retryLearning()} className="mt-3 text-sm text-violet-300 underline disabled:opacity-50">Retry learning</button>}</section>}
    {error&&<p role="alert" className="rounded-lg border border-amber-500/30 p-4 text-sm text-amber-200">{error}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <MissionCancelControl view={view} onRequested={()=>{stopRequested.current=true;}} onSaved={accept}/>
      {view.canResumeDefinitions&&<button disabled={driving} onClick={()=>void resumeDefinitions()} className="rounded-lg border border-violet-500/40 px-3 py-2 text-sm text-violet-300 disabled:opacity-50">Resume accepted mission</button>}
      {view.canReplan&&<button disabled={driving} onClick={()=>void replan()} className="rounded-lg border border-cyan-500/40 px-3 py-2 text-sm text-cyan-300 disabled:opacity-50">{view.canResumePreparation?'Resume mission preparation':view.canResumePlanning?'Resume saved planning':'Revise collection plan'}</button>}
      {view.execution==='ready'&&!view.planReview?.accepted&&stalledSince&&<button onClick={()=>void drive()} disabled={driving} className="flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm text-white disabled:opacity-50"><Play size={15}/>{driving?'Preparing mission…':'Continue preparation'}</button>}{view.execution==='ready'&&!view.planReview?.accepted&&stalledSince&&<p className="w-full text-xs text-amber-200">The server has not continued preparation since {new Date(stalledSince).toLocaleTimeString()}. You can continue it from this page.</p>}
      <button onClick={()=>void refresh().catch(failure=>setError(failure.message))} className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300"><RefreshCw size={14}/>Refresh status</button>
    </div>
    {view.planReview?.accepted&&<MissionQuestions view={view} onSaved={accept}/>}
    {view.execution==='cancelling'&&<p role="status" className="rounded-lg border border-amber-500/30 p-4 text-sm leading-6 text-amber-200">Cancellation is saved. No further execution steps will start. The current step must save its outcome before this mission closes. If an operation was interrupted, use the reconciliation controls when its outcome is known. Evidence and history will be retained.</p>}
    {view.execution==='plan-review'&&view.planReview&&!view.planReview.accepted&&<section aria-label="Collection plan" className="space-y-4 rounded-xl border border-violet-500/30 bg-violet-500/5 p-5"><h2 className="font-medium text-white">Collection plan</h2><p className="text-sm leading-6 text-slate-300">Tasks, sources, and collectors are in this plan. Accept it once. Chat cannot approve it, and collection waits for that acceptance.</p><p className="text-sm text-violet-200">{view.brief?.collectionPlan}</p><div className="grid gap-3 sm:grid-cols-2">{(view.brief?.tasking??[]).map(task=><div key={task.agentId} className="rounded-lg border border-slate-800 bg-slate-950/40 p-4"><h3 className="text-sm text-white">{task.collector}</h3><p className="mt-2 text-xs leading-5 text-slate-300">{task.purpose}</p><p className="mt-2 text-xs leading-5 text-slate-500">{task.sources.join(' · ')}</p></div>)}</div><PlanRefinements refinements={view.refinements??[]} decisions={view.gapDecisions??[]} accepted={false} disabled={driving} clarification={clarification} onClarification={setClarification} onApprove={id=>void approveRefinement(id)} onClarify={()=>void clarifyPlan()} onIgnore={()=>void ignoreRefinements()} inputId="mission-plan-clarification"/><button onClick={()=>void acceptPlan()} disabled={driving||Boolean(pendingPlanDiscussion(view.planReview))||!view.planReview.plan.tasks.length||Boolean(view.planReview.plan.blockers.length)} className="rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-40">Accept plan and begin execution</button><p className="text-xs text-slate-500">Only the signed-in mission owner can accept. <Link href="/planner" className="text-violet-300">Discuss this plan on Collection</Link></p></section>}
    {view.planReview?.accepted&&<PlanRefinements refinements={view.refinements??[]} decisions={view.gapDecisions??[]} accepted disabled={driving} clarification={clarification} onClarification={setClarification} onApprove={id=>void approveRefinement(id)} onClarify={()=>void clarifyPlan()} onIgnore={()=>void ignoreRefinements()} inputId="mission-plan-clarification"/>}
    {view.canResumeDefinitions&&<p className="text-sm text-slate-300">Your accepted plan is saved. Specialist generation stopped before dispatch. Recovery verifies agent readiness and current access, then resumes this mission without repeating intake or planning.</p>}
    {view.canResumePreparation&&<p role="status" className="text-sm text-slate-300">Your intake, Conductor foundation and planning context are saved. The Planning Agent has not started. Resume prepares it for this mission; collection still waits for your plan acceptance.</p>}
    {view.canResumePlanning&&<p className="text-sm text-slate-300">The Planning Agent’s definition and draft are saved. The Conductor’s request did not start. Resume continues from those saved results without generating them again.</p>}
    {view.lifecycle&&<p role="status" className="text-xs text-slate-400">Saved outcome: {view.lifecycle.status} · {new Date(view.lifecycle.persistedAt).toLocaleString()} · {view.lifecycle.workspaceResetAt?'Historical mission preserved; a clean workspace is ready.':'Workspace retained until outstanding work is settled.'}</p>}
    {view.canReconcile&&!driving&&<div className="rounded-lg border border-amber-500/30 p-4 text-sm text-amber-200"><p>The execution lease expired. {view.cancellation?'Reconcile the saved outcome and finish cancelling this mission. An uncertain operation is left as saved and is not replayed.':'Closing it preserves the mission as escalated and does not replay any work. An uncertain operation is left as saved.'}</p><input aria-label="Reconciliation reason" value={closure} onChange={event=>setClosure(event.target.value)} placeholder="Record why this interrupted mission is being closed" className="my-3 w-full rounded border border-slate-700 bg-slate-900 p-2 text-slate-300"/><button disabled={closure.trim().length<10} onClick={()=>void reconcile()} className="text-xs text-cyan-300 disabled:opacity-50">{view.cancellation?'Reconcile the saved outcome and cancel':'Close this interrupted mission'}</button></div>}
    {view.canConclude&&!driving&&<details className="rounded-lg border border-slate-800 p-4"><summary className="cursor-pointer text-sm text-slate-400">End this mission and preserve its history</summary><div className="mt-3 flex flex-wrap gap-3"><select aria-label="Mission closure status" value={closureStatus} onChange={event=>setClosureStatus(event.target.value as typeof closureStatus)} className="rounded border border-slate-700 bg-slate-900 p-2 text-sm text-slate-300"><option value="escalated">Escalated</option><option value="blocked">Blocked</option>{view.run.result&&<option value="conditional">Conditional · incomplete intelligence</option>}</select><input aria-label="Mission closure reason" value={closure} onChange={event=>setClosure(event.target.value)} placeholder="Explain limitations or the reason for closure" maxLength={2000} className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 p-2 text-sm text-white"/><button disabled={closure.trim().length<10} onClick={()=>void conclude()} className="text-sm text-cyan-300 disabled:opacity-50">Save outcome and close</button></div></details>}
    <p className="text-xs leading-5 text-slate-500">Live updates show saved progress. Approved missions run independently of this page. Refresh status only retrieves updates; use Cancel mission to stop new work. A required approval or an uncertain operation will be shown here.</p>
    {view.run.blockers.length>0&&<div role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-200">{view.run.blockers.map((blocker,index)=><p key={index} className="mb-1">{missionStatusMessage(blocker,view.canResumePreparation)}</p>)}</div>}
    {view.recoveryActions?.length>0&&<details className="rounded-lg border border-slate-800 p-4 text-xs text-slate-400"><summary className="cursor-pointer">Collection failures and recovery decisions</summary>{view.recoveryActions.map(item=><p key={item.invocationId} className="mt-3">{item.reason} · {item.nextAction}</p>)}</details>}
    {view.planningRevisions?.length>0&&<details className="text-xs text-slate-400"><summary className="cursor-pointer">Planning revision history · {view.planningRevisions.length}</summary>{view.planningRevisions.map((revision,index)=><p key={index} className="mt-2">{new Date(revision.at).toLocaleString()} · {revision.previousBlockers.map(item=>missionStatusMessage(item)).join(' ')}</p>)}</details>}
    <section aria-label="Mission execution stages" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{view.run.stages.map(stage=><div key={stage.id} className="rounded-lg border border-slate-800 p-3"><p className="flex items-center gap-2 text-xs font-medium text-slate-200">{stage.status==='completed'?<CheckCircle2 size={14} className="text-green-400"/>:stage.status==='running'&&active?<LoaderCircle size={14} className="animate-spin text-cyan-400"/>:null}{stage.label}</p><p className="mt-1 text-xs text-slate-500">{stage.status}</p>{stage.detail&&<p className="mt-2 text-xs leading-5 text-slate-400">{missionStatusMessage(stage.detail,view.canResumePreparation)}</p>}</div>)}</section>
    {view.approval&&<section className="rounded-xl border border-amber-500/40 p-5"><h2 className="font-semibold text-amber-200">Approve the exact external task</h2><p className="mt-2 text-sm text-slate-300">{view.run.agents.find(agent=>agent.id===view.approval!.agentId)?.name??view.approval.agentId} · {view.approval.toolName}</p><p className="mt-2 text-xs text-slate-400">Effect: {view.approval.effect}. This approval covers only the displayed arguments for this task. The operation may use provider credits or change external data.</p>{view.approval.reviewDetails?<div className="my-4 space-y-2">{view.approval.reviewDetails.details.map((item,index)=><p key={index} className="break-words text-sm text-slate-300"><span className="font-medium capitalize">{item.label}: </span>{item.value}</p>)}{view.approval.reviewDetails.requiresAdministrator&&<p role="status" className="text-sm text-amber-200">This task requires administrator review. Your mission is saved and remains paused.</p>}</div>:<pre className="my-4 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900 p-3 text-xs text-slate-300">{JSON.stringify(view.approval.arguments,null,2)}</pre>}<button onClick={()=>void approve()} disabled={driving||view.approval.reviewDetails?.requiresAdministrator} className="rounded-lg border border-amber-500/40 px-4 py-2 text-sm text-amber-200 disabled:opacity-50">Approve task and continue</button></section>}
    <section className={panel}><h2 className="mb-4 font-semibold text-white">Agent activity and collected intelligence</h2>{!view.run.agents.length&&<p className="text-sm text-slate-500">Agents will appear after the Conductor checks the mission’s execution requirements.</p>}<div className="space-y-4">{view.run.agents.map(agent=><article key={agent.id} className="min-w-0 rounded-lg border border-slate-800 p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="text-sm font-medium text-white">{agent.name}</h3><span className="text-xs text-cyan-300">{agent.status.replace(/Generating AxiomForge specification/g,'Preparing mission instructions').replace(/Working: /g,'Working · ')}</span></div><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-400">{agentConcept(agent.id)}</p>{view.collection.filter(item=>item.agentId===agent.id).map(item=><details key={item.id} className="mt-4 rounded-lg bg-slate-900/50 p-3"><summary className="cursor-pointer text-xs text-cyan-300">Collected intelligence · {new Date(item.collectedAt).toLocaleTimeString()} · {complete?'reviewed':'validation pending'}</summary><div className="mt-3"><RenderedToolResult value={item.data}/></div><p className="mt-2 break-all text-[11px] text-slate-500">Evidence {item.id} · Invocation {item.invocationId}</p></details>)}</article>)}</div></section>
    {view.run.result&&<MissionReport run={view.run} name={view.name}/>}
    {view.execution==='terminal'&&!complete&&!view.run.result&&<div className={panel}><h2 className="font-medium text-amber-200">No completed mission result</h2><p className="mt-2 text-sm leading-6 text-slate-400">{view.run.status==='cancelled'?'The owner cancelled this mission. Its saved evidence and agent reports remain available above.':'The mission stopped at the recorded blocker. Any collected data and agent reports remain visible above; they are not a reviewed final result.'}</p></div>}
  </div>;
}
