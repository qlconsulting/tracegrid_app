'use client';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight,Cpu,Loader2,Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useWorkspace } from '@/components/tracegrid/WorkspaceProvider';
import { parseMissionForRun } from '@/lib/tracegrid/intake/draft';
import { WorkspaceHistory } from '@/components/tracegrid/WorkspaceHistory';
import { MissionConsole,missionCommand } from '@/components/tracegrid/MissionConsole';
import { checkMissionSubmission,submissionWasRejected } from '@/components/tracegrid/mission-command';
import { readSavedSubmission,saveSubmission,submissionStorageKey } from '@/lib/tracegrid/mission-submission';
import { MissionPreparationProgress } from '@/components/tracegrid/MissionPreparationProgress';
import { deterministicReadiness } from '@/lib/tracegrid/intake/readiness';
import { GroundedRequest } from '@/components/tracegrid/GroundedRequest';
import { FeatureScope } from '@/components/tracegrid/intake/FeatureScope';
import { MissionSettings } from '@/components/tracegrid/intake/MissionSettings';
import { SourceScope } from '@/components/tracegrid/intake/SourceScope';
import { humanDraftEdit,isAutoField } from '@/lib/tracegrid/intake/prefill';
import { isChatField } from '@/lib/tracegrid/intake/chat-prefill';
import { prefillFields } from '@/lib/tracegrid/intake/prefill-contracts';
import { executionRequestText } from '@/lib/tracegrid/intake/qualification';
import { missionReadinessErrors, unreadSourceUrl, unreadableSourceNotice } from '@/lib/tracegrid/intake/draft';
import { RefinementReview } from '@/components/tracegrid/intake/RefinementReview';
import { intakeFingerprint } from '@/lib/tracegrid/intake/draft';
import { refinementDigest } from '@/lib/tracegrid/intake/refinement';
import { intakeRequest } from '@/components/tracegrid/intake/SourceInput';
import { buildOptimization,clearOptimization,connectedMcpProviders,optimizeMission,verifyOptimizationFormula } from '@/lib/tracegrid/intake/mission-optimize';
import { optimizationPreview } from '@/lib/tracegrid/intake/optimization-preview';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';

async function readCurrentUrl(mission){
 const url=unreadSourceUrl(mission);if(!url)return mission;
 try{if(new URL(url).protocol!=='https:')return mission;}catch{return mission;}
 const requestId=mission.intake?.sourceRequest?.url===url?mission.intake.sourceRequest.requestId:crypto.randomUUID();
 const noted={...mission,intake:{...mission.intake,axiomEnabled:mission.intake?.axiomEnabled??false,sourceRequest:{url,requestId}}};
 try{const data=await intakeRequest({operation:'source-url',requestId,url});if(!data?.source?.text)return noted;return {...noted,contentSource:data.source,supportingMaterial:data.source.text};}
 catch{return noted;}
}
export default function MissionIntake(){
 const router=useRouter();const {workspace,sessionId,updateDraft,saveDraft,resetWorkspace,ready,saving}=useWorkspace();const mission=workspace.draft;
 const submissionKey=submissionStorageKey(sessionId);
 const [pendingSubmission,setPendingSubmission]=useState(false),[retryOriginal,setRetryOriginal]=useState(false),[cancelledNotice,setCancelledNotice]=useState(false);
 const [isGenerating,setIsGenerating]=useState(false),[error,setError]=useState(''),[sourceNotice,setSourceNotice]=useState(''),[showRequirements,setShowRequirements]=useState(false);
 const [runId,setRunId]=useState(''),[autoStart,setAutoStart]=useState(false),[intakeBusy,setIntakeBusy]=useState(false);
 const [launchPhase,setLaunchPhase]=useState('intake');
 const [proposal,setProposal]=useState(null),[optimizing,setOptimizing]=useState(false),[accepting,setAccepting]=useState(false);
 const latestMission=useRef(mission);useLayoutEffect(()=>{latestMission.current=mission;},[mission]);
 const refinementPending=Boolean(proposal||optimizing||accepting);
 const [intakeSession,setIntakeSession]=useState(0);
 const preparation=useRef(null),launching=useRef(false),pendingStart=useRef(null),submissionId=useRef(null),lastWorkspaceRevision=useRef(-1);
 useEffect(()=>{const saved=readSavedSubmission(submissionKey);submissionId.current=saved?.requestId??null;pendingStart.current=saved?.command??null;setPendingSubmission(Boolean(saved?.command));setRetryOriginal(false);},[submissionKey]);
 useEffect(()=>{if(lastWorkspaceRevision.current===workspace.revision)return;lastWorkspaceRevision.current=workspace.revision;if(!pendingStart.current)setError('');},[workspace.revision]);
 useEffect(()=>{const params=new URL(window.location.href).searchParams;setRunId(params.get('run')||'');setCancelledNotice(params.get('cancelled')==='1');},[]);
 const openRun=(id,start=false)=>{setCancelledNotice(false);setAutoStart(start);setRunId(id);window.history.replaceState(null,'',id?`/mission?run=${encodeURIComponent(id)}`:'/mission');};
 const updateField=(key,value)=>updateDraft(current=>({...current,[key]:value,...(prefillFields.includes(key)?{intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,humanFields:[...new Set([...(current.intake?.humanFields||[]),key])]}}:{})}));
 const hasDraft=Boolean(mission.name||mission.description||mission.supportingMaterial||mission.keywords?.length||mission.focus?.length||mission.sourceScope?.explicit||mission.intake);
 const localReadiness=deterministicReadiness(mission),canCheckReadiness=localReadiness.ready;
 const suggestedObjective=!localReadiness.objective&&(isAutoField(mission,'description')||isChatField(mission,'description'))&&mission.description.trim().length>=10;
 const requirements=missionReadinessErrors(canCheckReadiness?{...mission,intake:{...mission.intake,axiomEnabled:mission.intake?.axiomEnabled??false,qualification:localReadiness}}:mission);
 const {registry,readiness,loading:registryLoading,error:registryError}=useRuntimeRegistry();
 const connectedMcp=registryLoading||registryError||!readiness?.canConfigure?undefined:connectedMcpProviders(registry.connections);
 const optimizationView=mission.intake?.optimization?(verifyOptimizationFormula()?{current:buildOptimization(mission,{connectedMcp})}:{error:'Axiom Forge optimize failed its integrity check. Restore the owner-approved release, or remove the optimization to run without it.'}):null;
 const optimizationPanel=useRef(null);
 const preview=optimizationView?.current?optimizationPreview(optimizationView.current):null;
 function showOptimization(){requestAnimationFrame(()=>optimizationPanel.current?.scrollIntoView({behavior:'smooth',block:'center'}));}
 async function optimize(){
  if(optimizing||accepting||proposal)return;setOptimizing(true);setError('');
  try{setProposal(await preparation.current.propose());showOptimization();}catch(failure){setError(failure.message);toast.error(failure.message);}finally{setOptimizing(false);}
 }
 async function acceptRefinement(){
  if(!proposal||accepting||intakeFingerprint(latestMission.current)!==proposal.before)return;setAccepting(true);setError('');
  try{const receipt=await intakeRequest({operation:'accept-refinement',requestId:proposal.operation.id,mission:proposal.mission});if(intakeFingerprint(latestMission.current)!==proposal.before)throw new Error('Your intake changed during acceptance. Your edits were kept; discard this proposal and review the current inputs.');const next=optimizeMission({...proposal.mission,intake:{...proposal.mission.intake,refinementAcceptance:receipt}},{connectedMcp});updateDraft(next,'system');setProposal(null);toast.success('Optimization changes accepted. Your intake remains editable.');showOptimization();}catch(failure){setError(failure.message);}finally{setAccepting(false);}
 }
 function finishSubmission(started,start){
  pendingStart.current=null;submissionId.current=null;setPendingSubmission(false);setRetryOriginal(false);saveSubmission(submissionKey,null);
  window.dispatchEvent(new Event('tracegrid-workspace-updated'));window.dispatchEvent(new Event('tracegrid-runtime-updated'));openRun(started.run.id,start);
 }
 async function initializeCollection(event,planOnly=false,adopted){
  event.preventDefault();if(launching.current||!pendingStart.current&&intakeBusy&&!canCheckReadiness&&!adopted||saving||!ready||refinementPending)return;setShowRequirements(true);setError('');
  if(!pendingStart.current&&mission.intake?.optimization&&mission.intake.refinementAcceptance?.digest!==refinementDigest(mission)){setError('Your intake changed after acceptance. Review and accept the current proposal before running.');return;}
  launching.current=true;setLaunchPhase('intake');setIsGenerating(true);
  try{
   if(pendingStart.current&&!retryOriginal){
    setLaunchPhase('reserving');const found=await checkMissionSubmission(pendingStart.current.requestId);
    if(found){finishSubmission(found,false);return;}
    setRetryOriginal(true);setError('No saved mission was found for this request. Retry the original submission to reuse its request ID. Your original inputs are retained.');return;
   }
   if(planOnly&&!pendingStart.current)toast.message('Preparing a plan for your approval. Collection will wait for approval.');
   const checkingPrevious=Boolean(pendingStart.current);
   if(!pendingStart.current){let launchMission=await readCurrentUrl(adopted??latestMission.current);const unread=unreadSourceUrl(launchMission);if(unread){const grounded=launchMission.intake?.qualification?.ready?launchMission.intake.qualification:deterministicReadiness(launchMission);if(grounded.ready&&grounded.count>=3){const notice=unreadableSourceNotice(unread);setSourceNotice(notice);toast.message(notice,{duration:15000});}}else setSourceNotice('');updateDraft(launchMission,'system');latestMission.current=launchMission;const prepared=await preparation.current.prepare(launchMission);const issues=missionReadinessErrors(prepared);if(issues.length)throw new Error(issues.join(' '));const parsed=parseMissionForRun(prepared);updateDraft(parsed,'system');setLaunchPhase('saving');const saved=await saveDraft();submissionId.current??=crypto.randomUUID();pendingStart.current={action:'start',requestId:submissionId.current,mission:parsed,revision:saved.revision};saveSubmission(submissionKey,{requestId:submissionId.current,command:pendingStart.current});setPendingSubmission(true);}
   setLaunchPhase('reserving');setRetryOriginal(false);const started=await missionCommand(pendingStart.current);finishSubmission(started,!checkingPrevious);
  }catch(failure){
   if(pendingStart.current&&submissionWasRejected(failure,pendingStart.current.requestId)){
    // Revisions can be corrected, but the request ID stays stable until a run is
    // confirmed or the owner deliberately opens a new workspace.
    pendingStart.current=null;setPendingSubmission(false);setRetryOriginal(false);saveSubmission(submissionKey,{requestId:submissionId.current});
    setError('The mission was not started. '+failure.message+' Review the current inputs, then run again.');
   }else setError(pendingStart.current?'Submission could not be confirmed. Check the original submission before retrying. '+failure.message:failure.message);
  }
  finally{launching.current=false;setIsGenerating(false);}
 }
 if(!runId&&workspace.activeMissionId)return <MissionConsole key={workspace.activeMissionId} runId={workspace.activeMissionId} onClose={()=>router.push('/')} closeLabel="Dashboard"/>;
 if(runId)return <MissionConsole key={runId} runId={runId} autoStart={autoStart} onClose={()=>openRun('')}/>;
 return <div className="mx-auto max-w-5xl space-y-6">
  <header className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="mb-2 text-2xl font-bold text-white">Mission Conductor</h1><p className="text-sm text-slate-400">Run a mission directly in TraceGrid. The Conductor coordinates the agents for your mission and returns reviewed intelligence.</p></div>{hasDraft&&<button type="button" onClick={async()=>{try{await resetWorkspace();setProposal(null);setIntakeSession(value=>value+1);pendingStart.current=null;submissionId.current=null;saveSubmission(submissionKey,null);setPendingSubmission(false);setRetryOriginal(false);setShowRequirements(false);toast.success('New mission workspace ready.');}catch(failure){setError(failure.message);}}} disabled={!ready||saving||isGenerating||intakeBusy||pendingSubmission} className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 disabled:opacity-50">New mission</button>}</header>
  {cancelledNotice&&ready&&<section role="status" aria-label="Mission cancelled" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-500/30 bg-violet-500/5 p-4 text-sm text-slate-300"><p>Mission cancelled and saved to history. Start a new mission below.</p><Link href="/admin?tab=history" className="font-medium text-violet-300 underline underline-offset-4">View Admin → Mission history</Link></section>}
  <WorkspaceHistory/>
  {isGenerating&&<MissionPreparationProgress phase={launchPhase}/>}
  <form onSubmit={initializeCollection}>
   <fieldset hidden={isGenerating} disabled={saving||isGenerating||!ready} className="min-w-0 space-y-6">
    <GroundedRequest key={intakeSession} ref={preparation} pauseAutomatic={refinementPending} disabled={isGenerating||saving} onBusyChange={setIntakeBusy}>{cards=><>
     <FeatureScope mission={mission} onChange={features=>updateField('features',features)} onDeliverableChange={value=>updateField('expectedDeliverable',value)}/>
     <MissionSettings mission={mission} updateField={updateField} updateDraft={updateDraft} afterDescription={cards}/>
    </>}</GroundedRequest>
    <SourceScope/>
    {proposal&&<div ref={optimizationPanel}><RefinementReview current={mission} proposed={proposal.mission} stale={intakeFingerprint(mission)!==proposal.before} busy={accepting} onAccept={acceptRefinement} onDiscard={()=>setProposal(null)}/></div>}
    {optimizationView&&<section ref={optimizationPanel} aria-label="Axiom Forge optimization" aria-live="polite" className="space-y-2 rounded-xl border border-violet-400/30 bg-violet-500/5 p-4 text-xs leading-5 text-slate-300"><div className="flex flex-wrap items-center justify-between gap-3"><p className="font-semibold text-violet-200">{mission.intake?.refinementAcceptance?.digest===refinementDigest(mission)?'Accepted optimization':'Optimization needs review'}</p><button type="button" disabled={!ready||saving||isGenerating||intakeBusy} onClick={()=>{updateDraft(current=>clearOptimization(current),'system');toast.success('Axiom Forge optimization removed.');}} className="font-medium text-violet-300 underline underline-offset-4 disabled:opacity-50">Remove optimization</button></div>{mission.intake?.refinementAcceptance?.digest!==refinementDigest(mission)&&<p role="alert" className="text-amber-200">Review and accept an optimization for the current inputs before execution.</p>}{optimizationView.error?<p role="alert" className="text-amber-200">{optimizationView.error}</p>:optimizationView.current?<><p className="font-semibold text-slate-100">Current mission brief</p><p className="whitespace-pre-wrap break-words">{preview.endstate}</p>{preview.scope&&<p className="break-words">{preview.scope}</p>}{preview.lanes.length>0&&<div><p className="font-medium text-violet-200">Planned agent work</p><ul className="mt-2 list-disc space-y-1 pl-5">{preview.lanes.map(lane=><li key={lane}>{lane}</li>)}</ul></div>}{preview.context&&<p>{preview.context}</p>}{preview.gaps&&<p>During review: {preview.gaps}.</p>}<p className="text-slate-400">The Planning Agent and Mission Conductor will use this execution brief. Agent work starts only when you run the mission.</p><p className="text-slate-500">This accepted intake remains editable. New edits require a new optimization review and acceptance.</p></>:<p className="text-amber-200">This request cannot start a run yet, so the optimization is dropped when you run. Rewrite the objective as a clear request.</p>}</section>}
    <div className="flex flex-wrap items-center justify-between gap-4 p-2"><div className="flex items-center gap-3"><Cpu className="h-4 w-4 text-violet-400/50"/><span className="text-[10px] font-black uppercase tracking-widest text-slate-500">TraceGrid Intelligence</span></div><div className="flex flex-wrap items-center gap-3"><button type="button" disabled={!ready||saving||isGenerating||intakeBusy||refinementPending||executionRequestText(mission).trim().length<10} onClick={optimize} className="flex items-center gap-2 rounded-lg border border-violet-400/40 px-4 py-2.5 text-sm font-medium text-violet-200 hover:bg-violet-500/10 disabled:opacity-50">{optimizing?<Loader2 className="h-4 w-4 animate-spin"/>:<Sparkles className="h-4 w-4"/>}{optimizing?'Preparing changes…':'Axiom Forge optimize'}</button><button type="button" disabled={!ready||saving||isGenerating||intakeBusy} onClick={async()=>{try{await saveDraft();toast.success('Draft saved to TraceGrid.');}catch(failure){setError(failure.message);}}} className="rounded-lg px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50">Save Draft</button><button type="button" disabled={isGenerating||intakeBusy||saving||!ready||pendingSubmission||refinementPending} onClick={event=>initializeCollection(event,true)} className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300 disabled:opacity-50">Generate plan only</button><button type="submit" disabled={isGenerating||intakeBusy&&!canCheckReadiness||saving||!ready||refinementPending} aria-busy={isGenerating} aria-describedby="mission-readiness" className="group flex items-center gap-3 rounded-xl bg-violet-600 px-8 py-4 font-black text-white transition-colors hover:bg-violet-500 disabled:cursor-wait disabled:opacity-50"><span className="text-xs uppercase tracking-[0.2em]">{isGenerating?'Checking mission request…':pendingSubmission?(retryOriginal?'Retry original submission':'Check original submission'):'Run mission'}</span>{isGenerating?<Loader2 className="h-4 w-4 animate-spin"/>:<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1"/>}</button></div></div>
   </fieldset>
   <div id="mission-readiness" aria-live="polite" className={`mt-6 space-y-3 rounded-xl border p-4 text-xs leading-relaxed ${error||sourceNotice||showRequirements&&requirements.length?'border-amber-500/25 bg-amber-500/5 text-amber-200':'border-slate-700/50 text-slate-400'}`}>
    {suggestedObjective&&!isGenerating&&<section aria-label="Confirm mission objective" className="space-y-3 rounded-lg border border-violet-400/30 p-4 text-slate-200"><p className="font-semibold">Confirm what you want this mission to do</p><p className="whitespace-pre-wrap break-words">{mission.description}</p><p className="text-slate-400">This objective was suggested from your material. Use it if it matches your goal, or edit Mission Description.</p><button type="button" disabled={saving||!ready||refinementPending} onClick={event=>{const adopted=humanDraftEdit(mission,{...mission,intake:{...mission.intake,axiomEnabled:mission.intake?.axiomEnabled??false,humanFields:[...new Set([...(mission.intake?.humanFields??[]),'description'])]}});updateDraft(adopted,'system');void initializeCollection(event,false,adopted);}} className="rounded-lg bg-violet-600 px-4 py-3 font-semibold text-white hover:bg-violet-500 disabled:opacity-40">Use this objective and run mission</button></section>}
    {sourceNotice&&<p role="status">{sourceNotice}</p>}{error&&<p role="alert">{error}</p>}{showRequirements&&requirements.length>0&&<div role="alert"><p className="font-semibold">Complete these mission requirements:</p><ul className="mt-2 list-disc space-y-1 pl-5">{requirements.map(message=><li key={message}>{message}</li>)}</ul></div>}
    <p>{isGenerating?'Checking your current objective, source, and scope before native submission. Your inputs are preserved.':intakeBusy?'Your source or request is being prepared. You can keep chatting with the Mission Conductor while the analysis completes.':'Click Run mission to check the current request and start in TraceGrid. Axiom Forge optimize is optional. It proposes refinements to your current intake and shows the changes before you accept them. Acceptance applies the editable intake and an execution brief; it does not run the mission. AxiomForge prompts are optional and generated only when you press Generate AxiomForge prompt. A coherent objective and three of five Who, What, When, Where and Why cues are enough to run. The Mission Conductor fills fields you have not edited. Anything you change, clear, or turn off stays yours. Save Draft preserves your work; Generate plan only does not collect evidence. A public link may show a derived summary beside its preview. That summary does not fill intake or replace source review.'}</p>
   </div>
  </form>
 </div>;
}
