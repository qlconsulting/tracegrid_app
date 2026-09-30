import { foundationArtifacts } from '../governance/foundation';
import type { z } from 'zod';
import type { artifactsSchema, StoredRun, ConductorRun } from './contracts';
import { digest } from '../runtime/validation';
import { RuntimeFailure } from '../runtime/contracts';
import { inheritedSelections, specificationDraftSchema, type AgentSpecification } from './specification-contract';
export type SpecificationArtifacts=z.infer<typeof artifactsSchema>;
export type MissionAgentSpecification={state:AgentSpecification;parentDigest:string;digest:string};
export type ConductorSpecificationSetup={
 mode:'choice'|'standard'|'manual';status:'pending'|'editing'|'generating'|'review'|'failed'|'indeterminate'|'accepted';revision:number;step:number;
 state?:AgentSpecification;artifacts?:SpecificationArtifacts;digest?:string;error?:string;
 generation?:{commandId:string;digest:string;token:string;until:string};
 accepted?:{subject:string;at:string;digest:string};
 commands:Record<string,string>;history:{at:string;digest?:string;status:string}[];
};
export const newConductorSetup=():ConductorSpecificationSetup=>({mode:'choice',status:'pending',revision:0,step:1,commands:{},history:[]});
export function artifactContent(artifacts:SpecificationArtifacts){return {system:artifacts.system,doctrine:artifacts.doctrine,spec:artifacts.spec,model:artifacts.model,generatedAt:artifacts.generatedAt};}
export function generatedSpecificationDigest(state:AgentSpecification,artifacts:SpecificationArtifacts){return digest({version:'mission-axiom/1',state,artifacts:artifactContent(artifacts)});}
export function agentSpecificationDigest(state:AgentSpecification,parentDigest:string){return digest({version:'mission-axiom/1',state,parentDigest});}
export function acceptedConductorSpecification(record:StoredRun){
 const setup=record.conductorSpecification;
 if(setup?.mode!=='manual'||setup.status!=='accepted')return undefined;
 if(!setup.state||!setup.artifacts||!setup.accepted||setup.accepted.subject!==record.caller.subject||setup.digest!==setup.accepted.digest||generatedSpecificationDigest(setup.state,setup.artifacts)!==setup.digest)throw new RuntimeFailure('permission_denied','The accepted mission specification failed its integrity check.',409);
 return {state:setup.state,artifacts:setup.artifacts,digest:setup.digest};
}
export function assertAgentSpecificationIntegrity(record:StoredRun,agents:ConductorRun['agents']){
 const accepted=acceptedConductorSpecification(record);if(!accepted)return;
 for(const agent of agents){
  if(!agent.artifacts)continue;
  const spec=agent.specification;
  if(!spec||spec.parentDigest!==accepted.digest||spec.digest!==agentSpecificationDigest(spec.state,spec.parentDigest)||digest(inheritedSelections(spec.state))!==digest(inheritedSelections(accepted.state)))throw new RuntimeFailure('permission_denied','An agent changed selections outside the authorized tailoring sections.',409);
  specificationDraftSchema.parse(spec.state);
  if(agent.id==='a1'&&(digest(spec.state)!==digest(accepted.state)||digest(artifactContent(agent.artifacts))!==digest(artifactContent(accepted.artifacts))))throw new RuntimeFailure('permission_denied','The accepted Mission Conductor outputs are immutable.',409);
  const saved=record.run.agents.find(item=>item.id===agent.id);
  if(saved?.artifacts&&digest(saved.artifacts)!==digest(agent.artifacts))throw new RuntimeFailure('permission_denied','Generated agent outputs cannot be edited after application.',409);
 }
}
export function specificationSetupView(record:StoredRun){
 const setup=record.conductorSpecification;if(!setup)return null;
 return {mode:setup.mode,status:setup.status,revision:setup.revision,step:setup.step,state:setup.state??null,outputs:setup.artifacts??null,digest:setup.digest??null,error:setup.error??null,accepted:setup.accepted??null};
}
function standardConductorOutputs(record:StoredRun,artifacts:SpecificationArtifacts):SpecificationArtifacts {
 try{return {...foundationArtifacts(record.foundationVersion??'1'),appliedAt:artifacts.appliedAt};}
 catch{return {system:'The pinned Conductor foundation is unavailable. Review the saved mission blockers.',doctrine:'No replacement foundation was applied.',spec:'Restore the pinned foundation before continuing this mission.',model:'Unavailable pinned foundation',generatedAt:artifacts.generatedAt,appliedAt:artifacts.appliedAt};}
}
export function missionAgentSpecifications(record:StoredRun){
 assertAgentSpecificationIntegrity(record,record.run.agents);
 return record.run.agents.filter(agent=>agent.artifacts).map(agent=>({agentId:agent.id,name:agent.name,mode:agent.specification?'manual' as const:'standard' as const,outputs:agent.id==='a1'&&!agent.specification?standardConductorOutputs(record,agent.artifacts!):agent.artifacts!,state:agent.specification?.state??null,parentDigest:agent.specification?.parentDigest??null}));
}
