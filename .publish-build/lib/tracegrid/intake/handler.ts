import { administrativeView } from '../runtime/customer-view';
import { publicBrowserProvenance, publicSourceRecovery, customerSources } from '../source-retrieval/presentation';
import { INTAKE_BODY_LIMIT } from './source-content';
import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { missionDraftSchema } from '../intelligence-types';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { requireAccount } from '../runtime/engine';
import { assertSameOriginBrowserRequest } from '../runtime/request-policy';
import { safeFailure, sanitize } from '../runtime/sanitize';
import { readConductorBody, traceGridCaller } from '../conductor/auth';
import { sourceSchema } from '../conductor/contracts';
import { withConductorScope } from '../conductor/scope';
import type { createDurableStore } from '../runtime/durable-store';
import type { createSourceRetrievalService } from '../source-retrieval/service';
import type { createIntakeService } from './service';
import { extractDirectText, extractReferenceFile, FILE_LIMIT } from './source-extraction';
import { IntakeDispatchError, type IntakeJob } from './runner';
const command=z.discriminatedUnion('operation',[
 z.object({operation:z.literal('accept-refinement'),requestId:z.string().uuid(),mission:missionDraftSchema}).strict(),
 z.object({operation:z.enum(['qualify','review','prompt','source-review','cues','optimize']),requestId:z.string().uuid(),mission:missionDraftSchema}).strict(),
 z.object({operation:z.literal('source-text'),text:z.string().min(20).max(INTAKE_BODY_LIMIT)}).strict(),
 z.object({operation:z.literal('source-url'),requestId:z.string().uuid(),url:z.string().min(1).max(2048)}).strict(),
]);
const rawReply=(data:unknown,status=200)=>Response.json(sanitize(data),{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
/** `dispatch` hands a reserved preparation to background work so no generation depends on the request staying open. */
export function createIntakeHandler({authenticate,store,service,retrieval,dispatch}:{authenticate:(request?:Request)=>Promise<Identity|null>;store:ReturnType<typeof createDurableStore>;service:ReturnType<typeof createIntakeService>;retrieval:Pick<ReturnType<typeof createSourceRetrievalService>,'retrievePublic'>;dispatch?:(job:IntakeJob)=>Promise<void>}){
 return async(request:Request)=>{
  try{
   const actor=await authenticate(request);if(!actor)throw new RuntimeFailure('authentication_required','Sign in to prepare a TraceGrid mission.',401);requireAccount(actor);
   const reply=(data:unknown,status=200)=>rawReply(administrativeView(actor)?data:customerSources(data),status);
   if(request.method==='GET'){const id=z.string().uuid().parse(new URL(request.url).searchParams.get('requestId'));return reply(await store.intakeRead(actor,id));}
   assertSameOriginBrowserRequest(request);
   if(request.headers.get('content-type')?.startsWith('multipart/form-data')){
    const reader=request.body?.getReader();if(!reader)throw new RuntimeFailure('invalid_arguments','Select a reference document.',400);const chunks:Uint8Array[]=[];let bytes=0;
    try{while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>FILE_LIMIT+65536){await reader.cancel();throw new RuntimeFailure('invalid_arguments','Upload a document no larger than 10 MB.',413);}chunks.push(part.value);}}finally{reader.releaseLock();}
    const form=await new Request('https://tracegrid.invalid/upload',{method:'POST',headers:{'Content-Type':request.headers.get('content-type')!},body:Buffer.concat(chunks)}).formData();const file=form.get('file');if(!file||typeof file==='string'||form.getAll('file').length!==1)throw new RuntimeFailure('invalid_arguments','Select one reference document.',400);return reply({source:await extractReferenceFile(file)});
   }
   const raw=await readConductorBody(request,INTAKE_BODY_LIMIT);const input=command.parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)));
   if(input.operation==='source-text')return reply({source:extractDirectText(input.text)});
   if(input.operation==='accept-refinement')return reply(await store.intakeAcceptRefinement(actor,input.requestId,input.mission));
   if(input.operation==='qualify')return reply(await service.prepare(actor,input.requestId,input.operation,input.mission));
   if(input.operation==='review'||input.operation==='prompt'||input.operation==='source-review'||input.operation==='cues'||input.operation==='optimize'){
    const reservation=await service.begin(actor,input.requestId,input.operation,input.mission);if(!reservation.acquired)return reply(reservation.record);
    if(dispatch){
     try{await dispatch({action:'intake',actor:{subject:actor.subject,email:actor.email,role:actor.role==='administrator'?'administrator':'user'},requestId:reservation.record.id,operation:input.operation,mission:input.mission});return reply(reservation.record,202);}
     // Work that may have started is never started again; the browser follows the saved record instead.
     catch(error){if(error instanceof IntakeDispatchError&&error.mayHaveStarted)return reply(reservation.record,202);}
    }
    return reply(await service.run(actor,reservation.record,input.operation,input.mission));
   }
   const caller=traceGridCaller(actor);
   return await withConductorScope(caller,async()=>{
    const sourceInput=input as {operation:'source-url';requestId:string;url:string};
    const recovery=await retrieval.retrievePublic(caller,sourceInput.requestId,createHash('sha256').update(raw).digest('hex'),sourceInput.url);
    const visibleRecovery=administrativeView(actor)?recovery:publicSourceRecovery(recovery);
    if(recovery.status!=='retrieved'||!recovery.source)return reply({error:`Source retrieval is ${recovery.status}.`,recovery:visibleRecovery},422);
    const direct=recovery.direct?.status==='retrieved';
    return reply({source:sourceSchema.parse({...recovery.source,kind:'url',extractionMethod:recovery.native?.status==='ready'?(recovery.native.reader==='tubeon'?'tubeon-summary':'native-scraper'):direct?(recovery.source.pageType==='document'?'document-text':'public-page'):'tracegrid-browser',inputPurpose:'source-material',...(!direct?{browserRetrieval:administrativeView(actor)?{requestId:recovery.requestId,attempts:recovery.attempts}:publicBrowserProvenance(recovery)}:{})}),recovery:visibleRecovery});
   });
  }catch(error){const failure=error instanceof z.ZodError?{message:error.issues[0]?.message??'Check the intake fields.'}:safeFailure(error);return rawReply({error:failure.message},error instanceof RuntimeFailure?error.status:error instanceof z.ZodError||error instanceof SyntaxError?400:503);}
 };
}
