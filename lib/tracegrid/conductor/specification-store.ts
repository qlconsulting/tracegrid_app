import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AtomicStore } from '../runtime/durable-store';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { requireAccount } from '../runtime/engine';
import { digest } from '../runtime/validation';
import { traceGridCaller } from './auth';
import { ownedRun } from './store';
import { artifactsSchema, type Caller, type StoredRun } from './contracts';
import { completeSpecificationSchema, initialSpecification, missingSpecificationFields, specificationDraftSchema } from './specification-contract';
import { agentSpecificationDigest, generatedSpecificationDigest, type SpecificationArtifacts } from './specification-policy';
import { finishRequestedCancellation } from './cancellation';
export const specificationCommandSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('choose-conductor'),mode:z.enum(['standard','manual'])}).strict(),
 z.object({action:z.literal('save-conductor'),state:specificationDraftSchema,step:z.number().int().min(1).max(7)}).strict(),
 z.object({action:z.literal('generate-conductor')}).strict(),
 z.object({action:z.literal('restart-conductor')}).strict(),
 z.object({action:z.literal('accept-conductor'),accepted:z.literal(true),digest:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),
]);
export type SpecificationCommand=z.infer<typeof specificationCommandSchema>;
export function createSpecificationStore(atomic:AtomicStore){return {
 async conductorConfigure(caller:Caller,id:string,commandId:string,revision:number,raw:SpecificationCommand,actor:Identity){
  requireAccount(actor);if(traceGridCaller(actor).subject!==caller.subject)throw new RuntimeFailure('permission_denied','Only the signed-in mission owner can configure its agents.',403);
  const command=specificationCommandSchema.parse(raw),commandDigest=digest({revision,command});
  return atomic<{record:StoredRun;acquired:boolean}>('conductor-specification',state=>{
   const record=ownedRun(state,caller,id),setup=record.conductorSpecification,flow=record.workflow;
   if(!setup||!flow)throw new RuntimeFailure('permission_denied','This saved mission predates per-mission configuration.',409);
   if(setup.commands[commandId]){if(setup.commands[commandId]!==commandDigest)throw new RuntimeFailure('invalid_arguments','This configuration command already has different content.',409);return {changed:false,value:{record,acquired:false}};}
   if(record.cancellation||record.lifecycle?.ended||flow.step!=='define-conductor'||flow.activeCommand||setup.status==='accepted'||setup.status==='indeterminate'||setup.status==='generating'||record.taskIds.length||record.collection?.length)throw new RuntimeFailure('permission_denied','This mission configuration is no longer editable. Check its saved result.',409);
   if(setup.revision!==revision)throw new RuntimeFailure('permission_denied','The saved configuration changed. Reload it before continuing.',409);
   if(Object.keys(setup.commands).length>=150||setup.history.length>=20)throw new RuntimeFailure('invalid_arguments','This mission reached its configuration revision limit.',409);
   const now=new Date().toISOString();let acquired=false;
   if(command.action==='choose-conductor'){
    if(setup.mode!=='choice')throw new RuntimeFailure('permission_denied','The configuration path was already selected.',409);
    setup.mode=command.mode;setup.status=command.mode==='standard'?'accepted':'editing';
    if(command.mode==='manual')setup.state=initialSpecification(record.input.missionRequest.text);
    else setup.accepted={subject:caller.subject,at:now,digest:digest({mode:'standard',foundation:record.foundationVersion})};
   }else{
    if(setup.mode!=='manual')throw new RuntimeFailure('permission_denied','Choose the manual specification process first.',409);
    if(command.action==='save-conductor'){
     if(setup.status!=='editing')throw new RuntimeFailure('permission_denied','Generated outputs cannot be edited. Accept them or start over.',409);
     if(command.state.mission.purpose!==record.input.missionRequest.text)throw new RuntimeFailure('permission_denied','Mission Purpose must retain the accepted intake mission.',409);
     if(Buffer.byteLength(JSON.stringify(command.state))>60000)throw new RuntimeFailure('invalid_arguments','Keep the specification inputs below 60 KB.',400);
     for(let step=1;step<command.step;step++)if(missingSpecificationFields(command.state,step).length)throw new RuntimeFailure('invalid_arguments','Complete the required fields before proceeding.',400);
     setup.state=command.state;setup.step=command.step;
    }else if(command.action==='restart-conductor'){
     setup.history.push({at:now,status:setup.status,digest:setup.digest});
     Object.assign(setup,{status:'editing',step:1,state:initialSpecification(record.input.missionRequest.text),artifacts:undefined,digest:undefined,error:undefined,generation:undefined});record.run.agents=[];record.run.blockers=[];record.run.status='accepted';
    }else if(command.action==='generate-conductor'){
     if(setup.status!=='editing'||setup.step!==7)throw new RuntimeFailure('permission_denied','Review the completed specification inputs before generation.',409);
     const draft=completeSpecificationSchema.parse(setup.state);if(draft.mission.purpose!==record.input.missionRequest.text)throw new RuntimeFailure('permission_denied','The accepted mission changed.',409);
     const conductor=state.agents.find(agent=>agent.id==='a1'&&agent.enabled);if(!conductor)throw new RuntimeFailure('not_configured','The Mission Conductor is unavailable.',409);
     record.token=randomUUID();record.deadline=new Date(Date.now()+110000).toISOString();flow.activeCommand={id:commandId,until:record.deadline};
     setup.generation={commandId,digest:digest(draft),token:record.token,until:record.deadline};setup.status='generating';setup.error=undefined;record.run.status='specifying';
     record.run.agents=[{id:'a1',name:conductor.name,task:'Prepare the owner-selected specification for this mission, without starting collection.',expertise:[conductor.role],toolIds:[],status:'Generating specification for owner review'}];
     if(!conductor.missionIds.includes(id))conductor.missionIds.push(id);acquired=true;
    }else{
     if(setup.status!=='review'||!setup.state||!setup.artifacts||!setup.digest||setup.digest!==command.digest||generatedSpecificationDigest(setup.state,setup.artifacts)!==command.digest)throw new RuntimeFailure('permission_denied','Accept only the current unmodified generated outputs.',409);
     setup.status='accepted';setup.accepted={subject:caller.subject,at:now,digest:command.digest};
     const artifacts={...setup.artifacts,appliedAt:now};setup.artifacts=artifacts;
     record.run.agents=record.run.agents.map(agent=>({...agent,status:'Owner-accepted mission specification applied',artifacts,specification:{state:structuredClone(setup.state!),parentDigest:command.digest,digest:agentSpecificationDigest(setup.state!,command.digest)}}));
     flow.step='plan';record.run.status='planning';record.run.blockers=[];
    }
   }
   setup.revision++;setup.commands[commandId]=commandDigest;record.run.updatedAt=now;
   return {value:{record,acquired}};
  });
 },
 async conductorSpecificationResult(caller:Caller,id:string,token:string,result:{artifacts:SpecificationArtifacts}|{error:string;uncertain:boolean}){
  return atomic('conductor-specification-result',state=>{
   const record=ownedRun(state,caller,id),setup=record.conductorSpecification;
   if(!setup||setup.status!=='generating'||setup.generation?.token!==token||record.token!==token||record.workflow?.activeCommand?.id!==setup.generation.commandId)throw new RuntimeFailure('permission_denied','The specification generation reservation changed.',409);
   if(digest(setup.state)!==setup.generation.digest)throw new RuntimeFailure('permission_denied','The reserved specification inputs changed before saving the result.',409);
   if('artifacts' in result&&Date.now()<Date.parse(setup.generation.until)){
    setup.artifacts=artifactsSchema.parse(result.artifacts);setup.digest=generatedSpecificationDigest(setup.state!,setup.artifacts);setup.status='review';record.run.agents=record.run.agents.map(agent=>({...agent,status:'Waiting for specification acceptance'}));
   }else{setup.status='error' in result&&!result.uncertain?'failed':'indeterminate';setup.error='error' in result?result.error:'The generation deadline expired. Check its saved result before any new generation.';record.run.agents=record.run.agents.map(agent=>({...agent,status:'Specification generation needs review'}));}
   setup.revision++;record.workflow!.activeCommand=undefined;record.run.status='accepted';record.run.updatedAt=new Date().toISOString();finishRequestedCancellation(state,record);
   return {value:record};
  });
 },
};}
