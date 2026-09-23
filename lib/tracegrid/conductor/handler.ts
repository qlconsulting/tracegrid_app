import { withConductorScope } from './scope';
import { browserSourceResponseSchema } from '../source-retrieval/contracts';
import { createHash } from 'node:crypto';
import { RuntimeFailure } from '../runtime/contracts';
import { safeFailure, sanitize } from '../runtime/sanitize';
import { authenticateConductor, readConductorBody } from './auth';
import { capabilitiesSchema, PROTOCOL, requestSchema, runSchema } from './contracts';
import type { createConductorService } from './service';
export function createConductorHandler(service:ReturnType<typeof createConductorService>,key:()=>string|undefined=()=>process.env.STRATSIGHT_PUBLIC_KEY) {
  return async(request:Request)=>{
    try{
      if(request.headers.has('origin'))throw new RuntimeFailure('permission_denied','Browser-origin requests cannot use the conductor machine route.',403);
      const raw=await readConductorBody(request);const caller=authenticateConductor(request,raw,key());
      let body:unknown;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{throw new RuntimeFailure('invalid_arguments','Send a valid UTF-8 JSON conductor request.',400);}
      const parsed=requestSchema.safeParse(body);if(!parsed.success)throw new RuntimeFailure('invalid_arguments','The request does not match the StratSight conductor contract.',400);
      const input=parsed.data;
      const result=await withConductorScope(caller,async()=>input.action==='retrieve-source'?browserSourceResponseSchema.parse(await service.retrieveSource(caller,input.requestId,createHash('sha256').update(raw).digest('hex'),input.url)):input.action==='capabilities'?capabilitiesSchema.parse(await service.capabilities(caller)):{protocol:PROTOCOL,run:runSchema.parse(input.action==='status'?await service.status(caller,input.runId):await service.submit(caller,input.requestId,createHash('sha256').update(raw).digest('hex'),input.input))});
      const response=JSON.stringify(sanitize(result));if(Buffer.byteLength(response)>1900000)throw new RuntimeFailure('unavailable','The persisted mission response exceeds the bridge limit. Review it in TraceGrid; no execution was repeated.',503);
      return new Response(response,{headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
    }catch(error){return Response.json({error:safeFailure(error)},{status:error instanceof RuntimeFailure?error.status:503,headers:{'Cache-Control':'no-store'}});}
  };
}
