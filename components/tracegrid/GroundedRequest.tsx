'use client';
import { useEffect,useRef,useState } from 'react';
import { Check,ChevronDown,FileText,Link2,Loader2,MessageSquare,RotateCcw,Send,Sparkles,Upload,X } from 'lucide-react';
import { useWorkspace,type DraftUpdate } from './WorkspaceProvider';
import type { Mission } from '@/lib/tracegrid/intelligence-types';
import { descriptorKeys,type Qualification,type StoredIntakeOperation } from '@/lib/tracegrid/intake/contracts';
import { applySourcePrefill,currentSourceReview,displayedDescriptors,humanDraftEdit,isAutoField,sourceKey,sourceMaterial } from '@/lib/tracegrid/intake/prefill';
import { intakeSnapshot,missionRequestText,scopeText } from '@/lib/tracegrid/intake/qualification';
import type { PrefillField } from '@/lib/tracegrid/intake/prefill-contracts';
import { defaultMissionFeatures } from '@/lib/tracegrid/conductor/local-input';

type Descriptor=typeof descriptorKeys[number];
const hints={who:'Actors or intended audience',what:'Question, task, event or deliverable',when:'Date, period or deadline',where:'Location or operating context',why:'Purpose or decision to support'};
const labels:Record<PrefillField,string>={name:'mission name',description:'proposed objective',startDate:'start date',endDate:'end date',focus:'collection focus',keywords:'keywords',sourceScope:'source scope',timeZone:'time zone'};
const fingerprint=(mission:Mission)=>JSON.stringify(intakeSnapshot(mission));
const cueFingerprint=(mission:Mission)=>JSON.stringify([sourceKey(mission),missionRequestText(mission),scopeText(mission)]);
const errorMessage=(value:unknown)=>value instanceof Error?value.message:'The request could not be completed. Your edits are retained.';
async function jsonRequest(body:object|FormData):Promise<Record<string,any>> {
 const response=await fetch('/api/intake',{method:'POST',...(body instanceof FormData?{body}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const data=await response.json();if(!response.ok){const failure=new Error(data.error?.message||data.error||data.recovery?.blockers?.[0]||'Source preparation is unavailable. Your inputs are retained.');Object.assign(failure,{recovery:data.recovery});throw failure;}return data;
}
export function SourceFieldHint({mission,field,updateDraft}:{mission:Mission;field:PrefillField;updateDraft?:DraftUpdate}) {
 if(!isAutoField(mission,field))return null;
 return <div className="mt-2 text-xs leading-5 text-violet-300"><span>Suggested from source{field==='startDate'||field==='endDate'?' · check the collection window':''}. You can edit this.</span>{field==='description'&&updateDraft&&<button type="button" onClick={()=>updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,humanFields:[...new Set([...(current.intake?.humanFields??[]),'description' as const])]}}))} className="ml-2 font-medium underline underline-offset-4">Use this as my objective</button>}</div>;
}

export function GroundedRequest({disabled=false,onBusyChange}:{disabled?:boolean;onBusyChange:(busy:boolean)=>void}) {
 const {workspace,updateDraft,ready}=useWorkspace();const mission=workspace.draft;
 const latest=useRef(mission);useEffect(()=>{latest.current=mission;},[mission]);
 const [editing,setEditing]=useState<Descriptor|null>(null),[sourceType,setSourceType]=useState<'text'|'url'|'file'>(mission.contentSource?.kind??'text');
 const [sourceState,setSourceState]=useState<{status:'idle'|'loading'|'complete'|'error';key?:string;error?:string;operation?:StoredIntakeOperation}>({status:'idle'});
 const [contextState,setContextState]=useState<{status:'idle'|'loading'|'complete'|'error';key?:string;result?:Qualification;error?:string}>({status:'idle'});
 const [ingesting,setIngesting]=useState(false),[sourceError,setSourceError]=useState(''),[requestError,setRequestError]=useState(''),[busy,setBusy]=useState('');
 const [reviewRetry,setReviewRetry]=useState(0),[urlRetry,setUrlRetry]=useState(0);
 const [urlOutcome,setUrlOutcome]=useState('');
 const sourceSequence=useRef(0),operationIds=useRef(new Map<string,string>()),queue=useRef(Promise.resolve());
 const key=sourceKey(mission),cueKey=cueFingerprint(mission),review=currentSourceReview(mission),text=sourceMaterial(mission);
 const requestText=missionRequestText(mission),draft=mission.intake?.draft??'',messages=mission.intake?.messages??[];
 const confirmed=Boolean(mission.intake?.qualificationId&&mission.intake?.qualification?.ready);
 const context=mission.intake?.qualification??(contextState.key===cueKey?contextState.result:undefined);
 const descriptors=displayedDescriptors(mission,context);const count=descriptorKeys.filter(item=>descriptors[item]).length;
 const featureCount=Object.values(mission.features??defaultMissionFeatures).filter(Boolean).length;
 const sourceBusy=sourceState.status==='loading'&&sourceState.key===key;
 const overallBusy=Boolean(busy||ingesting||sourceBusy);
 useEffect(()=>{onBusyChange(overallBusy);return()=>onBusyChange(false);},[overallBusy,onBusyChange]);
 const url=mission.intake?.sourceRequest?.url??mission.contentSource?.url??'';
 const pendingUrlId=mission.intake?.sourceRequest?.requestId;
 useEffect(()=>{if(!ready)return;sourceSequence.current++;setIngesting(false);const saved=latest.current;setSourceType(saved.contentSource?.kind??(saved.intake?.sourceRequest?.url?'url':'text'));},[ready,workspace.revision]);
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
 // Debounce every ingestion path, including supporting-material edits elsewhere on the page.
 useEffect(()=>{
  if(!ready||disabled||text.trim().length<20||text.length>60000)return;
  if(review)return;
  let cancelled=false;const snapshot=mission;
  const timer=setTimeout(()=>{
   setSourceState({status:'loading',key});
   void enqueue(async()=>{
    if(cancelled)return;const result=await prepare('source-review',snapshot,reviewRetry>0&&sourceState.operation?.status==='blocked');
    if(cancelled)return;
    if(result.status!=='completed'||!result.sourceReview){setSourceState({status:'error',key,operation:result,error:result.error||'The saved source review is still pending. Check it again; no additional generation will be started.'});return;}
    updateDraft(current=>applySourcePrefill(current,result.sourceReview!,result.id),'system');setSourceState({status:'complete',key,operation:result});
   }).catch(error=>{if(!cancelled)setSourceState({status:'error',key,error:errorMessage(error)});});
  },900);
  return()=>{cancelled=true;clearTimeout(timer);};
  // The source fingerprint controls this review; human field edits must not restart it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,ready,disabled,reviewRetry]);
 // Context cues preview changes after typing stops. They never create a readiness receipt.
 useEffect(()=>{
  if(!ready||disabled||busy||sourceBusy||ingesting||requestText.trim().length<10||requestText.length>16000||confirmed)return;
  let cancelled=false;const snapshot=mission;
  const timer=setTimeout(()=>{
   setContextState({status:'loading',key:cueKey});void enqueue(async()=>{
    if(cancelled||cueFingerprint(latest.current)!==cueKey)return;
    const result=await prepare('cues',snapshot);if(cancelled||cueFingerprint(latest.current)!==cueKey)return;
    if(result.status!=='completed'||!result.qualification)throw new Error(result.error||'The context preview is pending. Send your request to check readiness.');
    setContextState({status:'complete',key:cueKey,result:result.qualification});
   }).catch(error=>{if(!cancelled)setContextState({status:'error',key:cueKey,error:errorMessage(error)});});
  },1500);
  return()=>{cancelled=true;clearTimeout(timer);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[cueKey,ready,disabled,busy,sourceBusy,ingesting,confirmed]);
 useEffect(()=>{
  if(!ready||disabled||sourceType!=='url'||!url)return;
  try{const parsed=new URL(url);if(parsed.protocol!=='https:')return;if(mission.contentSource?.kind==='url'&&new URL(mission.contentSource.url!).href===parsed.href&&text.length>=20)return;}catch{return;}
  let cancelled=false;const ticket=++sourceSequence.current;
  const timer=setTimeout(()=>{
   setIngesting(true);setSourceError('');
   const requestId=pendingUrlId??crypto.randomUUID();
   if(!pendingUrlId)updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,sourceRequest:{url,requestId}}}),'system');
   void jsonRequest({operation:'source-url',requestId,url}).then(data=>{
    if(cancelled||ticket!==sourceSequence.current)return;setUrlOutcome('retrieved');
    updateDraft(current=>({...current,contentSource:data.source,supportingMaterial:data.source.text}));
   }).catch(error=>{if(!cancelled&&ticket===sourceSequence.current){setUrlOutcome(error.recovery?.status??'indeterminate');setSourceError(errorMessage(error));}}).finally(()=>{if(!cancelled&&ticket===sourceSequence.current)setIngesting(false);});
  },1100);
  return()=>{cancelled=true;clearTimeout(timer);setIngesting(false);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[url,pendingUrlId,urlRetry,sourceType,ready,disabled]);

 function changeSourceType(type:'text'|'url'|'file'){sourceSequence.current++;setSourceType(type);setSourceError('');setIngesting(false);}
 function removeSource(){sourceSequence.current++;setIngesting(false);setSourceError('');setSourceState({status:'idle'});updateDraft(current=>({...current,contentSource:undefined,supportingMaterial:'',intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,sourceRequest:undefined}}));}
 async function upload(file?:File){
  if(!file||disabled||!ready)return;if(file.size>10*1024*1024){setSourceError('Choose a file no larger than 10 MB.');return;}
  removeSource();setSourceType('file');const ticket=++sourceSequence.current;setIngesting(true);
  try{const body=new FormData();body.append('file',file);const data=await jsonRequest(body);if(ticket!==sourceSequence.current)return;updateDraft(current=>({...current,contentSource:data.source,supportingMaterial:data.source.text}));}
  catch(error){if(ticket===sourceSequence.current)setSourceError(errorMessage(error));}finally{if(ticket===sourceSequence.current)setIngesting(false);}
 }
 async function send(operation:'review'|'prompt'='review'){
  if(busy||disabled||!ready)return;setRequestError('');setBusy(operation);
  const before=latest.current;let snapshot=before;
  if(before.intake?.draft?.trim()){
   const message=before.intake.draft.trim();const description=!before.description||isAutoField(before,'description')?message:before.description;
   snapshot=humanDraftEdit(before,{...before,description,intake:{...before.intake,axiomEnabled:before.intake.axiomEnabled??false,draft:'',messages:[...(before.intake.messages??[]).slice(-10),{role:'user',content:message}]}});
   latest.current=snapshot;updateDraft(snapshot,'system');
  }
  const expected=fingerprint(snapshot);
  try{
   const result=await enqueue(async()=>{
    if(fingerprint(latest.current)!==expected)throw new Error('Your inputs changed before review began. Send the current request when you are ready.');
    return prepare(operation,snapshot);
   });
   if(result.status!=='completed'||!result.qualification)throw new Error(result.error||'This preparation is still pending. Check the saved review before starting another generation.');
   if(fingerprint(latest.current)!==expected)throw new Error('Your inputs changed during review. Your edits were kept; send the updated request to confirm it.');
   updateDraft(current=>fingerprint(current)!==expected?current:{...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,qualificationId:result.id,qualification:result.qualification,prompt:result.prompt,messages:[...(current.intake?.messages??[]).slice(-11),{role:'assistant',content:result.qualification!.answer}]}},'system');
   if(operation==='prompt'&&result.qualification.ready&&!result.prompt)throw new Error('AxiomForge did not return a prompt artifact. Your request and edits are retained.');
  }catch(error){setRequestError(errorMessage(error));}finally{setBusy('');}
 }
 const changeDetail=(descriptor:Descriptor,value:string)=>updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,details:{...current.intake?.details,[descriptor]:value}}}));
 const available=!disabled&&ready;
 return <section aria-label="Ground the request" className="overflow-hidden rounded-2xl border border-violet-500/25 bg-slate-950/40">
  <div className="flex items-start justify-between gap-4 border-b border-slate-700/50 p-5 sm:px-6"><div className="flex items-center gap-3"><span className="hidden rounded-xl border border-violet-400/20 bg-violet-500/10 p-3 sm:inline-flex"><MessageSquare className="h-5 w-5 text-violet-300" /></span><div><h2 className="text-sm font-semibold text-white">Request workspace</h2><p className="mt-1 text-xs text-slate-400">Ground the request. Tell TraceGrid what you need to understand.</p></div></div><button type="button" aria-label="Clear request conversation" disabled={!available||!!busy} onClick={()=>{setRequestError('');updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,draft:'',messages:[]}}));}} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white disabled:opacity-40"><RotateCcw className="h-4 w-4" /></button></div>
  <div className="space-y-5 p-4 sm:p-6">
   <div className="flex flex-wrap gap-2 text-[10px] text-slate-400"><span className="max-w-full break-words rounded-full border border-slate-700/60 bg-white/5 px-3 py-1.5">{text.length>=20?mission.contentSource?.name||'Pasted source':'No source attached'}</span><span className="rounded-full border border-slate-700/60 bg-white/5 px-3 py-1.5">{featureCount} features selected</span><span className="rounded-full border border-slate-700/60 bg-white/5 px-3 py-1.5">TraceGrid Intelligence</span></div>
   <div className="rounded-xl border border-slate-700/60 p-4">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-medium text-slate-300">Add source context</span>{(text||url)&&<button type="button" aria-label="Remove source" disabled={!available} onClick={removeSource} className="flex items-center gap-1 text-xs text-slate-400 hover:text-white"><X className="h-3 w-3" />Remove</button>}</div>
    <div className="mb-3 flex flex-wrap gap-2">{([['text','Paste text',FileText],['url','Public URL',Link2],['file','Upload file',Upload]] as const).map(([type,label,Icon])=><button key={type} type="button" aria-pressed={sourceType===type} onClick={()=>changeSourceType(type)} disabled={!available} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${sourceType===type?'border-violet-400/50 bg-violet-500/10 text-violet-200':'border-slate-700 text-slate-400'}`}><Icon className="h-3.5 w-3.5" />{label}</button>)}</div>
    {sourceType==='text'&&<textarea aria-label="Reference text" value={mission.supportingMaterial??''} maxLength={60000} rows={3} disabled={!available} onChange={event=>{const value=event.target.value;sourceSequence.current++;updateDraft(current=>({...current,supportingMaterial:value,contentSource:undefined,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,sourceRequest:undefined}}));}} className="w-full resize-y rounded-lg border border-slate-700 bg-slate-900/50 p-3 text-sm text-white outline-none focus:border-violet-400" placeholder="Paste an article, notes or other source material. Review starts after you pause." />}
    {sourceType==='url'&&<><input aria-label="Public reference URL" type="url" maxLength={8000} value={url} disabled={!available} onChange={event=>{const value=event.target.value;sourceSequence.current++;setUrlOutcome('');setSourceError('');updateDraft(current=>({...current,contentSource:undefined,supportingMaterial:'',intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,sourceRequest:{url:value,requestId:crypto.randomUUID()}}}));}} placeholder="https://example.org/public-page" className="w-full rounded-lg border border-slate-700 bg-slate-900/50 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-400" /><p className="mt-2 text-[10px] leading-5 text-slate-500">Public HTTPS pages are retrieved and reviewed after you pause. Retrieval uses the existing authorized source connections.</p></>}
    {sourceType==='file'&&<label onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();void upload(event.dataTransfer.files[0]);}} className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-slate-600 bg-white/[0.02] p-5 text-center"><Upload className="h-5 w-5 text-violet-300" /><span className="text-xs text-slate-300">Choose a file or drop it here</span><span className="text-[10px] text-slate-500">PDF, DOCX, PPTX, TXT, MD or CSV · up to 10 MB</span><input aria-label="Reference file" type="file" accept=".pdf,.docx,.pptx,.txt,.md,.csv" disabled={!available} onChange={event=>{void upload(event.target.files?.[0]);event.target.value='';}} className="mt-1 block w-full max-w-xs text-xs text-slate-400 file:mr-3 file:rounded-md file:border-0 file:bg-violet-500/10 file:px-3 file:py-2 file:text-violet-200" /></label>}
    {ingesting&&<p role="status" className="mt-3 flex items-center gap-2 text-xs text-violet-300"><Loader2 className="h-3.5 w-3.5 animate-spin" />{sourceType==='file'?'Extracting readable source text…':'Retrieving the public source…'}</p>}
    {sourceError&&<div role="alert" className="mt-3 text-xs text-amber-200"><p>{sourceError}</p>{sourceType==='url'&&<button type="button" disabled={ingesting||!available} onClick={()=>{if(['failed','unavailable','blocked'].includes(urlOutcome))updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,sourceRequest:{url,requestId:crypto.randomUUID()}}}),'system');else setUrlRetry(value=>value+1);}} className="mt-2 underline underline-offset-4">{['failed','unavailable','blocked'].includes(urlOutcome)?'Retry source retrieval':'Check saved retrieval'}</button>}</div>}
    <p className="mt-2 text-[10px] text-slate-500">Readable text is limited to 60,000 characters. Source context is preparatory; it is not validated mission evidence.</p>
   </div>
   {(review||sourceBusy||(sourceState.key===key&&sourceState.status==='error'))&&<div aria-live="polite" className="rounded-xl border border-violet-400/20 bg-violet-500/5 p-4 text-xs leading-6 text-slate-400">{sourceBusy?<p role="status" className="flex items-center gap-2 text-violet-300"><Loader2 className="h-4 w-4 shrink-0 animate-spin" />Automatically reviewing the source. You can write your objective while I check it.</p>:review?<><p className="mb-1 font-semibold text-violet-200">Source reviewed · {review.count} / 5 descriptors found</p><p>{review.summary}</p>{Boolean(mission.intake?.autoFields?.length)&&<p className="mt-2 text-violet-300">Suggested in the form: {mission.intake!.autoFields!.map(field=>labels[field]).join(', ')}.</p>}<p className="mt-2 text-slate-500">Source context supports your request. Every suggestion is editable; your choices take priority. A proposed objective needs your approval.</p></>:<><p role="alert">{sourceState.error}</p><button type="button" disabled={!!busy||!available} onClick={()=>setReviewRetry(value=>value+1)} className="mt-2 font-medium text-violet-300">{sourceState.operation?.status==='blocked'?'Retry source review':'Check saved source review'}</button></>}</div>}
   <div role="log" aria-label="Request conversation" aria-live="polite" className="max-h-80 space-y-3 overflow-y-auto">
    {!messages.length&&<div className="rounded-2xl rounded-tl-sm border border-slate-700/40 bg-white/[0.025] p-4 text-sm leading-6 text-slate-300"><span className="mb-2 block text-[10px] font-semibold uppercase tracking-widest text-violet-300">TraceGrid</span>What would you like TraceGrid to determine or produce? I’ll review attached material automatically and combine it with your objective, feature selections, and search preferences. I’ll ask only for the information still needed to proceed.</div>}
    {messages.map((message,index)=><div key={index} className={`whitespace-pre-wrap break-words rounded-2xl border p-4 text-sm leading-6 ${message.role==='user'?'ml-4 border-violet-500/20 bg-violet-500/10 text-slate-100 sm:ml-12':'mr-3 border-slate-700/40 bg-white/[0.025] text-slate-300 sm:mr-8'}`}><span className="mb-2 block text-[10px] font-semibold uppercase tracking-widest text-violet-300">{message.role==='user'?'Your request':'TraceGrid'}</span>{message.content}</div>)}
    {busy&&<p role="status" className="flex items-center gap-2 text-xs text-violet-300"><Loader2 className="h-4 w-4 animate-spin" />{busy==='prompt'?'Checking context and preparing the AxiomForge prompt…':'Reading your context and refining the request…'}</p>}
   </div>
   <div className="rounded-2xl border border-slate-700/60 bg-black/15 p-3 sm:p-4">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-[10px]"><span className="font-semibold uppercase tracking-widest text-slate-400">Request completeness</span><span aria-live="polite" className={count>=3?'text-violet-300':'text-slate-400'}>{count} / 5 {confirmed?'confirmed':context?'source + request':review?'source + draft':'draft cues'} · 3 required</span></div>
    <div className="relative grid grid-cols-5 gap-1"><div aria-hidden="true" className="absolute left-[10%] right-[10%] top-2 h-px bg-slate-700" />{descriptorKeys.map(descriptor=><button key={descriptor} type="button" aria-label={`${descriptor}: ${descriptors[descriptor]?'detected':'missing'}. Add or edit detail`} aria-pressed={Boolean(descriptors[descriptor])} aria-expanded={editing===descriptor} disabled={!available} onClick={()=>setEditing(editing===descriptor?null:descriptor)} className="relative flex min-w-0 flex-col items-center gap-3 rounded-md px-0.5 text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-400"><span className={`relative h-4 w-4 rounded-full border ${descriptors[descriptor]?'border-violet-300 bg-violet-400':'border-slate-600 bg-slate-950'}`}>{descriptors[descriptor]&&<Check className="h-3.5 w-3.5 text-slate-950" />}</span><span className={`text-[10px] font-semibold uppercase tracking-wider ${descriptors[descriptor]?'text-violet-200':'text-slate-500'}`}>{descriptor}</span><span className="w-full text-[9px] leading-relaxed sm:text-[11px]"><span className="mb-1 block text-slate-500">{Object.prototype.hasOwnProperty.call(mission.intake?.details??{},descriptor)?descriptors[descriptor]?'Your edit':'Cleared by you':descriptors[descriptor]?.origin==='source'?'From source':descriptors[descriptor]?.origin==='scope'?'Search window':descriptors[descriptor]?'Your request':'Not specified'}</span><span className="line-clamp-3 break-words text-slate-300">{descriptors[descriptor]?.value||'—'}</span></span></button>)}</div>
    {!confirmed&&contextState.status==='loading'&&contextState.key===cueKey&&<p role="status" className="mt-4 flex items-center gap-2 text-xs text-violet-300"><Loader2 className="h-3 w-3 animate-spin" />Updating cues from your latest instructions…</p>}
    {contextState.status==='error'&&contextState.key===cueKey&&<p role="alert" className="mt-4 text-xs text-amber-200">{contextState.error}</p>}
    {editing&&<div className="mt-5 border-t border-slate-700/50 pt-4"><label className="text-xs text-slate-400"><span className="capitalize">{editing}</span> · {hints[editing]}<input key={editing} autoFocus aria-label={`${editing} detail`} maxLength={1200} value={mission.intake?.details?.[editing]??descriptors[editing]?.value??''} onChange={event=>changeDetail(editing,event.target.value)} disabled={!available} placeholder={hints[editing]} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900/50 px-3 py-2 text-sm text-white outline-none focus:border-violet-400" /></label>{descriptors[editing]&&<p className="mt-2 break-words text-xs leading-5 text-violet-300/80">{descriptors[editing]!.origin==='source'?'Source excerpt':'Grounded in your request'}: “{descriptors[editing]!.quote}”</p>}<button type="button" disabled={!available} onClick={()=>changeDetail(editing,'')} className="mt-2 text-xs text-slate-400 underline underline-offset-4">Clear {editing}</button></div>}
    <p className="mt-4 text-[10px] leading-5 text-slate-500">{confirmed?'Confirmed against your request and ingested text. Missing details remain unknown.':'Source context fills the dots automatically. Your request updates the cues after you pause. Tap a dot to edit; explicit edits and cleared fields stay yours. Send your objective to confirm readiness.'}</p>
   </div>
   <div className="overflow-hidden rounded-2xl border border-slate-700/60 bg-white/[0.02] focus-within:border-violet-400/60"><textarea aria-label="Your mission request" value={draft} maxLength={6000} disabled={!available} onChange={event=>{const value=event.target.value;updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,draft:value}}));}} onKeyDown={event=>{if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)&&!event.nativeEvent.isComposing){event.preventDefault();if(!overallBusy&&featureCount&&requestText.length>=10&&requestText.length<=16000)void send();}}} placeholder={messages.length?'Add a clarification, narrow the request, or answer the questions above…':'For the city transit team, assess ferry disruptions in Seattle next week so we can plan alternate routes.'} className="min-h-28 w-full resize-y bg-transparent p-4 text-sm leading-6 text-white outline-none placeholder:text-slate-600" /><div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3"><span className={`text-[10px] ${requestText.length>16000?'text-red-300':'text-slate-500'}`}>Request total: {requestText.length.toLocaleString()} / 16,000 · Ctrl/⌘ + Enter</span><button type="button" onClick={()=>void send()} disabled={!available||overallBusy||requestText.length<10||requestText.length>16000||!featureCount} className="flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40"><Send className="h-3.5 w-3.5" />{draft.trim()?'Send request':'Review request'}</button></div></div>
   {requestError&&<p role="alert" className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-5 text-amber-200">{requestError}</p>}
   <div className="rounded-2xl border border-violet-400/20 bg-violet-500/5 p-4"><div className="flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><Sparkles className="h-5 w-5 shrink-0 text-violet-300" /><div><p className="text-xs font-semibold text-slate-100">AxiomForge prompt generator</p><p className="mt-1 text-[10px] leading-5 text-slate-400">Build a prompt from your request, source, and selected features.</p></div></div><button type="button" role="switch" aria-label="Enable AxiomForge prompt generator" aria-checked={Boolean(mission.intake?.axiomEnabled)} disabled={!available||!!busy} onClick={()=>updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:!current.intake?.axiomEnabled}}))} className={`flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors ${mission.intake?.axiomEnabled?'border-violet-400/40 bg-violet-500':'border-slate-700 bg-slate-800'}`}><span className={`h-4 w-4 rounded-full bg-white transition-transform ${mission.intake?.axiomEnabled?'translate-x-5':''}`} /></button></div>
    {mission.intake?.axiomEnabled&&<div className="mt-4 space-y-3"><button type="button" onClick={()=>void send('prompt')} disabled={!available||overallBusy||requestText.length<10||requestText.length>16000||!featureCount} className="flex items-center gap-2 rounded-lg border border-violet-400/30 bg-violet-500/10 px-4 py-2.5 text-xs font-medium text-violet-200 disabled:opacity-40"><Sparkles className="h-3.5 w-3.5" />Generate AxiomForge prompt</button><p className="text-[10px] leading-5 text-slate-500">TraceGrid checks your objective and context first. Prompt generation does not start a mission.</p></div>}
    {mission.intake?.prompt&&<details className="mt-4 border-t border-slate-700/50 pt-3"><summary className="flex cursor-pointer items-center gap-2 text-xs text-violet-200"><ChevronDown className="h-3 w-3" />AxiomForge prompt ready · View artifacts</summary><div className="mt-3 space-y-3">{(['master','task','rubric'] as const).map(item=><div key={item}><h3 className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400">{item}</h3><p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-6 text-slate-300">{mission.intake!.prompt![item]}</p></div>)}</div></details>}
   </div>
   <p aria-live="polite" className={`text-xs leading-5 ${confirmed?'text-violet-300':'text-slate-500'}`}>{!featureCount?'Select at least one intelligence output below.':confirmed?(mission.intake?.axiomEnabled&&!mission.intake.prompt?'Request grounded. Generate the optional AxiomForge prompt to finish preparation.':'Request ready. Your source, objective and selected scope will be assessed together.'):isAutoField(mission,'description')?'Review the proposed objective below or write your own request. Source review alone does not establish your intent.':'Send your request to confirm a clear objective and at least three grounded descriptors.'}</p>
  </div>
 </section>;
}
