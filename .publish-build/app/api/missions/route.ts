import { after } from 'next/server';
import { queueMissionStep } from '@/lib/tracegrid/conductor/runner-runtime';
import { durableStore, externalAdapters, platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { conductorClients } from '@/lib/tracegrid/conductor/clients';
import { createInteractiveConductor } from '@/lib/tracegrid/conductor/interactive';
import { runtimeCredentialReady } from '@/lib/tracegrid/conductor/tool-exhaustion';
import { createMissionHandlers } from '@/lib/tracegrid/conductor/local-handler';
import { traceGridCaller } from '@/lib/tracegrid/conductor/auth';
import { projectedRun } from '@/lib/tracegrid/conductor/store';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { assertMissionExecutionWithinDailyLimit, type MissionRunUsage } from '@/lib/tracegrid/governance/usage-limits';

export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=120;
const service=createInteractiveConductor({store:durableStore,clients:conductorClients,adapters:externalAdapters,credentialReady:runtimeCredentialReady()});
const handlers=createMissionHandlers({authenticate:request=>platformIdentity.authenticate(request),store:durableStore,service,wake:id=>{
  after(async()=>{try{await queueMissionStep(id);}catch{console.error('[TraceGrid mission runner] Initial handoff awaits the scheduled check.');}});
}});
/**
 * Owner-only daily cap on mission executions: before a new mission starts, count this account's
 * executions today (in-flight or concluded; failed, blocked, cancelled, escalated and indeterminate
 * runs do not count) and refuse past the cap with HTTP 429. An idempotent replay of an existing
 * submission is not a new execution and is left to the handler. Admins and non-production builds are
 * exempt. Every other POST action, and GET, pass straight through.
 */
async function guardedMissionStart(request:Request):Promise<Response|null> {
  let parsed:{action?:unknown;requestId?:unknown};
  try{parsed=JSON.parse(await request.clone().text());}catch{return null;}
  if(!parsed||parsed.action!=='start'||typeof parsed.requestId!=='string')return null;
  const requestId=parsed.requestId;
  let actor;
  try{actor=await platformIdentity.authenticate(request);}catch{return null;}
  if(!actor)return null;
  try{
    const caller=traceGridCaller(actor);
    const snapshot=await durableStore.conductorSnapshot(caller);
    const runs=snapshot.conductorRuns??[];
    if(runs.some(record=>record.caller.subject===caller.subject&&record.run.requestId===requestId))return null;
    const usage:MissionRunUsage[]=runs.filter(record=>record.caller.subject===caller.subject).map(record=>({subject:record.caller.subject,createdAt:record.run.createdAt,status:projectedRun(record,snapshot).status}));
    assertMissionExecutionWithinDailyLimit(usage,actor,caller.subject);
    return null;
  }catch(error){
    if(error instanceof RuntimeFailure&&error.code==='rate_limited')return Response.json({error:{code:error.code,message:error.message}},{status:error.status,headers:{'Cache-Control':'private, no-store'}});
    return null;
  }
}
export const GET=withIdentityScope(handlers.GET);
export const POST=withIdentityScope(async(request:Request)=>{const limited=await guardedMissionStart(request);if(limited)return limited;return handlers.POST(request);});
