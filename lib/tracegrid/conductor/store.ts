import { randomUUID } from 'node:crypto';
import type { AtomicStore } from '../runtime/durable-store';
import type { Journal, RuntimeState } from '../runtime/persistence-types';
import { RuntimeFailure, type Identity, type JsonObject } from '../runtime/contracts';
import { validateArguments } from '../runtime/validation';
import { resolveAgentConfiguration } from '../skills';
import { assertCaller } from './auth';
import { MAX_RUN_MS, runSchema, stages, terminal, type Caller, type ConductorInput, type ConductorRun, type StoredRun } from './contracts';
export function ownedRun(state:RuntimeState,caller:Caller,id:string) {
  assertCaller(caller);const record=state.conductorRuns?.find(item=>item.run.id===id&&item.caller.subject===caller.subject&&item.caller.appId===caller.appId&&item.caller.baseId===caller.baseId);
  if(!record)throw new RuntimeFailure('permission_denied','The requested mission is unavailable to this caller.',404);return record;
}
export function assertActive(record:StoredRun,token:string) {
  if(record.token!==token||terminal(record.run.status)||Date.now()>=Date.parse(record.deadline))throw new RuntimeFailure('timeout','This bounded submission has ended. Reconcile interrupted work; polling and retries cannot restart it.',409);
}
export function projectedRun(record:StoredRun):ConductorRun {
  if(!terminal(record.run.status)&&Date.now()>=Date.parse(record.deadline))return {...record.run,status:'indeterminate',updatedAt:record.deadline,blockers:[...record.run.blockers,'Submission execution was interrupted or exceeded its bound. No durable mission worker is configured. Reconcile existing calls before any new mission.'],stages:record.run.stages.map(stage=>stage.status==='running'?{...stage,status:'blocked',detail:'Execution lease expired; outcome requires reconciliation.'}:stage)};
  return structuredClone(record.run);
}
export function runConfiguration(state:RuntimeState,agentId:string,missionId:string) {
  const agent=state.agents.find(item=>item.id===agentId);if(!agent)throw new RuntimeFailure('permission_denied','The selected agent is unavailable.',403);
  const mission=state.missions.find(item=>item.id===missionId);const config=resolveAgentConfiguration(agentId,agent.configuration,mission?.specification);
  const assigned=state.conductorRuns?.find(item=>item.run.id===missionId)?.run.agents.find(item=>item.id===agentId);
  if(!assigned?.artifacts)return config;
  const {system,doctrine,spec}=assigned.artifacts;return {...config,runArtifacts:{system,doctrine,spec},runTask:assigned.task};
}
export function assertConductorCognitive(state:RuntimeState,agentId:string,missionId:string,actor:Identity) {
  const record=state.conductorRuns?.find(item=>item.run.id===missionId&&item.caller.subject===actor.subject);
  if(!record||actor.role!=='worker'||actor.missionId!==missionId||actor.taskId!==`cognitive:${missionId}:${agentId}`||!record.run.agents.some(item=>item.id===agentId)||!state.agents.some(item=>item.id===agentId&&item.enabled&&item.missionIds.includes(missionId)))throw new RuntimeFailure('permission_denied','The machine identity is not assigned to this cognitive run.',403);
  assertCaller(record.caller);assertActive(record,record.token);
}
export function validGrant(state:RuntimeState,agentId:string,toolId:string) {
  const tool=state.tools.find(item=>item.id===toolId);const connection=state.connections.find(item=>item.id===tool?.connectionId);
  return Boolean(tool?.available&&connection?.enabled&&connection.health==='Connected'&&connection.lastCheckedAt&&tool.connectionRevision===connection.revision&&state.agents.some(item=>item.id===agentId&&item.enabled)&&state.grants.some(grant=>grant.agentId===agentId&&grant.toolId===toolId&&grant.connectionId===connection.id&&grant.enabled&&grant.connectionRevision===connection.revision&&grant.schemaDigest===tool.schemaDigest));
}
export function createConductorStore(journal:Journal,atomic:AtomicStore) {
  return {
    async conductorSnapshot(caller:Caller) {assertCaller(caller);return (await journal.head()).state;},
    async conductorRead(caller:Caller,id:string) {return projectedRun(ownedRun((await journal.head()).state,caller,id));},
    async conductorBegin(caller:Caller,requestId:string,bodyDigest:string,input:ConductorInput):Promise<{acquired:boolean;record:StoredRun}> {
      assertCaller(caller);const id=`conductor_${randomUUID()}`;const now=new Date().toISOString();
      return atomic<{acquired:boolean;record:StoredRun}>('conductor-submit',state=>{
        const existing=state.conductorRuns?.find(item=>item.caller.subject===caller.subject&&item.run.requestId===requestId);
        if(existing){if(existing.bodyDigest!==bodyDigest)throw new RuntimeFailure('invalid_arguments','This request ID was already used with a different signed body.',409);return {changed:false,value:{acquired:false,record:existing}};}
        const record:StoredRun={caller,bodyDigest,input,deadline:new Date(Date.now()+MAX_RUN_MS).toISOString(),token:randomUUID(),taskIds:[],run:{id,requestId,status:'accepted',createdAt:now,updatedAt:now,stages:stages(),agents:[],blockers:[]}};
        (state.conductorRuns??=[]).push(record);
        const objective=input.missionRequest.objective??input.missionRequest.text;
        state.missions.push({id,name:objective.slice(0,160),state:'active',authorizedSubjects:[caller.subject],specification:{name:objective.slice(0,160),description:input.missionRequest.text.slice(0,6000),priority:'Medium',startDate:'',endDate:'',focus:[],confidence:80}});
        return {value:{acquired:true,record},entityKey:`${caller.subject}:${requestId}`};
      });
    },
    async conductorSave(caller:Caller,id:string,token:string,run:ConductorRun) {
      const checked=runSchema.parse(run);
      return atomic('conductor-progress',state=>{
        const record=ownedRun(state,caller,id);
        // Terminalization is allowed after timeout; a late continuation cannot reopen a terminal run.
        if(record.token!==token||terminal(record.run.status)||checked.id!==id||checked.requestId!==record.run.requestId)throw new RuntimeFailure('permission_denied','The conductor execution reservation changed.',409);
        if(!terminal(checked.status))assertActive(record,token);
        if(checked.status==='completed') {
          const qa=record.diagnostics?.findLast(item=>item.agentId==='a11'&&item.phase==='conductor:qa'&&item.status==='succeeded');
          const verdict=qa?.output as {passed?:boolean;evidenceIds?:string[]}|undefined;
          if(!state.cognitiveRuns?.some(item=>item.id===qa?.cognitiveRunId&&item.missionId===id&&item.agentId==='a11'&&item.status==='succeeded')||verdict?.passed!==true||!checked.result?.evidence.length||checked.result.evidence.some(item=>!verdict.evidenceIds?.includes(item.id)||!state.invocations.some(invocation=>invocation.id===item.invocationId&&invocation.missionId===id&&invocation.agentId===item.agentId&&invocation.taskId===item.taskId&&invocation.status==='succeeded'))||checked.agents.some(agent=>!agent.artifacts))throw new RuntimeFailure('permission_denied','Completion requires applied definitions, recorded collection and the assigned QA agent’s passing review.',409);
        }
        record.run={...checked,createdAt:record.run.createdAt,updatedAt:new Date().toISOString()};return {value:record.run};
      });
    },
    async conductorAssign(caller:Caller,id:string,token:string,assignments:ConductorRun['agents']) {
      return atomic('conductor-assign',state=>{
        const record=ownedRun(state,caller,id);assertActive(record,token);
        for(const assignment of assignments){const agent=state.agents.find(item=>item.id===assignment.id&&item.enabled);if(!agent||assignment.toolIds.some(toolId=>!validGrant(state,agent.id,toolId)))throw new RuntimeFailure('permission_denied','An assigned agent or exact tool grant is unavailable.',403);if(!agent.missionIds.includes(id))agent.missionIds.push(id);}
        record.run.agents=assignments;record.run.updatedAt=new Date().toISOString();return {value:record.run};
      });
    },
    async conductorTask(caller:Caller,id:string,token:string,agentId:string,toolId:string,args:JsonObject) {
      const taskId=randomUUID();
      return atomic('conductor-task',state=>{
        const record=ownedRun(state,caller,id);assertActive(record,token);const assigned=record.run.agents.find(item=>item.id===agentId);
        if(!assigned?.artifacts||!assigned.toolIds.includes(toolId)||!validGrant(state,agentId,toolId))throw new RuntimeFailure('permission_denied','This run has no applied agent definition and exact tool grant for the task.',403);
        const tool=state.tools.find(item=>item.id===toolId)!;validateArguments(tool.inputSchema,args);
        state.tasks.push({id:taskId,missionId:id,agentId,connectionId:tool.connectionId,toolId,arguments:args,purpose:'collection',writeApproval:null,status:'queued'});record.taskIds.push(taskId);
        return {value:taskId,entityKey:taskId};
      });
    },
    async conductorEvidence(caller:Caller,id:string) {
      ownedRun((await journal.head()).state,caller,id);
      return (await journal.completions()).filter(item=>item.invocation.missionId===id&&item.invocation.status==='succeeded').flatMap(item=>item.evidence);
    },
  };
}
