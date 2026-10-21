"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { type Mission, type SavedBriefing, type SavedPlan } from '@/lib/tracegrid/intelligence-types';
import { initialWorkspace, workspaceSchema, type Workspace } from '@/lib/tracegrid/runtime/persistence-types';
import { RuntimeRegistryProvider } from './runtime-state';
import { humanDraftEdit } from '@/lib/tracegrid/intake/prefill';
import { recoverableDraft } from '@/lib/tracegrid/intake/draft';
import { AUTHENTICATION_REQUIRED_EVENT, SESSION_REQUIRED_MESSAGE, isStorageRateLimitMessage, readApiJson } from '@/lib/tracegrid/api-response';
export type DraftUpdate=(draft:Mission|((current:Mission)=>Mission),origin?:'user'|'system')=>void;
const recoveryPrefix='tracegrid-recoverable-workspace';
const Context=createContext<{workspace:Workspace;sessionId:string;ready:boolean;saving:boolean;updateDraft:DraftUpdate;saveDraft():Promise<Workspace>;savePlan(plan:SavedPlan):Promise<void>;saveBriefing(briefing:SavedBriefing|null):Promise<void>;resetWorkspace():Promise<void>}|null>(null);
export function WorkspaceProvider({children,sessionId}:{children:ReactNode;sessionId:string}) {
  const recoveryKey=`${recoveryPrefix}:${sessionId}`;
  const [workspace,setWorkspace]=useState<Workspace>(initialWorkspace),[ready,setReady]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[recovered,setRecovered]=useState<Workspace|null>(null);
  const [recoveryDismissed,setRecoveryDismissed]=useState(false),[signInRequired,setSignInRequired]=useState(false);
  const current=useRef(workspace),dirty=useRef(false),busy=useRef(false),offered=useRef<Workspace|null>(null);
  function reportError(message:string){setError(message);setRecoveryDismissed(false);}
  function offer(value:Workspace|null){offered.current=value;setRecovered(value);}
  function discardRecovery(){
    // Discard only the offered recovery copy; retain any newer edits made in this session.
    if(!dirty.current)forget();
    offer(null);
  }
  // Automatic updates on a freshly loaded page carry no content, so they must not erase a copy that is still on offer.
  function remember(value:Workspace){try{if(recoverableDraft(value.draft))sessionStorage.setItem(recoveryKey,JSON.stringify(value));else if(!offered.current)sessionStorage.removeItem(recoveryKey);}catch{/* In-memory state and download remain available. */}}
  function forget(){try{sessionStorage.removeItem(recoveryKey);}catch{/* Storage is optional. */}}
  useEffect(()=>{
    const expired=()=>{setSignInRequired(true);setError(SESSION_REQUIRED_MESSAGE);setRecoveryDismissed(false);};
    window.addEventListener(AUTHENTICATION_REQUIRED_EVENT,expired);
    return()=>window.removeEventListener(AUTHENTICATION_REQUIRED_EVENT,expired);
  },[]);
  useEffect(()=>{
    const controller=new AbortController();let sequence=0;let retryTimer:ReturnType<typeof setTimeout>|undefined;
    const drop=()=>{try{sessionStorage.removeItem(recoveryKey);}catch{/* Storage is optional. */}};
    try{const saved=sessionStorage.getItem(recoveryKey);if(saved){const parsed=workspaceSchema.safeParse(JSON.parse(saved));if(parsed.success){if(recoverableDraft(parsed.data.draft))offer(parsed.data);else drop();}}}catch{/* Malformed local drafts never replace durable state. */}
    function releaseClearedMission(next:Workspace){if(!current.current.activeMissionId||next.activeMissionId)return false;const released={...current.current,activeMissionId:null,activeMissionStartedAt:null,revision:next.revision};current.current=released;setWorkspace(released);return true;}
    async function load(){const ticket=++sequence;try{const response=await fetch('/api/workspace',{cache:'no-store',signal:controller.signal});const next=workspaceSchema.parse(await readApiJson(response,'Saved workspace is unavailable. Local edits are retained; refresh to retry loading.'));if(ticket!==sequence)return;if(dirty.current&&next.revision!==current.current.revision){if(releaseClearedMission(next)){setReady(true);return;}reportError('Saved workspace changed. Download your local draft, then reload to review the latest saved state.');return;}if(!dirty.current){current.current=next;setWorkspace(next);if(offered.current&&!recoverableDraft(offered.current.draft,next.draft)){drop();offer(null);}}else releaseClearedMission(next);setReady(true);setError(current=>isStorageRateLimitMessage(current)?'':current);}catch(failure){if(controller.signal.aborted||ticket!==sequence)return;const message=failure instanceof Error?failure.message:'Workspace unavailable.';reportError(message);if(isStorageRateLimitMessage(message)){setReady(true);clearTimeout(retryTimer);retryTimer=setTimeout(()=>{void load();},8000);}}}
    void load();const reload=()=>{void load();};window.addEventListener('tracegrid-workspace-updated',reload);return()=>{controller.abort();clearTimeout(retryTimer);window.removeEventListener('tracegrid-workspace-updated',reload);};
  },[recoveryKey]);
  useEffect(()=>{
    const id=workspace.activeMissionId??new URL(window.location.href).searchParams.get('run');
    if(!ready||!id)return;
    const controller=new AbortController();let cancelled=false;
    void (async()=>{
      try{
        const mission=await fetch(`/api/missions?runId=${encodeURIComponent(id)}`,{cache:'no-store',signal:controller.signal});
        if(cancelled||mission.ok)return;
        const body=await mission.json().catch(()=>null) as {error?:{message?:string}|string}|null;
        const message=typeof body?.error==='string'?body.error:body?.error?.message;
        if(message!=='The requested mission is unavailable to this caller.')return;
        const response=await fetch('/api/workspace',{cache:'no-store',signal:controller.signal});
        const next=workspaceSchema.parse(await readApiJson(response,'Saved workspace is unavailable. Local edits are retained; refresh to retry loading.'));
        if(cancelled||next.activeMissionId===id)return;
        if(!dirty.current){current.current=next;setWorkspace(next);}
        else if(current.current.activeMissionId){const released={...current.current,activeMissionId:null,activeMissionStartedAt:null,revision:next.revision};current.current=released;setWorkspace(released);}
        if(new URL(window.location.href).searchParams.get('run')===id)window.location.assign('/mission');
      }catch{/* A failed status check leaves the open mission in place. */}
    })();
    return()=>{cancelled=true;controller.abort();};
  },[ready,workspace.activeMissionId]);
  async function persist(patch:Partial<Workspace>,reset=false):Promise<Workspace>{
    if(!ready)throw new Error('Wait for the saved workspace to load.');if(busy.current)throw new Error('A workspace save is already in progress.');busy.current=true;setSaving(true);const before=current.current;remember(before);
    try{const response=await fetch('/api/workspace',{method:reset?'POST':'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(reset?{action:'reset',revision:before.revision}:{patch,revision:before.revision})});const result=await readApiJson(response,'The workspace could not be saved.');const next=workspaceSchema.parse(result);dirty.current=false;current.current=next;setWorkspace(next);setError('');offer(null);forget();window.dispatchEvent(new Event('tracegrid-runtime-updated'));return next;}catch(failure){reportError(`${failure instanceof Error?failure.message:'Save could not be confirmed.'} The local draft was retained. Retry saving after persistence is restored; no mission operations will be replayed.`);throw failure;}finally{busy.current=false;setSaving(false);}
  }
  async function resetWorkspace(){if(dirty.current)await persist({draft:current.current.draft});await persist({},true);}
  function download(){const url=URL.createObjectURL(new Blob([JSON.stringify(recovered??current.current,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='tracegrid-recoverable-draft.json';a.click();URL.revokeObjectURL(url);}
  return <Context.Provider value={{workspace,sessionId,ready,saving,updateDraft:(input,origin='user')=>{if(busy.current||current.current.activeMissionId)return;const before=current.current.draft;const proposed=typeof input==='function'?input(before):input;const draft=origin==='system'?proposed:humanDraftEdit(before,proposed);if(draft===before)return;dirty.current=true;const next={...current.current,draft};current.current=next;setWorkspace(next);remember(next);},saveDraft:()=>persist({draft:current.current.draft}),savePlan:async plan=>{await persist({plan,draft:plan.mission,briefing:null});},saveBriefing:async briefing=>{await persist({briefing});},resetWorkspace}}><RuntimeRegistryProvider>{(error||recovered)&&(recoveryDismissed?<div className="mb-3 px-4"><button type="button" onClick={()=>setRecoveryDismissed(false)} className="text-xs text-slate-400 underline underline-offset-4 hover:text-white">{error?'Show workspace save warning':'Show local draft recovery'}</button></div>:<section aria-label="Local draft recovery" role={error?'alert':'status'} className="mx-4 mb-4 rounded-lg border border-amber-500/30 bg-slate-950 p-4 text-sm text-amber-200"><div className="flex items-start justify-between gap-4"><p>{error||'A recoverable local draft is available. It has not replaced saved mission data.'}</p><button type="button" aria-label="Dismiss recovery notice" onClick={()=>setRecoveryDismissed(true)} className="shrink-0 rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"><X className="h-4 w-4"/></button></div><div className="mt-3 flex flex-wrap gap-x-5 gap-y-3 text-xs"><button type="button" onClick={download}>Download local draft</button>{signInRequired&&<a href="/login" className="underline underline-offset-4">Sign in again</a>}{recovered&&ready&&!workspace.activeMissionId&&<button type="button" onClick={()=>{dirty.current=true;const next={...workspace,draft:recovered.draft};current.current=next;setWorkspace(next);offer(null);remember(next);}}>Restore draft for review</button>}{error&&ready&&!workspace.activeMissionId&&<button type="button" disabled={saving} onClick={()=>void persist({draft:current.current.draft}).catch(()=>{})}>Retry saving draft</button>}{recovered&&<button type="button" disabled={saving} onClick={discardRecovery}>Discard recovery copy</button>}<button type="button" onClick={()=>window.location.reload()}>Reload saved state</button></div></section>)}{children}</RuntimeRegistryProvider></Context.Provider>;
}
export function useWorkspace(){const value=useContext(Context);if(!value)throw new Error('TraceGrid workspace is unavailable.');return value;}
export async function requestIntelligence<T>(operation:'plan'|'briefing',mission?:Mission):Promise<T>{const response=await fetch('/api/intelligence',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation,mission}),signal:AbortSignal.timeout(110000)});return readApiJson<T>(response,'TraceGrid intelligence could not complete the request.');}
