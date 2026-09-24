import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { missionDraftSchema } from '../intelligence-types';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { requireAdministrator } from '../runtime/engine';
import { assertSameOriginBrowserRequest } from '../runtime/request-policy';
import { safeFailure, sanitize } from '../runtime/sanitize';
import { readConductorBody, traceGridCaller } from '../conductor/auth';
import { sourceSchema } from '../conductor/contracts';
import { withConductorScope } from '../conductor/scope';
import type { createDurableStore } from '../runtime/durable-store';
import type { createSourceRetrievalService } from '../source-retrieval/service';
import type { createIntakeService } from './service';
import { extractDirectText, extractReferenceFile, FILE_LIMIT } from './source-extraction';
import { fetchPublicPage } from '../source-retrieval/url';
import { extractPageHtml, readablePageText, UnreadablePage } from '../source-retrieval/readers';
const command=z.discriminatedUnion('operation',[
 z.object({operation:z.enum(['review','prompt','source-review','cues']),requestId:z.string().uuid(),mission:missionDraftSchema}).strict(),
 z.object({operation:z.literal('source-text'),text:z.string().min(20).max(60000)}).strict(),
 z.object({operation:z.literal('source-url'),requestId:z.string().uuid(),url:z.string().min(1).max(2048)}).strict(),
]);
const reply=(data:unknown,status=200)=>Response.json(sanitize(data),{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
export function createIntakeHandler({authenticate,store,service,retrieval}:{authenticate:(request?:Request)=>Promise<Identity|null>;store:ReturnType<typeof createDurableStore>;service:ReturnType<typeof createIntakeService>;retrieval:ReturnType<typeof createSourceRetrievalService>}){
 return async(request:Request)=>{
  try{
   const actor=await authenticate(request);if(!actor)throw new RuntimeFailure('authentication_required','Sign in to prepare a TraceGrid mission.',401);requireAdministrator(actor);
   if(request.method==='GET'){const id=z.string().uuid().parse(new URL(request.url).searchParams.get('requestId'));return reply(await store.intakeRead(actor,id));}
   assertSameOriginBrowserRequest(request);
   if(request.headers.get('content-type')?.startsWith('multipart/form-data')){
    const reader=request.body?.getReader();if(!reader)throw new RuntimeFailure('invalid_arguments','Select a reference document.',400);const chunks:Uint8Array[]=[];let bytes=0;
    try{while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>FILE_LIMIT+65536){await reader.cancel();throw new RuntimeFailure('invalid_arguments','Upload a document no larger than 10 MB.',413);}chunks.push(part.value);}}finally{reader.releaseLock();}
    const form=await new Request('https://tracegrid.invalid/upload',{method:'POST',headers:{'Content-Type':request.headers.get('content-type')!},body:Buffer.concat(chunks)}).formData();const file=form.get('file');if(!file||typeof file==='string'||form.getAll('file').length!==1)throw new RuntimeFailure('invalid_arguments','Select one reference document.',400);return reply({source:await extractReferenceFile(file)});
   }
   const raw=await readConductorBody(request);const input=command.parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)));
   if(input.operation==='source-text')return reply({source:extractDirectText(input.text)});
   if(input.operation==='review'||input.operation==='prompt'||input.operation==='source-review'||input.operation==='cues'){const result=await service.prepare(actor,input.requestId,input.operation,input.mission);return reply(result);}
   const caller=traceGridCaller(actor);
   return await withConductorScope(caller,async()=>{
    const sourceInput=input as {operation:'source-url';requestId:string;url:string};
    try{const page=await fetchPublicPage(sourceInput.url,AbortSignal.timeout(20000));if(page){const extracted=page.contentType.includes('html')||page.body.trim().startsWith('<')?extractPageHtml(page.body):{name:new URL(page.resolvedUrl).hostname,text:readablePageText(page.body),pageType:'text' as const};return reply({source:sourceSchema.parse({...extracted,url:page.url,resolvedUrl:page.resolvedUrl,retrievedAt:new Date().toISOString(),kind:'url',extractionMethod:'public-page',inputPurpose:'source-material'})});}}catch(error){if(!(error instanceof UnreadablePage))throw error;}
    const recovery=await retrieval.retrieve(caller,sourceInput.requestId,createHash('sha256').update(raw).digest('hex'),sourceInput.url);
    if(recovery.status!=='retrieved'||!recovery.source)return reply({error:`Browser recovery is ${recovery.status}.`,recovery},422);
    return reply({source:sourceSchema.parse({...recovery.source,kind:'url',extractionMethod:'tracegrid-browser',inputPurpose:'source-material',browserRetrieval:{requestId:recovery.requestId,attempts:recovery.attempts}}),recovery});
   });
  }catch(error){const failure=error instanceof z.ZodError?{message:error.issues[0]?.message??'Check the intake fields.'}:safeFailure(error);return reply({error:failure.message},error instanceof RuntimeFailure?error.status:error instanceof z.ZodError||error instanceof SyntaxError?400:503);}
 };
}
