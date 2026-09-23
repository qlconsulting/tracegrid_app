import { isConductorMachineRoute } from './path';
import { createPublicKey, verify } from 'node:crypto';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { requireAdministrator } from '../runtime/engine';
import { CALLER_APP, CALLER_BASE, CALLER_SUBJECT, type Caller } from './contracts';
export const TRACEGRID_APP = 'appbZgHbvZ5bQ0pmIeb';
export function traceGridCaller(actor:Identity):Caller { requireAdministrator(actor); return {appId:TRACEGRID_APP,baseId:CALLER_BASE,subject:`tracegrid-user:${actor.subject}`}; }
export function assertCaller(caller:Caller) {
  // Local callers are constructed only after browser administrator authentication.
  // Machine authentication below still pins StratSight's exact app/base/subject.
  if(caller.appId===TRACEGRID_APP&&caller.baseId===CALLER_BASE&&/^tracegrid-user:[A-Za-z0-9_-]{1,160}$/.test(caller.subject))return;
  if(caller.appId!==CALLER_APP||caller.baseId!==CALLER_BASE||caller.subject!==CALLER_SUBJECT)throw new RuntimeFailure('permission_denied','This application is not authorized for conductor operations.',403);
}
export function authenticateConductor(request:Request,raw:Uint8Array,key:string|undefined,now=Date.now()):Caller {
  if(request.method!=='POST'||!isConductorMachineRoute(new URL(request.url).pathname))throw new RuntimeFailure('permission_denied','Use the exact conductor machine route.',403);
  if(request.headers.has('origin'))throw new RuntimeFailure('permission_denied','Browser-origin requests cannot use the conductor machine route.',403);
  const timestamp=request.headers.get('x-stratsight-timestamp')??'';const signature=request.headers.get('x-stratsight-signature')??'';
  if(request.headers.get('x-stratsight-app')!==CALLER_APP||request.headers.get('x-stratsight-base')!==CALLER_BASE||!/^\d{13}$/.test(timestamp)||Math.abs(now-Number(timestamp))>300000||! /^[A-Za-z0-9_-]{86}$/.test(signature))throw new RuntimeFailure('authentication_required','A fresh signed StratSight request is required.',401);
  if(!key)throw new RuntimeFailure('not_configured','StratSight signature verification is not configured in this environment.',503);
  let publicKey;try{publicKey=createPublicKey(key);if(publicKey.asymmetricKeyType!=='ed25519')throw Error();}catch{throw new RuntimeFailure('not_configured','The configured StratSight verification key is invalid.',503);}
  const bytes=Buffer.from(signature,'base64url');
  if(bytes.toString('base64url')!==signature||!verify(null,Buffer.concat([Buffer.from(`${timestamp}\nPOST\n/api/conductor\n`),Buffer.from(raw)]),publicKey,bytes))throw new RuntimeFailure('authentication_required','The StratSight signature is invalid.',401);
  return {appId:CALLER_APP,baseId:CALLER_BASE,subject:CALLER_SUBJECT};
}
export async function readConductorBody(request:Request) {
  const max=512000;if(Number(request.headers.get('content-length')??0)>max)throw new RuntimeFailure('invalid_arguments','The conductor request is too large.',413);
  const reader=request.body?.getReader();if(!reader)throw new RuntimeFailure('invalid_arguments','A JSON body is required.',400);
  const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>max){await reader.cancel();throw new RuntimeFailure('invalid_arguments','The conductor request is too large.',413);}chunks.push(part.value);}}finally{reader.releaseLock();}
  return Buffer.concat(chunks);
}
