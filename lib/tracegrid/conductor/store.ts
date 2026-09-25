import { randomUUID } from 'node:crypto';
import { ACTIVE_FOUNDATION_VERSION, applyConductorFoundation } from '../governance/foundation';
import type { AtomicStore } from '../runtime/durable-store';
import { type Journal, type RuntimeState } from '../runtime/persistence-types';
import { archiveWorkspace, assertWorkspaceRevision, cleanWorkspace, finalizeMission, hasUnsettledWork } from '../runtime/lifecycle';
import { executionGuidance } from '../governance/execution';
import { RuntimeFailure, type Identity, type JsonObject } from '../runtime/contracts';
import { validateArguments } from '../runtime/validation';
import type { Mission } from '../intelligence-types';
import { agentMayUse, connectionScope } from '../tool-access';
import { requireAdministrator, taskApprovalDigest } from '../runtime/engine';
import { hasKnownSkillAgents, resolveAgentConfiguration } from '../skills';
import { assertCaller, TRACEGRID_APP, traceGridCaller } from './auth';
import { recoverablePlanningDraft } from './planning-recovery';
import { MAX_RUN_MS, runSchema, stages, terminal, concluded, type Caller, type ConductorInput, type ConductorRun, type MissionLifecycleStatus, type StoredRun } from './contracts';
export function ownedRun(state:RuntimeState,caller:Caller,id:string) {
  assertCaller(caller);const record=state.conductorRuns?.find(item=>item.run.id===id&&item.caller.subject===caller.subject&&item.caller.appId===caller.appId&&item.caller.baseId===caller.baseId);
  if(!record)throw new RuntimeFailure('permission_denied','The requested mission is unavailable to this caller.',404);return record;
}
export function assertActive(record:StoredRun,token:string) {
  if(record.token!==token||terminal(record.run.status)||record.workflow&&!record.workflow.activeCommand||Date.now()>=Date.parse(record.deadline))throw new RuntimeFailure('timeout','This bounded submission has ended. Reconcile interrupted work; polling and retries cannot restart it.',409);
}
function lifecycleStatus(status:ConductorRun['status']):MissionLifecycleStatus { return status==='completed'?'Complete':status==='failed'?'Failed':status==='cancelled'?'Cancelled':status==='conditional'?'Conditional':status==='escalated'||status==='indeterminate'?'Escalated':'Blocked'; }
function recordTerminal(state:RuntimeState,record:StoredRun) { if(terminal(record.run.status))finalizeMission(state,record,lifecycleStatus(record.run.status),settledMission(state,record,record.run.status)); }
function settledMission(state:RuntimeState,record:StoredRun,status:ConductorRun['status']) {
  if(concluded(status))return true;
  if(status!=='blocked'||record.workflow?.awaitingApproval||record.workflow?.awaitingPlanApproval)return false;
  return !(record.workflow?.step==='plan'&&canReplan(state,{...record,run:{...record.run,status}}));
}
export function projectedRun(record:StoredRun):ConductorRun {
  if(!terminal(record.run.status)&&(!record.workflow||record.workflow.activeCommand)&&Date.now()>=Date.parse(record.deadline))return {...record.run,status:'indeterminate',updatedAt:record.deadline,blockers:[...record.run.blockers,'Submission execution was interrupted or exceeded its bound. No durable mission worker is configured. Reconcile existing calls before any new mission.'],stages:record.run.stages.map(stage=>stage.status==='running'?{...stage,status:'blocked',detail:'Execution lease expired; outcome requires reconciliation.'}:stage)};
  return structuredClone(record.run);
}
export function runConfiguration(state:RuntimeState,agentId:string,missionId:string):Record<string,unknown> {
  const agent=state.agents.find(item=>item.id===agentId);if(!agent)throw new RuntimeFailure('permission_denied','The selected agent is unavailable.',403);
  const mission=state.missions.find(item=>item.id===missionId);const config={...resolveAgentConfiguration(agentId,agent.configuration,mission?.specification),executionGovernance:executionGuidance(agentId,state)};
  const record=state.conductorRuns?.find(item=>item.run.id===missionId);
  const assigned=record?.run.agents.find(item=>item.id===agentId);
  // Existing runs adopt the initial approved release; later releases cannot silently replace it.
  if(agentId==='a1')return applyConductorFoundation(agentId,{...config,...(assigned?{runTask:assigned.task}:{})},record?(record.foundationVersion??'1'):ACTIVE_FOUNDATION_VERSION);
  if(!assigned?.artifacts)return config;
  const {system,doctrine,spec}=assigned.artifacts;return {...config,runArtifacts:{system,doctrine,spec},runTask:assigned.task};
}
export function assertConductorCognitive(state:RuntimeState,agentId:string,missionId:string,actor:Identity) {
  const record=state.conductorRuns?.find(item=>item.run.id===missionId&&item.caller.subject===actor.subject);
  if(!record||actor.role!=='worker'||actor.missionId!==missionId||actor.taskId!==`cognitive:${missionId}:${agentId}`||!record.run.agents.some(item=>item.id===agentId)||!state.agents.some(item=>item.id===agentId&&item.enabled&&item.missionIds.includes(missionId)))throw new RuntimeFailure('permission_denied','The machine identity is not assigned to this cognitive run.',403);
  assertCaller(record.caller);assertActive(record,record.token);
}
export function validGrant(state:RuntimeState,agentId:string,toolId:string,missionId?:string) {
  const tool=state.tools.find(item=>item.id===toolId);const connection=state.connections.find(item=>item.id===tool?.connectionId);
  const allowed=connection?agentMayUse(connectionScope(connection),agentId,state.toolAccess):false;
  if(!tool?.available||!connection?.enabled||connection.health!=='Connected'||!connection.lastCheckedAt||tool.connectionRevision!==connection.revision||!state.agents.some(item=>item.id===agentId&&item.enabled)||!allowed||state.grants.some(grant=>grant.agentId===agentId&&grant.toolId===toolId&&grant.connectionId===connection.id&&!grant.enabled))return false;
  if(!missionId)return true; // Eligibility for the Conductor's mission-specific assignment.
  const record=state.conductorRuns?.find(item=>item.run.id===missionId);
  return Boolean(record?.toolGrants?.some(grant=>grant.agentId===agentId&&grant.toolId===toolId&&grant.connectionId===connection.id&&grant.enabled&&grant.connectionRevision===connection.revision&&grant.schemaDigest===tool.schemaDigest));
}
export function assertCompleted(state:RuntimeState,record:StoredRun,checked:ConductorRun) {
  if(checked.status!=='completed')return;
  const id=record.run.id;const qa=record.diagnostics?.findLast(item=>item.agentId==='a11'&&item.phase==='conductor:qa'&&item.status==='succeeded');
  const verdict=qa?.output as {passed?:boolean;evidenceIds?:string[]}|undefined;
  if(!checked.result?.summary.trim()||!checked.result.sections.length||!state.cognitiveRuns?.some(item=>item.id===qa?.cognitiveRunId&&item.missionId===id&&item.agentId==='a11'&&item.status==='succeeded')||verdict?.passed!==true||!checked.result.evidence.length||checked.result.evidence.some(item=>!verdict.evidenceIds?.includes(item.id)||!state.invocations.some(invocation=>invocation.id===item.invocationId&&invocation.missionId===id&&invocation.agentId===item.agentId&&invocation.taskId===item.taskId&&invocation.status==='succeeded'))||checked.agents.some(agent=>!agent.artifacts))throw new RuntimeFailure('permission_denied','Completion requires nonempty intelligence, applied definitions, recorded collection and the assigned QA agent’s passing review.',409);
}
export function canReplan(state:RuntimeState,record:StoredRun) {
  return Boolean(recoverablePlanningDraft(state,record)||!record.lifecycle?.ended&&record.mission&&record.workflow?.step==='plan'&&!record.workflow.activeCommand&&record.run.status==='blocked'&&record.run.agents.some(agent=>agent.id==='a1'&&agent.artifacts)&&!record.taskIds.length&&!record.collection?.length&&!state.tasks.some(task=>task.missionId===record.run.id)&&!state.invocations.some(invocation=>invocation.missionId===record.run.id)&&!state.cognitiveRuns?.some(run=>run.missionId===record.run.id&&run.status==='running'));
}
export function createConductorStore(journal:Journal,atomic:AtomicStore) {
  return {
    async conductorSnapshot(caller:Caller) {assertCaller(caller);return (await journal.head()).state;},
    async conductorRead(caller:Caller,id:string) {return projectedRun(ownedRun((await journal.head()).state,caller,id));},
    async conductorBegin(caller:Caller,requestId:string,bodyDigest:string,input:ConductorInput,mission?:Mission,revision?:number):Promise<{acquired:boolean;record:StoredRun}> {
      assertCaller(caller);if(mission&&caller.appId!==TRACEGRID_APP)throw new RuntimeFailure('permission_denied','Only authenticated TraceGrid intake may supply its local mission configuration.',403);const id=`conductor_${randomUUID()}`;const now=new Date().toISOString();
      return atomic<{acquired:boolean;record:StoredRun}>('conductor-submit',state=>{
        if(state.sourceRetrievals?.some(item=>item.caller.subject===caller.subject&&item.response.requestId===requestId))throw new RuntimeFailure('invalid_arguments','This request ID already belongs to source recovery.',409);
        const existing=state.conductorRuns?.find(item=>item.caller.subject===caller.subject&&item.run.requestId===requestId);
        if(existing){if(existing.bodyDigest!==bodyDigest)throw new RuntimeFailure('invalid_arguments','This request ID was already used with a different signed body.',409);return {changed:false,value:{acquired:false,record:existing}};}
        if(mission&&revision!==undefined)assertWorkspaceRevision(state.workspace,revision);
        if(mission&&state.workspace.activeMissionId)throw new RuntimeFailure('task_busy','The current mission has not ended. Finish, cancel or reconcile it before starting a new mission.',409);
        if(input.contentSource.browserRetrieval){const provenance=input.contentSource.browserRetrieval;const retrieval=state.sourceRetrievals?.find(item=>item.caller.subject===caller.subject&&item.response.requestId===provenance.requestId);const source=retrieval?.response.source;if(!retrieval?.settled||retrieval.response.status!=='retrieved'||!source||JSON.stringify(retrieval.response.attempts)!==JSON.stringify(provenance.attempts)||Object.entries(source).some(([key,value])=>input.contentSource[key as keyof typeof input.contentSource]!==value))throw new RuntimeFailure('permission_denied','Browser source provenance must match this caller’s saved TraceGrid retrieval. Intake extraction is not independent validation or QA.',403);}
        if(mission&&!hasKnownSkillAgents(mission,state.agents))throw new RuntimeFailure('invalid_arguments','Choose existing agents for mission skill assignments.',400);
        const record:StoredRun={governanceVersion:'1',foundationVersion:ACTIVE_FOUNDATION_VERSION,caller,bodyDigest,input,...(mission?{mission,workflow:{step:'define-conductor',index:0,commands:[]}}:{}),toolGrants:[],deadline:new Date(Date.now()+MAX_RUN_MS).toISOString(),token:randomUUID(),taskIds:[],run:{id,requestId,status:'accepted',createdAt:now,updatedAt:now,stages:stages(),agents:[],blockers:[]}};
        (state.conductorRuns??=[]).push(record);
        if(mission){archiveWorkspace(state,caller.subject,'New mission started');state.workspace={...cleanWorkspace(state.workspace),draft:mission,activeMissionId:id,activeMissionStartedAt:now};}
        const objective=input.missionRequest.objective??input.missionRequest.text;
        state.missions.push({id,name:objective.slice(0,160),state:'active',authorizedSubjects:[caller.subject],specification:mission??{name:objective.slice(0,160),description:input.missionRequest.text.slice(0,6000),priority:'Medium',startDate:'',endDate:'',focus:[],confidence:80}});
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
        if(checked.status==='completed')assertActive(record,token);
        assertCompleted(state,record,checked);
        record.run={...checked,createdAt:record.run.createdAt,updatedAt:new Date().toISOString()};recordTerminal(state,record);return {value:record.run};
      });
    },
    async conductorAssign(caller:Caller,id:string,token:string,assignments:ConductorRun['agents']) {
      return atomic('conductor-assign',state=>{
        const record=ownedRun(state,caller,id);assertActive(record,token);
        for(const assignment of assignments){const agent=state.agents.find(item=>item.id===assignment.id&&item.enabled);if(!agent||assignment.toolIds.some(toolId=>!validGrant(state,agent.id,toolId)))throw new RuntimeFailure('permission_denied','An assigned agent or exact tool grant is unavailable.',403);if(!agent.missionIds.includes(id))agent.missionIds.push(id);}
        record.toolGrants=assignments.flatMap(agent=>agent.toolIds.map(toolId=>{const tool=state.tools.find(item=>item.id===toolId)!;return {agentId:agent.id,connectionId:tool.connectionId,toolId,enabled:true,connectionRevision:tool.connectionRevision,schemaDigest:tool.schemaDigest};}));
        record.run.agents=assignments;record.run.updatedAt=new Date().toISOString();return {value:record.run};
      });
    },
    async conductorTask(caller:Caller,id:string,token:string,agentId:string,toolId:string,args:JsonObject) {
      const taskId=randomUUID();
      return atomic('conductor-task',state=>{
        const record=ownedRun(state,caller,id);assertActive(record,token);const assigned=record.run.agents.find(item=>item.id===agentId);
        if(!assigned?.artifacts||!assigned.toolIds.includes(toolId)||!validGrant(state,agentId,toolId,id))throw new RuntimeFailure('permission_denied','This run has no applied agent definition and exact tool grant for the task.',403);
        const tool=state.tools.find(item=>item.id===toolId)!;validateArguments(tool.inputSchema,args);
        state.tasks.push({id:taskId,missionId:id,agentId,connectionId:tool.connectionId,toolId,arguments:args,purpose:'collection',writeApproval:null,status:'queued'});record.taskIds.push(taskId);
        return {value:taskId,entityKey:taskId};
      });
    },
    async conductorRecord(caller:Caller,id:string) { return structuredClone(ownedRun((await journal.head()).state,caller,id)); },
    async conductorReplan(caller:Caller,id:string,commandId:string,actor:Identity) {
      requireAdministrator(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Only the signed-in mission owner may request a revised plan.',403);
      return atomic('conductor-replan',state=>{
        const record=ownedRun(state,caller,id);const flow=record.workflow;
        if(flow?.commands.includes(commandId))return {changed:false,value:record};
        const recovery=recoverablePlanningDraft(state,record);
        if(!canReplan(state,record)||!flow||flow.commands.length>=100)throw new RuntimeFailure('permission_denied','Replanning is available only after a settled planning blocker or verified pre-dispatch pause, before any provider task exists. Interrupted work must be reconciled separately.',409);
        (record.planningRevisions??=[]).push({at:new Date().toISOString(),actor:actor.email,previousBlockers:[...record.run.blockers]});
        const mission=state.missions.find(item=>item.id===id);if(mission)mission.state='active';record.lifecycle=undefined;
        flow.commands.push(commandId);flow.plan=undefined;flow.plannerDraft=recovery;if(!recovery)flow.planningContext=undefined;flow.index=0;record.toolGrants=[];
        record.run.agents=record.run.agents.filter(agent=>['a1','a6','a11',...(recovery?['a2']:[])].includes(agent.id)).map(agent=>({...agent,status:recovery&&agent.id==='a2'?'Saved draft retained':agent.artifacts?'Specification applied':'Selected'}));
        record.run.status='planning';record.run.blockers=[];record.run.updatedAt=new Date().toISOString();record.run.stages=record.run.stages.map(stage=>({...stage,status:'pending',detail:undefined}));
        return {value:record};
      });
    },
    async conductorClaimStep(caller:Caller,id:string,commandId:string) {
      return atomic('conductor-claim-step',state=>{
        const record=ownedRun(state,caller,id);const flow=record.workflow;
        if(!flow)throw new RuntimeFailure('permission_denied','This mission uses the signed submission workflow.',403);
        if(flow.commands.includes(commandId)||flow.activeCommand||flow.awaitingApproval||flow.awaitingPlanApproval||terminal(record.run.status))return {changed:false,value:{acquired:false,record}};
        if(flow.commands.length>=100)throw new RuntimeFailure('unavailable','The mission exceeded its bounded execution steps.',409);
        record.token=randomUUID();record.deadline=new Date(Date.now()+110000).toISOString();flow.activeCommand={id:commandId,until:record.deadline};flow.commands.push(commandId);record.run.updatedAt=new Date().toISOString();
        return {value:{acquired:true,record}};
      });
    },
    async conductorClaimPlanDiscussion(caller:Caller,id:string,commandId:string) {
      return atomic('conductor-claim-plan-discussion',state=>{
        const record=ownedRun(state,caller,id);const flow=record.workflow;
        if(!flow?.awaitingPlanApproval||flow.step!=='plan-review')throw new RuntimeFailure('permission_denied','The collection plan is not open for review.',409);
        if(flow.commands.includes(commandId)||flow.activeCommand)return {changed:false,value:{acquired:false,record}};
        if((flow.planChat?.length??0)>=40)throw new RuntimeFailure('unavailable','This plan review has reached its message limit. Accept the current plan or start a new mission.',409);
        record.token=randomUUID();record.deadline=new Date(Date.now()+110000).toISOString();flow.activeCommand={id:commandId,until:record.deadline};flow.commands.push(commandId);record.run.updatedAt=new Date().toISOString();
        return {value:{acquired:true,record}};
      });
    },
    async conductorAcceptPlan(caller:Caller,id:string,assignments:ConductorRun['agents'],actor:Identity) {
      requireAdministrator(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Only the signed-in mission owner may accept this collection plan.',403);
      return atomic('conductor-accept-plan',state=>{
        const record=ownedRun(state,caller,id);const flow=record.workflow;
        if(!flow?.awaitingPlanApproval||flow.step!=='plan-review'||flow.activeCommand||!flow.plan?.tasks.length)throw new RuntimeFailure('permission_denied','This collection plan is not awaiting acceptance.',409);
        for(const assignment of assignments){const agent=state.agents.find(item=>item.id===assignment.id&&item.enabled);if(!agent||assignment.toolIds.some(toolId=>!validGrant(state,agent.id,toolId)))throw new RuntimeFailure('permission_denied','An assigned agent or exact tool grant is unavailable.',403);if(!agent.missionIds.includes(id))agent.missionIds.push(id);}
        record.toolGrants=assignments.flatMap(agent=>agent.toolIds.map(toolId=>{const tool=state.tools.find(item=>item.id===toolId)!;return {agentId:agent.id,connectionId:tool.connectionId,toolId,enabled:true,connectionRevision:tool.connectionRevision,schemaDigest:tool.schemaDigest};}));
        record.run.agents=assignments;record.run.status='specifying';record.run.blockers=[];record.run.updatedAt=new Date().toISOString();
        record.run.stages=record.run.stages.map(stage=>stage.id==='planning'?{...stage,status:'completed',detail:`${flow.plan!.tasks.length} collection tasks accepted. Agents can now be tasked.`}:stage);
        flow.awaitingPlanApproval=false;flow.step='define-agents';
        const mission=state.missions.find(item=>item.id===id);if(mission)mission.state='active';record.lifecycle=undefined;
        return {value:record};
      });
    },
    async conductorCheckpoint(caller:Caller,id:string,token:string,next:Pick<StoredRun,'run'|'workflow'|'collection'>) {
      const checked=runSchema.parse(next.run);
      return atomic('conductor-checkpoint',state=>{
        const record=ownedRun(state,caller,id);
        if(record.token!==token||!record.workflow?.activeCommand||terminal(record.run.status)||checked.id!==id||checked.requestId!==record.run.requestId)throw new RuntimeFailure('permission_denied','The mission step reservation changed.',409);
        if(!terminal(checked.status)||checked.status==='completed')assertActive(record,token);
        assertCompleted(state,record,checked);
        record.run={...checked,createdAt:record.run.createdAt,updatedAt:new Date().toISOString()};
        record.workflow={...next.workflow!,commands:record.workflow.commands,activeCommand:undefined};
        if(next.collection)record.collection=next.collection;
        recordTerminal(state,record);
        return {value:record};
      });
    },
    async conductorReconcile(caller:Caller,id:string,reason:string,actor:Identity) {
      requireAdministrator(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Only the mission owner may reconcile this mission.',403);
      return atomic('conductor-conclude',state=>{const record=ownedRun(state,caller,id);if(record.lifecycle?.ended)return {changed:false,value:record};
        if(record.run.status==='indeterminate'&&!recoverablePlanningDraft(state,record)||Date.now()<Date.parse(record.deadline)||state.invocations.some(item=>item.missionId===id&&['running','indeterminate'].includes(item.status))||state.cognitiveRuns?.some(item=>item.missionId===id&&item.status==='running'))throw new RuntimeFailure('task_busy','Reconciliation cannot close a live lease or an uncertain provider/model outcome. Confirm those records first.',409);
        record.run.status='escalated';record.run.updatedAt=new Date().toISOString();record.run.blockers.push(`Owner reconciled the expired execution after all recorded operations settled: ${reason}`);if(record.workflow){record.workflow.activeCommand=undefined;record.workflow.awaitingApproval=false;record.workflow.step='done';}finalizeMission(state,record,'Escalated',true);return {value:record};});
    },
    async conductorConclude(caller:Caller,id:string,status:'conditional'|'escalated'|'blocked',reason:string,actor:Identity) {
      requireAdministrator(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Only the mission owner may conclude this mission.',403);
      return atomic('conductor-conclude',state=>{const record=ownedRun(state,caller,id);if(record.lifecycle?.ended)return {changed:false,value:record};if(hasUnsettledWork(state,record))throw new RuntimeFailure('task_busy','Reconcile uncertain or running operations before concluding this mission.',409);if(status==='conditional'&&(!record.run.result||!record.run.result.evidence.length))throw new RuntimeFailure('invalid_arguments','Conditional closure requires a saved evidence-backed draft and explicit limitations. It is not a completed result.',409);record.run.status=status;record.run.updatedAt=new Date().toISOString();record.run.blockers.push(reason);if(record.workflow){record.workflow.step='done';record.workflow.awaitingApproval=false;}finalizeMission(state,record,lifecycleStatus(status),true);return {value:record};});
    },
    async conductorCancel(caller:Caller,id:string,actor:Identity) {
      requireAdministrator(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Only the signed-in mission owner may cancel this local mission.',403);
      return atomic('conductor-cancel',state=>{const record=ownedRun(state,caller,id);if(settledMission(state,record,record.run.status))return {changed:false,value:record};if(hasUnsettledWork(state,record))throw new RuntimeFailure('task_busy','Wait for the active operation to settle before cancelling this mission.',409);record.run.status='cancelled';record.run.updatedAt=new Date().toISOString();record.run.blockers=[...record.run.blockers,'Mission cancelled by the authorized owner.'];record.run.stages=record.run.stages.map(stage=>stage.status==='pending'||stage.status==='running'?{...stage,status:'blocked',detail:'Mission cancelled before this stage completed.'}:stage);if(record.workflow)record.workflow={...record.workflow,step:'done',awaitingApproval:false,activeCommand:undefined};recordTerminal(state,record);return {value:record};});
    },
    async conductorApprove(caller:Caller,id:string,taskId:string,expectedDigest:string,actor:Identity) {
      requireAdministrator(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Approval is limited to the signed-in owner’s local mission.',403);
      return atomic('conductor-approve-task',state=>{
        const record=ownedRun(state,caller,id);const task=state.tasks.find(item=>item.id===taskId&&record.taskIds.includes(item.id));
        if(task?.writeApproval?.taskDigest===expectedDigest&&task.writeApproval.approvedBy===actor.email)return {changed:false,value:record};
        if(!record.workflow?.awaitingApproval||record.workflow.taskId!==taskId||record.workflow.activeCommand||record.run.status!=='blocked'||!task||task.status!=='queued'||state.invocations.some(item=>item.taskId===taskId))throw new RuntimeFailure('permission_denied','This task is not awaiting approval, or execution already began.',409);
        const connection=state.connections.find(item=>item.id===task.connectionId);const tool=state.tools.find(item=>item.id===task.toolId);
        if(!connection||!tool||!validGrant(state,task.agentId,tool.id,id)||taskApprovalDigest(task,connection,tool)!==expectedDigest)throw new RuntimeFailure('permission_denied','The exact task, tool or connection changed. Approval was not applied.',409);
        const mission=state.missions.find(item=>item.id===id);if(mission)mission.state='active';record.lifecycle=undefined;
        task.writeApproval={approvedBy:actor.email,taskDigest:expectedDigest};record.workflow.awaitingApproval=false;record.run.status='collecting';record.run.blockers=[];record.run.stages=record.run.stages.map(stage=>stage.id==='collecting'?{...stage,status:'pending',detail:'Exact task approved. Continue the mission to execute it.'}:stage);record.run.updatedAt=new Date().toISOString();
        return {value:record};
      });
    },
    async conductorEvidence(caller:Caller,id:string) {
      ownedRun((await journal.head()).state,caller,id);
      return (await journal.completions()).filter(item=>item.invocation.missionId===id&&item.invocation.status==='succeeded').flatMap(item=>item.evidence);
    },
  };
}
