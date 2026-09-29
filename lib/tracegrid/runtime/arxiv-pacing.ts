import 'server-only';
import {setTimeout as pause} from 'node:timers/promises';
let queue:Promise<unknown>=Promise.resolve();
let nextAllowed=0;
/** Shared by all arXiv connections in this server process. Consume the body before releasing the lane. */
export function pacedArxivRead(work:()=>Promise<Response>,signal?:AbortSignal):Promise<Response>{
 const run=queue.catch(()=>{}).then(async()=>{
  signal?.throwIfAborted();
  if(nextAllowed>Date.now())await pause(nextAllowed-Date.now(),undefined,{signal});
  signal?.throwIfAborted();
  try{const response=await work();const body=await response.arrayBuffer();return new Response(body,{status:response.status,statusText:response.statusText,headers:response.headers});}
  finally{nextAllowed=Date.now()+3000;}
 });
 queue=run.catch(()=>{});return run;
}
