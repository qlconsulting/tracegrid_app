'use client';
import { forwardRef,useEffect,useLayoutEffect,useImperativeHandle,useRef,useState } from 'react';
import { Check,ChevronDown,Loader2,MessageSquare,RotateCcw,Send,Sparkles } from 'lucide-react';
import { useWorkspace,type DraftUpdate } from './WorkspaceProvider';
import type { Mission } from '@/lib/tracegrid/intelligence-types';
import { descriptorKeys,type Qualification,type StoredIntakeOperation } from '@/lib/tracegrid/intake/contracts';
import { applySourcePrefill,currentSourceReview,displayedDescriptors,isAutoField,sourceKey,sourceMaterial } from '@/lib/tracegrid/intake/prefill';
import { missionRequestText,scopeText } from '@/lib/tracegrid/intake/qualification';
import { intakeFingerprint as fingerprint,submittedDraft } from '@/lib/tracegrid/intake/draft';
import { applyChatPrefill,isChatField,requestSuggestionText } from '@/lib/tracegrid/intake/chat-prefill';
import type { PrefillField } from '@/lib/tracegrid/intake/prefill-contracts';
import { defaultMissionFeatures } from '@/lib/tracegrid/conductor/local-input';
import { SourceInput,intakeRequest as jsonRequest } from './intake/SourceInput';

type Descriptor=typeof descriptorKeys[number];
const hints={who:'Actors or intended audience',what:'Question, task, event or deliverable',when:'Date, period or deadline',where:'Location or operating context',why:'Purpose or decision to support'};
const labels:Record<PrefillField,string>={name:'mission name',description:'proposed objective',startDate:'start date',endDate:'end date',focus:'collection focus',keywords:'keywords',sourceScope:'source scope',timeZone:'time zone',features:'analytical outputs',expectedDeliverable:'deliverable',searchTargets:'search targets',priority:'priority',confidence:'required confidence target',outputLanguage:'output language'};
const cueFingerprint=(mission:Mission)=>JSON.stringify([sourceKey(mission),requestSuggestionText(mission),missionRequestText(mission),scopeText({...mission,startDate:isChatField(mission,'startDate')?'':mission.startDate,endDate:isChatField(mission,'endDate')?'':mission.endDate,timeZone:isChatField(mission,'timeZone')?undefined:mission.timeZone})]);
const errorMessage=(value:unknown)=>value instanceof Error?value.message:'The request could not be completed. Your edits are retained.';
export function SourceFieldHint({mission,field,updateDraft}:{mission:Mission;field:PrefillField;updateDraft?:DraftUpdate}) {
 const fromRequest=isChatField(mission,field),fromSource=isAutoField(mission,field);
 if(!fromRequest&&!fromSource)return null;
 const suggestion=fromRequest?mission.intake?.requestSuggestions?.[field]:currentSourceReview(mission)?.suggestions[field];
 return <div className="mt-2 text-xs leading-5 text-violet-300"><span>Suggested from {fromRequest?'your intake':'source'}{fromSource&&(field==='startDate'||field==='endDate')?' · not an active collection boundary until accepted':''}. Edit or clear this field to keep your own choice.</span>{suggestion?.quote&&<details className="mt-1"><summary className="cursor-pointer text-violet-300/80">Supporting {fromRequest?'input':'source excerpt'}</summary><p className="mt-1 whitespace-pre-wrap break-words text-slate-400">“{suggestion.quote}”</p></details>}{updateDraft&&(field==='description'||fromSource&&['startDate','endDate'].includes(field))&&<button type="button" onClick={()=>updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,humanFields:[...new Set([...(current.intake?.humanFields??[]),field])]}}))} className="mt-1 font-medium underline underline-offset-4">{field==='description'?'Use this as my objective':'Use this date'}</button>}</div>;
}
export type GroundedRequestHandle={prepare():Promise<Mission>};
export const GroundedRequest=forwardRef<GroundedRequestHandle,{disabled?:boolean;onBusyChange:(busy:boolean)=>void}>(function GroundedRequest({disabled=false,onBusyChange},ref){
 const {workspace,updateDraft,ready}=useWorkspace();const mission=workspace.draft;
 const latest=useRef(mission);useLayoutEffect(()=>{latest.current=mission;},[mission]);
 const [editing,setEditing]=useState<Descriptor|null>(null);
 const [sourceState,setSourceState]=useState<{status:'idle'|'loading'|'complete'|'error';key?:string;error?:string;operation?:StoredIntakeOperation}>({status:'idle'});
 const [contextState,setContextState]=useState<{status:'idle'|'loading'|'complete'|'error';key?:string;result?:Qualification;error?:string}>({status:'idle'});
 const [ingesting,setIngesting]=useState(false),[requestError,setRequestError]=useState(''),[busy,setBusy]=useState('');
 const [reviewRetry,setReviewRetry]=useState(0);
 const operationIds=useRef(new Map<string,string>()),queue=useRef(Promise.resolve()),sending=useRef(false);
 const key=sourceKey(mission),cueKey=cueFingerprint(mission),review=currentSourceReview(mission),text=sourceMaterial(mission);
 const requestText=missionRequestText(mission),suggestionText=requestSuggestionText(mission),draft=mission.intake?.draft??'',messages=mission.intake?.messages??[];
 const confirmed=Boolean(mission.intake?.qualificationId&&mission.intake?.qualification?.ready);
 const context=mission.intake?.qualification??(contextState.key===cueKey?contextState.result:undefined);
 const descriptors=displayedDescriptors(mission,context);const count=descriptorKeys.filter(item=>descriptors[item]).length;
 const featureCount=Object.values(mission.features??defaultMissionFeatures).filter(Boolean).length;
 const sourceBusy=!disabled&&!busy&&!confirmed&&!review&&sourceState.status==='loading'&&sourceState.key===key;
 const overallBusy=Boolean(busy||ingesting||sourceBusy);
 useEffect(()=>{onBusyChange(overallBusy);return()=>onBusyChange(false);},[overallBusy,onBusyChange]);
 function enqueue<T>(work:()=>Promise<T>):Promise<T>{const result=queue.current.then(work,work);queue.current=result.then(()=>{},()=>{});return result;}
 async function prepare(operation:StoredIntakeOperation['operation'],snapshot:Mission,newAttempt=false){
  const cacheKey=`${operation}:${operation==='source-review'?sourceKey(snapshot):fingerprint(snapshot)}`;
  if(newAttempt)operationIds.current.delete(cacheKey);
  let requestId=operationIds.current.get(cacheKey);if(!requestId){requestId=crypto.randomUUID();operationIds.current.set(cacheKey,requestId);}
  let result=await jsonRequest({operation,requestId,mission:snapshot}) as StoredIntakeOperation;
  for(let attempt=0;result.status==='running'&&attempt<30;attempt++){
   await new Promise(resolve=>setTimeout(resolve,2000));const response=await fetch(`/api/intake?requestId=${encodeURIComponent(result.id)}`,{cache:'no-store'});const saved=await response.json();if(!response.ok)throw new Error(saved.error?.message||saved.error||'The saved review is unavailable. Check again before requesting another generation.');result=saved;
  }
  return result;
 }
 useEffect(()=>{
  if(!ready||disabled||busy||confirmed||text.trim().length<20||text.length>60000||review)return;
  let cancelled=false;const snapshot=mission;
  const timer=setTimeout(()=>{
   setSourceState({status:'loading',key});
   void enqueue(async()=>{
    if(cancelled)return;const result=await prepare('source-review',snapshot,reviewRetry>0&&sourceState.operation?.status==='blocked');if(cancelled)return;
    if(result.status!=='completed'||!result.sourceReview){setSourceState({status:'error',key,operation:result,error:result.error||'The saved source review is still pending. Check it again; no additional generation will be started.'});return;}
    updateDraft(current=>applySourcePrefill(current,result.sourceReview!,result.id),'system');setSourceState({status:'complete',key,operation:result});
   }).catch(error=>{if(!cancelled)setSourceState({status:'error',key,error:errorMessage(error)});});
  },900);
  return()=>{cancelled=true;clearTimeout(timer);};
  // Source identity controls review; human edits do not restart it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,ready,disabled,busy,confirmed,reviewRetry]);
 useEffect(()=>{
  if(!ready||disabled||busy||sourceBusy||ingesting||suggestionText.trim().length<10||suggestionText.length>16000||confirmed)return;
  let cancelled=false;const snapshot=mission;const expected=fingerprint(snapshot);
  const timer=setTimeout(()=>{setContextState({status:'loading',key:cueKey});void enqueue(async()=>{
   if(cancelled||cueFingerprint(latest.current)!==cueKey)return;const result=await prepare('cues',snapshot);if(cancelled||cueFingerprint(latest.current)!==cueKey)return;
   if(result.status!=='completed'||!result.qualification)throw new Error(result.error||'The context preview is pending. Send your request to check readiness.');
   if(fingerprint(latest.current)!==expected)return;
   const next=applyChatPrefill(latest.current,result.qualification.chatUpdates);latest.current=next;if(next!==snapshot)updateDraft(next,'system');
   setContextState({status:'complete',key:cueFingerprint(next),result:result.qualification});
  }).catch(error=>{if(!cancelled)setContextState({status:'error',key:cueKey,error:errorMessage(error)});});},1500);
  return()=>{cancelled=true;clearTimeout(timer);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[cueKey,ready,disabled,busy,sourceBusy,ingesting,confirmed]);
 async function send(operation:'review'|'prompt'='review',forLaunch=false):Promise<Mission>{
  if(sending.current||!ready||!forLaunch&&disabled)throw new Error('Wait for the current request preparation.');
  const before=latest.current;
  if(forLaunch&&before.intake?.qualificationId&&before.intake.qualification?.ready&&!before.intake.draft?.trim()&&(!before.intake.axiomEnabled||before.intake.prompt))return before;
  sending.current=true;setRequestError('');setBusy(operation);
  try{
   const request=missionRequestText(before);
   if(request.trim().length<10)throw new Error(operation==='prompt'?'Describe your intended outcome in the request box or Mission Description before generating a prompt. Chat is optional.':'Describe your request in at least 10 characters.');
   if(request.length>16000)throw new Error('Keep the combined request under 16,000 characters.');
   const submitted=submittedDraft(before);
   const snapshot:Mission={...submitted,intake:{...submitted.intake,axiomEnabled:operation==='prompt',qualification:undefined,qualificationId:undefined,prompt:undefined}};
   if(!Object.entries(snapshot.features??defaultMissionFeatures).some(([id,enabled])=>id!=='export'&&enabled))throw new Error('Select at least one analytical output.');
   latest.current=snapshot;updateDraft(snapshot,'system');const expected=fingerprint(snapshot);
   const result=await enqueue(async()=>{if(fingerprint(latest.current)!==expected)throw new Error('Your inputs changed before review began. Send the current request when you are ready.');return prepare(operation,snapshot);});
   if(result.status!=='completed'||!result.qualification)throw new Error(result.error||'This preparation is still pending. Check the saved review before starting another generation.');
   if(fingerprint(latest.current)!==expected)throw new Error('Your inputs changed during review. Your edits were kept; send the updated request to confirm it.');
   const prepared=applyChatPrefill(latest.current,result.qualification.chatUpdates);
   const next:Mission={...prepared,intake:{...prepared.intake,axiomEnabled:operation==='prompt',qualificationId:result.id,qualification:result.qualification,prompt:result.prompt,messages:[...(snapshot.intake?.messages??[]),{role:'assistant',content:result.qualification.answer}]}};
   latest.current=next;updateDraft(next,'system');
   if(forLaunch&&!result.qualification.ready)throw new Error(result.qualification.clarifications.join(' ')||'Confirm a clear objective and at least three grounded descriptors.');
   if(operation==='prompt'&&!result.qualification.ready)throw new Error(`Prompt not generated. Confirm a clear objective and at least 3 of Who, What, When, Where and Why (${result.qualification.count}/5 grounded). ${result.qualification.clarifications.join(' ')}`);
   if(operation==='prompt'&&result.qualification.ready&&!result.prompt)throw new Error('AxiomForge did not return a prompt artifact. Your request and edits are retained.');
   return next;
  }catch(error){setRequestError(errorMessage(error));throw error;}finally{sending.current=false;setBusy('');}
 }
 useImperativeHandle(ref,()=>({prepare:()=>send('review',true)}));
 const perform=(operation:'review'|'prompt'='review')=>{void send(operation).catch(()=>{});};
 const changeDetail=(descriptor:Descriptor,value:string)=>updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,details:{...current.intake?.details,[descriptor]:value}}}));
 const available=!disabled&&ready;
 return <><SourceInput disabled={disabled||!!busy} onBusyChange={setIngesting}/><section aria-label="Ground the request" className="overflow-hidden rounded-3xl border border-violet-500/20 bg-slate-950/40">
  <div className="flex items-start justify-between gap-4 border-b border-slate-700/50 p-5 sm:px-8"><div className="flex items-center gap-3"><span className="rounded-xl border border-violet-400/20 bg-violet-500/10 p-3 inline-flex"><MessageSquare className="h-5 w-5 text-violet-300" /></span><div><h2 className="text-sm font-semibold text-white">Request workspace</h2><p className="mt-1 text-xs text-slate-400">Optional chat · describe your intended outcome, or fill in Mission settings directly.</p></div></div><button type="button" aria-label="Clear request conversation" disabled={!available||!!busy} onClick={()=>{setRequestError('');updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,draft:'',messages:[],details:{}}}));}} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white disabled:opacity-40"><RotateCcw className="h-4 w-4" /></button></div>
  <div className="space-y-5 p-5 sm:p-8">
   <div className="flex flex-wrap gap-2 text-[10px] text-slate-400"><span className="max-w-full break-words rounded-full border border-slate-700/60 bg-white/5 px-3 py-1.5">{text.length>=20?mission.contentSource?.name||'Pasted source':'Request only · no attached evidence'}</span><span className="rounded-full border border-slate-700/60 bg-white/5 px-3 py-1.5">{featureCount} features selected</span><span className="rounded-full border border-slate-700/60 bg-white/5 px-3 py-1.5">TraceGrid Intelligence</span></div>
   {(review||sourceBusy||(sourceState.key===key&&sourceState.status==='error'))&&<div aria-live="polite" className="rounded-xl border border-violet-400/20 bg-violet-500/5 p-4 text-xs leading-6 text-slate-400">{sourceBusy?<p role="status" className="flex items-center gap-2 text-violet-300"><Loader2 className="h-4 w-4 shrink-0 animate-spin" />Automatically reviewing the source. You can write your objective while I check it.</p>:review?<><p className="mb-1 font-semibold text-violet-200">Source reviewed · {review.count} / 5 descriptors found</p><p>{review.summary}</p>{review.analysis&&<p className="mt-2 text-violet-200">{review.analysis.status==='withheld'?'Mission Conductor withheld an expertise posture. A quoted subject needs a second independent passage before it is asserted.':'Mission Conductor expertise, Axiom Forge methodology: '+review.analysis.domain+'.'} Quoted cues: {Object.values(review.analysis.findings).filter(Boolean).length} / 5. The same cues apply to any domain. This posture is context, not evidence. Supported form suggestions appear below with their supporting excerpts.{review.analysis.augmentation==='withheld'?' This source stays attached for validation. It was not copied into the form, and it is not factual merely because it was ingested.':''}{review.analysis.unsupportedClaims?.length?` Unsupported claims: ${review.analysis.unsupportedClaims.length}. You can still ask the workflow to examine them.`:''}</p>}{Boolean(mission.intake?.autoFields?.length)&&<p className="mt-2 text-violet-300">Suggested in the form: {mission.intake!.autoFields!.map(field=>labels[field]).join(', ')}.</p>}<p className="mt-2 text-slate-500">Source context supports your request. Every suggestion is editable; your choices take priority. A proposed objective needs your approval.</p></>:<><p role="alert">{sourceState.error}</p><button type="button" disabled={!!busy||!available} onClick={()=>setReviewRetry(value=>value+1)} className="mt-2 font-medium text-violet-300">{sourceState.operation?.status==='blocked'?'Retry source review':'Check saved source review'}</button></>}</div>}
   <div role="log" aria-label="Request conversation" aria-live="polite" className="max-h-[360px] space-y-4 overflow-y-auto pr-1">
    {!messages.length&&<div className="max-w-2xl rounded-2xl rounded-tl-sm border border-slate-700/40 bg-white/[0.025] p-4 text-sm leading-6 text-slate-300"><span className="mb-2 block text-[10px] font-semibold uppercase tracking-widest text-violet-300">TraceGrid</span>What would you like TraceGrid to determine or produce? I’ll review attached material automatically and combine it with your objective, feature selections, and search preferences. I’ll fill and refine the intake as you describe your intended outcome. Fields you edit or clear stay yours. Chat is optional; you can also fill in Mission settings directly.</div>}
    {messages.map((message,index)=><div key={index} className={`whitespace-pre-wrap break-words rounded-2xl border p-4 text-sm leading-6 ${message.role==='user'?'ml-5 border-violet-500/20 bg-violet-500/10 text-slate-100 sm:ml-16':'mr-3 border-slate-700/40 bg-white/[0.025] text-slate-300 sm:mr-10'}`}><span className="mb-2 block text-[10px] font-semibold uppercase tracking-widest text-violet-300">{message.role==='user'?'Your request':'TraceGrid'}</span>{message.content}</div>)}
    {busy&&<p role="status" className="flex items-center gap-2 text-xs text-violet-300"><Loader2 className="h-4 w-4 animate-spin" />{busy==='prompt'?'Checking context and preparing the AxiomForge prompt…':'Reading your context and refining the request…'}</p>}
   </div>
   <div className="rounded-2xl border border-slate-700/60 bg-black/20 p-4">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-[10px]"><span className="font-semibold uppercase tracking-widest text-slate-400">Request completeness</span><span aria-live="polite" className={count>=3?'text-violet-300':'text-slate-400'}>{count} / 5 {confirmed?'confirmed':context?'source + request':review?'source + draft':'draft cues'} · 3 required</span></div>
    <div className="relative grid grid-cols-5 gap-1"><div aria-hidden="true" className="absolute left-[10%] right-[10%] top-2 h-px bg-slate-700" />{descriptorKeys.map(descriptor=><button key={descriptor} type="button" aria-label={`${descriptor}: ${descriptors[descriptor]?'detected':'missing'}. Add or edit detail`} aria-pressed={Boolean(descriptors[descriptor])} aria-expanded={editing===descriptor} disabled={!available} onClick={()=>setEditing(editing===descriptor?null:descriptor)} className="relative flex min-w-0 flex-col items-center gap-3 rounded-md px-0.5 text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-400"><span className={`relative h-4 w-4 rounded-full border ${descriptors[descriptor]?'border-violet-300 bg-violet-400':'border-slate-600 bg-slate-950'}`}>{descriptors[descriptor]&&<Check className="h-3.5 w-3.5 text-slate-950" />}</span><span className={`text-[10px] font-semibold uppercase tracking-wider ${descriptors[descriptor]?'text-violet-200':'text-slate-500'}`}>{descriptor}</span><span className="w-full text-[9px] leading-relaxed sm:text-[11px]"><span className="mb-1 block text-slate-500">{Object.prototype.hasOwnProperty.call(mission.intake?.details??{},descriptor)?descriptors[descriptor]?'Your edit':'Cleared by you':descriptors[descriptor]?.origin==='source'?'From source':descriptors[descriptor]?.origin==='scope'?'Search window':descriptors[descriptor]?'Your request':'Not specified'}</span><span className="line-clamp-3 break-words text-slate-300">{descriptors[descriptor]?.value||'—'}</span></span></button>)}</div>
    {!confirmed&&contextState.status==='loading'&&contextState.key===cueKey&&<p role="status" className="mt-4 flex items-center gap-2 text-xs text-violet-300"><Loader2 className="h-3 w-3 animate-spin" />Updating mission intake from your current inputs…</p>}
    {contextState.status==='error'&&contextState.key===cueKey&&<p role="alert" className="mt-4 text-xs text-amber-200">{contextState.error}</p>}
    {editing&&<div className="mt-5 border-t border-slate-700/50 pt-4"><label className="text-xs text-slate-400"><span className="capitalize">{editing}</span> · {hints[editing]}<input key={editing} autoFocus aria-label={`${editing} detail`} maxLength={1200} value={mission.intake?.details?.[editing]??descriptors[editing]?.value??''} onChange={event=>changeDetail(editing,event.target.value)} disabled={!available} placeholder={hints[editing]} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900/50 px-3 py-2 text-sm text-white outline-none focus:border-violet-400" /></label>{descriptors[editing]&&<p className="mt-2 break-words text-xs leading-5 text-violet-300/80">{descriptors[editing]!.origin==='source'?'Source excerpt':'Grounded in your request'}: “{descriptors[editing]!.quote}”</p>}<button type="button" disabled={!available} onClick={()=>changeDetail(editing,'')} className="mt-2 text-xs text-slate-400 underline underline-offset-4">Clear {editing}</button></div>}
    <p className="mt-4 text-[10px] leading-5 text-slate-500">{confirmed?'Confirmed against your request and ingested text. Missing details remain unknown.':'Source context fills the dots automatically. Optional chat and manual intake entries update the suggestions and cues after you pause. Tap a dot to edit; fields you edit or clear stay yours. Send your objective or click Run mission to confirm readiness.'}</p>
   </div>
   <div className="overflow-hidden rounded-2xl border border-slate-700/60 bg-white/[0.02] focus-within:border-violet-400/60"><textarea aria-label="Your mission request" value={draft} maxLength={16000} disabled={!available} onChange={event=>{const value=event.target.value;updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,draft:value}}));}} onKeyDown={event=>{if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)&&!event.nativeEvent.isComposing){event.preventDefault();if(!overallBusy&&featureCount&&requestText.length>=10&&requestText.length<=16000)perform();}}} placeholder={messages.length?'Add a clarification, narrow the request, or answer the questions above…':'For the city transit team, assess ferry disruptions in Seattle next week so we can plan alternate routes.'} className="min-h-[110px] w-full resize-y bg-transparent p-4 text-sm leading-6 text-white outline-none placeholder:text-slate-600" /><div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3"><span className={`text-[10px] ${requestText.length>16000?'text-red-300':'text-slate-500'}`}>Request total: {requestText.length.toLocaleString()} / 16,000 · Ctrl/⌘ + Enter</span><button type="button" onClick={()=>perform()} disabled={!available||overallBusy||requestText.length<10||requestText.length>16000||!featureCount} className="flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40"><Send className="h-3.5 w-3.5" />Send request</button></div></div>
   {requestError&&<p role="alert" className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-5 text-amber-200">{requestError}</p>}
   <div className="rounded-2xl border border-violet-400/20 bg-violet-500/5 p-4"><div className="flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><Sparkles className="h-5 w-5 shrink-0 text-violet-300" /><div><p className="text-xs font-semibold text-slate-100">AxiomForge prompt generator</p><p className="mt-1 text-[10px] leading-5 text-slate-400">Build a prompt from your request, source, and selected features.</p></div></div><button type="button" onClick={()=>perform('prompt')} disabled={!available||overallBusy} aria-describedby="prompt-requirements" className="flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy==='prompt'?<Loader2 className="h-4 w-4 animate-spin"/>:<Sparkles className="h-4 w-4"/>}{busy==='prompt'?'Preparing prompt…':'Generate AxiomForge prompt'}</button></div>
    <p id="prompt-requirements" className="mt-3 text-[10px] leading-5 text-slate-500">Generate on demand from your current information. The Mission Conductor checks your objective and at least 3 of Who, What, When, Where and Why first. Chat is optional. This button does not start a mission; changing the inputs requires a new prompt.</p>
    {mission.intake?.prompt&&<details className="mt-4 border-t border-slate-700/50 pt-3"><summary className="flex cursor-pointer items-center gap-2 text-xs text-violet-200"><ChevronDown className="h-3 w-3" />AxiomForge prompt ready · View artifacts</summary><div className="mt-3 space-y-3">{(['master','task','rubric'] as const).map(item=><div key={item}><h3 className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400">{item}</h3><p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-6 text-slate-300">{mission.intake!.prompt![item]}</p></div>)}</div></details>}
   </div>
   <p aria-live="polite" className={`text-xs leading-5 ${confirmed?'text-violet-300':'text-slate-500'}`}>{!featureCount?'Select at least one intelligence output below.':confirmed?(mission.intake?.axiomEnabled&&!mission.intake.prompt?'Request grounded. You can generate an optional AxiomForge prompt or run the mission without one.':'Request ready. Your source, objective and selected scope will be assessed together.'):isAutoField(mission,'description')?'Review the proposed objective below or write your own request. Source review alone does not establish your intent.':'Send your request or click Run mission to confirm a clear objective and at least three grounded descriptors.'}</p>
  </div>
 </section></>;
});
