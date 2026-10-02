import { useCallback, useEffect, useState } from 'react';
import { useWorkspace } from '@/components/tracegrid/WorkspaceProvider';
import { dashboardPollDelay } from '@/lib/tracegrid/dashboard/poll';
const empty={mission:null,observedAt:null,performanceSeries:[],collected24h:0,sourceCount:0,sourceCategories:0,agentRows:[],feedEvents:[],mapSignals:[],mapArcs:[],chatLogs:[],timelineEvents:[],alerts:{gaps:0,failures:0,executions:0,pendingValidation:0,unmappedEvidence:0}};
/** Poll saved results only; never start/advance a mission or read history. */
export function useDashboardStream(){
 const {workspace,ready}=useWorkspace(),missionId=workspace.activeMissionId;
 const [state,setState]=useState({data:null,error:'',loading:true}),[revision,setRevision]=useState(0);
 const refresh=useCallback(()=>setRevision(value=>value+1),[]);
 useEffect(()=>{
  if(!ready||!missionId)return;
  let disposed=false,timer,missionStatus;const controller=new AbortController();
  async function load(){
   const started=performance.now(),hidden=document.visibilityState==='hidden';
   let httpStatus,ok=false;
   if(!hidden){
    try{
     const response=await fetch('/api/dashboard',{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(25000)])});
     httpStatus=response.status;
     const data=await response.json();if(!response.ok)throw Error('Unavailable');
     ok=true;missionStatus=data?.mission?.status;
     if(!disposed)setState({data,error:'',loading:false});
    }catch{if(!disposed)setState({data:null,error:'Current mission data is unavailable. Values will return when the connection recovers.',loading:false});}
   }
   if(!disposed)timer=setTimeout(load,dashboardPollDelay({hidden,httpStatus,missionStatus,elapsedMs:performance.now()-started,ok}));
  }
  setState({data:null,error:'',loading:true});void load();
  return()=>{disposed=true;clearTimeout(timer);controller.abort();};
 },[missionId,ready,revision]);
 useEffect(()=>{window.addEventListener('tracegrid-runtime-updated',refresh);window.addEventListener('focus',refresh);return()=>{window.removeEventListener('tracegrid-runtime-updated',refresh);window.removeEventListener('focus',refresh);};},[refresh]);
 const data=ready&&missionId&&state.data?.mission?.id===missionId?state.data:empty;
 return {...data,refresh,error:missionId?state.error:'',connection:!ready||missionId&&state.loading?'connecting':missionId&&state.error?'error':data.mission?'connected':'idle'};
}
