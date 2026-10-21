import { useCallback, useEffect, useRef, useState } from 'react';
import { useWorkspace } from '@/components/tracegrid/WorkspaceProvider';
import { dashboardPollArrival, dashboardPollResume } from '@/lib/tracegrid/dashboard/poll';
import { invertSnapshot } from '@/lib/tracegrid/intelligence/invert';
import { useIntelligenceDictionary, useIntelligenceTenantId } from '@/components/tracegrid/intelligence-dictionary';
const empty={mission:null,observedAt:null,revision:null,performanceSeries:[],collected24h:0,sourceCount:0,sourceCategories:0,agentRows:[],feedEvents:[],mapSignals:[],mapZones:[],mapArcs:[],chatLogs:[],timelineEvents:[],alerts:{gaps:0,failures:0,executions:0,pendingValidation:0,unmappedEvidence:0}};
const shown=new Map();
function remember(key,data){
 shown.set(key,data);
 if(shown.size>8)shown.delete(shown.keys().next().value);
}
/** Poll saved results only; never start/advance a mission or read history. Unchanged revisions keep the rendered snapshot. */
export function useDashboardStream(){
 const {workspace,ready,sessionId}=useWorkspace(),missionId=workspace.activeMissionId;
 const dictionary=useIntelligenceDictionary();
 const tenantId=useIntelligenceTenantId();
 const key=ready&&missionId?`${tenantId}\0${sessionId}\0${missionId}`:'';
 const [state,setState]=useState({data:null,error:'',loading:true,checkedAt:null});
 const loadRef=useRef(()=>{});
 useEffect(()=>{
  if(!key)return;
  let disposed=false,timer,running=false,queued=false,etag='',frame=0;
  const controller=new AbortController();
  function paint(update){
   const apply=()=>{if(!disposed)setState(update);};
   if(typeof window.requestAnimationFrame!=='function'){apply();return;}
   if(frame)window.cancelAnimationFrame(frame);
   frame=window.requestAnimationFrame(()=>{frame=0;apply();});
  }
  async function load(){
   if(disposed||controller.signal.aborted)return;
   const arrival=dashboardPollArrival(document.visibilityState==='hidden',running);
   if(arrival.action==='queue'){queued=true;return;}
   clearTimeout(timer);
   if(arrival.action==='wait'){timer=setTimeout(load,arrival.delay);return;}
   running=true;
   let httpStatus=0,elapsed=0;
   try{
    const started=performance.now();
    try{
     const response=await fetch('/api/dashboard',{cache:'no-store',headers:etag?{'If-None-Match':etag}:{},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(25000)])});
     httpStatus=response.status;
     if(response.status===304){paint(current=>({...current,data:current.data,error:'',loading:false,checkedAt:new Date().toISOString()}));return;}
     const data=await response.json();
     if(!response.ok)throw Error('Unavailable');
     const nextTag=response.headers.get('ETag');
     if(nextTag)etag=nextTag;
     if(typeof data.revision!=='number'&&nextTag){const parsed=/^"(\d{1,7})"$/.exec(nextTag);if(parsed)data.revision=Number(parsed[1]);}
     if(!disposed&&(!data?.mission||data.mission.id===missionId)){if(data?.mission)remember(key,data);paint({data,error:'',loading:false,checkedAt:data?.observedAt??new Date().toISOString()});}
    }finally{elapsed=performance.now()-started;}
   }catch{if(!disposed&&!controller.signal.aborted)paint(current=>({data:current.data?.mission?.id===missionId?current.data:null,error:'Current mission data is unavailable. Values will return when the connection recovers.',loading:false,checkedAt:current.checkedAt}));}
   finally{
    running=false;
    if(disposed)return;
    const wait=dashboardPollResume(shown.get(key)?.mission?.status,document.visibilityState==='hidden',httpStatus,queued,elapsed);
    queued=false;
    clearTimeout(timer);
    timer=setTimeout(load,wait);
   }
  }
  loadRef.current=()=>{if(!disposed)void load();};
  const cached=shown.get(key)??null;
  setState(cached?{data:cached,error:'',loading:false,checkedAt:cached.observedAt}: {data:null,error:'',loading:true,checkedAt:null});
  void load();
  return()=>{disposed=true;loadRef.current=()=>{};clearTimeout(timer);if(frame)window.cancelAnimationFrame(frame);controller.abort();};
 },[key,missionId]);
 const refresh=useCallback(()=>{loadRef.current();},[]);
 useEffect(()=>{
  const onRefresh=()=>loadRef.current();
  window.addEventListener('tracegrid-runtime-updated',onRefresh);
  window.addEventListener('focus',onRefresh);
  document.addEventListener('visibilitychange',onRefresh);
  return()=>{window.removeEventListener('tracegrid-runtime-updated',onRefresh);window.removeEventListener('focus',onRefresh);document.removeEventListener('visibilitychange',onRefresh);};
 },[]);
 const saved=ready&&missionId&&state.data?.mission?.id===missionId?state.data:empty;
 const data=invertSnapshot(saved,dictionary);
 const checkedAt=data.mission?state.checkedAt??data.observedAt:null;
 return {...data,observedAt:checkedAt,revision:typeof data.revision==='number'?data.revision:null,refresh,error:missionId?state.error:'',connection:!ready||missionId&&state.loading&&!data.mission?'connecting':data.mission?'connected':missionId&&state.error?'error':'idle'};
}
