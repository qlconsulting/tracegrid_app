'use client';
import { READINESS_METHOD } from '@/lib/tracegrid/intake/readiness';
import { cleanGeneratedFields } from '@/lib/tracegrid/intake/suggestion-labels';
import { currentSourcePreview, progressiveInputKey, progressiveIntake } from '@/lib/tracegrid/intake/progressive';
import { forwardRef,useEffect,useLayoutEffect,useImperativeHandle,useRef,useState,type ReactNode } from 'react';
import { Loader2,MessageSquare,RotateCcw } from 'lucide-react';
import { ConductorChat } from './ConductorChat';
import { AxiomPromptApproval } from './axiom-prompt-improvement';
import { useWorkspace,type DraftUpdate } from './WorkspaceProvider';
import type { Mission } from '@/lib/tracegrid/intelligence-types';
import { descriptorKeys,type PromptArtifact,type Qualification,type StoredIntakeOperation } from '@/lib/tracegrid/intake/contracts';
import { applySourcePrefill,currentSourceReview,displayedDescriptors,isAutoField,sourceKey,sourceMaterial } from '@/lib/tracegrid/intake/prefill';
import { missionWithGeneratedPrompt,proposedRefinement,acceptedRefinementDraft,refinementDigest } from '@/lib/tracegrid/intake/refinement';
import { cueIsHumanLocked } from '@/lib/tracegrid/intake/prefill';
import { executionRequestText,intakeInputDescriptors,missionRequestText,scopeText } from '@/lib/tracegrid/intake/qualification';
import { RequestCompleteness } from './intake/RequestCompleteness';
import { intakeFingerprint as fingerprint,submittedDraft } from '@/lib/tracegrid/intake/draft';
import { applyChatPrefill,applyChatReply,isChatField,requestSuggestionText,latestChatText } from '@/lib/tracegrid/intake/chat-prefill';
import type { PrefillField } from '@/lib/tracegrid/intake/prefill-contracts';
import { defaultMissionFeatures } from '@/lib/tracegrid/conductor/local-input';
import { SourceInput } from './intake/SourceInput';
import { createIntakePreparer } from '@/lib/tracegrid/intake/request-client';
import { SOURCE_TEXT_LIMIT } from '@/lib/tracegrid/intake/source-content';
import { IntakeNotice, publicIntakeError } from '@/lib/tracegrid/intake/public-status';
import { IntakeRecoveryHelp, needsIntakeRecovery } from './intake/IntakeRecoveryHelp';
import { OFFLINE_INTAKE_METHOD } from '@/lib/tracegrid/intake/offline-intake';
import { SourceReviewEvidence } from './intake/SourceReviewEvidence';

type Descriptor=typeof descriptorKeys[number];
const labels:Record<PrefillField,string>={name:'mission name',description:'proposed objective',startDate:'start date',endDate:'end date',focus:'collection focus',keywords:'keywords',sourceScope:'source scope',timeZone:'time zone',features:'analytical outputs',expectedDeliverable:'deliverable',searchTargets:'search targets',priority:'priority',confidence:'required confidence target',outputLanguage:'output language'};
const cueFingerprint=(mission:Mission)=>JSON.stringify([sourceKey(mission),requestSuggestionText(mission),missionRequestText(mission),scopeText({...mission,startDate:isChatField(mission,'startDate')?'':mission.startDate,endDate:isChatField(mission,'endDate')?'':mission.endDate,timeZone:isChatField(mission,'timeZone')?undefined:mission.timeZone})]);
type PromptNotice={kind:'working'|'needs-input'|'pending'|'error'|'success';message:string;suggestedObjective?:boolean};
function promptFailure(error:unknown){
 const text=error instanceof Error?error.message:'';
 if(text==='Describe your intended outcome in the request box or Mission Description before generating a prompt. Chat is optional.')return 'Add what you want TraceGrid to investigate or produce in Mission Description, then generate the prompt. Chat is optional.';
 if(text==='Keep the combined request under 16,000 characters.')return text;
 return publicIntakeError(error,'Prompt preparation could not be confirmed. Your intake is retained. Check the saved preparation before requesting another generation.');
}
const errorMessage=(value:unknown)=>publicIntakeError(value);
// A request review is not source preparation. TraceGrid's own notices pass through unchanged; an unknown upstream failure gets this.
const requestFailure=(value:unknown)=>publicIntakeError(value,'TraceGrid could not complete the request review. Your input is retained. Check the saved result before retrying.');
export function SourceFieldHint({mission,field,updateDraft}:{mission:Mission;field:PrefillField;updateDraft?:DraftUpdate}) {
 const fromRequest=isChatField(mission,field),fromSource=isAutoField(mission,field);
 if(!fromRequest&&!fromSource)return null;
 const suggestion=fromRequest?mission.intake?.requestSuggestions?.[field]:(currentSourceReview(mission)??currentSourcePreview(mission))?.suggestions[field];
 return <div className="mt-2 text-xs leading-5 text-violet-300"><span>Suggested from {fromRequest?'your intake':'source'}{fromSource&&(field==='startDate'||field==='endDate')?' · included when you run unless you edit it':''}. Edit or clear this field to keep your own choice.</span>{suggestion?.quote&&<details className="mt-1"><summary className="cursor-pointer text-violet-300/80">Supporting {fromRequest?'input':'source excerpt'}</summary><p className="mt-1 whitespace-pre-wrap break-words text-slate-400">“{suggestion.quote}”</p></details>}{updateDraft&&(field==='description'||fromSource&&['startDate','endDate'].includes(field))&&<button type="button" onClick={()=>updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,humanFields:[...new Set([...(current.intake?.humanFields??[]),field])]}}))} className="mt-1 font-medium underline underline-offset-4">{field==='description'?'Use this as my objective':'Use this date'}</button>}</div>;
}
export type GroundedRequestHandle={prepare(mission?:Mission):Promise<Mission>;propose():Promise<{before:string;mission:Mission;operation:StoredIntakeOperation}>};
export const GroundedRequest=forwardRef<GroundedRequestHandle,{disabled?:boolean;pauseAutomatic?:boolean;onBusyChange:(busy:boolean)=>void;children?:(cards:ReactNode)=>ReactNode}>(function GroundedRequest({disabled=false,pauseAutomatic=false,onBusyChange,children},ref){
 const {workspace,updateDraft,ready}=useWorkspace();const mission=workspace.draft;
 const latest=useRef(mission);useLayoutEffect(()=>{latest.current=mission;},[mission]);
 const [editing,setEditing]=useState<Descriptor|null>(null);
 const [sourceState,setSourceState]=useState<{status:'idle'|'loading'|'complete'|'error';key?:string;error?:string;operation?:StoredIntakeOperation}>({status:'idle'});
 const [contextState,setContextState]=useState<{status:'idle'|'loading'|'complete'|'error';key?:string;result?:Qualification;error?:string;operation?:StoredIntakeOperation}>({status:'idle'});
 const [ingesting,setIngesting]=useState(false),[requestError,setRequestError]=useState(''),[busy,setBusy]=useState('');
 const [promptNotice,setPromptNotice]=useState<PromptNotice|null>(null);
 const [pendingPrompt,setPendingPrompt]=useState<{beforeIdentity:string;original:string;snapshot:Mission;prompt:PromptArtifact;qualification:Qualification;id:string}|null>(null);
 const [promptRequest,setPromptRequest]=useState('');
 const promptIdentity=(value:Mission)=>JSON.stringify([value.name,value.description,value.intake?.draft??'',(value.intake?.messages??[]).filter(message=>message.role==='user').map(message=>message.content)]);
 const [reviewRetry,setReviewRetry]=useState(0),[cueRetry,setCueRetry]=useState(0);
 const [requestRecovery,setRequestRecovery]=useState<'retry'|'check'|null>(null);
 const lastRequest=useRef<{snapshot:Mission;key:string}|null>(null);
 const preparer=useRef(createIntakePreparer()),queue=useRef(Promise.resolve()),sourceQueue=useRef(Promise.resolve()),sending=useRef(false);
 const key=sourceKey(mission),cueKey=cueFingerprint(mission),previewKey=progressiveInputKey(mission),review=currentSourceReview(mission),preview=currentSourcePreview(mission),text=sourceMaterial(mission);
 const requestText=missionRequestText(mission),suggestionText=requestSuggestionText(mission),draft=mission.intake?.draft??'',messages=mission.intake?.messages??[];
 const confirmed=Boolean(mission.intake?.qualificationId&&mission.intake?.qualification?.ready);
 const context=mission.intake?.qualification??(contextState.key===cueKey?contextState.result:undefined);
 const descriptors=displayedDescriptors(mission,context),inputDescriptors=intakeInputDescriptors(mission);
 for(const key of descriptorKeys)if(!descriptors[key]&&!cueIsHumanLocked(mission,key))descriptors[key]=inputDescriptors[key]??preview?.descriptors[key]??null;
 const featureCount=Object.values(mission.features??defaultMissionFeatures).filter(Boolean).length;
 // The server never reuses an offline reading, so a new attempt reaches the model once intelligence is back.
 const localReading=Boolean(review&&(sourceState.key===key&&sourceState.operation?.readinessMethod===OFFLINE_INTAKE_METHOD||/^Quoted local reading only\./.test(review.summary)));
 const retryFullReview=()=>{updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,sourceReview:undefined,sourceReviewId:undefined}}),'system');setReviewRetry(value=>value+1);};
 const sourceBusy=!disabled&&!busy&&!confirmed&&!review&&sourceState.status==='loading'&&sourceState.key===key;
 const overallBusy=Boolean(busy||ingesting||sourceBusy);
 useEffect(()=>{onBusyChange(overallBusy);return()=>onBusyChange(false);},[overallBusy,onBusyChange]);
 // Source analysis has its own queue, so a running preview never delays it.
 function enqueue<T>(work:()=>Promise<T>,lane=queue):Promise<T>{const result=lane.current.then(work,work);lane.current=result.then(()=>{},()=>{});return result;}
 const preparationKey=(operation:StoredIntakeOperation['operation'],snapshot:Mission)=>`${operation}:${operation==='qualify'||operation==='prompt'?READINESS_METHOD+':':''}${operation==='source-review'?sourceKey(snapshot):fingerprint(snapshot)}`;
 async function prepare(operation:StoredIntakeOperation['operation'],snapshot:Mission,newAttempt=false){
  return preparer.current.prepare(preparationKey(operation,snapshot),operation,snapshot,newAttempt);
 }
 // A source review already under way finishes, and its fields land, before Prompt Improvement reads the inputs. Otherwise the
 // review's own fields changed the inputs mid-generation and the person was told to send again. Optimization needs no wait:
 // it pauses automatic work, which sets a running review aside.
 async function sourceReviewSettled(){for(let lane=sourceQueue.current;;lane=sourceQueue.current){await lane.catch(()=>{});if(lane===sourceQueue.current)return;}}
 useEffect(()=>{
  if(!ready||disabled||pauseAutomatic||busy||confirmed)return;
  const timer=setTimeout(()=>updateDraft(current=>progressiveIntake(cleanGeneratedFields(current)),'system'),150);return()=>clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[previewKey,ready,disabled,pauseAutomatic,busy,confirmed]);
 useEffect(()=>{
  if(pauseAutomatic||!ready||disabled||confirmed||text.trim().length<20||text.length>SOURCE_TEXT_LIMIT||review)return;
  let cancelled=false;
  const timer=setTimeout(()=>{
   setSourceState({status:'loading',key});
   void enqueue(async()=>{
    if(cancelled||sourceKey(latest.current)!==key)return;const snapshot=latest.current;const result=await prepare('source-review',snapshot,reviewRetry>0);if(cancelled)return;
    if(result.status!=='completed'||!result.sourceReview){setSourceState({status:'error',key,operation:result,error:publicIntakeError(result.error,result.status==='running'?'Source review is still running. Check it again; no additional generation will be started.':result.status==='blocked'?'Source review stopped before completing. Your source is retained. Retry source review.':'Source review ended without a confirmed result. Your source is retained. Retry source review to start a new review.')});return;}
    // The reviewed fields reach this component at once, so a prompt that waited for this review reads them.
    const reviewed=result.sourceReview;latest.current=applySourcePrefill(latest.current,reviewed,result.id);updateDraft(current=>applySourcePrefill(current,reviewed,result.id),'system');setSourceState({status:'complete',key,operation:result});
   },sourceQueue).catch(error=>{if(!cancelled)setSourceState({status:'error',key,error:errorMessage(error)});});
  },250);
  return()=>{cancelled=true;clearTimeout(timer);};
  // Source identity controls review; human edits do not restart it. A chat reply that confirms the request must not discard a review already under way.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,ready,disabled,reviewRetry,pauseAutomatic]);
 useEffect(()=>{
  if(pauseAutomatic||!ready||disabled||busy||sourceBusy||ingesting||suggestionText.trim().length<10||suggestionText.length>16000||confirmed)return;
  let cancelled=false;
  const timer=setTimeout(()=>{setContextState({status:'loading',key:cueKey});void enqueue(async()=>{
   if(cancelled||cueFingerprint(latest.current)!==cueKey)return;const snapshot=latest.current,expected=fingerprint(snapshot);const result=await prepare('cues',snapshot,cueRetry>0);if(cancelled||cueFingerprint(latest.current)!==cueKey)return;
   if(result.status!=='completed'||!result.qualification){setContextState({status:'error',key:cueKey,operation:result,error:publicIntakeError(result.error,result.status==='running'?'The context preview is still running. Check it again; no additional generation will be started.':result.status==='blocked'?'Intake preparation stopped before completing. Your inputs are retained. Retry the current inputs.':'The context preview ended without a confirmed result. Your inputs are retained. Retry to start a new preview.')});return;}
   if(fingerprint(latest.current)!==expected)return;
   const next=applyChatPrefill(latest.current,result.qualification.chatUpdates);latest.current=next;if(next!==snapshot)updateDraft(next,'system');
   setContextState({status:'complete',key:cueFingerprint(next),result:result.qualification});
  }).catch(error=>{if(!cancelled)setContextState({status:'error',key:cueKey,error:requestFailure(error)});});},1000);
  return()=>{cancelled=true;clearTimeout(timer);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[cueKey,ready,disabled,busy,sourceBusy,ingesting,confirmed,cueRetry,pauseAutomatic]);
 async function send(operation:'review'|'prompt'='review',forLaunch=false,provided?:Mission,checking=false):Promise<Mission>{
  if(sending.current||!ready||!forLaunch&&disabled)throw new IntakeNotice('Wait for the current request preparation.');
  if(operation==='prompt'&&!forLaunch&&!checking&&!provided){sending.current=true;setBusy(operation);if(sourceState.status==='loading')setPromptNotice({kind:'working',message:'Finishing the source review first, so the prompt reads it. Your intake is retained while this runs.'});await sourceReviewSettled();}
  const before=checking&&lastRequest.current?lastRequest.current.snapshot:provided??latest.current;if(provided)latest.current=provided;
  if(forLaunch&&before.intake?.optimization&&before.intake.refinementAcceptance?.digest===refinementDigest(before))return before;
  if(forLaunch&&before.intake?.qualificationId&&before.intake.qualification?.ready&&!before.intake.draft?.trim()&&(!before.intake.axiomEnabled||before.intake.prompt))return before;
  sending.current=true;setRequestError('');setRequestRecovery(null);setBusy(operation);
  let promptOutcome:PromptNotice|undefined;
  if(operation==='prompt'){setPendingPrompt(null);setPromptRequest(executionRequestText(before));setPromptNotice({kind:'working',message:'Reviewing your objective and context, then generating the prompt. Your intake is retained while this runs.'});}
  try{
   const request=executionRequestText(before);
   if(!forLaunch&&operation==='review'&&!latestChatText(before).trim())throw new IntakeNotice('Type a message for the Mission Conductor.');
   if((forLaunch||operation==='prompt')&&request.trim().length<10)throw new IntakeNotice(operation==='prompt'?'Describe your intended outcome in the request box or Mission Description before generating a prompt. Chat is optional.':'Describe your request in at least 10 characters.');
   if(request.length>16000)throw new IntakeNotice('Keep the combined request under 16,000 characters.');
   const submitted=submittedDraft(before);
   const snapshot:Mission={...submitted,intake:{...submitted.intake,axiomEnabled:operation==='prompt',qualification:undefined,qualificationId:undefined,prompt:undefined}};
   if(!checking){latest.current=snapshot;updateDraft(snapshot,'system');}const expected=fingerprint(snapshot);
   if(operation==='review'&&!forLaunch)lastRequest.current={snapshot,key:preparationKey(operation,snapshot)};
   let result=await prepare(forLaunch?'qualify':operation,snapshot,true);
   if(forLaunch&&result.status==='completed'&&!result.qualification?.ready&&missionRequestText(snapshot).trim().length>=10)result=await prepare('review',snapshot,true);
   if(result.status!=='completed'||!result.qualification){
    const pending=result.status==='running',unconfirmed=result.status==='indeterminate';
    const fallback=pending?'This review is still running. Check the saved review; no additional generation will be started.':unconfirmed?'This review ended without a confirmed result. Your inputs are retained. Retry the request to start a new review.':'Intake preparation stopped before completing. Your inputs are retained. Send the current request to try again.';
    const message=publicIntakeError(result.error,operation==='prompt'?(pending?'Prompt preparation is still running. Click Generate again to check it; no additional generation will be started.':unconfirmed?'Prompt preparation ended without a confirmed result. Your inputs are retained. Click Generate again to start a new attempt.':'Prompt preparation stopped before completion. Your inputs are retained. Review the current request before trying again.'):fallback);
    if(operation==='prompt')promptOutcome={kind:pending?'pending':'error',message};
    throw new IntakeNotice(message);
   }
   if(fingerprint(latest.current)!==expected){
    // Source analysis and the person's edits keep flowing during a chat turn, so the reply merges into the current draft. Readiness is checked again before launch.
    if(operation==='review'&&!forLaunch){const merged=applyChatReply(latest.current,snapshot,result.qualification.chatUpdates);const kept={...merged,intake:{...merged.intake!,qualification:undefined,qualificationId:undefined,messages:[...(merged.intake?.messages??[]),{role:'assistant' as const,content:result.qualification.answer}]}};latest.current=kept;updateDraft(kept,'system');return kept;}
    throw new IntakeNotice('Your inputs changed during review. Your edits were kept; send the updated request to confirm it.');
   }
   if(operation==='prompt'&&result.qualification.ready&&result.prompt){
    latest.current=before;updateDraft(before,'system');
    setPendingPrompt({beforeIdentity:promptIdentity(before),original:executionRequestText(before),snapshot,prompt:result.prompt,qualification:result.qualification,id:result.id});
    setPromptNotice(null);
    return before;
   }
   let prepared=applyChatPrefill(latest.current,result.qualification.chatUpdates);
   if(operation==='prompt'&&result.prompt)prepared=missionWithGeneratedPrompt(prepared,result.prompt);
   const next:Mission={...prepared,intake:{...prepared.intake,axiomEnabled:operation==='prompt',qualificationId:result.id,qualification:result.qualification,prompt:result.prompt,messages:[...(snapshot.intake?.messages??[]),{role:'assistant',content:result.qualification.answer}]}};
   latest.current=next;updateDraft(next,'system');
   if(forLaunch&&!result.qualification.ready)throw new IntakeNotice(result.qualification.clarifications.join(' ')||'Confirm a clear objective and at least three grounded descriptors.');
   if(operation==='prompt'&&!result.qualification.ready){
    const missingObjective=!result.qualification.objective;
    const message=`Prompt not generated. ${result.qualification.count} of 5 context cues are grounded. ${missingObjective?'Confirm what TraceGrid should investigate or produce in Mission Description.':result.qualification.clarifications.join(' ')||'Add enough grounded context to confirm at least three of Who, What, When, Where and Why.'}`;
    promptOutcome={kind:'needs-input',message,suggestedObjective:missingObjective&&(isAutoField(next,'description')||isChatField(next,'description'))};throw new IntakeNotice(message);
   }
   if(operation==='prompt'&&result.qualification.ready&&!result.prompt)throw new IntakeNotice('AxiomForge did not return a prompt artifact. Your request and edits are retained.');
   return next;
  }catch(error){if(operation==='prompt')setPromptNotice(promptOutcome??{kind:'error',message:promptFailure(error)});else {setRequestError(requestFailure(error));if(lastRequest.current){const outcome=preparer.current.outcome(lastRequest.current.key);setRequestRecovery(outcome==='completed'?null:outcome==='running'||outcome==='unconfirmed'?'check':'retry');}}throw error;}finally{sending.current=false;setBusy('');}
 }
 async function propose(){
  if(sending.current||!ready||disabled)throw new IntakeNotice('Wait for the current request preparation.');
  const before=latest.current,expected=fingerprint(before),snapshot=submittedDraft(before);sending.current=true;setBusy('optimize');setRequestError('');
  try{const result=await enqueue(()=>{if(fingerprint(latest.current)!==expected)throw new IntakeNotice('Your inputs changed before review began. Send the current request when you are ready.');return prepare('optimize',snapshot,true);});if(fingerprint(latest.current)!==expected)throw new IntakeNotice('Your inputs changed during review. Your edits were kept; send the updated request to confirm it.');const candidate=acceptedRefinementDraft(snapshot,proposedRefinement(snapshot,result));return {before:expected,mission:{...candidate,intake:{...candidate.intake!,qualificationId:result.id,qualification:result.qualification}},operation:result};}finally{sending.current=false;setBusy('');}
 }
 useImperativeHandle(ref,()=>({prepare:mission=>send('review',true,mission),propose}));
 useEffect(()=>{
  if(!pendingPrompt||promptIdentity(mission)===pendingPrompt.beforeIdentity)return;
  setPendingPrompt(null);
  setPromptNotice({kind:'success',message:'Your inputs changed after generation. Generate a new prompt for the current intake.'});
 },[mission,pendingPrompt]);
 function acceptPrompt(){
  const pending=pendingPrompt;if(!pending)return;
  if(promptIdentity(latest.current)!==pending.beforeIdentity){setPendingPrompt(null);setPromptNotice({kind:'success',message:'Your inputs changed after generation. Generate a new prompt for the current intake.'});return;}
  try{
   let prepared=applyChatPrefill(pending.snapshot,pending.qualification.chatUpdates);
   prepared=missionWithGeneratedPrompt(prepared,pending.prompt);
   const next:Mission={...prepared,intake:{...prepared.intake,axiomEnabled:true,qualificationId:pending.id,qualification:pending.qualification,prompt:pending.prompt,messages:[...(pending.snapshot.intake?.messages??[]),{role:'assistant',content:pending.qualification.answer}]}};
   latest.current=next;updateDraft(next,'system');setPendingPrompt(null);
   setPromptNotice({kind:'success',message:'Prompt ready. Mission Description now contains the editable master prompt. No mission has been started.'});
  }catch(error){setPromptNotice({kind:'error',message:promptFailure(error)});}
 }
 function dismissPrompt(){setPendingPrompt(null);setPromptNotice(null);}
 const perform=(operation:'review'|'prompt'='review')=>{void send(operation).catch(()=>{});};
 const changeDetail=(descriptor:Descriptor,value:string)=>updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,details:{...current.intake?.details,[descriptor]:value}}}));
 const available=!disabled&&ready;
 const promptFeedback=<>
  <p id="prompt-requirements" className="text-[10px] leading-5 text-slate-500">Generate on demand from your current information. The Mission Conductor checks your objective and at least 3 of Who, What, When, Where and Why first. Chat is optional. This button does not start a mission; changing the inputs requires a new prompt.</p>
  {promptNotice&&<div role={promptNotice.kind==='error'||promptNotice.kind==='needs-input'?'alert':'status'} className={`space-y-2 rounded-lg border p-3 text-xs leading-5 ${promptNotice.kind==='error'||promptNotice.kind==='needs-input'?'border-amber-400/20 text-amber-200':'border-violet-400/20 text-violet-200'}`}><p>{promptNotice.kind==='success'&&!mission.intake?.prompt?'Your inputs changed after generation. Generate a new prompt for the current intake.':promptNotice.message}</p><IntakeRecoveryHelp message={promptNotice.message}/>{promptNotice.suggestedObjective&&<p>If the proposed description matches your intent, choose “Use this as my objective” above. Otherwise, edit it to state your goal.</p>}{!needsIntakeRecovery(promptNotice.message)&&(promptNotice.kind==='needs-input'||promptNotice.kind==='error'||promptNotice.kind==='success')&&<button type="button" onClick={()=>{const field=document.getElementById('mission-description');field?.focus();field?.scrollIntoView({block:'center',behavior:'smooth'});}} className="font-medium underline underline-offset-4">{promptNotice.kind==='success'?'Review mission description':'Edit mission objective'}</button>}</div>}
  {overallBusy&&busy!=='prompt'&&<p role="status" className="text-xs leading-5 text-slate-400">{ingesting?'Source extraction is running.':sourceBusy?'Source review is running.':'A request review is running.'} Prompt generation will be available when it finishes.</p>}
  {!ready&&<p role="status" className="text-xs text-slate-400">Loading your saved intake before prompt generation.</p>}
 </>;
 const refinementCards=<RequestCompleteness descriptors={descriptors} confirmed={confirmed} editing={editing} available={available} mission={mission} onSelect={descriptor=>setEditing(editing===descriptor?null:descriptor)} onChange={changeDetail} onClear={descriptor=>changeDetail(descriptor,'')} notice={<>{!confirmed&&contextState.status==='loading'&&contextState.key===cueKey&&<p role="status" className="mt-4 flex items-center gap-2 text-xs text-violet-300"><Loader2 className="h-3 w-3 animate-spin" />Updating mission intake from your current inputs…</p>}{contextState.status==='error'&&contextState.key===cueKey&&<div role="alert" className="mt-4 text-xs text-amber-200"><p>{contextState.error}</p><IntakeRecoveryHelp message={contextState.error}/><button type="button" disabled={!available||overallBusy} onClick={()=>setCueRetry(value=>value+1)} className="mt-2 underline">{contextState.operation?.status==='running'?'Check saved intake preparation':'Retry intake preparation'}</button></div>}</>} />;
 return <><SourceInput disabled={disabled||busy==='prompt'||busy==='optimize'} onBusyChange={setIngesting} reviewProgress={sourceState.key===key?sourceState.status:'idle'}/><section aria-label="Ground the request" className="overflow-hidden rounded-3xl border border-violet-500/20 bg-slate-950/40">
  <div className="flex items-start justify-between gap-4 border-b border-slate-700/50 p-5 sm:px-8"><div className="flex items-center gap-3"><span className="rounded-xl border border-violet-400/20 bg-violet-500/10 p-3 inline-flex"><MessageSquare className="h-5 w-5 text-violet-300" /></span><div><h2 className="text-sm font-semibold text-white">Request workspace</h2><p className="mt-1 text-xs text-slate-400">Optional chat · describe your intended outcome, or fill in Mission settings directly.</p></div></div><button type="button" aria-label="Clear request conversation" disabled={!available||!!busy} onClick={()=>{setRequestError('');updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,draft:'',messages:[]}}));}} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white disabled:opacity-40"><RotateCcw className="h-4 w-4" /></button></div>
  <div className="space-y-5 p-5 sm:p-8">
   <div className="flex flex-wrap gap-2 text-[10px] text-slate-400"><span className="max-w-full break-words rounded-full border border-slate-700/60 bg-white/5 px-3 py-1.5">{text.length>=20?mission.contentSource?.name||'Pasted source':'Request only · no attached evidence'}</span><span className="rounded-full border border-slate-700/60 bg-white/5 px-3 py-1.5">{featureCount} features selected</span><span className="rounded-full border border-slate-700/60 bg-white/5 px-3 py-1.5">TraceGrid Intelligence</span></div>
   {(ingesting||review||sourceBusy||(sourceState.key===key&&sourceState.status==='error'))&&<div aria-live="polite" className="rounded-xl border border-violet-400/20 bg-violet-500/5 p-4 text-xs leading-6 text-slate-400">{ingesting||sourceBusy?<p role="status" className="flex items-center gap-2 text-violet-300"><Loader2 className="h-4 w-4 shrink-0 animate-spin" />{ingesting?'Reading your material.':'Reviewing your source.'} Keep chatting with me; I’ll fill in the intake as the analysis finishes.</p>:review?<><SourceReviewEvidence mission={mission}/>{localReading&&<div className="mt-2"><p className="text-amber-200">TraceGrid intelligence was unavailable, so only a quoted local reading ran. Fields it could not confirm from the source were left blank.</p><button type="button" disabled={!!busy||!available} onClick={retryFullReview} className="mt-2 font-medium text-violet-300">Retry full source review</button></div>}{Boolean(mission.intake?.autoFields?.length)&&<p className="mt-2 text-violet-300">Suggested in the form: {mission.intake!.autoFields!.map(field=>labels[field]).join(', ')}.</p>}<p className="mt-2 text-slate-500">Source context supports your request. Every suggestion is editable; your choices take priority. Running uses these suggestions until you edit them.</p></>:<><p role="alert">{sourceState.error}</p><IntakeRecoveryHelp message={sourceState.error}/><button type="button" disabled={!!busy||!available} onClick={()=>setReviewRetry(value=>value+1)} className="mt-2 font-medium text-violet-300">{sourceState.operation?.status==='running'?'Check saved source review':'Retry source review'}</button></>}</div>}
   <ConductorChat messages={messages.map(message=>({role:message.role==='user'?'user':'assistant',content:message.content??''}))} value={draft} onChange={value=>updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,draft:value}}))} onSend={()=>perform()} disabled={!available} busy={!!busy} canSend={Boolean(!busy&&draft.trim().length>0&&requestText.length<=16000)} inputLabel="Your mission request" conversationLabel="Request conversation" maxLength={16000} error={requestError}
    introduction="Tell me what you want to investigate, understand or produce. I can explain which inputs matter, suggest the scope and outputs, and fill the intake as we talk. I’ll ask about missing details rather than invent them. You can also fill the form yourself; your edits and cleared fields stay yours."
    thinking={busy==='prompt'?'Checking context and preparing the AxiomForge prompt…':'Reading your context and refining the request…'}
    placeholder={messages.length?'Add a clarification, narrow the request, or answer the questions above…':'For the city transit team, assess ferry disruptions in Seattle next week so we can plan alternate routes.'}
    counter={<span className={`text-[10px] ${requestText.length>16000?'text-red-300':'text-slate-500'}`}>Request total: {requestText.length.toLocaleString()} / 16,000 · Ctrl/⌘ + Enter</span>} promptImprovement={{onClick:()=>perform('prompt'),disabled:!available||overallBusy,busy:busy==='prompt'&&!pendingPrompt,describedBy:'prompt-requirements',request:promptRequest}}
    afterMessages={pendingPrompt&&<AxiomPromptApproval original={pendingPrompt.original} revised={pendingPrompt.prompt.master} task={pendingPrompt.prompt.task} rubric={pendingPrompt.prompt.rubric} onAccept={acceptPrompt} onDismiss={dismissPrompt}/>}/>
   <div className="space-y-3">{promptFeedback}</div>
   {requestError&&requestRecovery&&<div className="space-y-2 text-xs leading-5 text-slate-400"><p>{requestRecovery==='check'?'Check the original request before submitting it again. This will not start another generation.':'Your request is retained. You can retry it without retyping; your current edits stay in place.'}</p><button type="button" disabled={!available||!!busy} onClick={()=>{void send('review',false,undefined,requestRecovery==='check').catch(()=>{});}} className="font-medium text-violet-300 underline underline-offset-4 disabled:opacity-40">{requestRecovery==='check'?'Check saved request review':'Retry request review'}</button></div>}
   <IntakeRecoveryHelp message={requestError}/>
   <p aria-live="polite" className={`text-xs leading-5 ${confirmed?'text-violet-300':'text-slate-500'}`}>{!featureCount?'No outputs selected yet; the Conductor can suggest relevant outputs from your request.':confirmed?(mission.intake?.axiomEnabled&&!mission.intake.prompt?'Request grounded. You can generate an optional AxiomForge prompt or run the mission without one.':'Request ready. Your source, objective and selected scope will be assessed together.'):isAutoField(mission,'description')?'A source-derived objective needs your confirmation before running. Choose “Use this as my objective” or describe your goal.':'Send your request or click Run mission to confirm a clear objective and at least three grounded descriptors.'}</p>
  </div>
 </section>{children?children(refinementCards):<div className="space-y-5">{refinementCards}</div>}</>;
});
