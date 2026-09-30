import type { createDurableStore } from '../runtime/durable-store';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { safeFailure } from '../runtime/sanitize';
import { artifactsSchema, PROTOCOL, type Caller } from './contracts';
import type { ConductorClients } from './service';
import type { SpecificationCommand } from './specification-store';
import { foundationMetadata } from '../governance/foundation';

export async function configureMissionConductor(store:ReturnType<typeof createDurableStore>,clients:ConductorClients,caller:Caller,id:string,commandId:string,revision:number,command:SpecificationCommand,actor:Identity){
 const claim=await store.conductorConfigure(caller,id,commandId,revision,command,actor);
 if(!claim.acquired)return;
 const record=claim.record,setup=record.conductorSpecification!;
 try{
  foundationMetadata(record.foundationVersion??'1');
  if(!clients.manualArtifacts)throw new RuntimeFailure('not_configured','The mission specification generator is unavailable.',503);
  const blockers=[...clients.blockers(),...(await clients.preflight?.()??[])];if(blockers.length)throw new RuntimeFailure('not_configured',blockers.join(' ').slice(0,3000),503);
  const worker:Identity={subject:caller.subject,email:'',role:'worker',missionId:id,taskId:`cognitive:${id}:a1`};
  const artifacts=await store.runCognitive('a1',id,{family:'conductor:manual-specification',approach:'Generate this owner-selected mission configuration for explicit review',steps:['Review Conductor Success and Failure learning','Run the organic Axiom Forge agent generator with the saved human inputs','Validate all three outputs and wait for owner acceptance'],validation:['Preserve every human selection and accepted mission','Do not expose locked foundation bodies','Do not dispatch providers or accept a collection plan'],contract:{protocol:PROTOCOL,version:1},parameterShape:{state:'saved-six-step-agent-specification'},revisionReason:'',addressesFailures:[]},worker,async(review,configuration)=>artifactsSchema.parse(await clients.manualArtifacts!({agent:record.run.agents[0],input:record.input,mission:record.mission,review,configuration,signal:AbortSignal.timeout(Math.max(1,Math.min(60000,Date.parse(record.deadline)-Date.now()-8000)))},setup.state!)));
  await store.conductorSpecificationResult(caller,id,record.token,{artifacts});
 }catch(error){const failure=safeFailure(error);await store.conductorSpecificationResult(caller,id,record.token,{error:failure.message,uncertain:['timeout','audit_unavailable','storage_unavailable'].includes(failure.code)});}
}
