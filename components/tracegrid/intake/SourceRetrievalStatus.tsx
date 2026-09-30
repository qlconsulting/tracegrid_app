'use client';
import {AlertCircle,CheckCircle2,Loader2} from 'lucide-react';
import type {Mission} from '@/lib/tracegrid/intelligence-types';
import type {BrowserAttempt} from '@/lib/tracegrid/source-retrieval/contracts';
import {currentSourceReview} from '@/lib/tracegrid/intake/prefill';
import {publicRetrievalNotice} from '@/lib/tracegrid/intake/public-status';
import { sourceCoverageNotice } from '@/lib/tracegrid/intake/source-content';
import {useRuntimeRegistry} from '../runtime-state';
export type IntakeReviewProgress='idle'|'loading'|'complete'|'error';
type Status={status:string;native?:{status:string};notice?:string;direct?:{status:string;detail?:string};attempts?:Partial<BrowserAttempt>[];blockers?:string[]};
export function SourceRetrievalStatus({mission,status,reviewProgress='idle'}:{mission:Mission;status:Status;reviewProgress?:IntakeReviewProgress}){
 const {registry}=useRuntimeRegistry();const review=currentSourceReview(mission);
 const actual=(status.attempts??[]).filter(a=>a.agentId&&a.invocationId&&a.startedAt);
 const names:Record<string,string>={a1:'Mission Conductor',a3:'Browser Collector',a6:'Validation Agent',a7:'Entity Research Agent',a8:'Artifact Extraction Agent'};
 const name=(id:string)=>registry.agents.find(a=>a.id===id)?.name||names[id]||'TraceGrid retrieval agent';
 const rows=[...new Set(actual.map(a=>a.agentId!))].map(id=>{const attempts=actual.filter(a=>a.agentId===id);return {id,name:name(id),role:'Source retrieval',status:attempts.some(a=>a.status==='succeeded')?'Readable content retrieved':attempts.some(a=>a.status==='indeterminate')?'Retrieval outcome unconfirmed':'Retrieval attempted · no readable content'};});
 if(review||reviewProgress==='loading'||reviewProgress==='error')rows.push({id:'review',name:name('a1'),role:'Source interpretation and intake review',status:review?'Source review complete · claims remain unverified':reviewProgress==='loading'?'Reviewing source context':'Review incomplete · your source is retained'});
 return <section aria-label="Source retrieval status" data-recovery-status={status.status} className="rounded-2xl border border-violet-500/20 bg-violet-500/5 p-5 text-xs leading-relaxed text-slate-400">
  <div className="flex items-center gap-3 text-slate-200">{status.status==='checking'?<Loader2 className="h-4 w-4 animate-spin text-violet-300"/>:status.status==='retrieved'?<CheckCircle2 className="h-4 w-4 text-violet-300"/>:<AlertCircle className="h-4 w-4 text-amber-300"/>}<p>{status.status==='checking'?'Reading public source':status.status==='retrieved'?'Source text available':status.native?.status==='pending'?'Source processing in progress':status.status==='indeterminate'?'Retrieval outcome unconfirmed':'Source retrieval has not completed'}</p></div>
  <p className="mt-3">{status.notice??publicRetrievalNotice(status)}</p>
  {mission.contentSource&&<p className="mt-3 break-words">{mission.contentSource.name} · {mission.contentSource.text.length.toLocaleString()} characters</p>}
  {mission.contentSource?.coverage&&<p role="status" className="mt-3 rounded-lg border border-amber-300/20 p-3 text-amber-200">{sourceCoverageNotice(mission.contentSource.coverage)}</p>}
  {rows.length>0&&<div className="mt-4 grid gap-2 sm:grid-cols-2">{rows.map(row=><div key={row.id} className="rounded-lg border border-slate-700/50 p-3"><p className="font-semibold text-slate-200">{row.name}</p><p className="mt-1 text-slate-500">{row.role}</p><p className="mt-1">{row.status}</p></div>)}</div>}
  {!actual.length&&<p className="mt-3">{status.direct?.status==='retrieved'?'Text is available without a retrieval agent invocation.':status.status==='checking'?'No agent invocation has been confirmed yet.':'No retrieval agent was invoked.'}</p>}
  {!review&&reviewProgress!=='loading'&&reviewProgress!=='error'&&<p className="mt-3">{mission.contentSource?.text||mission.supportingMaterial?.trim()?'Source interpretation is pending.':'Source interpretation is waiting for readable text.'}</p>}
 </section>;
}
