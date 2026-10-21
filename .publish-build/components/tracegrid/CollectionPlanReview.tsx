'use client';
import { agentConcept } from '@/lib/tracegrid/conductor/plan-brief';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { MissionCancelControl } from './MissionCancelControl';
import { CheckCircle2, MessageSquare } from 'lucide-react';
import { ConductorChat } from './ConductorChat';
import { pendingPlanDiscussion } from '@/lib/tracegrid/conductor/plan-discussion-state';
import type { MissionView } from '@/lib/tracegrid/conductor/interactive';
import { sourceScopeGroups } from '@/lib/tracegrid/source-governance';
import { useRuntimeRegistry } from './runtime-state';
import { MissionConsole, missionCommand } from './MissionConsole';
import { PlanRefinements } from './PlanRefinements';
const sourceNames=new Map<string,string>(sourceScopeGroups.flatMap(group=>[...group.items].map(([id,label])=>[id,label] as [string,string])));

export function CollectionPlanReview({runId,updatedAt}:{runId:string;updatedAt:string}) {
  const {registry,refresh:refreshRegistry}=useRuntimeRegistry();
  const [view,setView]=useState<MissionView|null>(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[clarification,setClarification]=useState(''),[busy,setBusy]=useState(false),[executing,setExecuting]=useState(false);
  const saved=useCallback((next:MissionView)=>setView(current=>current&&(current.run.updatedAt>next.run.updatedAt||current.run.updatedAt===next.run.updatedAt&&(current.lifecycle?.ended&&!next.lifecycle?.ended||current.cancellation&&!next.cancellation))?current:next),[]);
  const load=useCallback(async()=>{const response=await fetch(`/api/missions?runId=${encodeURIComponent(runId)}`,{cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error?.message??'This plan is available only to its signed-in owner.');saved(data);return data as MissionView;},[runId,saved]);
  useEffect(()=>{let disposed=false;void load().catch(failure=>{if(!disposed)setError(failure.message);});return()=>{disposed=true;};},[load,updatedAt]);
  useEffect(()=>{const changed=()=>{void load().catch(failure=>setError(failure.message));};window.addEventListener('tracegrid-mission-updated',changed);return()=>window.removeEventListener('tracegrid-mission-updated',changed);},[load]);
  useEffect(()=>{if(view?.execution!=='running'&&view?.execution!=='cancelling'||view?.canReconcile||view?.run.status==='indeterminate')return;const timer=setInterval(()=>{void load().catch(failure=>setError(failure.message));},3000);return()=>clearInterval(timer);},[load,view?.execution,view?.canReconcile,view?.run.status]);
  const review=view?.planReview;
  async function send(request=message) {
    if(!review||busy||view?.cancellation||view?.lifecycle?.ended||!request.trim())return;setBusy(true);setError('');
    try{saved(await missionCommand({action:'discuss-plan',runId,commandId:crypto.randomUUID(),revision:review.revision,digest:review.digest,message:request.trim()}));setMessage('');await refreshRegistry();}
    catch(failure){setError(failure instanceof Error?failure.message:'The discussion could not be confirmed. Refresh to inspect its saved response.');await load().catch(()=>undefined);}
    finally{setBusy(false);}
  }
  async function approveRefinement(refinementId:string) {
    if(!review?.accepted||busy)return;setBusy(true);setError('');
    try{saved(await missionCommand({action:'approve-refinement',runId,commandId:crypto.randomUUID(),refinementId}));}
    catch(failure){setError(failure instanceof Error?failure.message:'The refinement could not be applied.');}
    finally{setBusy(false);}
  }
  async function clarifyPlan() {
    if(!review?.accepted||busy||clarification.trim().length<1)return;setBusy(true);setError('');
    try{saved(await missionCommand({action:'clarify-plan',runId,commandId:crypto.randomUUID(),message:clarification.trim()}));setClarification('');}
    catch(failure){setError(failure instanceof Error?failure.message:'The scope clarification could not be applied.');}
    finally{setBusy(false);}
  }
  async function ignoreRefinements() {
    if(!review?.accepted||busy)return;setBusy(true);setError('');
    try{saved(await missionCommand({action:'ignore-refinements',runId,commandId:crypto.randomUUID()}));}
    catch(failure){setError(failure instanceof Error?failure.message:'The gaps could not be left disclosed.');}
    finally{setBusy(false);}
  }
  async function accept() {
    if(!review||busy||view?.cancellation||view?.lifecycle?.ended)return;setBusy(true);setError('');
    try{const next=await missionCommand({action:'accept-plan',runId,commandId:crypto.randomUUID(),revision:review.revision,digest:review.digest,accepted:true});saved(next);setExecuting(next.execution==='ready');await refreshRegistry();}
    catch(failure){setError(failure instanceof Error?failure.message:'Plan acceptance could not be confirmed.');await load().catch(()=>undefined);}
    finally{setBusy(false);}
  }
  if(!review)return view?<section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-500/30 p-5"><div><h2 className="font-medium text-white">{view.name}</h2><Link href={`/mission?run=${encodeURIComponent(runId)}`} className="text-sm text-violet-300">View current mission</Link></div><MissionCancelControl view={view} onSaved={saved}/></section>:error?<p role="alert" className="rounded-xl border border-amber-500/30 p-4 text-sm text-amber-200">{error}</p>:null;
  const pending=pendingPlanDiscussion(review);
  const waiting=!review.accepted;const locked=busy||view.execution==='running'||Boolean(view.cancellation)||Boolean(view.lifecycle?.ended);
  const agentName=(id:string)=>registry.agents.find(agent=>agent.id===id)?.name??id;
  const gaps=view.brief?.limitations??[];
  const tasking=view.brief?.tasking??[...new Set(review.plan.tasks.filter(task=>!task.coverage).map(task=>task.agentId))].map(agentId=>({agentId,collector:agentName(agentId),purpose:agentConcept(agentId),sources:[...new Set(review.plan.tasks.filter(task=>task.agentId===agentId&&!task.coverage).flatMap(task=>task.sources))].map(id=>sourceNames.get(id)??id)}));
  return <section aria-label="Human collection plan review" className="space-y-5 rounded-xl border border-violet-500/30 bg-slate-950/40 p-5 sm:p-6">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="mb-1 text-xs font-medium text-violet-300">Mission Conductor · plan version {review.revision}</p><h2 className="text-lg font-semibold text-white">{view.lifecycle?.ended?'Saved collection plan':waiting?'Review your collection plan':'Accepted collection plan'}</h2><p className="mt-2 break-words text-sm font-medium text-violet-200">{view.name}</p><p role="status" className="mt-2 text-sm text-slate-300">{view.lifecycle?.ended?`Mission ${view.run.status} · history preserved`:view.cancellation?'Cancellation requested · preserving the current outcome':waiting?pending?'Planning · waiting to resolve your requested change':'Planning · waiting for your explicit acceptance':`Accepted by ${review.accepted!.email} · ${new Date(review.accepted!.at).toLocaleString()}`}</p></div><div className="flex flex-wrap items-center gap-3">{review.accepted&&<CheckCircle2 className="text-green-400" size={21}/>}{!executing&&<MissionCancelControl view={view} onSaved={saved}/>}</div></header>
    {view.cancellation&&!view.lifecycle?.ended&&<p role="status" className="text-sm leading-6 text-amber-200">No further execution steps will start. The current step must save its outcome before the mission closes. <Link href={`/mission?run=${encodeURIComponent(runId)}`} className="underline">View cancellation status and reconciliation</Link>.</p>}
    <p className="text-sm leading-6 text-slate-400">{view.lifecycle?.ended?'This plan is retained with the mission history.':view.cancellation?'Your cancellation request is saved. The plan cannot be accepted or changed while cancellation is pending.':waiting?'Discuss changes with the Mission Conductor below. Chat never approves the plan. Collection agents receive tasks only after you accept this version.':'Your approved mission continues independently of this page. Refreshing status only shows saved progress; Cancel mission stops new work.'}</p>
    <dl className="grid gap-4 rounded-lg border border-slate-800 p-4 text-xs sm:grid-cols-3"><div><dt className="text-slate-500">Selected sources</dt><dd className="mt-1 leading-5 text-slate-200">{view.missionScope.sourceScope?.mode==='selected'?view.missionScope.sourceScope.sources.map(id=>sourceNames.get(id)??id).join(', '):'All authorized public source categories'}</dd></div><div><dt className="text-slate-500">Requested features</dt><dd className="mt-1 capitalize leading-5 text-slate-200">{Object.entries(view.missionScope.features).filter(([,enabled])=>enabled).map(([feature])=>feature).join(', ')}</dd></div><div><dt className="text-slate-500">Deliverable</dt><dd className="mt-1 leading-5 text-slate-200">{view.missionScope.deliverable?.format??'Mission report'}{view.missionScope.deliverable?.specifics&&<p className="mt-1 text-slate-400">{view.missionScope.deliverable.specifics}</p>}</dd></div></dl>
    <p className="text-sm leading-6 text-slate-200">{view.brief?.objective??view.name}</p>
    {view.brief&&<p className="text-xs leading-5 text-slate-400">{view.brief.timeWindow}</p>}
    <div className="space-y-3"><h3 className="text-sm font-medium text-white">Collection focus</h3><p className="text-xs text-violet-200">{view.brief?.collectionPlan??`${tasking.length} of 8 collection tasks`}</p><div className="grid gap-3 sm:grid-cols-2">{tasking.map(task=><article key={task.agentId} className="min-w-0 rounded-lg border border-slate-800 p-4"><h4 className="text-sm font-medium text-slate-200">{'collector' in task&&task.collector?task.collector:agentName(task.agentId)}</h4><p className="mt-2 text-xs leading-5 text-slate-300">{task.purpose}</p><p className="mt-2 text-xs leading-5 text-slate-500">{task.sources.join(' · ')}</p></article>)}</div></div>
    <p className="text-xs leading-5 text-violet-200">{view.brief?.sequence??'Collect → validate → analyze → review and deliver.'}</p>
    <div className="rounded-lg border border-slate-800 p-4"><h3 className="text-sm font-medium text-white">Analysis and artifact extraction</h3><p className="mt-2 text-xs leading-5 text-slate-300">{review.analyticAssignment.length?review.analyticAssignment.map(agentName).join(' · '):'No additional analytic or extraction specialist requested. Validated collection goes to QA.'}</p></div>
    <div className="rounded-lg border border-slate-800 p-4"><h3 className="text-sm font-medium text-white">Coverage gaps and Conductor decisions</h3>{gaps.length?<ul className="mt-2 list-disc space-y-2 pl-4 text-xs leading-5 text-slate-400">{gaps.map((gap,index)=><li key={index}>{gap}</li>)}</ul>:<p className="mt-2 text-xs text-slate-400">No planning gaps reported. Evidence and final coverage still require validation and QA.</p>}<div className="mt-4"><PlanRefinements refinements={view.refinements??[]} decisions={view.gapDecisions??[]} accepted={Boolean(review.accepted)} disabled={locked||Boolean(pending)} clarification={clarification} onClarification={setClarification} onApprove={id=>void approveRefinement(id)} onClarify={()=>void clarifyPlan()} onIgnore={()=>void ignoreRefinements()} inputId="collection-plan-clarification"/></div></div>
    {waiting&&pending&&!view.lifecycle?.ended&&!view.cancellation&&<div role="status" className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-100"><p>{pending.kind==='generation-failed'?'Your requested change is still pending. Retry it or continue the conversation below.':'A clarification is needed before this plan can be accepted. Reply to the Conductor’s question to resolve your request.'}</p>{pending.kind==='generation-failed'&&pending.request&&<button onClick={()=>void send(pending.request)} disabled={locked} className="rounded-lg border border-amber-400/40 px-4 py-2 text-xs font-medium hover:bg-amber-500/10 disabled:opacity-40">Retry requested change</button>}</div>}
    <section aria-label="Collection plan conversation" className="overflow-hidden rounded-3xl border border-violet-500/20 bg-slate-950/40">
      <div className="flex items-start justify-between gap-4 border-b border-slate-700/50 p-5 sm:px-8"><div className="flex items-center gap-3"><span className="inline-flex rounded-xl border border-violet-400/20 bg-violet-500/10 p-3"><MessageSquare className="h-5 w-5 text-violet-300"/></span><div><h3 className="text-sm font-semibold text-white">Discuss this plan with the Mission Conductor</h3><p className="mt-1 text-xs text-slate-400">Explain the changes you want, or ask about the proposed collection.</p></div></div></div>
      <div className="space-y-5 p-5 sm:p-8"><ConductorChat
        messages={review.messages.map(item=>({role:item.role==='user'?'user':'assistant',content:item.text,revision:item.revision}))}
        value={message} onChange={setMessage} onSend={()=>void send()} disabled={locked} busy={busy} canSend={Boolean(message.trim())} readOnly={!waiting||Boolean(view.lifecycle?.ended)||Boolean(view.cancellation)}
        inputId="plan-discussion" inputLabel="Your collection plan request" conversationLabel="Collection plan conversation" maxLength={2000} submitLabel="Send to Conductor" error={error}
        introduction="Your direction takes priority over the proposed plan. Tell me what you want changed, including mission requirements. I’ll revise the plan or ask a specific question if something conflicts. Each revised plan comes back to you for acceptance before collection begins."
        thinking="Reviewing your message and the current collection plan…" placeholder="What would you like the Conductor to change or explain?"
        counter={<span className="text-[10px] text-slate-500">Message: {message.length.toLocaleString()} / 2,000 · Ctrl/⌘ + Enter</span>}/></div>
    </section>
    {waiting&&!view.lifecycle?.ended&&!view.cancellation?<div className="border-t border-slate-800 pt-4"><button onClick={()=>void accept()} disabled={locked||Boolean(pending)||!review.plan.tasks.length||Boolean(review.plan.blockers.length)} className="rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-40">Accept plan and begin execution</button><p className="mt-2 text-xs text-slate-500">Only the signed-in mission owner can accept. Changes require review of the new version.</p></div>:!executing&&view.execution==='ready'?<button onClick={()=>setExecuting(true)} className="rounded-lg border border-violet-500/40 px-4 py-2 text-sm text-violet-200">View mission progress</button>:null}
    {executing&&<MissionConsole runId={runId} autoStart onClose={()=>setExecuting(false)} closeLabel="Back to collection plan"/>}
  </section>;
}
