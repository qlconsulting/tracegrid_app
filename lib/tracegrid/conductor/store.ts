import { createMissionQuestionStore } from './question-store';
import { providerAccountTool } from '../provider-account-tools';
import { createSpecificationStore } from './specification-store';
import { acceptedConductorSpecification, assertAgentSpecificationIntegrity, newConductorSetup } from './specification-policy';
import { randomUUID } from 'node:crypto';
import { publicBrowserProvenance } from '../source-retrieval/presentation';
import { selectedWorkspaceSession } from '../runtime/session-workspace';
import { ACTIVE_FOUNDATION_VERSION, applyConductorFoundation } from '../governance/foundation';
import type { AtomicStore } from '../runtime/durable-store';
import { type Journal, type RuntimeState } from '../runtime/persistence-types';
import { archiveWorkspace, assertWorkspaceRevision, cleanWorkspace, finalizeMission, hasUnsettledWork } from '../runtime/lifecycle';
import { agentHandoff } from '../runtime/agent-handoff';
import { executionGuidance } from '../governance/execution';
import { RuntimeFailure, type BaseCall, type Evidence, type Identity, type JsonObject } from '../runtime/contracts';
import { BASE_CONNECTION } from './base-calls';
import { validateArguments } from '../runtime/validation';
import type { Mission } from '../intelligence-types';
import { assignmentAllowed, commandAgentHoldsMcp } from '../governance/command-tool-authority';
import { toolAssignmentViolation } from '../governance/split-ops';
import { gridlockRoutedGrant } from './gridlock-grants';
import { recordedSplitOps } from './tool-needs';
import { providerAppToolBlocked } from '../result-access';
import { agentMayUse, connectionScope } from '../tool-access';
import { missionCapabilityConnection } from '../mission-capabilities';
import { requireAccount, taskApprovalDigest } from '../runtime/engine';
import { hasKnownSkillAgents, resolveAgentConfiguration } from '../skills';
import { assertCaller, TRACEGRID_APP, traceGridCaller } from './auth';
import { finishRequestedCancellation } from './cancellation';
import { createHumanPlanStore } from './plan-review-store';
import { acceptedPlan, assertAcceptedPlan, needsHumanPlan, reviewToolBindings } from './plan-review';
import { pendingPlanDiscussion } from './plan-discussion-state';
import { OWNER_PLAN_AUTHORITY } from './plan-requirements';
import { recoverableDefinitions, recoverablePlannerPreparation } from './definition-recovery';
import { digest } from '../runtime/validation';
import { recoverablePlanningDraft, savedPlannerSpecification } from './planning-recovery';
import { MAX_RUN_MS, STEP_WINDOW_MS, STEP_WINDOW_RENEWALS, runSchema, stages, terminal, concluded, type Caller, type ConductorInput, type ConductorRun, type InteractiveWorkflow, type MissionLifecycleStatus, type MissionPlan, type StoredRun } from './contracts';
import { MISSION_STEP_LIMIT } from './source-handoff';
import { collectionKey } from './collection-concurrency';
export function ownedRun(state:RuntimeState,caller:Caller,id:string) {
  assertCaller(caller);const record=state.conductorRuns?.find(item=>item.run.id===id&&item.caller.subject===caller.subject&&item.caller.appId===caller.appId&&item.caller.baseId===caller.baseId);
  if(!record)throw new RuntimeFailure('permission_denied','The requested mission is unavailable to this caller.',404);return record;
}
export function assertActive(record:StoredRun,token:string) {
  if(record.token!==token||terminal(record.run.status)||record.workflow&&!record.workflow.activeCommand||Date.now()>=Date.parse(record.deadline))throw new RuntimeFailure('timeout','This bounded submission has ended. Reconcile interrupted work; polling and retries cannot restart it.',409);
}
/** The same command may save a result it already produced for 15 seconds after the deadline. It cannot renew, assign, or start another call. */
function assertSameCommandResult(record:StoredRun,token:string) {
  if(record.token!==token||terminal(record.run.status)||record.workflow&&!record.workflow.activeCommand||Date.now()>=Date.parse(record.deadline)+LAPSE_GRACE_MS)throw new RuntimeFailure('timeout','This bounded submission has ended. Reconcile interrupted work; polling and retries cannot restart it.',409);
}
function lifecycleStatus(status:ConductorRun['status']):MissionLifecycleStatus { return status==='completed'?'Complete':status==='failed'?'Failed':status==='cancelled'?'Cancelled':status==='conditional'?'Conditional':status==='escalated'||status==='indeterminate'?'Escalated':'Blocked'; }
function recordTerminal(state:RuntimeState,record:StoredRun) { if(terminal(record.run.status))finalizeMission(state,record,lifecycleStatus(record.run.status),settledMission(state,record,record.run.status)); }
function settledMission(state:RuntimeState,record:StoredRun,status:ConductorRun['status']) {
  if(concluded(status))return true;
  if(status!=='blocked'||record.workflow?.awaitingApproval)return false;
  if(recoverableDefinitions(state,record))return false;
  return !(record.workflow?.step==='plan'&&canReplan(state,{...record,run:{...record.run,status}}));
}
export const LAPSE_GRACE_MS=15000;
export const INTERRUPTED_EXECUTION='Execution lease expired before a result was saved. The operation was interrupted and was not replayed.';
function leaseOpen(record:StoredRun,now:number) {
  return Boolean(record.workflow?.activeCommand)&&!record.cancellation&&!record.lifecycle?.ended&&!terminal(record.run.status)&&now>=Date.parse(record.deadline)+LAPSE_GRACE_MS;
}
function operationUnsettled(status:string) { return status==='running'||status==='indeterminate'; }
/** A lapsed command continues once every recorded operation is settled. An indeterminate outcome stays unsettled and is never replayed. The grace lets a late process reach its next token-checked save first. */
export function continuableLapse(state:Pick<RuntimeState,'invocations'|'cognitiveRuns'|'baseCalls'>,record:StoredRun,now=Date.now()) {
  if(!leaseOpen(record,now))return false;
  const id=record.run.id;
  return !state.invocations.some(item=>item.missionId===id&&operationUnsettled(item.status))&&!(state.cognitiveRuns??[]).some(item=>item.missionId===id&&operationUnsettled(item.status))&&!(state.baseCalls??[]).some(item=>item.missionId===id&&item.status==='running');
}
/** True when the expired command still has running reservations that can be saved as interrupted. Indeterminate outcomes are left unchanged. */
export function expiredExecutionLease(state:Pick<RuntimeState,'invocations'|'cognitiveRuns'|'baseCalls'>,record:StoredRun,now=Date.now()) {
  if(!leaseOpen(record,now))return false;
  const id=record.run.id;
  if(state.invocations.some(item=>item.missionId===id&&item.status==='indeterminate')||(state.cognitiveRuns??[]).some(item=>item.missionId===id&&item.status==='indeterminate'))return false;
  return state.invocations.some(item=>item.missionId===id&&item.status==='running')||(state.cognitiveRuns??[]).some(item=>item.missionId===id&&item.status==='running')||(state.baseCalls??[]).some(item=>item.missionId===id&&item.status==='running');
}
/**
 * Base reads still marked running when their step ends were cut off without a saved result. Some calls may have been sent,
 * so the outcome is recorded as uncertain. Their slot keeps its marker, so they are not run again.
 */
function settleBaseReads(state:RuntimeState,missionId:string,at:string,message:string) {
  for(const call of state.baseCalls??[]){
    if(call.missionId!==missionId||call.status!=='running')continue;
    call.status='indeterminate';call.finishedAt=at;call.error={code:'unavailable',message};
  }
}
export const BASE_READS_CUT_OFF='The step ended before these base reads were saved. Their outcome is not confirmed, and they are not repeated.';
/** A step's finished base reads: the running record they replace, one record per call, and the evidence they collected. */
export type BaseReadsFinish={runningId:string;calls:BaseCall[];evidence:Evidence[]};
/**
 * Replaces the running record with the finished records and adds their evidence to the run, each once, so saving the same
 * finish again changes nothing. False when the running record was already closed, as a lease settlement closes it: late
 * results are not saved over it.
 */
function finishBaseReads(state:RuntimeState,record:StoredRun,finish:BaseReadsFinish) {
  const calls=state.baseCalls??=[];
  const settled=calls.find(item=>item.id===finish.runningId);
  if(settled&&settled.status!=='running')return false;
  // The running record is replaced, also by an interrupted record that keeps its id. Records already saved are not added twice.
  state.baseCalls=[...calls.filter(item=>item.id!==finish.runningId),...finish.calls.filter(item=>item.id===finish.runningId||!calls.some(saved=>saved.id===item.id))];
  const known=new Set((record.collection??[]).map(item=>item.id));
  record.collection=[...(record.collection??[]),...finish.evidence.filter(item=>!known.has(item.id))];
  return true;
}
/** Saves a dead running reservation as a known interrupted outcome. The same cognitive run or provider call is not executed again. */
export function settleExpiredExecutionLease(state:RuntimeState,record:StoredRun,now=Date.now()) {
  if(!expiredExecutionLease(state,record,now))return false;
  const id=record.run.id,at=new Date(now).toISOString();
  for(const run of state.cognitiveRuns??[]){
    if(run.missionId!==id||run.status!=='running')continue;
    run.status='failed';run.finishedAt=at;run.error=INTERRUPTED_EXECUTION;
    const phase=run.method?.family??'conductor:interrupted';
    (state.agentHandoffs??=[]).push(agentHandoff({id:run.id,missionId:id,taskId:run.id,agentId:run.agentId,phase,status:'failed',error:INTERRUPTED_EXECUTION,learningQueued:false}));
    (record.diagnostics??=[]).push({agentId:run.agentId,phase,cognitiveRunId:run.id,at,status:'failed',error:INTERRUPTED_EXECUTION});
  }
  for(const invocation of state.invocations){
    if(invocation.missionId!==id||invocation.status!=='running')continue;
    invocation.status='failed';invocation.finishedAt=at;invocation.error={code:'unavailable',message:INTERRUPTED_EXECUTION};
    const task=state.tasks.find(item=>item.id===invocation.taskId);if(task?.status==='running')task.status='finished';
  }
  settleBaseReads(state,id,at,INTERRUPTED_EXECUTION);
  record.run.updatedAt=at;
  record.run.agents=record.run.agents.map(agent=>agent.status.startsWith('Generating')||agent.status.startsWith('Working:')?{...agent,status:'Interrupted before a result was saved'}:agent);
  return true;
}
/** An expired plan-discussion reservation is saved as not applied. The plan stays unaccepted. */
function releaseExpiredPlanDiscussion(state:Pick<RuntimeState,'invocations'|'cognitiveRuns'|'baseCalls'>,record:StoredRun) {
  const flow=record.workflow,review=flow?.review,command=flow?.activeCommand;
  if(flow?.step!=='plan-review'||!review||review.accepted||!command||!continuableLapse(state,record))return false;
  const now=new Date().toISOString(),request=review.messages.findLast(item=>item.role==='user'&&item.commandId===command.id)?.text??'';
  review.pending={kind:'generation-failed',commandId:command.id,request,message:INTERRUPTED_EXECUTION};
  review.messages.push({commandId:command.id,role:'conductor',text:`The requested change was not applied. ${INTERRUPTED_EXECUTION}`,at:now,revision:review.revision});
  if(flow.reviewCommands?.[command.id])flow.reviewCommands[command.id].status='completed';
  (flow.lapsedCommands??=[]).push({id:command.id,until:command.until,continuedAt:now});
  flow.activeCommand=undefined;record.token=randomUUID();record.run.status='planning';record.run.blockers=[];record.run.updatedAt=now;
  return true;
}
export function projectedRun(record:StoredRun,state?:Pick<RuntimeState,'invocations'|'cognitiveRuns'|'baseCalls'>):ConductorRun {
  // A lapsed step the next claim continues, once it settles running reservations as interrupted, is shown as continuing.
  if(state&&(continuableLapse(state,record)||expiredExecutionLease(state,record)))return {...structuredClone(record.run),stages:record.run.stages.map(stage=>stage.status==='running'?{...stage,detail:'Continuing in a new step window.'}:stage)};
  if(record.workflow?.step==='plan-review'&&!record.lifecycle?.ended)return {...structuredClone(record.run),status:'planning',blockers:[],stages:record.run.stages.map(stage=>stage.id==='planning'?{...stage,status:'pending',detail:record.workflow.review&&pendingPlanDiscussion(record.workflow.review)?'Waiting to resolve the owner’s requested plan change in chat.':'Waiting for explicit owner plan acceptance.'}:stage)};
  if(!terminal(record.run.status)&&(!record.workflow||record.workflow.activeCommand)&&Date.now()>=Date.parse(record.deadline)+LAPSE_GRACE_MS)return {...record.run,status:'indeterminate',updatedAt:record.deadline,blockers:[...record.run.blockers,'Submission execution was interrupted or exceeded its bound. The saved operation must be reconciled before any new execution; background checks cannot replay it.'],stages:record.run.stages.map(stage=>stage.status==='running'?{...stage,status:'blocked',detail:'Execution lease expired; outcome requires reconciliation.'}:stage)};
  return structuredClone(record.run);
}
export function runConfiguration(state:RuntimeState,agentId:string,missionId:string):Record<string,unknown> {
  const agent=state.agents.find(item=>item.id===agentId);if(!agent)throw new RuntimeFailure('permission_denied','The selected agent is unavailable.',403);
  const mission=state.missions.find(item=>item.id===missionId);const config={...resolveAgentConfiguration(agentId,agent.configuration,mission?.specification),executionGovernance:executionGuidance(agentId,state)};
  const record=state.conductorRuns?.find(item=>item.run.id===missionId);
  const assigned=record?.run.agents.find(item=>item.id===agentId);
  if(record?.ownerRevisions?.length)Object.assign(config,{missionAuthority:OWNER_PLAN_AUTHORITY,currentMissionRequirements:record.input,ownerDirections:record.ownerRevisions.map(item=>item.request)});
  // Existing runs adopt the initial approved release; later releases cannot silently replace it.
  if(record)assertAgentSpecificationIntegrity(record,record.run.agents);
  const manual=record?acceptedConductorSpecification(record):undefined;
  if(agentId==='a1'){
    const foundation=applyConductorFoundation(agentId,{...config,...(assigned?{runTask:assigned.task}:{})},record?(record.foundationVersion??'1'):ACTIVE_FOUNDATION_VERSION);
    if(record?.conductorSpecification?.status==='generating'){
      const setup=record.conductorSpecification;
      if(!setup.state||digest(setup.state)!==setup.generation?.digest)throw new RuntimeFailure('permission_denied','The reserved specification inputs changed.',409);
      return {...foundation,missionSpecificationPreparation:{state:setup.state,digest:setup.generation.digest}};
    }
    return manual?{...foundation,runArtifacts:{system:manual.artifacts.system,doctrine:manual.artifacts.doctrine,spec:manual.artifacts.spec},missionSpecification:{state:manual.state,parentDigest:manual.digest,rule:'Owner-accepted selections govern this mission. They cannot grant tools or change runtime safeguards.'}}:foundation;
  }
  if(!assigned?.artifacts)return config;
  const {system,doctrine,spec}=assigned.artifacts;return {...config,runArtifacts:{system,doctrine,spec},runTask:assigned.task,...(assigned.specification?{missionSpecification:assigned.specification}:{})};
}
export function assertConductorCognitive(state:RuntimeState,agentId:string,missionId:string,actor:Identity) {
  const record=state.conductorRuns?.find(item=>item.run.id===missionId&&item.caller.subject===actor.subject);
  if(!record||actor.role!=='worker'||actor.missionId!==missionId||actor.taskId!==`cognitive:${missionId}:${agentId}`||!record.run.agents.some(item=>item.id===agentId)||!state.agents.some(item=>item.id===agentId&&item.enabled&&item.missionIds.includes(missionId)))throw new RuntimeFailure('permission_denied','The machine identity is not assigned to this cognitive run.',403);
  assertCaller(record.caller);assertActive(record,record.token);
  if(!['a1','a2'].includes(agentId))assertAcceptedPlan(record);
}
function missionToolGrant(state:RuntimeState,missionId:string,agentId:string,toolId:string,connectionId:string,connectionRevision:number,schemaDigest:string) {
  const record=state.conductorRuns?.find(item=>item.run.id===missionId);
  return Boolean(record?.toolGrants?.some(grant=>grant.agentId===agentId&&grant.toolId===toolId&&grant.connectionId===connectionId&&grant.enabled&&grant.connectionRevision===connectionRevision&&grant.schemaDigest===schemaDigest));
}
function grantRevoked(state:RuntimeState,agentId:string,toolId:string) {
  const tool=state.tools.find(item=>item.id===toolId);const connection=state.connections.find(item=>item.id===tool?.connectionId);
  return Boolean(tool&&connection&&(state.grants.some(grant=>grant.agentId===agentId&&grant.toolId===toolId&&grant.connectionId===connection.id&&!grant.enabled)||state.toolAccess?.some(row=>row.scope===connectionScope(connection)&&row.agentId===agentId&&!row.enabled)));
}
export function validGrant(state:RuntimeState,agentId:string,toolId:string,missionId?:string) {
  const tool=state.tools.find(item=>item.id===toolId);const connection=state.connections.find(item=>item.id===tool?.connectionId);
  const healthy=Boolean(tool?.available&&connection?.enabled&&connection.health==='Connected'&&connection.lastCheckedAt&&tool.connectionRevision===connection.revision&&state.agents.some(item=>item.id===agentId&&item.enabled));
  if(!healthy||!tool||!connection||providerAccountTool(tool))return false;
  const missionCapability=missionCapabilityConnection(connection,tool);
  if(connection.kind==='api'&&connection.providerId&&!missionCapability)return false;
  const renderable=missionCapability&&!tool.approvedForHarmlessTest&&!providerAppToolBlocked(connection.providerId,tool.remoteName,`${tool.title}`);
  const revoked=state.grants.some(grant=>grant.agentId===agentId&&grant.toolId===toolId&&grant.connectionId===connection.id&&!grant.enabled);
  if(revoked)return false;
  const granted=()=>missionId?missionToolGrant(state,missionId,agentId,tool.id,connection.id,connection.revision,tool.schemaDigest):true;
  if(commandAgentHoldsMcp(agentId,renderable))return granted();
  const allowed=agentMayUse(connectionScope(connection),agentId,state.toolAccess,false);
  if(state.toolAccess?.some(row=>row.scope===connectionScope(connection)&&row.agentId===agentId&&!row.enabled))return false;
  if(revoked||!allowed){
    if(!missionId||revoked||!renderable)return false;
    const record=state.conductorRuns?.find(item=>item.run.id===missionId);
    return Boolean(record&&acceptedPlan(record)&&granted());
  }
  return granted();
}
/** Evidence counts as collected when the mission's succeeded tool call, or its succeeded base read that recorded it, returned it. */
export function collectedBy(state:RuntimeState,missionId:string,item:{id?:string;invocationId?:string;agentId?:string;taskId?:string}) {
  return state.invocations.some(invocation=>invocation.id===item.invocationId&&invocation.missionId===missionId&&invocation.agentId===item.agentId&&invocation.taskId===item.taskId&&invocation.status==='succeeded')
    ||(state.baseCalls??[]).some(call=>call.id===item.invocationId&&call.missionId===missionId&&call.agentId===item.agentId&&call.taskId===item.taskId&&call.status==='succeeded'&&Boolean(item.id&&call.evidenceIds?.includes(item.id)));
}
export function assertCompleted(state:RuntimeState,record:StoredRun,checked:ConductorRun) {
  if(checked.status!=='completed')return;
  assertAcceptedPlan(record);
  const id=record.run.id,diagnostics=record.diagnostics??[];
  const consolidated=diagnostics.findLastIndex(item=>item.agentId==='a11'&&item.phase==='conductor:consolidate'&&item.status==='succeeded');
  const current=diagnostics.slice(consolidated+1);
  const qa=current.filter(item=>item.agentId==='a11'&&item.phase==='conductor:qa');
  const report=current.findLast(item=>item.agentId==='a1'&&item.phase==='conductor:report');
  const passing=(receipt:typeof report,agentId:string)=>{
    const verdict=receipt?.output as {passed?:boolean;issues?:unknown[];evidenceIds?:string[]}|undefined;
    return receipt?.status==='succeeded'&&verdict?.passed===true&&Array.isArray(verdict.issues)&&!verdict.issues.length&&Array.isArray(verdict.evidenceIds)&&verdict.evidenceIds.length>0&&verdict.evidenceIds.every(evidenceId=>checked.result?.evidence.some(item=>item.id===evidenceId))&&state.cognitiveRuns?.some(item=>item.id===receipt.cognitiveRunId&&item.missionId===id&&item.agentId===agentId&&item.status==='succeeded');
  };
  if(!passing(report,'a1')||current.indexOf(report!)<current.indexOf(qa.at(-1)!))throw new RuntimeFailure('permission_denied','Completion requires the Mission Conductor to accept the QA package.',409);
  const reviewed=new Set(qa.flatMap(item=>(item.output as {evidenceIds?:string[]}|undefined)?.evidenceIds??[]));
  if(consolidated<0||!checked.result?.summary.trim()||Object.entries(record.input.features).some(([feature,enabled])=>feature!=='export'&&enabled)&&!checked.result.sections.length||!qa.length||qa.some(item=>!passing(item,'a11'))||!checked.result.evidence.length||checked.result.evidence.some(item=>!reviewed.has(item.id)||!collectedBy(state,id,item))||checked.agents.some(agent=>!agent.artifacts))throw new RuntimeFailure('permission_denied','Completion requires nonempty intelligence, applied definitions, recorded collection and the assigned QA agent’s passing review.',409);
}
export function canReplan(state:RuntimeState,record:StoredRun) {
  return !record.cancellation&&Boolean(recoverablePlanningDraft(state,record)||!record.lifecycle?.ended&&record.mission&&record.workflow?.step==='plan'&&!record.workflow.activeCommand&&record.run.status==='blocked'&&record.run.agents.some(agent=>agent.id==='a1'&&agent.artifacts)&&!record.taskIds.length&&!record.collection?.length&&!state.tasks.some(task=>task.missionId===record.run.id)&&!state.invocations.some(invocation=>invocation.missionId===record.run.id)&&!state.cognitiveRuns?.some(run=>run.missionId===record.run.id&&run.status==='running'));
}
export function createConductorStore(journal:Journal,atomic:AtomicStore) {
  return {
    ...createHumanPlanStore(atomic),
    ...createMissionQuestionStore(atomic),
    ...createSpecificationStore(atomic),
    async conductorSnapshot(caller:Caller) {assertCaller(caller);return (await journal.head()).state;},
    async conductorRead(caller:Caller,id:string) {const {state}=await journal.head();return projectedRun(ownedRun(state,caller,id),state);},
    async conductorBegin(caller:Caller,requestId:string,bodyDigest:string,input:ConductorInput,mission?:Mission,revision?:number):Promise<{acquired:boolean;record:StoredRun}> {
      assertCaller(caller);if(mission&&caller.appId!==TRACEGRID_APP)throw new RuntimeFailure('permission_denied','Only authenticated TraceGrid intake may supply its local mission configuration.',403);const id=`conductor_${randomUUID()}`;const now=new Date().toISOString();
      return atomic<{acquired:boolean;record:StoredRun}>('conductor-submit',state=>{
        if(state.sourceRetrievals?.some(item=>item.caller.subject===caller.subject&&item.response.requestId===requestId))throw new RuntimeFailure('invalid_arguments','This request ID already belongs to source recovery.',409);
        const existing=state.conductorRuns?.find(item=>item.caller.subject===caller.subject&&item.run.requestId===requestId);
        if(existing){if(existing.bodyDigest!==bodyDigest)throw new RuntimeFailure('invalid_arguments','This request ID was already used with a different signed body.',409);return {changed:false,value:{acquired:false,record:existing}};}
        if(mission&&revision!==undefined)assertWorkspaceRevision(state.workspace,revision);
        if(mission&&state.workspace.activeMissionId)throw new RuntimeFailure('task_busy','The current mission has not ended. Finish, cancel or reconcile it before starting a new mission.',409);
        if(input.contentSource.browserRetrieval){
          const provenance=input.contentSource.browserRetrieval;
          const retrieval=state.sourceRetrievals?.find(item=>item.caller.subject===caller.subject&&item.response.requestId===provenance.requestId);
          const source=retrieval?.response.source;
          const receipt=source&&retrieval?publicBrowserProvenance(retrieval.response):undefined;
          const matches=provenance.receipt ? provenance.receipt===receipt?.receipt && JSON.stringify(provenance.participants)===JSON.stringify(receipt?.participants) : JSON.stringify(retrieval?.response.attempts)===JSON.stringify(provenance.attempts);
          if(!retrieval?.settled||retrieval.response.status!=='retrieved'||!source||!matches||Object.entries(source).some(([key,value])=>JSON.stringify(input.contentSource[key as keyof typeof input.contentSource])!==JSON.stringify(value)))throw new RuntimeFailure('permission_denied','Browser source provenance must match this caller’s saved TraceGrid retrieval. Intake extraction is not independent validation or QA.',403);
        }
        if(mission&&!hasKnownSkillAgents(mission,state.agents))throw new RuntimeFailure('invalid_arguments','Choose existing agents for mission skill assignments.',400);
        const record:StoredRun={conductorSpecification:newConductorSetup(),workspaceSessionId:selectedWorkspaceSession(state),planReviewRequired:true,governanceVersion:'1',foundationVersion:ACTIVE_FOUNDATION_VERSION,caller,bodyDigest,input,...(mission?{mission}:{}),workflow:{learningPolicy:'post-mission/1',step:'define-conductor',index:0,commands:[]},toolGrants:[],deadline:new Date(Date.now()+MAX_RUN_MS).toISOString(),token:randomUUID(),taskIds:[],run:{id,requestId,status:'accepted',createdAt:now,updatedAt:now,stages:stages(),agents:[],blockers:[]}};
        (state.conductorRuns??=[]).push(record);
        if(mission){archiveWorkspace(state,caller.subject,'New mission started');state.workspace={...cleanWorkspace(state.workspace),draft:mission,activeMissionId:id,activeMissionStartedAt:now};}
        const objective=input.missionRequest.objective??input.missionRequest.text;
        state.missions.push({id,name:(mission?.name||objective).slice(0,160),state:'active',authorizedSubjects:[caller.subject],specification:mission??{name:objective.slice(0,160),description:input.missionRequest.text.slice(0,6000),priority:'Medium',startDate:'',endDate:'',focus:[],confidence:80}});
        return {value:{acquired:true,record},entityKey:`${caller.subject}:${requestId}`};
      });
    },
    async conductorSave(caller:Caller,id:string,token:string,run:ConductorRun) {
      const checked=runSchema.parse(run);
      return atomic('conductor-progress',state=>{
        const record=ownedRun(state,caller,id);
        // Terminalization is allowed after timeout; a late continuation cannot reopen a terminal run.
        if(record.token!==token||terminal(record.run.status)||checked.id!==id||checked.requestId!==record.run.requestId)throw new RuntimeFailure('permission_denied','The conductor execution reservation changed.',409);
        if(!terminal(checked.status))assertSameCommandResult(record,token);
        if(checked.status==='completed')assertSameCommandResult(record,token);
        assertCompleted(state,record,checked);assertAgentSpecificationIntegrity(record,checked.agents);
        record.run={...checked,createdAt:record.run.createdAt,updatedAt:new Date().toISOString()};recordTerminal(state,record);return {value:record.run};
      });
    },
    /** Gives the claimed command a fresh step window before a model call that could not get its full budget. Nothing has started, so nothing is replayed. */
    async conductorRenewStep(caller:Caller,id:string,token:string,run:ConductorRun):Promise<{deadline:string;run:ConductorRun}|undefined> {
      const checked=runSchema.parse(run);
      return atomic('conductor-renew-step',state=>{
        const record=ownedRun(state,caller,id);const flow=record.workflow;
        if(record.token!==token||terminal(record.run.status)||checked.id!==id||checked.requestId!==record.run.requestId)throw new RuntimeFailure('permission_denied','The conductor execution reservation changed.',409);
        assertActive(record,token);
        if(!flow?.activeCommand||record.cancellation||(flow.activeCommand.renewals??0)>=STEP_WINDOW_RENEWALS)return {changed:false,value:undefined};
        record.deadline=new Date(Date.now()+STEP_WINDOW_MS).toISOString();flow.activeCommand={...flow.activeCommand,until:record.deadline,renewals:(flow.activeCommand.renewals??0)+1};
        assertAgentSpecificationIntegrity(record,checked.agents);
        record.run={...checked,createdAt:record.run.createdAt,updatedAt:new Date().toISOString()};
        return {value:{deadline:record.deadline,run:record.run}};
      });
    },
    /** `routed` lists the tools this step's GRIDLOCK routing held; without it each grant keeps the mark it had. */
    async conductorAssign(caller:Caller,id:string,token:string,assignments:ConductorRun['agents'],routed?:readonly string[]) {
      return atomic('conductor-assign',state=>{
        const record=ownedRun(state,caller,id);assertActive(record,token);
        if(needsHumanPlan(record)&&!acceptedPlan(record)&&assignments.some(agent=>!['a1','a2'].includes(agent.id)))throw new RuntimeFailure('approval_required','Only the Conductor and Planning Agent may be prepared before explicit plan acceptance.',409);
        for(const assignment of assignments){const violation=toolAssignmentViolation(assignment.toolIds,recordedSplitOps(assignment.splitOps));if(violation)throw new RuntimeFailure('permission_denied',violation,403);const agent=state.agents.find(item=>item.id===assignment.id&&item.enabled);if(!agent||assignment.toolIds.some(toolId=>!assignmentAllowed(validGrant(state,agent.id,toolId),acceptedPlan(record),agent.id,grantRevoked(state,agent.id,toolId))))throw new RuntimeFailure('permission_denied','An assigned agent or exact tool grant is unavailable.',403);if(!agent.missionIds.includes(id))agent.missionIds.push(id);}
        assertAgentSpecificationIntegrity(record,assignments);
        const previous=record.toolGrants;
        record.toolGrants=assignments.flatMap(agent=>agent.toolIds.map(toolId=>{const tool=state.tools.find(item=>item.id===toolId)!;const gridlock=routed?routed.includes(toolId):gridlockRoutedGrant(previous,agent.id,toolId,tool.connectionId);return {agentId:agent.id,connectionId:tool.connectionId,toolId,enabled:true,connectionRevision:tool.connectionRevision,schemaDigest:tool.schemaDigest,...(gridlock?{gridlock:true as const}:{})};}));
        record.run.agents=assignments;record.run.updatedAt=new Date().toISOString();return {value:record.run};
      });
    },
    async conductorTask(caller:Caller,id:string,token:string,agentId:string,toolId:string,args:JsonObject) {
      const taskId=randomUUID();
      return atomic('conductor-task',state=>{
        const record=ownedRun(state,caller,id);assertActive(record,token);assertAcceptedPlan(record);const assigned=record.run.agents.find(item=>item.id===agentId);
        if(!assigned?.artifacts||!assigned.toolIds.includes(toolId)||!validGrant(state,agentId,toolId,id))throw new RuntimeFailure('permission_denied','This run has no applied agent definition and exact tool grant for the task.',403);
        const tool=state.tools.find(item=>item.id===toolId)!;validateArguments(tool.inputSchema,args);
        state.tasks.push({id:taskId,missionId:id,agentId,connectionId:tool.connectionId,toolId,arguments:args,purpose:'collection',writeApproval:null,status:'queued'});record.taskIds.push(taskId);
        return {value:taskId,entityKey:taskId};
      });
    },
    /**
     * Saves a collection step's progress with the tasks it starts in slots its returned calls freed, before any of them is
     * sent. Each task is queued as `conductorTask` queues one. The saved workflow is the step's own, with the results it has
     * handled so far, and its wave holds every call of the step whose result is not handled yet, then the new tasks. A step
     * that dies runs that wave again: a call already made returns its saved outcome and is not sent twice, and a result
     * already handled is not handled again. A task this save cannot start, such as one whose tool needs exact approval, gets
     * no id and is left for a prepare step. Nothing starts once the owner asked to cancel.
     */
    async conductorRefill(caller:Caller,id:string,token:string,workflow:InteractiveWorkflow,starts:readonly {task:MissionPlan['tasks'][number];args:JsonObject}[]) {
      const taskIds=starts.map(()=>randomUUID());
      return atomic<(string|null)[]>('conductor-refill',state=>{
        const record=ownedRun(state,caller,id);assertActive(record,token);assertAcceptedPlan(record);
        if(record.cancellation)return {changed:false,value:starts.map(()=>null)};
        const saved=record.workflow,next=structuredClone(workflow);
        if(!saved?.plan||saved.step!=='collect'||!next.plan)throw new RuntimeFailure('permission_denied','Only a collection step starts a task in a freed slot.',409);
        if(JSON.stringify(next.review?.accepted)!==JSON.stringify(saved.review?.accepted)||saved.review?.accepted&&digest(next.review)!==digest(saved.review))throw new RuntimeFailure('permission_denied','The accepted plan snapshot is immutable.',409);
        const wave=[...(next.wave??[])];
        const value:(string|null)[]=starts.map(({task,args},index)=>{
          const key=collectionKey(task),assigned=record.run.agents.find(item=>item.id===task.agentId),tool=state.tools.find(item=>item.id===task.toolId);
          if(!next.plan!.tasks.some(item=>collectionKey(item)===key)||!assigned?.artifacts||!assigned.toolIds.includes(task.toolId)||!tool||!validGrant(state,task.agentId,task.toolId,id))return null;
          if(tool.effect!=='read'&&!gridlockRoutedGrant(record.toolGrants,task.agentId,tool.id,tool.connectionId))return null;
          try{validateArguments(tool.inputSchema,args);}catch{return null;}
          const taskId=taskIds[index];
          state.tasks.push({id:taskId,missionId:id,agentId:task.agentId,connectionId:tool.connectionId,toolId:tool.id,arguments:args,purpose:'collection',writeApproval:null,status:'queued'});record.taskIds.push(taskId);
          wave.push({key,taskId});
          return taskId;
        });
        const queued=value.filter(Boolean) as string[];
        if(!queued.length)return {changed:false,value};
        // A slot's saved base-read marker is never dropped, so its base reads are not sent again.
        const markers=Object.fromEntries(Object.entries(saved.toolAttempts??{}).filter(([key])=>key.startsWith('base:')));
        record.workflow={...next,toolAttempts:{...markers,...next.toolAttempts},wave,step:'collect',awaitingApproval:false,commands:saved.commands,activeCommand:saved.activeCommand};
        return {value,entityKey:queued[0]};
      });
    },
    async conductorRecord(caller:Caller,id:string) { return structuredClone(ownedRun((await journal.head()).state,caller,id)); },
    async conductorResumeDefinitions(caller:Caller,id:string,commandId:string,revision:number,actor:Identity) {
      requireAccount(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Only the signed-in mission owner may resume accepted definitions.',403);
      return atomic('conductor-resume-definitions',state=>{
        const record=ownedRun(state,caller,id),flow=record.workflow;
        if(flow?.commands.includes(commandId))return {changed:false,value:record};
        assertWorkspaceRevision(state.workspace,revision);
        if(record.cancellation||!flow||flow.commands.length>=100||!recoverableDefinitions(state,record))throw new RuntimeFailure('permission_denied','Recovery requires an unchanged accepted plan, an untouched workspace, and proof that no specialist or provider operation started.',409);
        if(digest(reviewToolBindings(state,flow.review!.plan))!==digest(flow.review!.toolBindings)||flow.review!.plan.tasks.some(task=>!validGrant(state,task.agentId,task.toolId,id))||record.run.agents.some(agent=>!state.agents.some(item=>item.id===agent.id&&item.enabled&&item.missionIds.includes(id))))throw new RuntimeFailure('permission_denied','An accepted specialist or tool changed. Restore its reviewed access before resuming.',409);
        (record.definitionResumptions??=[]).push({at:new Date().toISOString(),actor:actor.email,previousBlockers:[...record.run.blockers],previousLifecycle:record.lifecycle?structuredClone(record.lifecycle):undefined});
        if(record.lifecycle?.ended)state.workspace={...cleanWorkspace(state.workspace),draft:structuredClone(record.mission!),activeMissionId:id,activeMissionStartedAt:record.run.createdAt};
        record.lifecycle=undefined;record.run.status='specifying';record.run.blockers=[];record.run.updatedAt=new Date().toISOString();flow.commands.push(commandId);
        record.run.agents=record.run.agents.map(agent=>agent.status==='blocked'?{...agent,status:'Ready to generate accepted definition'}:agent);
        record.run.stages=record.run.stages.map(stage=>stage.id==='specifying'?{...stage,status:'pending',detail:'Resume accepted definitions after the verified pre-dispatch stop.'}:stage);
        const mission=state.missions.find(item=>item.id===id);if(mission){mission.state='active';mission.lifecycleStatus=undefined;mission.finalizedAt=undefined;}
        return {value:record};
      });
    },
    async conductorReplan(caller:Caller,id:string,commandId:string,actor:Identity) {
      requireAccount(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Only the signed-in mission owner may request a revised plan.',403);
      return atomic('conductor-replan',state=>{
        const record=ownedRun(state,caller,id);const flow=record.workflow;
        if(flow?.commands.includes(commandId))return {changed:false,value:record};
        const recovery=recoverablePlanningDraft(state,record),preparation=recoverablePlannerPreparation(state,record)||(!recovery&&savedPlannerSpecification(state,record));
        if(!canReplan(state,record)||!flow||flow.commands.length>=100)throw new RuntimeFailure('permission_denied','Replanning is available only after a settled planning blocker or verified pre-dispatch pause, before any provider task exists. Interrupted work must be reconciled separately.',409);
        (record.planningRevisions??=[]).push({at:new Date().toISOString(),actor:actor.email,previousBlockers:[...record.run.blockers]});
        const mission=state.missions.find(item=>item.id===id);if(mission)mission.state='active';record.lifecycle=undefined;
        flow.commands.push(commandId);flow.review=undefined;record.planReviewRequired=true;flow.plan=undefined;flow.plannerDraft=recovery;if(!recovery&&!preparation)flow.planningContext=undefined;flow.index=0;record.toolGrants=[];
        record.run.agents=record.run.agents.filter(agent=>['a1',...(recovery||preparation?['a2']:[])].includes(agent.id)).map(agent=>({...agent,status:preparation&&agent.id==='a2'?'Ready for mission preparation':recovery&&agent.id==='a2'?'Saved draft retained':agent.artifacts?'Specification applied':'Selected'}));
        record.run.status='planning';record.run.blockers=[];record.run.updatedAt=new Date().toISOString();record.run.stages=record.run.stages.map(stage=>({...stage,status:'pending',detail:undefined}));
        return {value:record};
      });
    },
    async conductorClaimStep(caller:Caller,id:string,commandId:string) {
      return atomic('conductor-claim-step',state=>{
        const record=ownedRun(state,caller,id);const flow=record.workflow;
        if(!flow)throw new RuntimeFailure('permission_denied','This mission uses the signed submission workflow.',403);
        const released=settleExpiredExecutionLease(state,record);
        const setup=record.conductorSpecification;
        if(setup?.status==='generating'){
          const unsettled=state.invocations.some(item=>item.missionId===record.run.id&&operationUnsettled(item.status))||(state.cognitiveRuns??[]).some(item=>item.missionId===record.run.id&&operationUnsettled(item.status));
          if(Date.now()<Date.parse(record.deadline)+LAPSE_GRACE_MS||unsettled)return released?{value:{acquired:false,record}}:{changed:false,value:{acquired:false,record}};
          const command=flow.activeCommand;
          setup.status='failed';setup.error=INTERRUPTED_EXECUTION;setup.revision++;
          if(command)(flow.lapsedCommands??=[]).push({id:command.id,until:command.until,continuedAt:new Date().toISOString()});
          flow.activeCommand=undefined;record.token=randomUUID();record.run.status='accepted';record.run.blockers=[];record.run.updatedAt=new Date().toISOString();
          record.run.agents=record.run.agents.map(agent=>agent.status.startsWith('Generating')?{...agent,status:'Interrupted before a result was saved'}:agent);
          return {value:{acquired:false,record}};
        }
        if(setup&&setup.status!=='accepted')return released?{value:{acquired:false,record}}:{changed:false,value:{acquired:false,record}};
        const lapsed=Boolean(flow.activeCommand)&&continuableLapse(state,record);
        if(flow.step==='plan-review'){
          const discussion=releaseExpiredPlanDiscussion(state,record);
          return released||discussion?{value:{acquired:false,record}}:{changed:false,value:{acquired:false,record}};
        }
        if(record.cancellation||flow.commands.includes(commandId)||flow.activeCommand&&!lapsed||flow.awaitingApproval||terminal(record.run.status))return released?{value:{acquired:false,record}}:{changed:false,value:{acquired:false,record}};
        if(needsHumanPlan(record)&&!acceptedPlan(record)&&!['define-conductor','plan'].includes(flow.step))throw new RuntimeFailure('approval_required','Return to Collection and explicitly accept the current plan before continuing.',409);
        if(flow.commands.length>=MISSION_STEP_LIMIT)throw new RuntimeFailure('unavailable','The mission exceeded its bounded execution steps.',409);
        // A mission saved before learning moved after mission end may still carry its old learning pause.
        if(flow.awaitingLearning){flow.awaitingLearning=undefined;record.run.blockers=record.run.blockers.filter(item=>!item.startsWith('The Conductor system learning review needs attention'));}
        if(lapsed)(flow.lapsedCommands??=[]).push({id:flow.activeCommand!.id,until:flow.activeCommand!.until,continuedAt:new Date().toISOString()});
        record.token=randomUUID();record.deadline=new Date(Date.now()+110000).toISOString();flow.activeCommand={id:commandId,until:record.deadline,startedAt:new Date().toISOString()};flow.commands.push(commandId);record.run.updatedAt=new Date().toISOString();
        return {value:{acquired:true,record}};
      });
    },
    /**
     * Saves the step's outcome. `baseReads` are the step's finished base reads whose own save failed: they are saved first, as
     * that save would have saved them, so evidence the step kept is saved with the base read that collected it.
     */
    async conductorCheckpoint(caller:Caller,id:string,token:string,next:Pick<StoredRun,'run'|'workflow'|'collection'>,baseReads:readonly BaseReadsFinish[]=[]) {
      const checked=runSchema.parse(next.run);
      return atomic('conductor-checkpoint',state=>{
        const record=ownedRun(state,caller,id);
        if(record.token!==token||!record.workflow?.activeCommand||terminal(record.run.status)||checked.id!==id||checked.requestId!==record.run.requestId)throw new RuntimeFailure('permission_denied','The mission step reservation changed.',409);
        for(const finish of baseReads)finishBaseReads(state,record,finish);
        if(!terminal(checked.status)||checked.status==='completed')assertSameCommandResult(record,token);
        assertCompleted(state,record,checked);assertAgentSpecificationIntegrity(record,checked.agents);
        record.run={...checked,createdAt:record.run.createdAt,updatedAt:new Date().toISOString()};
        if(JSON.stringify(next.workflow?.review?.accepted)!==JSON.stringify(record.workflow?.review?.accepted))throw new RuntimeFailure('permission_denied','Only the explicit owner acceptance command can accept a plan.',403);
        if(record.workflow?.review?.accepted&&digest(next.workflow?.review)!==digest(record.workflow.review))throw new RuntimeFailure('permission_denied','The accepted plan snapshot is immutable.',409);
        record.workflow={...next.workflow!,commands:record.workflow.commands,activeCommand:undefined};
        if(next.collection)record.collection=next.collection;
        settleBaseReads(state,id,new Date().toISOString(),BASE_READS_CUT_OFF);
        if(!finishRequestedCancellation(state,record))recordTerminal(state,record);
        return {value:record};
      });
    },
    async conductorReconcile(caller:Caller,id:string,reason:string,actor:Identity) {
      requireAccount(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Only the mission owner may reconcile this mission.',403);
      return atomic('conductor-conclude',state=>{const record=ownedRun(state,caller,id);if(record.lifecycle?.ended)return {changed:false,value:record};
        if(record.run.status==='indeterminate'&&!recoverablePlanningDraft(state,record)||Date.now()<Date.parse(record.deadline)||state.invocations.some(item=>item.missionId===id&&['running','indeterminate'].includes(item.status))||state.cognitiveRuns?.some(item=>item.missionId===id&&item.status==='running'))throw new RuntimeFailure('task_busy','Reconciliation cannot close a live lease or an uncertain provider/model outcome. Confirm those records first.',409);
        // Base reads still marked running belong to the expired step. They are saved as uncertain, which does not hold the mission open, and are not repeated.
        settleBaseReads(state,id,new Date().toISOString(),BASE_READS_CUT_OFF);
        record.run.status='escalated';record.run.updatedAt=new Date().toISOString();record.run.blockers.push(`Owner reconciled the expired execution after all recorded operations settled: ${reason}`);if(record.workflow){record.workflow.activeCommand=undefined;record.workflow.awaitingApproval=false;record.workflow.step='done';}if(!finishRequestedCancellation(state,record))finalizeMission(state,record,'Escalated',true);return {value:record};});
    },
    async conductorConclude(caller:Caller,id:string,status:'conditional'|'escalated'|'blocked',reason:string,actor:Identity) {
      requireAccount(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Only the mission owner may conclude this mission.',403);
      return atomic('conductor-conclude',state=>{const record=ownedRun(state,caller,id);if(record.lifecycle?.ended)return {changed:false,value:record};if(hasUnsettledWork(state,record))throw new RuntimeFailure('task_busy','Reconcile uncertain or running operations before concluding this mission.',409);if(status==='conditional'&&(!record.run.result||!record.run.result.evidence.length))throw new RuntimeFailure('invalid_arguments','Conditional closure requires a saved evidence-backed draft and explicit limitations. It is not a completed result.',409);record.run.status=status;record.run.updatedAt=new Date().toISOString();record.run.blockers.push(reason);if(record.workflow){record.workflow.step='done';record.workflow.awaitingApproval=false;}finalizeMission(state,record,lifecycleStatus(status),true);return {value:record};});
    },
    async conductorCancel(caller:Caller,id:string,actor:Identity) {
      requireAccount(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Only the signed-in mission owner may cancel this local mission.',403);
      return atomic('conductor-cancel',state=>{
        const record=ownedRun(state,caller,id);if(record.lifecycle?.ended||concluded(record.run.status)&&!hasUnsettledWork(state,record))return {changed:false,value:record};
        const requested=Boolean(record.cancellation);
        if(!requested){const now=new Date().toISOString();record.cancellation={requestedAt:now,requestedBy:caller.subject};record.run.updatedAt=now;}
        // Saving intent never aborts a dispatched call or releases its workspace early.
        const finished=finishRequestedCancellation(state,record);
        return {changed:!requested||finished,value:record};
      });
    },
    async conductorApprove(caller:Caller,id:string,taskId:string,expectedDigest:string,actor:Identity) {
      requireAccount(actor);if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Approval is limited to the signed-in owner’s local mission.',403);
      return atomic('conductor-approve-task',state=>{
        const record=ownedRun(state,caller,id);const task=state.tasks.find(item=>item.id===taskId&&record.taskIds.includes(item.id));
        if(task?.writeApproval?.taskDigest===expectedDigest&&task.writeApproval.approvedBy===actor.email)return {changed:false,value:record};
        if(record.cancellation||!record.workflow?.awaitingApproval||record.workflow.taskId!==taskId||record.workflow.activeCommand||record.run.status!=='blocked'||!task||task.status!=='queued'||state.invocations.some(item=>item.taskId===taskId))throw new RuntimeFailure('permission_denied','This task is not awaiting approval, or execution already began.',409);
        const connection=state.connections.find(item=>item.id===task.connectionId);const tool=state.tools.find(item=>item.id===task.toolId);
        if(!connection||!tool||!validGrant(state,task.agentId,tool.id,id)||taskApprovalDigest(task,connection,tool)!==expectedDigest)throw new RuntimeFailure('permission_denied','The exact task, tool or connection changed. Approval was not applied.',409);
        const mission=state.missions.find(item=>item.id===id);if(mission)mission.state='active';record.lifecycle=undefined;
        task.writeApproval={approvedBy:actor.email,taskDigest:expectedDigest};record.workflow.awaitingApproval=false;record.run.status='collecting';record.run.blockers=[];record.run.stages=record.run.stages.map(stage=>stage.id==='collecting'?{...stage,status:'pending',detail:'Exact task approved. Execution will continue from the saved step.'}:stage);record.run.updatedAt=new Date().toISOString();
        return {value:record};
      });
    },
    async conductorEvidence(caller:Caller,id:string) {
      const state=(await journal.head()).state,record=ownedRun(state,caller,id);
      // Only this mission's completions are read. Its succeeded calls in the saved state must all be among them.
      const invocationIds=state.invocations.filter(item=>item.missionId===id&&item.status==='succeeded').map(item=>item.id);
      const called=(await journal.completions(undefined,{missionId:id,invocationIds})).filter(item=>item.invocation.missionId===id&&item.invocation.status==='succeeded').flatMap(item=>item.evidence);
      // Base reads are saved on the run, not as tool completions. Without them here, the next checkpoint dropped them before validation.
      const ids=new Set(called.map(item=>item.id));
      return [...called,...(record.collection??[]).filter(item=>item.connectionId===BASE_CONNECTION&&!ids.has(item.id))];
    },
    /**
     * Saves base reads as they happen. `start` records the running reads and the slot's marker before any call is sent, so an
     * interrupted step never runs them again; `finish` replaces that record with one record per call and adds the evidence they
     * collected. It needs the step's token, not an open window: saving a returned result does not advance the mission.
     */
    async conductorBaseCalls(caller:Caller,id:string,token:string,change:{start?:{call:BaseCall;markerKey:string;marker:{toolId:string;agentId:string;reason:string}[]};finish?:BaseReadsFinish}) {
      return atomic('conductor-base-calls',state=>{
        const record=ownedRun(state,caller,id);
        if(record.token!==token||terminal(record.run.status)||!record.workflow)throw new RuntimeFailure('permission_denied','The mission step reservation changed. The base reads were not saved.',409);
        const calls=state.baseCalls??=[];
        if(change.start){
          if(!calls.some(item=>item.id===change.start!.call.id))calls.push(change.start.call);
          (record.workflow.toolAttempts??={})[change.start.markerKey]=change.start.marker;
        }
        // A lease settlement already closed these reads as interrupted. Their late results are not saved over it.
        if(change.finish&&!finishBaseReads(state,record,change.finish))return {changed:false,value:false};
        return {value:true};
      });
    },
  };
}
