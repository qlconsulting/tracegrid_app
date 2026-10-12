'use client';
import { useEffect,useLayoutEffect,useRef,useState } from 'react';
import { CloudUpload,Link2,FileText,File,Trash2,Info,Loader2 } from 'lucide-react';
import { useWorkspace } from '../WorkspaceProvider';
import type { Mission } from '@/lib/tracegrid/intelligence-types';
import { humanDraftEdit } from '@/lib/tracegrid/intake/prefill';
import { requestIntake } from '@/lib/tracegrid/intake/request-client';
import { prepareSourceContent, SOURCE_TEXT_LIMIT } from '@/lib/tracegrid/intake/source-content';
import { publicIntakeError, publicRetrievalNotice } from '@/lib/tracegrid/intake/public-status';
import { deterministicReadiness } from '@/lib/tracegrid/intake/readiness';
import { unreadableSourceNotice } from '@/lib/tracegrid/intake/draft';
import { SourceRetrievalStatus,type IntakeReviewProgress } from './SourceRetrievalStatus';
import { IngestedLinkPreview, IngestedLinkSummary } from '@/components/tracegrid/ingested-link-preview';

type Inputs=NonNullable<NonNullable<Mission['intake']>['sourceDrafts']>;
export function sourceInputs(mission:Mission):Inputs{return mission.intake?.sourceDrafts??{tab:mission.contentSource?.kind??(mission.intake?.sourceRequest?.url?'url':mission.supportingMaterial?'text':'file'),purpose:'source-material',url:mission.intake?.sourceRequest?.url??mission.contentSource?.url??'',text:mission.contentSource?.kind==='file'||mission.contentSource?.kind==='url'?'':mission.supportingMaterial??'',request:'',...(mission.contentSource?.kind==='file'?{fileName:mission.contentSource.name}:{})};}
export async function intakeRequest(body:object|FormData):Promise<any>{return requestIntake(body);}
const tabs=[{id:'file',label:'Intelligence Products',description:'PDF, DOCX, PPTX, TXT, MD, CSV',Icon:CloudUpload},{id:'url',label:'External Signals',description:'Public webpages and documents',Icon:Link2},{id:'text',label:'Direct Entry',description:'Source text or mission requests',Icon:FileText}] as const;
export function SourceInput({disabled,onBusyChange,reviewProgress}:{disabled:boolean;onBusyChange:(value:boolean)=>void;reviewProgress?:IntakeReviewProgress}){
 const {workspace,updateDraft,ready}=useWorkspace();const mission=workspace.draft;const input=sourceInputs(mission);const latest=useRef(mission);useLayoutEffect(()=>{latest.current=mission;},[mission]);
 const picker=useRef<HTMLInputElement>(null),file=useRef<globalThis.File|null>(null),sequence=useRef(0),cache=useRef(new Map<string,NonNullable<Mission['contentSource']>>()),requestIds=useRef(new Map<string,string>());
 useLayoutEffect(()=>{const request=mission.intake?.sourceRequest;if(request)requestIds.current.set(request.url,request.requestId);},[mission.intake?.sourceRequest]);
 const [canRetryFile,setCanRetryFile]=useState(false);
 const [busy,setBusy]=useState(false),[dragging,setDragging]=useState(false),[error,setError]=useState(''),[retrieval,setRetrieval]=useState<any>(null),[retry,setRetry]=useState(0);
 const locked=disabled||!ready;
 useEffect(()=>{onBusyChange(busy);return()=>onBusyChange(false);},[busy,onBusyChange]);
 useEffect(()=>{sequence.current++;setBusy(false);setError('');setRetrieval(null);},[workspace.revision]);
 function change(patch:Partial<Inputs>){
  const currentInput=sourceInputs(latest.current);
  if(Object.entries(patch).every(([key,value])=>currentInput[key as keyof Inputs]===value))return;
  sequence.current++;setBusy(false);setError('');setRetrieval(null);
  updateDraft(current=>{
   const previous=sourceInputs(current);if(current.contentSource)cache.current.set(current.contentSource.kind==='url'?current.contentSource.url!:current.contentSource.kind,current.contentSource);
   const next={...previous,...patch};if(Object.prototype.hasOwnProperty.call(patch,'fileName'))cache.current.delete('file');let contentSource:Mission['contentSource'];let supportingMaterial='';
   if(next.tab==='text'&&next.purpose==='source-material'){
    const prepared=prepareSourceContent(next.text);
    // Normalize the review copy without removing spaces or newlines being typed.
    if(prepared.coverage||next.text.length>SOURCE_TEXT_LIMIT)next.text=prepared.text;
    supportingMaterial=prepared.text;
    const saved=cache.current.get('text');
    if(prepared.text.length>=20)contentSource=saved?.text===prepared.text?saved:{name:'Direct reference',...prepared,kind:'text',extractionMethod:'direct-entry',inputPurpose:'source-material'};
   }
   if(next.tab==='file')contentSource=next.fileName?cache.current.get('file'):undefined;
   if(next.tab==='url')contentSource=cache.current.get(next.url);
   if(contentSource)supportingMaterial=contentSource.text;
   const sourceRequest=next.tab==='url'&&next.url?{url:next.url,requestId:requestIds.current.get(next.url)??crypto.randomUUID()}:current.intake?.sourceRequest;
   if(sourceRequest)requestIds.current.set(sourceRequest.url,sourceRequest.requestId);
   const proposed={...current,contentSource,supportingMaterial,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,sourceDrafts:next,sourceRequest}};
   latest.current=humanDraftEdit(current,proposed);if(latest.current.intake)latest.current.intake.sourceRequest=sourceRequest;return latest.current;
  },'system');
 }
 async function upload(selected?:globalThis.File){
  if(!selected||locked)return;setError('');
  if(!/\.(pdf|docx|pptx|txt|md|csv)$/i.test(selected.name)){setError('Choose PDF, DOCX, PPTX, TXT, MD or CSV.');return;}
  if(!selected.size||selected.size>10485760){setError('Choose a nonempty file no larger than 10 MB.');return;}
  cache.current.delete('file');file.current=selected;setCanRetryFile(true);change({tab:'file',fileName:selected.name,fileSize:selected.size});const ticket=++sequence.current;setBusy(true);
  try{const body=new FormData();body.append('file',selected);const data=await intakeRequest(body);if(ticket!==sequence.current)return;cache.current.set('file',data.source);updateDraft(current=>({...current,contentSource:data.source,supportingMaterial:data.source.text}));}
  catch(failure){if(ticket===sequence.current)setError(publicIntakeError(failure));}finally{if(ticket===sequence.current)setBusy(false);}
 }
 const pollCount=useRef(0);
 useEffect(()=>{pollCount.current=0;},[input.url]);
 useEffect(()=>{
  if(locked||busy||input.tab!=='url'||retrieval?.native?.status!=='pending')return;
  if(pollCount.current>=34){setError('Source processing continues. Check the saved retrieval when ready.');return;}
  const timer=setTimeout(()=>{pollCount.current++;setRetry(value=>value+1);},3000);return()=>clearTimeout(timer);
 },[locked,busy,input.tab,retrieval]);
 useEffect(()=>{
  if(locked||input.tab!=='url'||!input.url)return;
  try{const url=new URL(input.url);if(url.protocol!=='https:'){setError('Use a public HTTPS URL.');return;}if(mission.contentSource?.kind==='url'&&mission.contentSource.url===input.url)return;}catch{return;}
  const ticket=++sequence.current;let cancelled=false;
  const timer=setTimeout(()=>{setBusy(true);setError('');setRetrieval({status:'checking'});const current=latest.current;const requestId=requestIds.current.get(input.url)??(current.intake?.sourceRequest?.url===input.url?current.intake.sourceRequest.requestId:crypto.randomUUID());requestIds.current.set(input.url,requestId);
   if(current.intake?.sourceRequest?.url!==input.url||current.intake.sourceRequest.requestId!==requestId)updateDraft(value=>({...value,intake:{...value.intake,axiomEnabled:value.intake?.axiomEnabled??false,sourceRequest:{url:input.url,requestId}}}),'system');
   void intakeRequest({operation:'source-url',requestId,url:input.url}).then(data=>{if(cancelled||ticket!==sequence.current)return;cache.current.set(input.url,data.source);setRetrieval(data.recovery??{status:'retrieved',attempts:data.source.browserRetrieval?.participants??data.source.browserRetrieval?.attempts??[]});updateDraft(value=>({...value,contentSource:data.source,supportingMaterial:data.source.text}));}).catch(failure=>{if(cancelled||ticket!==sequence.current)return;setError(failure.recovery?.native?.status==='pending'?'':failure.recovery?publicRetrievalNotice(failure.recovery):publicIntakeError(failure));setRetrieval(failure.recovery??{status:'indeterminate',attempts:[]});}).finally(()=>{if(!cancelled&&ticket===sequence.current)setBusy(false);});
  },600);
  return()=>{cancelled=true;clearTimeout(timer);};
  // Source identity, not resulting extraction metadata, controls retrieval.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[input.tab,input.url,locked,retry]);
 const status=retrieval??(mission.contentSource?.kind==='url'?{status:'retrieved',direct:mission.contentSource.extractionMethod!=='tracegrid-browser'?{status:'retrieved'}:undefined,attempts:mission.contentSource.browserRetrieval?.participants??mission.contentSource.browserRetrieval?.attempts??[]}:null);
 const linkReadiness=error&&input.tab==='url'&&input.url&&(!mission.contentSource||mission.contentSource.url!==input.url)?deterministicReadiness(mission):null;
 const continueWithoutLink=Boolean(linkReadiness?.ready&&linkReadiness.count>=3);
 return <><section aria-label="Mission material" className="overflow-hidden rounded-3xl border border-slate-700/50 bg-slate-950/40">
  <div className="flex border-b border-slate-700/40 bg-white/[0.02]">{tabs.map(({id,label,description,Icon})=><button key={id} type="button" aria-pressed={input.tab===id} onClick={()=>change({tab:id})} disabled={locked} className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-3 overflow-hidden px-2 py-5 transition-colors sm:flex-row sm:px-6 ${input.tab===id?'bg-violet-500/5 text-violet-300':'text-slate-500 hover:text-slate-300'}`}><Icon className="h-5 w-5 shrink-0"/><span className="text-left"><span className="block text-[10px] font-black uppercase tracking-widest">{label}</span>{input.tab===id&&<span className="block text-[8px] font-bold uppercase tracking-tighter text-violet-400/60">{description}</span>}</span>{input.tab===id&&<span className="absolute inset-x-0 bottom-0 h-1 bg-violet-500"/>}</button>)}</div>
  <div className="flex min-h-[300px] flex-col p-5 sm:p-8">
   {input.tab==='file'&&<div onClick={()=>!locked&&picker.current?.click()} onDragOver={event=>{event.preventDefault();if(!locked)setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={event=>{event.preventDefault();setDragging(false);void upload(event.dataTransfer.files[0]);}} className={`flex flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 ${dragging?'border-violet-500 bg-violet-500/10':input.fileName?'border-violet-500/30 bg-violet-500/5':'border-slate-700/50 bg-white/[0.01] hover:border-violet-500/30'}`}>
    <input ref={picker} type="file" aria-label="Upload source document" accept=".pdf,.docx,.pptx,.txt,.md,.csv" disabled={locked} className="hidden" onChange={event=>{void upload(event.target.files?.[0]);event.target.value='';}}/>
    {!input.fileName?<><CloudUpload className="mb-5 h-12 w-12 text-violet-400/50"/><button type="button" disabled={locked} className="mb-2 text-lg font-bold text-white">Drop Mission Material</button><p className="max-w-md text-center text-sm text-slate-500">Optionally add PDF, DOCX, PPTX, TXT, MD, or CSV evidence (10 MB maximum). For images, scanned documents, or video, use Direct Entry with a transcript.</p></>:<div className="w-full max-w-md"><div className="flex items-center gap-4 rounded-xl border border-slate-700/50 bg-white/5 p-4"><File className="h-8 w-8 shrink-0 text-violet-300"/><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-white">{input.fileName}</p><p className="mt-1 text-[10px] text-slate-500">{input.fileSize!==undefined?`${(input.fileSize/1024).toFixed(1)} KB · `:''}{input.fileName.split('.').pop()?.toUpperCase()}</p></div><button type="button" aria-label="Remove selected file" disabled={locked} onClick={event=>{event.stopPropagation();cache.current.delete('file');file.current=null;setCanRetryFile(false);change({fileName:undefined,fileSize:undefined});}} className="rounded-lg p-2 text-slate-500 hover:text-red-400"><Trash2 className="h-4 w-4"/></button></div><p className="mt-4 text-center text-xs font-semibold text-violet-300">{busy?'Extracting readable source text…':mission.contentSource?.kind==='file'?'Readable text extracted · source review follows':'Choose the file again to extract its text.'}</p></div>}
   </div>}
   {input.tab==='url'&&<div className="flex flex-1 flex-col justify-center">{input.url.trim()&&<><IngestedLinkPreview pageUrl={input.url}/><IngestedLinkSummary pageUrl={input.url}/></>}<div className="relative"><Link2 className="pointer-events-none absolute left-5 top-7 h-4 w-4 text-violet-400/50"/><input type="url" aria-label="External signal URL" maxLength={2048} disabled={locked} value={input.url} onChange={event=>change({url:event.target.value})} placeholder="https://example.com/news/article" className="w-full rounded-2xl border border-slate-700/60 bg-white/[0.03] py-6 pl-14 pr-5 font-medium text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50"/></div><div className="mt-6 rounded-xl border border-violet-500/20 bg-violet-500/5 p-4"><div className="mb-2 flex items-center gap-3 text-violet-300"><Info className="h-4 w-4"/><span className="text-[10px] font-black uppercase tracking-widest">Public source retrieval</span></div><p className="text-xs leading-relaxed text-slate-400">TraceGrid uses its built-in scraper for supported public pages and its public-page reader for other sites. Source review and editable intake suggestions use TraceGrid credits. Intake does not require connected tools. Linked pages and video are not automatically collected. Complete readable text is retained within the review budget; larger sources show when selected passages are used. Retrieval alone does not validate a source.</p></div></div>}
   {input.tab==='text'&&<div className="flex flex-1 flex-col gap-3"><label className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-400">Direct entry type<select aria-label="Direct entry type" disabled={locked} value={input.purpose} onChange={event=>change({purpose:event.target.value as Inputs['purpose']})} className="max-w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-200"><option value="source-material">Source material / analyst notes</option><option value="mission-request">Mission request / information needs</option></select></label><textarea aria-label="Direct entry content" disabled={locked} value={input.purpose==='source-material'?input.text:input.request} maxLength={input.purpose==='source-material'?undefined:16000} onChange={event=>change(input.purpose==='source-material'?{text:event.target.value}:{request:event.target.value})} placeholder={input.purpose==='source-material'?'Paste source material, statements, transcripts, or analyst notes. Long references retain clearly marked selected passages…':'Describe your objective, questions, timeframe, and information needed. Requested conditions are not observed facts.'} className="min-h-[200px] w-full flex-1 resize-y rounded-2xl border border-slate-700/60 bg-white/[0.03] p-5 font-medium text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50"/><p className="text-xs text-slate-500">{(input.purpose==='source-material'?input.text:input.request).length.toLocaleString()} / {input.purpose==='source-material'?`${SOURCE_TEXT_LIMIT.toLocaleString()} characters per review · Minimum 20`:'16,000 characters · Minimum 10'}</p><p className="text-xs leading-relaxed text-slate-400">{input.purpose==='mission-request'?'This is your mission direction, not observed source evidence. It joins your request once and remains separate from Mission settings.':'This is the mission’s supporting material. Source context is preparatory, not collected or validated mission evidence.'}</p></div>}
   {busy&&<p role="status" className="mt-3 flex items-center gap-2 text-xs text-violet-300"><Loader2 className="h-4 w-4 animate-spin"/>{input.tab==='file'?'Extracting document text…':'Processing the selected public source…'}</p>}
   {error&&input.tab==='url'&&<div className="mt-3 flex flex-wrap gap-4"><button type="button" disabled={locked||busy} onClick={()=>change({tab:'text',purpose:'source-material'})} className="text-xs text-violet-300 underline">Paste source text instead</button><button type="button" disabled={locked||busy} onClick={()=>change({tab:'text',purpose:'mission-request'})} className="text-xs text-violet-300 underline">Keep link for later and continue</button><p className="w-full text-xs text-slate-400">Continuing keeps the link in External Signals. The unread source will not be treated as evidence; your chat and mission goal stay available.</p></div>}
   {error&&<div role="alert" className="mt-4 text-xs leading-5 text-amber-200"><p>{error}</p>{continueWithoutLink&&<p role="status" className="mt-2">{unreadableSourceNotice(input.url)} Run mission will continue from the grounded request.</p>}{input.tab==='file'&&canRetryFile&&<button type="button" onClick={()=>void upload(file.current!)} disabled={locked||busy} className="mt-2 underline">Retry extraction</button>}{input.tab==='url'&&<button type="button" disabled={locked||busy} onClick={()=>{if(['blocked','failed','unavailable'].includes(status?.status)){const requestId=crypto.randomUUID();requestIds.current.set(input.url,requestId);updateDraft(current=>({...current,intake:{...current.intake,axiomEnabled:current.intake?.axiomEnabled??false,sourceRequest:{url:input.url,requestId}}}),'system');}setRetry(value=>value+1);}} className="mt-2 underline">{['blocked','failed','unavailable'].includes(status?.status)?'Retry source retrieval':'Check saved retrieval'}</button>}</div>}
  </div>
 </section>{input.tab==='url'&&status?<SourceRetrievalStatus mission={mission} status={status} reviewProgress={reviewProgress}/>:input.tab!=='url'&&(mission.contentSource?.text||input.tab==='text'&&input.purpose==='source-material'&&input.text.trim().length>=20)&&<SourceRetrievalStatus mission={mission} status={{status:'retrieved',direct:{status:'retrieved'},attempts:[]}} reviewProgress={reviewProgress}/>}</>;
}
