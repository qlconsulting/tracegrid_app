import 'server-only';
import type { createDurableStore } from '../runtime/durable-store';
import type { Caller } from '../conductor/contracts';
import { safeFailure } from '../runtime/sanitize';
import { publicSourceUrl, resolvePublicSource } from './url';
import { retrievePublicSource } from './direct';
import { createNativeScraper, nativeScrapeSource, NativeScrapeRejected, NativePageFailure, nativePageFailure } from './native-scraper';
import type { BrowserSourceResponse, StoredSourceRetrieval } from './contracts';
// Media links (video, podcast, direct audio/video) are read by the system through TubeOnAI (owner direction, 2026-10-16): the
// same reserved-job discipline as native scraping, so an interrupted summary stays unknown and is never replayed.
import { TUBEON_JOB_PREFIX, createTubeOnReader, tubeonSummarySource } from './tubeon-reader';

/** Intake reads one supplied URL. It has no MCP, grant or execution dependency. */
export function createNativeSourceRetrievalService({ store, native = createNativeScraper(), direct = retrievePublicSource, resolve = resolvePublicSource, tubeon = createTubeOnReader() }: {
 store:ReturnType<typeof createDurableStore>;native?:ReturnType<typeof createNativeScraper>;direct?:typeof retrievePublicSource;resolve?:typeof resolvePublicSource;tubeon?:ReturnType<typeof createTubeOnReader>;
}){
 const mediaJob=(record:StoredSourceRetrieval)=>Boolean(record.nativeJob?.datasetId.startsWith(TUBEON_JOB_PREFIX));
 async function fallback(caller:Caller,record:StoredSourceRetrieval,reason:string,signal:AbortSignal){
  // Reserve once across concurrent polling and process restarts. An interrupted
  // read stays unknown; neither its scraper nor its fallback is replayed.
  if(!await store.sourceDirectFallbackReserve(caller,record.id,record.nativeJob?.snapshotId,reason))return store.sourceRead(caller,record.id);
  const base:BrowserSourceResponse={...record.response,native:{status:'error'},attempts:[]};
  let response:BrowserSourceResponse;
  try{const source=await direct(record.url,{signal});response={...base,status:'retrieved',direct:{status:'retrieved',detail:reason},source,blockers:[]};}
  catch(error){const detail=safeFailure(error).message.slice(0,1000);response={...base,status:'blocked',direct:{status:'rejected',detail},blockers:[reason,detail]};}
  return store.sourceCheckpoint(caller,record.id,record.token,response,true);
 }
 async function poll(caller:Caller,record:StoredSourceRetrieval,signal:AbortSignal){
  if(record.directFallback)return store.sourceRead(caller,record.id);
  const snapshotId=record.nativeJob!.snapshotId!;const media=mediaJob(record);const reader=media?{reader:'tubeon' as const}:{};
  const response:BrowserSourceResponse={...record.response,attempts:[],blockers:[]};
  try{
   const result=media?await tubeon.poll(snapshotId,signal):await native.poll(snapshotId,signal);
   if(result.status==='pending')return store.sourceNativeCheckpoint(caller,record.id,snapshotId,{...response,status:'indeterminate',native:{status:'pending',...reader},blockers:[media?'The media summary is still processing (video and podcasts take minutes). Check this saved retrieval; no new summary will start.':'The source is still processing. Check this saved retrieval; no new scrape will start.']},false);
   if(result.status==='error')throw nativePageFailure(result.error);
   const source=media?tubeonSummarySource(result.data,record.url,record.nativeJob!.datasetId):nativeScrapeSource(result.data,record.url);
   return await store.sourceNativeCheckpoint(caller,record.id,snapshotId,{...response,status:'retrieved',native:{status:'ready',...reader},direct:{status:'retrieved'},source},true);
  }catch(error){
   if(error instanceof NativePageFailure)return fallback(caller,record,error.message,signal);
   const failure=safeFailure(error);
   if(failure.code==='invalid_arguments')return store.sourceNativeCheckpoint(caller,record.id,snapshotId,{...record.response,status:'blocked',native:{status:'error',...reader},blockers:[failure.message],attempts:[]},true);
   return {...record.response,status:'indeterminate' as const,native:{status:'pending' as const},blockers:['The saved source job is not yet confirmed. Check its result again; no new scrape was started.']};
  }
 }
 async function retrievePublic(caller:Caller,requestId:string,bodyDigest:string,value:string):Promise<BrowserSourceResponse>{
  const url=publicSourceUrl(value),begun=await store.sourceBegin(caller,requestId,bodyDigest,url.href),record=begun.record,signal=AbortSignal.timeout(45000);
  if(!begun.acquired){
   if(record.directFallback)return store.sourceRead(caller,record.id);
   if(record.nativeJob?.snapshotId&&(!record.settled||record.response.status==='indeterminate'))return poll(caller,record,signal);
   return store.sourceRead(caller,record.id);
  }
  let reserved=false;
  try{
   await resolve(url);
   // A media link is the system's to summarize through TubeOnAI; a page looks for its native dataset.
   // Catalog availability must not prevent a bounded built-in read.
   const media=tubeon.dataset(url);
   let dataset:string|null=media;if(!dataset)try{dataset=await native.dataset(url,signal);}catch{signal.throwIfAborted();}
   if(dataset){
    await store.sourceNativeReserve(caller,record.id,record.token,dataset);reserved=true;
    record.nativeJob={datasetId:dataset,reservedAt:new Date().toISOString()};
    const snapshotId=media?await tubeon.start(dataset,url.href,signal):await native.start(dataset,url.href,signal);
    await store.sourceNativeSnapshot(caller,record.id,record.token,snapshotId);
    record.nativeJob.snapshotId=snapshotId;
    return poll(caller,record,signal);
   }
   const source=await direct(url.href,{signal});
   return store.sourceCheckpoint(caller,record.id,record.token,{...record.response,status:'retrieved',direct:{status:'retrieved'},source,attempts:[],blockers:[]},true);
  }catch(error){
   if(reserved&&error instanceof NativeScrapeRejected)return fallback(caller,record,'The source extraction service rejected this request.',signal);
   const uncertain=reserved;
   const response:BrowserSourceResponse={...record.response,status:uncertain?'indeterminate':'blocked',attempts:[],blockers:[uncertain?'The source submission outcome is unconfirmed. The original request is retained and will not be submitted again.':safeFailure(error).message.slice(0,1000)],...(reserved?{native:{status:'unconfirmed'}}:{direct:{status:'rejected'}})};
   try{return await store.sourceCheckpoint(caller,record.id,record.token,response,true);}catch{return store.sourceRead(caller,record.id);}
  }
 }
 return {retrievePublic,retrieve:retrievePublic};
}
