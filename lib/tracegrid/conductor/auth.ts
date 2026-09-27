import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { requireAccount } from '../runtime/engine';
import { TRACEGRID_BASE, type Caller } from './contracts';
export const TRACEGRID_APP = 'appbZgHbvZ5bQ0pmIeb';
export function traceGridCaller(actor:Identity):Caller { requireAccount(actor); return {appId:TRACEGRID_APP,baseId:TRACEGRID_BASE,subject:`tracegrid-user:${actor.subject}`}; }
/** Callers are constructed only after a signed-in TraceGrid account is verified. */
export function assertCaller(caller:Caller) {
  if(caller.appId!==TRACEGRID_APP||caller.baseId!==TRACEGRID_BASE||!/^tracegrid-user:[A-Za-z0-9_-]{1,160}$/.test(caller.subject))throw new RuntimeFailure('permission_denied','Only a signed-in TraceGrid account may run conductor operations.',403);
}
export async function readConductorBody(request:Request) {
  const max=512000;if(Number(request.headers.get('content-length')??0)>max)throw new RuntimeFailure('invalid_arguments','The conductor request is too large.',413);
  const reader=request.body?.getReader();if(!reader)throw new RuntimeFailure('invalid_arguments','A JSON body is required.',400);
  const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>max){await reader.cancel();throw new RuntimeFailure('invalid_arguments','The conductor request is too large.',413);}chunks.push(part.value);}}finally{reader.releaseLock();}
  return Buffer.concat(chunks);
}
