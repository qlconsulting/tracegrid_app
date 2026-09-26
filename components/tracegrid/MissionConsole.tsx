'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, LoaderCircle, Play, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { MissionReport } from './MissionReport';
import type { MissionView } from '@/lib/tracegrid/conductor/interactive';
import { hasReviewedMissionResult } from '@/lib/tracegrid/conductor/outcome';

export async function missionCommand(command:unknown):Promise<MissionView> {
  const response=await fetch('/api/missions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(125000)});
  const data=await response.json();if(!response.ok)throw new Error(data.error?.message??'The mission command could not be confirmed.');return data;
}
const panel='rounded-xl border border-slate-800 bg-slate-950/30 p-5';
export function MissionConsole({runId,autoStart=false,onClose,closeLabel='Mission intake'}:{runId:string;autoStart?:boolean;onClose:()=>void;closeLabel?:string}) {
  const [view,setView]=useState<MissionView|null>(null);const [error,setError]=useState('');const [driving,setDriving]=useState(false);
  const [closure,setClosure]=useState(''),[closureStatus,setClosureStatus]=useState<'blocked'|'conditional'|'escalated'>('escalated');
  const alive=useRef(true);const running=useRef(false);const started=useRef(false);const notified=useRef(false);
  const accept=useCallback((next:MissionView)=>{if(alive.current)setView(current=>current&&(current.run.updatedAt>next.run.updatedAt||current.run.updatedAt===next.run.updatedAt&&current.execution==='terminal'&&next.execution!=='terminal')?current:next);},[]);
  const refresh=useCallback(async()=>{
    const response=await fetch(`/api/missions?runId=${encodeURIComponent(runId)}`,{cache:'no-store',signal:AbortSignal.timeout(20000)});
    const next=await response.json();if(!response.ok)throw new Error(next.error?.message??'Live mission status is unavailable.');accept(next);return next as MissionView;
  },[runId,accept]);
  const drive=useCallback(async()=>{
    if(running.current)return;running.current=true;setDriving(true);setError('');
    try {
      let next=await refresh();
      while(alive.current&&next.execution==='ready') {next=await missionCommand({action:'advance',runId,commandId:crypto.randomUUID()});accept(next);}
      if(alive.current&&hasReviewedMissionResult(next.run)&&!notified.current){notified.current=true;toast.success('Mission completed. Reviewed intelligence is ready below.');}
      window.dispatchEvent(new Event('tracegrid-runtime-updated'));window.dispatchEvent(new Event('tracegrid-workspace-updated'));
    }catch(failure){if(alive.current)setError(`${failure instanceof Error?failure.message:'Execution could not be confirmed.'} Saved status will continue to refresh. Reconcile an interrupted operation before launching another mission.`);}
    finally{running.current=false;if(alive.current)setDriving(false);}
  },[runId,refresh,accept]);
  useEffect(()=>{
    alive.current=true;let stopped=false;let timer:ReturnType<typeof setTimeout>|undefined;
    const poll=async()=>{let again=true;try{const next=await refresh();again=next.execution==='running'||running.current;}catch(failure){if(!stopped)setError(failure instanceof Error?failure.message:'Live updates are temporarily unavailable.');}finally{if(!stopped&&again)timer=setTimeout(poll,3000);}};
    void poll();return()=>{stopped=true;alive.current=false;clearTimeout(timer);};
  },[refresh,driving]);
  useEffect(()=>{if(autoStart&&!started.current){started.current=true;void drive();}},[autoStart,drive]);
  useEffect(()=>{if(view?.lifecycle?.workspaceResetAt){window.dispatchEvent(new Event('tracegrid-workspace-updated'));window.dispatchEvent(new Event('tracegrid-runtime-updated'));}},[view?.lifecycle?.workspaceResetAt]);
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
  async function conclude(cancel=false){if(running.current)return;setDriving(true);setError('');try{accept(await missionCommand(cancel?{action:'cancel',runId}:{action:'conclude',runId,status:closureStatus,reason:closure}));window.dispatchEvent(new Event('tracegrid-workspace-updated'));window.dispatchEvent(new Event('tracegrid-runtime-updated'));}catch(failure){setError(failure instanceof Error?failure.message:'The mission outcome could not be saved.');}finally{setDriving(false);}}
  function download() {
    if(!view)return;const url=URL.createObjectURL(new Blob([JSON.stringify(view,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=`${view.name.replace(/[^A-Za-z0-9_-]/g,'_')||'mission'}-${runId}.json`;link.click();URL.revokeObjectURL(url);
  }
  if(!view)return <div className={panel}><p role="status" className="text-sm text-slate-300">Loading the saved mission…</p>{error&&<p role="alert" className="mt-3 text-sm text-amber-300">{error}</p>}<button onClick={onClose} className="mt-4 text-sm text-cyan-300">Back to mission intake</button></div>;
  const complete=hasReviewedMissionResult(view.run);
  const active=view.execution==='running'||driving;
  return <div className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="mb-1 text-xs text-purple-300">Mission Conductor · {view.origin}</p><h1 className="text-2xl font-semibold text-white">{view.name}</h1><p role="status" className="mt-2 flex items-center gap-2 text-sm text-slate-400">{active&&<LoaderCircle size={15} className="animate-spin"/>}{complete?'Completed · reviewed intelligence available':view.run.status==='completed'?'Completion could not be verified':view.execution==='plan-review'?'Planning · waiting for human plan review':view.execution==='approval'?'Awaiting exact task approval':view.execution==='ready'&&!driving?'Ready for next execution step':view.run.status}</p></div><button onClick={onClose} disabled={driving} className="text-sm text-slate-400 disabled:opacity-50">{closeLabel}</button></header>
    {error&&<p role="alert" className="rounded-lg border border-amber-500/30 p-4 text-sm text-amber-200">{error}</p>}
    <div className="flex flex-wrap gap-3">
      {view.canResumeDefinitions&&<button disabled={driving} onClick={()=>void resumeDefinitions()} className="rounded-lg border border-violet-500/40 px-3 py-2 text-sm text-violet-300 disabled:opacity-50">Resume accepted mission</button>}
      {view.canReplan&&<button disabled={driving} onClick={()=>void replan()} className="rounded-lg border border-cyan-500/40 px-3 py-2 text-sm text-cyan-300 disabled:opacity-50">{view.canResumePlanning?'Resume saved planning':'Revise collection plan'}</button>}
      {view.execution==='ready'&&<button onClick={()=>void drive()} disabled={driving} className="flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm text-white disabled:opacity-50"><Play size={15}/>{driving?'Executing mission…':'Continue mission'}</button>}
      <button onClick={()=>void refresh().catch(failure=>setError(failure.message))} className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300"><RefreshCw size={14}/>Refresh status</button>
      <button disabled={!view.reports.length&&!view.collection.length&&!view.run.result} onClick={download} className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 disabled:opacity-40"><Download size={14}/>Download mission JSON</button>
    </div>
    {view.execution==='plan-review'&&<div className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-5"><h2 className="font-medium text-white">Your collection plan is ready for review</h2><p className="mt-2 text-sm leading-6 text-slate-300">Review the proposed tasks, sources and gaps with the Mission Conductor on Collection. Execution waits for your explicit acceptance.</p><Link href="/planner" className="mt-3 inline-flex rounded-lg bg-violet-600 px-4 py-2 text-sm text-white">Review plan on Collection</Link></div>}
    {view.canResumeDefinitions&&<p className="text-sm text-slate-300">Your accepted plan is saved. Specialist generation stopped before dispatch. Recovery verifies AxiomForge readiness and current access, then resumes this mission without repeating intake or planning.</p>}
    {view.canResumePlanning&&<p className="text-sm text-slate-300">The Planning Agent’s definition and draft are saved. The Conductor’s request did not start. Resume continues from those saved results without generating them again.</p>}
    {view.lifecycle&&<p role="status" className="text-xs text-slate-400">Saved outcome: {view.lifecycle.status} · {new Date(view.lifecycle.persistedAt).toLocaleString()} · {view.lifecycle.workspaceResetAt?'Historical mission preserved; a clean workspace is ready.':'Workspace retained until outstanding work is settled.'}</p>}
    {view.canReconcile&&!driving&&<div className="rounded-lg border border-amber-500/30 p-4 text-sm text-amber-200"><p>The execution lease expired, and all recorded operations are settled. Preserve this mission as escalated without replaying any work.</p><input aria-label="Reconciliation reason" value={closure} onChange={event=>setClosure(event.target.value)} placeholder="Record why this interrupted mission is being closed" className="my-3 w-full rounded border border-slate-700 bg-slate-900 p-2 text-slate-300"/><button disabled={closure.trim().length<10} onClick={()=>void reconcile()} className="text-xs text-cyan-300 disabled:opacity-50">Reconcile settled records and close</button></div>}
    {view.canConclude&&!driving&&<details className="rounded-lg border border-slate-800 p-4"><summary className="cursor-pointer text-sm text-slate-400">End this mission and preserve its history</summary><div className="mt-3 flex flex-wrap gap-3"><select aria-label="Mission closure status" value={closureStatus} onChange={event=>setClosureStatus(event.target.value as typeof closureStatus)} className="rounded border border-slate-700 bg-slate-900 p-2 text-sm text-slate-300"><option value="escalated">Escalated</option><option value="blocked">Blocked</option>{view.run.result&&<option value="conditional">Conditional · incomplete intelligence</option>}</select><input aria-label="Mission closure reason" value={closure} onChange={event=>setClosure(event.target.value)} placeholder="Explain limitations or the reason for closure" maxLength={2000} className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 p-2 text-sm text-white"/><button disabled={closure.trim().length<10} onClick={()=>void conclude()} className="text-sm text-cyan-300 disabled:opacity-50">Save outcome and close</button><button onClick={()=>void conclude(true)} className="text-sm text-amber-300">Cancel mission</button></div></details>}
    <p className="text-xs leading-5 text-slate-500">Live updates show saved agent output. Keep this page open to advance through the mission; reopening it loads the saved state. A pending step can be continued without repeating completed work.</p>
    {view.run.blockers.length>0&&<div role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-200">{view.run.blockers.map((blocker,index)=><p key={index} className="mb-1">{blocker}</p>)}</div>}
    {view.recoveryActions?.length>0&&<details className="rounded-lg border border-slate-800 p-4 text-xs text-slate-400"><summary className="cursor-pointer">Collection failures and recovery decisions</summary>{view.recoveryActions.map(item=><p key={item.invocationId} className="mt-3">{item.reason} · {item.nextAction}</p>)}</details>}
    {view.handoffs?.length>0&&<details className="rounded-lg border border-slate-800 p-4 text-xs text-slate-400"><summary className="cursor-pointer">Structured agent handoffs</summary><pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words">{JSON.stringify(view.handoffs,null,2)}</pre></details>}
    {view.planningRevisions?.length>0&&<details className="text-xs text-slate-400"><summary className="cursor-pointer">Planning revision history · {view.planningRevisions.length}</summary>{view.planningRevisions.map((revision,index)=><p key={index} className="mt-2">{new Date(revision.at).toLocaleString()} · {revision.previousBlockers.join(' ')}</p>)}</details>}
    <section aria-label="Mission execution stages" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{view.run.stages.map(stage=><div key={stage.id} className="rounded-lg border border-slate-800 p-3"><p className="flex items-center gap-2 text-xs font-medium text-slate-200">{stage.status==='completed'?<CheckCircle2 size={14} className="text-green-400"/>:stage.status==='running'&&active?<LoaderCircle size={14} className="animate-spin text-cyan-400"/>:null}{stage.label}</p><p className="mt-1 text-xs text-slate-500">{stage.status}</p>{stage.detail&&<p className="mt-2 text-xs leading-5 text-slate-400">{stage.detail}</p>}</div>)}</section>
    {view.approval&&<section className="rounded-xl border border-amber-500/40 p-5"><h2 className="font-semibold text-amber-200">Approve the exact external task</h2><p className="mt-2 text-sm text-slate-300">{view.run.agents.find(agent=>agent.id===view.approval!.agentId)?.name??view.approval.agentId} · {view.approval.toolName}</p><p className="mt-2 text-xs text-slate-400">Effect: {view.approval.effect}. This approval covers only the displayed arguments for this task. The operation may use provider credits or change external data.</p><pre className="my-4 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900 p-3 text-xs text-slate-300">{JSON.stringify(view.approval.arguments,null,2)}</pre><button onClick={()=>void approve()} disabled={driving} className="rounded-lg border border-amber-500/40 px-4 py-2 text-sm text-amber-200 disabled:opacity-50">Approve task and continue</button></section>}
    <section className={panel}><h2 className="mb-4 font-semibold text-white">Agent specifications and live intelligence</h2>{!view.run.agents.length&&<p className="text-sm text-slate-500">Agents will appear after the Conductor checks the mission’s execution requirements.</p>}<div className="space-y-4">{view.run.agents.map(agent=><article key={agent.id} className="min-w-0 rounded-lg border border-slate-800 p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="text-sm font-medium text-white">{agent.name}</h3><span className="text-xs text-cyan-300">{agent.status}</span></div><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-400">{agent.task}</p><p className="mt-2 text-xs text-slate-500">{agent.toolIds.length?`${agent.toolIds.length} tool assignments for this mission`:'Reasoning and review'}</p>{agent.artifacts&&<details className="mt-3"><summary className="cursor-pointer text-xs text-purple-300">{agent.id==='a1'&&agent.artifacts.model.startsWith('TraceGrid locked foundation')?'Locked Conductor foundation · applied':'AxiomForge system, doctrine and specification · applied'}</summary>{(['system','doctrine','spec'] as const).map(key=><div key={key} className="mt-3"><h4 className="text-xs font-medium capitalize text-slate-300">{key}</h4><pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words text-xs leading-5 text-slate-400">{agent.artifacts![key]}</pre></div>)}</details>}{view.collection.filter(item=>item.agentId===agent.id).map(item=><details key={item.id} open className="mt-4 rounded-lg bg-slate-900/50 p-3"><summary className="cursor-pointer text-xs text-cyan-300">Collected intelligence · {new Date(item.collectedAt).toLocaleTimeString()} · {complete?'reviewed':'validation pending'}</summary><pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words text-xs leading-5 text-slate-300">{JSON.stringify(item.data,null,2)}</pre><p className="mt-2 break-all text-[11px] text-slate-500">Evidence {item.id} · Invocation {item.invocationId}</p></details>)}{view.reports.filter(report=>report.agentId===agent.id).map(report=><details key={report.cognitiveRunId} className="mt-3"><summary className="cursor-pointer text-xs text-slate-300">{report.phase.replace('conductor:','')} · {report.status} · {new Date(report.at).toLocaleTimeString()}</summary>{report.error?<p className="mt-2 text-xs text-amber-300">{report.error}</p>:<pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs leading-5 text-slate-400">{JSON.stringify(report.output,null,2)}</pre>}</details>)}</article>)}</div></section>
    {view.run.result&&<MissionReport run={view.run} name={view.name}/>}
    {view.execution==='terminal'&&!complete&&!view.run.result&&<div className={panel}><h2 className="font-medium text-amber-200">No completed mission result</h2><p className="mt-2 text-sm leading-6 text-slate-400">The mission stopped at the recorded blocker. Any collected data and agent reports remain visible above; they are not a reviewed final result.</p></div>}
  </div>;
}
