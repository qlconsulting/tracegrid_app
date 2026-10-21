import { missionBrief, publicPlanText } from './plan-brief';
import { assignedCollectionTask, collectionWave, interleaveCollection, prioritizeUnstartedCollector } from './collection-pipeline';
import { inheritSpecification, tailoringSchema } from './specification-contract';
import { acceptedConductorSpecification, agentSpecificationDigest, missionAgentSpecifications, specificationSetupView } from './specification-policy';
import { configureMissionConductor } from './specification-service';
import type { SpecificationCommand } from './specification-store';
import { broadLearningStatus, learnAfterMission } from './learning-review';
import { randomUUID } from 'node:crypto';
import { recoverableDefinitions, recoverablePlannerPreparation } from './definition-recovery';
import { reportCitationIds } from '../deliverables';
import { foundationArtifacts } from '../governance/foundation';
import type { createDurableStore } from '../runtime/durable-store';
import { createAgentRuntime, taskApprovalDigest, WINDOW_NOT_SENT, windowDeferred } from '../runtime/engine';
import { BASE_BUDGET_MS, CALL_BUDGET_MS, DISPATCH_ALLOWANCE_MS, STEP_MARGIN_MS, baseCapturedByPrimary, baseKey, entityBaseCalls, interruptedBaseCalls, migrateSlotKeys, publicPageBaseCalls, runningBaseCall, slotKey, slotReference, socialCrawlBaseCalls } from './base-calls';
import { RuntimeFailure, type Identity, type ToolAdapter } from '../runtime/contracts';
import type { MethodRevision } from '../runtime/learning';
import { safeFailure } from '../runtime/sanitize';
import { digest, validateArguments } from '../runtime/validation';
import { providerSecretAliases } from '../provider-catalog';
import { grantedBearer, publicPageJob, runPublicPageInitial, search1ApiEnvAliases } from '../agents/public-page-initial';
import { runSignalMonitorBase } from '../agents/signal-monitor-base';
// The mission's start-of-execution enrichment (owner direction, 2026-10-16): the entities the analyst confirmed at intake are
// enriched once through the system-embedded people/business base, as base evidence that goes through validation like any other.
import { confirmedTargets } from '../intake/mission-entity-resolution';
import { enrichAtExecutionStart } from '../intake/entity-enrichment-live';
import type { EntityEnrichment, ResolvedEntity } from '../intake/entity-enrichment';
import type { RuntimeState } from '../runtime/persistence-types';
import { hasUnsettledWork } from '../runtime/lifecycle';
import { artifactsSchema, featureIds, PROTOCOL, sourceIds, terminal, concluded, type Caller, type ConductorRun, type MissionPlan, type EvidenceReview, type StoredRun } from './contracts';
import { promoteMissionIntelligence } from './promotion';
import { actualText, planSchema, planningCatalog, qaSchema, registryCapabilities, validationSchema, verifyCollectedEvidence, verifyConsolidation, type CognitiveContext, type ConductorClients } from './service';
import { plannerCatalog } from './planner-catalog';
import { createMcpSessions } from '../runtime/mcp-sessions';
import { missionToolMap } from '../tool-map';
import { missionIntake } from '../gridlock/mission';
import { routingGaps, type MissionRouting } from '../gridlock/planner';
import { assertAgentAssignments, tailorAgent } from '../agent-contracts';
import { automationMissionBounds, missionAutomationTailoring } from '../automation-tailoring';
import { readAgentContractReference } from '../agent-contract-table';
import { referenceCoverageGap, rememberDiscoveredOutlets } from '../command-source-reference';
import type { liveCommandPage } from '../combatant-command-sites';
import { applyCountryPmesii } from '../country-pmesii';
import { repositoryFromRun } from '../mission-repository';
import { publishMissionRepository } from '../mission-repository-table';
import { collectionRefinements } from './gap-refinements';
import { acceptedPlan, newPlanReview, reviewForRecord, validateReviewPlan } from './plan-review';
import { planDiscussionSchema, type PlanDiscussionResolution } from './contracts';
import { OWNER_PLAN_AUTHORITY, withOwnerRequirements } from './plan-requirements';
import { pendingPlanDiscussion } from './plan-discussion-state';
import { canReplan, continuableLapse, expiredExecutionLease, INTERRUPTED_EXECUTION, LAPSE_GRACE_MS, ownedRun, projectedRun, validGrant, type BaseReadsFinish } from './store';
import { LEGACY_STEP_NOT_STARTED, PLANNING_STEP_NOT_STARTED, recoverablePlanningDraft } from './planning-recovery';
import { collectionSearchDecision, collectionSearchStep, NO_CREDIBLE_SOURCE, NO_FAILURE_NOTE, reportsNoCredibleSource, SEARCH_AGAIN_DIRECTIVE, SEARCH_AGAIN_LIMIT } from './search-policy';
import { widenCollectionPlan } from './wide-net';
import { AGENT_TOOL_CEILING, governCarriedTools } from '../agents/governance';
import { allocateAgentTools, SPLIT_OPS_NAME, splitOpsDirective } from '../governance/split-ops';
import { agentToolNeeds, recordedSplitOps } from './tool-needs';
import { callableTools, coverageDrift, enforceToolCoverage, gridlockRoutedIds, proposalOnly } from './tool-coverage';
import { gridlockRoutedGrant } from './gridlock-grants';
import { applyExternalSearchDirective, identifiedSources, pageLinks, queuePageLinks, queueSourceReplicas, retaskReplica, SEARCH_CONTINUE_LIMIT, searchShouldContinue } from './source-handoff';
import { admitCollectionWave, collectionKey } from './collection-concurrency';
import { streamInOrder } from './stream-pool';
import { adoptPlannerDraft, analyticDecisionNote, decideAnalyticAgents, duplicateSources, extractionPackets, EXTRACTION_AGENT_ID, EXTRACTION_DIRECTIVE, rescopeTaskText, scopeKickbacks, validationReplicaQueue, validationRoute, validationUnits, VALIDATION_DIRECTIVE, VALIDATION_REPLICA_LIMIT } from './validation-handoff';
import { conductorPackage, QA_DIRECTIVE, qaReplicaQueue } from './qa-handoff';
import { canPerform, deterministicArguments, exhaustionCandidates, exhaustionGap, TOOL_EXHAUSTION_ATTEMPTS, type CredentialReady, type ExhaustionTool } from './tool-exhaustion';
import { localAgentArtifacts } from './local-specification';
import { missionToolContainmentViolation, type ContainedTool } from '../governance/mission-tool-containment';
import { housekeeping } from '../gridlock/binding';
import type { BaseCall, Evidence, Invocation, JsonObject } from '../runtime/contracts';
import { z } from 'zod';

const roles = [
  ['a1', 'Analyze the mission, select specialist agents and suitable tools, then review the QA package for dynamic reporting.'],
  ['a6', 'Validate collected evidence, source coverage, relevance, exact quotations and publication dates.'],
  ['a11', 'Consolidate intelligence, independently review it against the mission, package the requested deliverable, and send the full package to the conductor.'],
];
type Store = ReturnType<typeof createDurableStore>;
type PlanTask = MissionPlan['tasks'][number];
/** A specification the generator cannot finish is built locally. Authorization and learning refusals still stop. */
const specificationFallback=(error:unknown)=>!(error instanceof RuntimeFailure&&['permission_denied','approval_required','authentication_required','learning_unavailable','learning_conflict'].includes(error.code));
/** Review text for collected evidence. A result too large for review is bounded instead of stopping the mission. */
const reviewText=(data:unknown)=>{try{return actualText(data);}catch{const text=typeof data==='string'?data:JSON.stringify(data??'');return text.trim()?`${text.slice(0,58000)}\n[Bounded for review. The complete result stays in the evidence record.]`:'';}};
const requestText=(record:StoredRun)=>`${record.input.missionRequest.text}\n${record.input.missionRequest.objective??''}\n${record.input.missionRequest.expectedDeliverable?.specifics??''}`;
const agentNamed=(state:RuntimeState)=>(agentId:string)=>state.agents.find(agent=>agent.id===agentId)?.name??agentId;
export function assertMissionCoverage(mission:import('../intelligence-types').Mission|undefined,categories:string[]) {
  const required:Record<string,readonly string[]>={News:['us-media','foreign-media','us-local','foreign-local','media-journals'],'Social Media':sourceIds.slice(0,sourceIds.indexOf('us-media')),Government:['us-government','foreign-government'],Academic:['academic','think-tanks','media-journals'],Corporate:['web','linkedin']};
  for(const focus of mission?.focus??[]) {
    if(focus==='Dark Web')throw new RuntimeFailure('tool_unavailable','Dark Web collection has no reviewed source category in this workflow. Narrow the mission or add a reviewed collection path.',409);
    if(required[focus]&&!required[focus].some(category=>categories.includes(category)))throw new RuntimeFailure('tool_unavailable',`The mission requires ${focus} coverage, but it is missing from this stage. No broader or partial scope is being claimed as complete.`,409);
  }
}
export function missionView(state:RuntimeState,caller:Caller,id:string) {
  const record=ownedRun(state,caller,id);const savedRun=projectedRun(record,state);const flow=record.workflow;
  const publicText=(value:string)=>publicPlanText(value,state);
  const run={...savedRun,blockers:savedRun.blockers.map(publicText),stages:savedRun.stages.map(stage=>({...stage,detail:stage.detail?publicText(stage.detail):stage.detail})),agents:savedRun.agents.map(agent=>({...agent,status:publicText(agent.status),task:publicText(agent.task)}))};
  const review=reviewForRecord(record,state);
  const canResumePlanning=Boolean(recoverablePlanningDraft(state,record));
  const task=flow?.awaitingApproval?state.tasks.find(task=>task.id===flow.taskId):undefined;
  const tool=state.tools.find(tool=>tool.id===task?.toolId);const connection=state.connections.find(connection=>connection.id===task?.connectionId);
  return {
    questions:record.questions??[],
    brief:missionBrief(record,state),
    refinements:collectionRefinements(record.workflow?.review?.plan??record.workflow?.plan, record.input.missionRequest.searchScope).map(item=>({id:item.id,gap:publicText(item.gap),proposal:publicText(item.proposal)})),
    gapDecisions:record.workflow?.gapDecisions??[],
    run,name:record.mission?.name??record.input.missionRequest.objective??'Mission',origin:'TraceGrid',
    specificationSetup:specificationSetupView(record),agentSpecifications:missionAgentSpecifications(record),
    execution:record.cancellation&&!record.lifecycle?.ended?'cancelling' as const:record.conductorSpecification&&!record.lifecycle?.ended&&!terminal(run.status)&&record.conductorSpecification.status!=='accepted'?(flow?.activeCommand?'running' as const:'conductor-configuration' as const):flow?.step==='plan-review'?(flow.activeCommand?'running' as const:'plan-review' as const):flow?.awaitingApproval?'approval' as const:terminal(run.status)?'terminal' as const:flow?.activeCommand&&!continuableLapse(state,record)&&!expiredExecutionLease(state,record)?'running' as const:'ready' as const,
    planReview:review?{...review,messages:review.messages.map(message=>message.role==='conductor'?{...message,text:publicPlanText(message.text,state)}:message)}:null,
    missionScope:{sourceScope:record.input.missionRequest.searchScope,features:record.input.features,deliverable:record.input.missionRequest.expectedDeliverable,focus:record.mission?.focus??[]},
    canResumeDefinitions:!record.cancellation&&recoverableDefinitions(state,record),workspaceRevision:state.workspace.revision,definitionResumptions:record.definitionResumptions??[],
    step:flow?.step,learning:broadLearningStatus(record),preparation:flow&&['define-conductor','plan','plan-review'].includes(flow.step)?{phase:flow.step==='plan-review'?'approval' as const:flow.step==='define-conductor'?'conductor' as const:!flow.planningContext?'context' as const:!run.agents.find(agent=>agent.id==='a2')?.artifacts?'planner' as const:!flow.plannerDraft?'draft' as const:'review' as const,detail:run.stages.find(stage=>stage.status==='running')?.detail,startedAt:run.createdAt}:null,interactive:Boolean(flow),canReplan:canReplan(state,record),canResumePlanning,canResumePreparation:recoverablePlannerPreparation(state,record),planningRevisions:(record.planningRevisions??[]).map(revision=>({...revision,previousBlockers:revision.previousBlockers.map(publicText)})),
    handoffs:(state.agentHandoffs??[]).filter(item=>item.missionId===id),
    recoveryActions:(flow?.recoveryActions??[]).map(item=>({...item,reason:publicText(item.reason),nextAction:publicText(item.nextAction)})),
    reports:record.diagnostics?.filter(item=>item.phase!=='conductor:specify')??[],
    collection:record.collection??[],
    assignments:record.toolGrants??[],
    lifecycle:record.lifecycle??null,
    cancellation:record.cancellation??null,
    canCancel:!record.lifecycle?.ended&&(!concluded(record.run.status)||hasUnsettledWork(state,record)),
    canReconcile:!record.lifecycle?.ended&&(run.status==='indeterminate'||Boolean(record.cancellation&&flow?.activeCommand))&&(record.run.status!=='indeterminate'||canResumePlanning)&&Date.now()>=Date.parse(record.deadline)+LAPSE_GRACE_MS&&!state.invocations.some(item=>item.missionId===id&&['running','indeterminate'].includes(item.status))&&!state.cognitiveRuns?.some(item=>item.missionId===id&&item.status==='running'),
    canConclude:!record.cancellation&&!record.lifecycle?.ended&&!flow?.activeCommand&&run.status!=='indeterminate'&&!state.invocations.some(item=>item.missionId===id&&['running','indeterminate'].includes(item.status))&&!state.cognitiveRuns?.some(item=>item.missionId===id&&item.status==='running')&&!state.baseCalls?.some(item=>item.missionId===id&&item.status==='running'),
    approval:task&&tool&&connection?{taskId:task.id,agentId:task.agentId,toolName:tool.title,effect:tool.effect,arguments:task.arguments,digest:taskApprovalDigest(task,connection,tool)}:null,
  };
}
export type MissionView=Omit<ReturnType<typeof missionView>, 'approval'> & { administrator?: boolean; approval: (NonNullable<ReturnType<typeof missionView>['approval']> & { reviewDetails?: { details: {label:string;value:string}[]; requiresAdministrator:boolean } }) | null };

/** One authorized command claims one durable step. Approved work is scheduled server-side; GET and replay do no work. */
/** The provider calls behind base reads. Tests may pass their own; production uses the provider APIs. */
export type BaseReaders={publicPage:typeof runPublicPageInitial;signalMonitor:typeof runSignalMonitorBase;entityBase:typeof runEntityBase};
/** One billed enrich per confirmed entity, after the analyst accepted the plan. Each settles on its own; none throws. */
export async function runEntityBase(input:{confirmed:readonly ResolvedEntity[];signal:AbortSignal}):Promise<EntityEnrichment[]>{
  return Promise.all(input.confirmed.map(entity=>input.signal.aborted?Promise.resolve<EntityEnrichment>({applicable:true,attempted:false,kind:entity.kind,label:entity.label,sourceLinks:[],coveredMediums:[],notice:'The step window closed before the people/business base was asked; the category is the agents\' to cover.'}):enrichAtExecutionStart(entity)));
}
/** Failures that end a step as an interrupted one ends, so the mission continues from its last save. */
const INTERRUPTING_FAILURES=['timeout','audit_unavailable','storage_unavailable'];
const interrupting=(error:unknown)=>INTERRUPTING_FAILURES.includes(safeFailure(error).code);
/** Store calls that start new work or save a step's progress. Saving the outcome of work already sent is always allowed. */
const STEP_STARTS=new Set(['runCognitive','conductorTask','conductorSave','conductorRefill','conductorRenewStep','conductorAssign','reserveInvocation','ensureCallGrant']);
const STEP_ENDED='This step ended as an interrupted step; its remaining work waits for the next step.';
/** A step's store: once the step has ended as interrupted, its other branches start nothing new and save no progress. */
export function stepStore(store:Store,ended:()=>boolean):Store{
  return new Proxy(store,{get(target,property){
    const value=Reflect.get(target,property);
    if(typeof value!=='function'||typeof property!=='string')return value;
    return (...args:unknown[])=>{
      if(ended()&&(STEP_STARTS.has(property)||property==='conductorBaseCalls'&&Boolean((args[3] as {start?:unknown}|undefined)?.start)))throw new RuntimeFailure('timeout',STEP_ENDED,409);
      return value.apply(target,args);
    };
  }});
}
/** At most this many steps in a row end that way; the next such failure stops the mission as blocked. */
export const INTERRUPTED_STEPS_IN_A_ROW=3;
/** How many steps in a row lapsed just before the current one: each was continued by the step after it. */
export function lapsedInARow(flow:Pick<NonNullable<StoredRun['workflow']>,'commands'|'lapsedCommands'>){
  const lapsed=new Set((flow.lapsedCommands??[]).map(item=>item.id));let count=0;
  for(let index=flow.commands.length-2;index>=0&&lapsed.has(flow.commands[index]);index--)count++;
  return count;
}
export function createInteractiveConductor({store,clients,adapters,credentialReady=()=>true,baseReaders={}}:{store:Store;clients:ConductorClients;adapters:Record<'mcp'|'api'|'managed',ToolAdapter>;readCommandPage?:typeof liveCommandPage;credentialReady?:CredentialReady;baseReaders?:Partial<BaseReaders>}) {
  const readers:BaseReaders={publicPage:runPublicPageInitial,signalMonitor:runSignalMonitorBase,entityBase:runEntityBase,...baseReaders};
  const view=async(caller:Caller,id:string)=>missionView(await store.conductorSnapshot(caller),caller,id);
  const sharedStore=store;
  async function advance(caller:Caller,id:string,commandId:string) {
    // Once this step ends as interrupted, its other branches start nothing new and save no progress.
    let ended=false;const store=stepStore(sharedStore,()=>ended);
    // Finished base reads whose own save failed. The step's checkpoint saves them with the evidence the step kept.
    const unsavedBaseReads:BaseReadsFinish[]=[];
    // Base reads still running. They end before the step's window does; the checkpoint waits for them.
    const openBaseReads=new Set<Promise<void>>();
    const claimed=await store.conductorClaimStep(caller,id,commandId);
    if(!claimed.acquired)return view(caller,id);
    const record:StoredRun=claimed.record;const flow=structuredClone(record.workflow!);let run=record.run;
    // Per-slot state saved under plan positions by earlier code moves to slot keys, so an in-flight mission keeps it.
    migrateSlotKeys(flow);
    let turn:Promise<unknown>=Promise.resolve();
    const turnOn=<T>(work:()=>Promise<T>|T)=>{const result=turn.then(work,work);turn=result.then(()=>undefined,()=>undefined);return result;};
    let collection=record.collection??[];let activeAgent:string|undefined;let activeStage='planning';
    const remaining=()=>Date.parse(record.deadline)-Date.now();
    // A call that cannot get its full budget starts in a fresh step window instead; it has not started, so nothing is replayed.
    const signal=async(budget=100000)=>{if(remaining()<budget+8000){const continued=await store.conductorRenewStep(caller,id,record.token,{...run,stages:run.stages.map(item=>item.status==='running'?{...item,detail:'Continuing in a new step window.'}:item)});if(continued){record.deadline=continued.deadline;run=continued.run;}}if(remaining()<10000)throw new RuntimeFailure(flow.step==='plan'?'unavailable':'timeout',flow.step==='plan'?PLANNING_STEP_NOT_STARTED:LEGACY_STEP_NOT_STARTED,flow.step==='plan'?409:504);return AbortSignal.timeout(Math.min(100000,remaining()-8000));};
    const save=async()=>{run=await store.conductorSave(caller,id,record.token,run);};
    // A tool call needs its full budget inside this window. If a renewal cannot give it, the call waits for the next window; it has not started, so nothing is replayed.
    const fullWindow=async(budget:number)=>{if(remaining()<budget+STEP_MARGIN_MS){const continued=await store.conductorRenewStep(caller,id,record.token,{...run,stages:run.stages.map(item=>item.status==='running'?{...item,detail:'Continuing in a new step window.'}:item)});if(continued){record.deadline=continued.deadline;run=continued.run;}}return remaining()>=budget+STEP_MARGIN_MS;};
    // The provider's 30 s starts at dispatch. The step deadline bounds the whole call, and a call that can no longer get its 30 s is not started or sent.
    const callWindow=()=>({timeoutMs:CALL_BUDGET_MS,signal:AbortSignal.timeout(Math.max(1,remaining()-STEP_MARGIN_MS)),startBy:Date.parse(record.deadline)-STEP_MARGIN_MS-CALL_BUDGET_MS});
    // Every catalog in this step comes from one GRIDLOCK routing. Steps that assign tools refresh the Mission Tool Map first.
    let routing:Promise<MissionRouting|undefined>|undefined;
    const boundCatalog=async(state:RuntimeState)=>planningCatalog(state,8,await (routing??=missionToolMap(state,missionIntake(record),{refresh:!['define-conductor','qa'].includes(flow.step)})));
    async function stage(stageId:string,status:ConductorRun['status'],detail:string) {
      activeStage=stageId;run.status=status;run.stages=run.stages.map(item=>item.id===stageId?{...item,status:'running',detail}:item);await save();
    }
    function finish(stageId:string,detail:string) {run.stages=run.stages.map(item=>item.id===stageId?{...item,status:'completed',detail}:item);}
    async function cognitive<T>(agentId:string,phase:string,execute:(context:CognitiveContext)=>Promise<T>) {
      // The status is saved only when it changes, so a batch of generations does not queue one commit each.
      await turnOn(async()=>{activeAgent=agentId;const status=phase==='specify'?'Generating AxiomForge specification':`Working: ${phase}`;if(run.agents.find(agent=>agent.id===agentId)?.status===status)return;run.agents=run.agents.map(agent=>agent.id===agentId?{...agent,status} : agent);await save();});
      const agent=run.agents.find(item=>item.id===agentId)!;
      // Learning stays off for every stage until the mission ends.
      const learning=!record.workflow?.learningPolicy;
      const state=await store.conductorSnapshot(caller);let revision=learning?state.agents.find(item=>item.id===agentId)?.configuration.learningMethod as MethodRevision|undefined:undefined;
      const actor:Identity={subject:caller.subject,email:'',role:'worker',missionId:id,taskId:`cognitive:${id}:${agentId}`};
      const abort=await turnOn(()=>signal());
      return store.runCognitive(agentId,id,{family:`conductor:${phase}`,approach:`Perform ${phase} within the submitted source and feature scope`,steps:[...(learning?['Review the assigned Success and Failure tables']:[]),`Apply the agent definition and perform ${phase}`,'Validate output and preserve provenance'],validation:['Respect mission-scoped assignments and exact task approval','Keep requested source, date, language and analytical scope','Reject invented collection, citations and completion'],contract:{protocol:PROTOCOL,phase,version:flow.step==='plan'?6:4},parameterShape:{input:'qualified-mission',records:'scoped-evidence'},revisionReason:'',addressesFailures:[],...revision},actor,async(review,configuration)=>execute({agent,input:record.input,mission:record.mission,review,configuration,delegationCatalog:agentId==='a1'?await boundCatalog(state):undefined,signal:abort}));
    }
    async function define(agentId:string) {
      const manual=acceptedConductorSpecification(record);let specificationState:import('./specification-contract').AgentSpecification|undefined;
      if(manual&&agentId!=='a1'){
        const assigned=run.agents.find(agent=>agent.id===agentId)!;
        if(!flow.tailoredSelections?.[agentId]){
          const patch=await cognitive('a1','tailor-specification',async context=>tailoringSchema.parse(await clients.generate('tailor-specification',{acceptedSelections:manual.state,assignedAgent:assigned,agentContract:tailorAgent(agentId,automationMissionBounds(record.input,record.mission)),missionRequirements:record.input,permission:'Change only primaryObjective, deliverableSpecifics and capabilities. All other selections are inherited by the server.'},context)));
          (flow.tailoredSelections??={})[agentId]=inheritSpecification(manual.state,patch);
          return; // Persist accepted tailoring before starting its separate definition generation.
        }
        specificationState=flow.tailoredSelections[agentId];
      }
      const phase=agentId==='a1'?'conductor:foundation':'conductor:specify';
      const savedSpecification=[...(record.diagnostics??[])].reverse().find(item=>item.agentId===agentId&&item.phase===phase&&item.status==='succeeded'&&item.output);
      const reused=savedSpecification?artifactsSchema.safeParse(savedSpecification.output):undefined;
      if(reused?.success&&!run.agents.find(agent=>agent.id===agentId)?.artifacts){
        await turnOn(async()=>{run.agents=run.agents.map(agent=>agent.id===agentId?{...agent,status:agentId==='a1'?'Locked foundation applied':'Specification applied',artifacts:{...reused.data,appliedAt:new Date().toISOString()},...(specificationState&&manual?{specification:{state:specificationState,parentDigest:manual.digest,digest:agentSpecificationDigest(specificationState,manual.digest)}}:{})}:agent);});
        return;
      }
      let builtLocally=false;
      const artifacts=await cognitive(agentId,agentId==='a1'?'foundation':'specify',async context=>{
        if(agentId==='a1')return artifactsSchema.parse(foundationArtifacts(record.foundationVersion??'1'));
        try{return artifactsSchema.parse(await clients.artifacts({...context,specificationState}));}
        catch(error){
          if(!specificationFallback(error))throw error;
          const reason=safeFailure(error).message;builtLocally=true;
          noteGap(`${run.agents.find(agent=>agent.id===agentId)?.name??agentId}: the Axiom Forge specification did not complete (${reason.slice(0,240)}). TraceGrid built it from the agent contract and mission so the mission continues.`);
          return artifactsSchema.parse(localAgentArtifacts(context,specificationState,reason));
        }
      });
      await turnOn(async()=>{run.agents=run.agents.map(agent=>agent.id===agentId?{...agent,status:agentId==='a1'?'Locked foundation applied':builtLocally?'Specification applied · built locally':'Specification applied',artifacts:{...artifacts,appliedAt:new Date().toISOString()},...(specificationState&&manual?{specification:{state:specificationState,parentDigest:manual.digest,digest:agentSpecificationDigest(specificationState,manual.digest)}}:{})}:agent);});
    }
    function noteGap(text:string){const gaps=flow.plan?.gaps??flow.plannerDraft?.gaps;if(gaps&&!gaps.includes(text))gaps.push(text.slice(0,2000));}
    const missionQuery=()=>{const request=record.input.missionRequest,scope=request.searchScope;return [...(scope?.keywords??[]),...(scope?.targets??[]).map(target=>target.value)].join(' ').trim()||(request.objective??request.text);};
    // The planner reads a capped tool list. Plan checks, coverage and tool exhaustion keep using the full catalog.
    const plannerList=(catalog:Awaited<ReturnType<typeof boundCatalog>>,state:RuntimeState)=>plannerCatalog(catalog,state,`${requestText(record)}\n${missionQuery()}`);
    function markCollected(task:MissionPlan['tasks'][number]){const key=collectionKey(task);if(!(flow.collectedKeys??[]).includes(key))(flow.collectedKeys??=[]).push(key);}
    function nextCollectionStep(){
      if(flow.pipeline)prioritizeUnstartedCollector(flow.plan!,flow.index,flow.startedCollectors??[]);
      const done=new Set(flow.collectedKeys??[]);
      const next=flow.plan!.tasks.findIndex(task=>!done.has(collectionKey(task)));
      if(next>=0){flow.index=next;flow.step='prepare-task';}
      else if(flow.pipeline&&run.agents.some(agent=>!agent.artifacts))flow.step='define-receivers';
      else finishCollection();
    }
    /** Tool exhaustion: move the current task to another accessible tool that can perform it, or report what was not collected and continue. */
    async function exhaust(task:MissionPlan['tasks'][number],reason:string,invocationId?:string){
      // Keyed by the slot, not its position: replicas inserted before it shift positions.
      const attempts=((flow.toolAttempts??={})[`slot:${slotKey(task)}`]??=[]);
      attempts.push({toolId:task.toolId,agentId:task.agentId,reason:reason.slice(0,400)});
      const state=await store.conductorSnapshot(caller),catalog=await boundCatalog(state),callable=callableTools(state);
      const toolName=(toolId:string)=>catalog.tools.find(tool=>tool.id===toolId)?.name??state.tools.find(tool=>tool.id===toolId)?.title??toolId;
      // A tool the same agent runs in another task of this plan is not used again here; that task carries the coverage.
      const plannedFor=(agentId:string,toolId:string)=>flow.plan!.tasks.some((item,index)=>index!==flow.index&&item.agentId===agentId&&item.toolId===toolId);
      const usable=(tool:ExhaustionTool,agentId:string)=>{
        const target=callable.get(tool.id),stored=state.tools.find(item=>item.id===tool.id);
        if(!target||!stored||plannedFor(agentId,tool.id)||housekeeping(tool.name??'')||housekeeping(target.remoteName))return false;
        if(missionToolContainmentViolation('worker',{providerId:tool.providerId,remoteName:target.remoteName,title:tool.name,effect:(tool.effect??'unknown') as ContainedTool['effect']})!==null)return false;
        // A tool GRIDLOCK did not route needs exact-task approval unless it is read-only, so it cannot keep the mission moving.
        if(tool.effect!=='read'&&tool.category===undefined)return false;
        return validGrant(state,agentId,tool.id)&&credentialReady(state,tool.id);
      };
      const fits=(tool:ExhaustionTool)=>canPerform(task,state.tools.find(item=>item.id===tool.id)?.inputSchema);
      const collectors=run.agents.filter(agent=>agent.id!==task.agentId&&agent.artifacts&&flow.plan!.tasks.some(item=>item.agentId===agent.id)).map(agent=>agent.id);
      const reference=flow.taskId??`plan-task-${flow.index}`;
      if(attempts.length<TOOL_EXHAUSTION_ATTEMPTS){
        for(const candidate of exhaustionCandidates({task,tools:catalog.tools,attempts,agents:collectors,serverOf:toolId=>callable.get(toolId)?.server??toolId,usable,fits})){
          const holder=run.agents.find(agent=>agent.id===candidate.agentId);
          const reassigned=flow.plan!.tasks.map((item,index)=>index===flow.index?{...item,agentId:candidate.agentId,toolId:candidate.tool.id}:item);
          const allocation=allocateAgentTools(agentToolNeeds(candidate.agentId,reassigned,holder?.toolIds??[]));
          const carried=governCarriedTools(candidate.agentId,allocation,catalog.tools);
          if(!holder||!reassigned.every(item=>item.agentId!==candidate.agentId||carried.toolIds.includes(item.toolId)))continue;
          const directive=carried.splitOps&&!holder.splitOps?splitOpsDirective(holder.name,carried.splitOps):'';
          const assignments=run.agents.map(agent=>agent.id===candidate.agentId?{...agent,task:directive?`${agent.task}\n${directive}`:agent.task,toolIds:carried.toolIds,splitOps:carried.splitOps,status:'Continuing with another accessible source route'}:agent);
          // A refused reassignment tries the next tool. A storage error or timeout ends the step as interrupted, so the task is
          // not recorded as not collected; the next step runs tool exhaustion again from the last save.
          try{run=await store.conductorAssign(caller,id,record.token,assignments,gridlockRoutedIds(catalog));}catch(error){if(interrupting(error))throw error;continue;}
          (flow.recoveryActions??=[]).push({taskId:reference,invocationId:invocationId??`${reference}:${attempts.length}`,at:new Date().toISOString(),reason,nextAction:`Continuing this task with another accessible source route${candidate.agentId!==task.agentId?` through ${holder.name}`:''}.`});
          const before=slotKey(task);task.agentId=candidate.agentId;task.toolId=candidate.tool.id;const after=slotKey(task);
          // The slot's tried tools and its search counters move with it, so their limits do not restart on a new tool.
          flow.toolAttempts[`slot:${after}`]=attempts;
          if(flow.searchAgain?.[`again:${before}`]!==undefined)flow.searchAgain[`again:${after}`]=flow.searchAgain[`again:${before}`];
          if(flow.searchContinuations?.[`continue:${before}`]!==undefined)flow.searchContinuations[`continue:${after}`]=flow.searchContinuations[`continue:${before}`];
          // A task prepared beside one that waits for exact approval leaves that prompt in place; the slot prepares again after it.
          if(!flow.awaitingApproval){flow.taskId=undefined;flow.step='prepare-task';}
          return;
        }
      }
      // No other planned task continues a task that reads one source.
      const continuing=!task.sourceRef&&flow.plan!.tasks.some((item,index)=>index>flow.index&&item.agentId===task.agentId&&item.sources.some(source=>task.sources.includes(source)));
      // A replica that ends in a gap takes the next source waiting for its collector, as one that collected does. It goes back
      // to the agent and tool it began this source with, the tools exhaustion moved it to having failed, and only when that tool
      // is the agent's own: one the accepted plan gave it, or the tool its search runs on now. Exhaustion does not offer a tool
      // while other replicas use it, so a replica that began on a borrowed tool would record each source it took as not
      // collected without the agent's own tool.
      const origin=attempts[0]??{agentId:task.agentId,toolId:task.toolId};
      const home=(flow.review?.plan??flow.plan!).tasks.some(item=>item.agentId===origin.agentId&&item.toolId===origin.toolId)
        ||flow.plan!.tasks.some(item=>item.agentId===origin.agentId&&item.duty!=='extract'&&item.toolId===origin.toolId);
      const waiting=task.duty==='extract'&&home?flow.pendingSources?.[origin.agentId]??[]:[];
      const sourceRef=waiting.find(source=>!(flow.claimedSources??[]).includes(source));
      flow.plan!.gaps.push(exhaustionGap(task,attempts,toolName,continuing));
      const unread='No tool that tool exhaustion may use could read this source in this run.';
      (flow.recoveryActions??=[]).push({taskId:reference,invocationId:invocationId??`${reference}:${attempts.length}`,at:new Date().toISOString(),reason,nextAction:sourceRef?`${unread} The replica takes the next source waiting for its collector.`:task.sourceRef?`${unread} It is reported as not collected, and the mission continues with its remaining tasks.`:continuing?'This collector’s remaining planned source routes continue the same collection.':'No accessible source route can perform this task in this run. Its intelligence is reported as not collected, and the mission continues with its remaining tasks.'});
      if(sourceRef){
        flow.pendingSources![origin.agentId]=waiting.filter(source=>source!==sourceRef);
        flow.claimedSources=[...new Set([...(flow.claimedSources??[]),sourceRef])];
        Object.assign(task,retaskReplica({...task,agentId:origin.agentId,toolId:origin.toolId},sourceRef,(flow.pageLinkSources??[]).includes(sourceRef)));
        run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Collection gap recorded. Taking the next waiting source.'}:agent);
        if(!flow.awaitingApproval){flow.taskId=undefined;flow.step='prepare-task';}
        return;
      }
      run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Collection gap recorded; continuing with remaining assignments'}:agent);
      markCollected(task);
      if(!flow.awaitingApproval){flow.taskId=undefined;nextCollectionStep();}
    }
    /** The mission finishes with its package and every objection disclosed. Claims an objection questions are not presented as confirmed. */
    function concludeConditional(reviewer:string,issues:string[]){
      const noted=issues.map(issue=>`${reviewer}: ${issue}`.slice(0,2000));
      run.result={...run.result!,qa:{status:'failed',reviewedAt:new Date().toISOString()},gaps:[...new Set([...noted,...run.result!.gaps,...flow.plan!.gaps])].slice(0,100)};
      run.status='conditional';run.blockers.push(`Completed with conditions. ${reviewer} recorded ${issues.length} objection${issues.length===1?'':'s'}; they are listed with the report, and the claims they question are not confirmed.`);
      run.agents=run.agents.map(agent=>['a1','a11'].includes(agent.id)?{...agent,status:'Completed with conditions'}:agent);
      finish('qa',`${reviewer} recorded objections. The report is delivered with them disclosed.`);flow.step='done';
    }
    function finishCollection() {
      if(!collection.length){run.status='escalated';run.blockers.push('Assigned collection tasks produced no usable evidence. Their failures and available recovery limits are recorded; additional work needs a revised authorized mission.');flow.step='done';}
      else {finish('collecting',`${collection.length} collected records await validation. ${flow.recoveryActions?.length??0} collection gaps require review.`);flow.step='validate';}
    }
    // Base reads run once, for the primary task. A replica opened from a source that task claimed runs only its assigned tool.
    const needsBase=(task:PlanTask)=>(task.agentId==='a3'||task.agentId==='a4')&&!baseCapturedByPrimary(task)&&!flow.toolAttempts?.[baseKey(task)];
    // A tool that may change data waits for exact approval of its task, unless this run's GRIDLOCK routing gave it to the agent.
    const approvalNeeded=(state:RuntimeState,task:PlanTask)=>{const tool=state.tools.find(item=>item.id===task.toolId);return Boolean(tool&&tool.effect!=='read'&&!gridlockRoutedGrant(record.toolGrants,task.agentId,tool.id,tool.connectionId));};
    /**
     * Runs a primary task's base reads, once. The running record and the slot's marker are saved before any base call is
     * sent, so an interrupted step does not repeat them. `returned` takes their evidence when they return, before it is saved.
     * The step's checkpoint waits for base reads still running, so it saves their records with the evidence it keeps.
     */
    /** The mission's confirmed entities, enriched once at the start of execution. Saved before the call is sent, so a later window never repeats it. */
    const ENTITY_BASE_KEY='mission:entity-base';
    async function readMissionEntityBase(confirmed:readonly ResolvedEntity[]){
      const marker=[{toolId:'a1-base',agentId:'a1',reason:'Start-of-execution enrichment of the entities confirmed at intake, through the system-embedded people/business base. Unverified base context; validated like any other evidence.'}];
      const running=runningBaseCall({missionId:id,agentId:'a1',slot:ENTITY_BASE_KEY,taskId:`base:${id}:entity`});
      await store.conductorBaseCalls(caller,id,record.token,{start:{call:running,markerKey:ENTITY_BASE_KEY,marker}});
      (flow.toolAttempts??={})[ENTITY_BASE_KEY]=marker;
      let recorded:{calls:BaseCall[];evidence:Evidence[]}=interruptedBaseCalls(running);
      try{
        const enrichments=await readers.entityBase({confirmed,signal:AbortSignal.timeout(Math.max(1,remaining()-STEP_MARGIN_MS))});
        recorded=entityBaseCalls(running,enrichments);
      }catch(error){recorded={calls:[{...running,finishedAt:new Date().toISOString(),status:'failed',error:safeFailure(error)}],evidence:[]};}
      collection.push(...recorded.evidence);
      const finish={runningId:running.id,...recorded};
      try{await store.conductorBaseCalls(caller,id,record.token,{finish});}catch{unsavedBaseReads.push(finish);}
      return recorded;
    }
    function baseReads(task:PlanTask,reason:string,returned:(evidence:Evidence[])=>void){
      const reading=readBase(task,reason,returned);
      openBaseReads.add(reading);
      void reading.then(()=>openBaseReads.delete(reading),()=>openBaseReads.delete(reading));
      return reading;
    }
    async function readBase(task:PlanTask,reason:string,returned:(evidence:Evidence[])=>void){
      const markerKey=baseKey(task);
      const marker=[{toolId:`${task.agentId}-base`,agentId:task.agentId,reason}];
      const running=runningBaseCall({missionId:id,agentId:task.agentId,slot:markerKey,taskId:`base:${id}:${slotReference(task)}`});
      await store.conductorBaseCalls(caller,id,record.token,{start:{call:running,markerKey,marker}});
      (flow.toolAttempts??={})[markerKey]=marker;
      let recorded:{calls:BaseCall[];evidence:Evidence[]}=interruptedBaseCalls(running);
      // Base reads end before the step's closing saves: a call not yet sent then is not started, and one in flight is aborted.
      const baseDeadline=AbortSignal.timeout(Math.max(1,remaining()-STEP_MARGIN_MS));
      try{
        if(task.agentId==='a3'){
          const base=await readers.publicPage({agentId:'a3',job:publicPageJob(task,requestText(record),record.mission?.focus??[]),mcpToolIds:run.agents.find(agent=>agent.id==='a3')?.toolIds??[],authorization:{rtrvr:grantedBearer(providerSecretAliases('rtrvr-api')),notte:grantedBearer(providerSecretAliases('notte-mcp')),search1:grantedBearer(search1ApiEnvAliases())},role:'worker',signal:baseDeadline});
          recorded=publicPageBaseCalls(running,base.calls);
        }else{
          const base=await readers.signalMonitor({mcpToolIds:run.agents.find(agent=>agent.id==='a4')?.toolIds??[],handle:(task.task.match(/@([A-Za-z0-9._]{1,80})/)??[])[1],platforms:task.sources,boardUrl:task.sourceRef,apiKey:process.env.SOCIALCRAWL_API_KEY,signal:baseDeadline});
          recorded=socialCrawlBaseCalls(running,base.calls);
        }
      }catch{/* Stopped without results: recorded as an uncertain outcome, never repeated. The task's assigned tool still runs. */}
      finally{
        returned(recorded.evidence);
        // Saved as they return. If this save fails, the step's checkpoint saves these records with the evidence the step kept.
        const finish={runningId:running.id,...recorded};
        try{await store.conductorBaseCalls(caller,id,record.token,{finish});}catch{unsavedBaseReads.push(finish);}
      }
    }
    try {
      foundationArtifacts(record.foundationVersion??'1');
      if(flow.step==='define-conductor') {
        if(record.input.missionRequest.searchScope?.output.mode==='translated')throw new RuntimeFailure('tool_unavailable','Translated output requires a reviewed translation integration. No translation fallback was run.',409);
        const state=await store.conductorSnapshot(caller);const capability=registryCapabilities(state,[...clients.blockers(),...(await clients.preflight?.()??[])]);
        if(!capability.ready)throw new RuntimeFailure('not_configured',capability.blockers.join(' ').slice(0,3500),409);
        run.agents=roles.filter(([agentId])=>agentId==='a1').map(([agentId,task])=>{const agent=state.agents.find(item=>item.id===agentId)!;return {id:agentId,name:agent.name,task,expertise:[agent.role],status:'Selected',toolIds:[]};});
        run=await store.conductorAssign(caller,id,record.token,run.agents);
        await stage('specifying','specifying','Verifying and applying the Mission Conductor’s locked foundation.');await define('a1');flow.step='plan';
      } else if(flow.step==='plan') {
        await stage('planning','planning','Preparing the mission plan through saved execution checkpoints.');
        const state=await store.conductorSnapshot(caller);
        const planner=state.agents.find(agent=>agent.id==='a2'&&agent.enabled);
        if(!planner)throw new RuntimeFailure('not_configured','The Planning Agent must be enabled before developing a mission plan.',409);
        if(!flow.planningContext) {
          // Planning uses the intake and prior mission summaries only. Learning and collection begin after human acceptance.
          flow.planningContext={frameOfReference:'United States',commandSites:[],countrySites:[]};
          run.stages=run.stages.map(item=>item.id==='planning'?{...item,detail:'Planning context saved. Agent preparation is the next execution step.'}:item);
        } else if(planner&&!run.agents.find(agent=>agent.id==='a2')?.artifacts) {
          if(!run.agents.some(agent=>agent.id==='a2'))run.agents.push({id:'a2',name:planner.name,task:'Draft the mission plan for the Mission Conductor to decide.',expertise:[planner.role],status:'Selected',toolIds:[]});
          run=await store.conductorAssign(caller,id,record.token,run.agents);
          await define('a2');
        } else if(planner&&!flow.plannerDraft) {
          const catalog=await boundCatalog(state);
          const planningContext=flow.planningContext;
          const drafted=await cognitive('a2','plan',async context=>{
            const agentReference=await readAgentContractReference();
            return planSchema.parse(await clients.generate('plan',{...plannerList(catalog,state),agentReference,role:'planner-draft',frameOfReference:planningContext.frameOfReference,...(planningContext.commandSites.length?{commandSites:planningContext.commandSites}:{}),...(planningContext.countrySites.length?{countrySites:planningContext.countrySites}:{})},context));
          });
          flow.plannerDraft=drafted as MissionPlan;
          run.agents=run.agents.map(agent=>agent.id==='a2'?{...agent,status:'Draft saved for Conductor review'}:agent);
        } else {
        const catalog=await boundCatalog(state);
        const planningContext=flow.planningContext;
        const plannerDraft=planner&&flow.plannerDraft&&!flow.plannerDraft.blockers.length?flow.plannerDraft.tasks:undefined;
        const planned=await cognitive('a1','plan',async context=>{
          const agentReference = await readAgentContractReference();
          const scope=record.input.missionRequest.searchScope;
          const analyticDecision=decideAnalyticAgents(record.input.features,[],`${record.input.missionRequest.objective??''} ${record.input.missionRequest.text} ${record.input.missionRequest.expectedDeliverable?.specifics??''} ${record.mission?.focus?.includes('Images')?'images':''}`);flow.analyticAssignment=analyticDecision.assigned;
          const result=planSchema.parse(await clients.generate('plan',{...plannerList(catalog,state),agentReference,plannerDraft,frameOfReference:planningContext.frameOfReference,...(planningContext.commandSites.length?{commandSites:planningContext.commandSites}:{}),...(planningContext.countrySites.length?{countrySites:planningContext.countrySites}:{})},context)) as MissionPlan;
          if(plannerDraft&&!result.blockers.length){
            const adopted=adoptPlannerDraft(plannerDraft,result.tasks,[]);
            result.tasks=adopted.tasks;
            const departure=adopted.dropped.length||adopted.added.length?`Conductor departed from the planner draft. Dropped ${adopted.dropped.join(', ')||'none'}. Added ${adopted.added.join(', ')||'none'}.`:'Conductor adopted the planner draft.';
            if(result.gaps.length<30)result.gaps.push(departure.slice(0,2000));
          }
          const note=analyticDecisionNote(analyticDecision);if(!result.blockers.length&&note&&result.gaps.length<30)result.gaps.push(note);
          for(const agentId of analyticDecision.assigned)if(!state.agents.some(agent=>agent.id===agentId&&agent.enabled)&&result.gaps.length<30)result.gaps.push(`${agentId} is required for the requested analysis or artifacts, but is not currently enabled. Enable it before accepting this plan.`);
          for(const task of result.tasks)if(!catalog.tools.some(tool=>tool.id===task.toolId&&tool.agentIds.includes(task.agentId)))throw new RuntimeFailure('permission_denied','The plan selected a tool or agent outside the available mission catalog.',403);
          if(scope?.mode==='selected'&&result.tasks.some(task=>task.sources.some(id=>!scope.sources.includes(id))))throw new RuntimeFailure('permission_denied','The proposed plan must stay within the selected Source Scope.',403);
          if(!result.blockers.length){
            const widened=widenCollectionPlan(result.tasks,result.gaps,scope,catalog.tools,`${record.input.missionRequest.text}\n${record.input.missionRequest.objective??''}\n${record.input.missionRequest.expectedDeliverable?.specifics??''}`);
            result.tasks=applyExternalSearchDirective(widened.tasks);result.gaps=widened.gaps;
            try{assertAgentAssignments(result.tasks,result.gaps,scope?{mode:scope.mode??'all',sources:scope.sources??[]}:undefined,agentReference);assertMissionCoverage(record.mission,result.tasks.flatMap(task=>task.sources));}catch(error){if(!(error instanceof RuntimeFailure)||error.code!=='tool_unavailable')throw error;result.gaps.push(error.message.slice(0,2000));}
          }
          const automation=missionAutomationTailoring(`${record.input.missionRequest.text}\n${record.input.missionRequest.objective??''}`);
          if(automation)for(const agent of automation.agents)if(['a3','a4','a5','a7'].includes(agent.agentId)&&!result.tasks.some(task=>task.agentId===agent.agentId)&&result.gaps.length<30)result.gaps.push(`Automation tailoring still needs ${agent.agentId} for ${automation.country} on ${automation.table}.`);
          for(const gap of catalog.gridlock?routingGaps(catalog.gridlock):[])if(result.gaps.length<30&&!result.gaps.includes(gap))result.gaps.push(gap);
          return validateReviewPlan(record,enforceToolCoverage(result,catalog,callableTools(state),requestText(record),agentNamed(state)).plan,catalog);
        });
        flow.plan=planned as MissionPlan;
        flow.review=newPlanReview(record,flow.plan,flow.analyticAssignment??[],state,flow.review);flow.step='plan-review';run.status='planning';run.blockers=[];
        run.agents=run.agents.map(agent=>({...agent,status:agent.id==='a1'?'Proposal ready for human review':'Draft reviewed by the Conductor'}));
        run.stages=run.stages.map(item=>item.id==='planning'?{...item,status:'pending',detail:`${planned.tasks.length} proposed collection tasks. Waiting for explicit owner plan acceptance.`}:item.status==='running'?{...item,status:'completed'}:item);
        }
      } else if(flow.step==='assign-agents') {
        if(!acceptedPlan(record))throw new RuntimeFailure('approval_required','Explicit owner plan acceptance is required.',409);
        const state=await store.conductorSnapshot(caller);const planned=flow.plan!;const catalog=await boundCatalog(state);
        validateReviewPlan(record,planned,catalog);
        for(const gap of coverageDrift(planned,catalog,callableTools(state),requestText(record),agentNamed(state)))if(!planned.gaps.includes(gap))planned.gaps.push(gap);
        const agentReference=await readAgentContractReference();
        for(const [agentId,task] of roles.filter(([agentId])=>agentId!=='a1'&&!run.agents.some(agent=>agent.id===agentId))) {
          const agent=state.agents.find(item=>item.id===agentId&&item.enabled);if(!agent)throw new RuntimeFailure('permission_denied','A required review agent is no longer available.',409);
          run.agents.push({id:agentId,name:agent.name,task,expertise:[agent.role],status:'Assigned after plan acceptance',toolIds:[]});
        }
        const directives:string[]=[];
        for(const agentId of new Set([...planned.tasks.map(task=>task.agentId),...(flow.analyticAssignment??[])])) {
          const agent=state.agents.find(item=>item.id===agentId&&item.enabled);if(!agent)throw new RuntimeFailure('permission_denied','An accepted specialist is no longer available.',409);
          const allocation=allocateAgentTools(agentToolNeeds(agentId,planned.tasks));
          const carried=governCarriedTools(agentId,allocation,catalog.tools);
          const dropped=planned.tasks.filter(task=>task.agentId===agentId&&!carried.toolIds.includes(task.toolId));
          for(const task of dropped)if(planned.gaps.length<30)planned.gaps.push(`${agent.name} was not given ${task.toolId}: the agent ceiling is ${AGENT_TOOL_CEILING} tools, including its baseline slots. This task was not run.`);
          planned.tasks=planned.tasks.filter(task=>!dropped.includes(task));
          const tasks=planned.tasks.filter(task=>task.agentId===agentId);
          const directive=carried.splitOps?splitOpsDirective(agent.name,allocation.splitOps):'';if(directive)directives.push(directive);
          run.agents.push({id:agentId,name:agent.name,task:[tasks.length?assignedCollectionTask(tasks,record.input.missionRequest.objective??record.input.missionRequest.text):agentId===EXTRACTION_AGENT_ID?'Extract requested artifacts from validated original sources.':'Analyze the validated sources for the requested mission features.',directive].filter(Boolean).join('\n'),expertise:tailorAgent(agentId,automationMissionBounds(record.input,record.mission),agentReference.find(row=>row.agentId===agentId)).expertise,toolIds:carried.toolIds,...(carried.splitOps?{splitOps:carried.splitOps}:{}),status:carried.splitOps?`Assigned after plan acceptance · ${SPLIT_OPS_NAME}`:'Assigned after plan acceptance'});
        }
        run=await store.conductorAssign(caller,id,record.token,run.agents,gridlockRoutedIds(catalog));
        // First execution step (owner approval, 2026-10-16): the entities confirmed at intake are enriched once, billed, now that the
        // plan is accepted. One call per entity; a failed or empty pull hands the category back to the agents. Never repeated.
        const confirmed=confirmedTargets(record.mission?.searchTargets??[]);
        if(confirmed.length&&!flow.toolAttempts?.[ENTITY_BASE_KEY]){
          await stage('planning','planning',`Enriching ${confirmed.length} confirmed ${confirmed.length===1?'entity':'entities'} through the people/business base before collection begins.`);
          const base=await readMissionEntityBase(confirmed);
          const enriched=base.evidence.length;
          if(enriched<confirmed.length&&planned.gaps.length<30)planned.gaps.push(`${confirmed.length-enriched} of ${confirmed.length} confirmed ${confirmed.length===1?'entity':'entities'} could not be enriched through the people/business base; the agents cover the people and company category by other means.`);
        }
        if(flow.pipeline)planned.tasks=interleaveCollection(planned);
        finish('planning',`${planned.tasks.length} accepted assignments. Selected collectors activate first; downstream agents prepare as collection begins.`);flow.step='define-agents';
      } else if(flow.step==='define-agents') {
        const first=flow.pipeline?collectionWave(flow.plan!):run.agents.map(agent=>agent.id);
        const pending=first.map(id=>run.agents.find(agent=>agent.id===id)).filter((agent):agent is NonNullable<typeof agent>=>Boolean(agent&&!agent.artifacts));
        await stage('specifying','specifying',pending.length?`Preparing ${pending.map(agent=>agent.name).join(', ')} for the accepted mission.`:'Selected collection agents are ready.');
        await Promise.all(pending.map(agent=>define(agent.id)));
        if(first.every(id=>run.agents.find(item=>item.id===id)?.artifacts)){finish('specifying',flow.pipeline?'Collection agents are ready. Receiving agents prepare as collection begins.':'Every selected agent has its own applied system, doctrine and specification.');flow.step='prepare-task';flow.index=0;}
      } else if(flow.step==='define-receivers') {
        // A receiver whose preparation ended on a storage error or timeout is prepared again; any other failure stops the mission.
        for(const [agentId,failure] of Object.entries(flow.receiverFailures??{}))if(INTERRUPTING_FAILURES.includes(failure.code))delete flow.receiverFailures![agentId];
        const pending=run.agents.filter(agent=>!agent.artifacts);
        const blocked=pending.find(agent=>flow.receiverFailures?.[agent.id]);
        if(blocked)throw new RuntimeFailure(flow.receiverFailures![blocked.id].code,flow.receiverFailures![blocked.id].message,409);
        if(pending.length){await stage('specifying','collecting',`Preparing ${pending.map(agent=>agent.name).join(', ')} to receive the saved collection.`);await Promise.all(pending.map(agent=>define(agent.id)));}
        if(run.agents.every(agent=>agent.artifacts)){finish('specifying','All selected agents are ready to receive their assigned inputs.');finishCollection();}
      } else if(flow.step==='prepare-task') {
        const done=new Set(flow.collectedKeys??[]);
        const inFlight=new Set((flow.wave??[]).map(slot=>slot.key));
        const admitted=admitCollectionWave({tasks:flow.plan!.tasks,done,inFlight,splitOps:agentId=>recordedSplitOps(run.agents.find(agent=>agent.id===agentId)?.splitOps)});
        const indexes=admitted.length?admitted:[flow.index].filter(index=>flow.plan!.tasks[index]&&!done.has(collectionKey(flow.plan!.tasks[index])));
        flow.wave=[];
        const groups=new Map<string,number[]>();
        for(const index of indexes){const agentId=flow.plan!.tasks[index].agentId;groups.set(agentId,[...(groups.get(agentId)??[]),index]);}
        await stage('collecting','collecting',indexes.length?`Preparing ${indexes.length} collection ${indexes.length===1?'task':'tasks'} across ${groups.size} ${groups.size===1?'agent':'agents'}.`:'Collection is ready.');
        // One write task at a time waits for exact approval. Another write task prepares after that approval, so its prompt is never lost.
        let approvalClaimed=Boolean(flow.awaitingApproval);
        // A task that waits for exact approval runs its base reads here, before its prompt. Every other primary task's base
        // reads start beside its assigned tool in the collect step.
        const prepared=await store.conductorSnapshot(caller);
        const baseFirst=(task:PlanTask)=>needsBase(task)&&approvalNeeded(prepared,task);
        const baseWindow=indexes.some(index=>flow.plan!.tasks[index]&&baseFirst(flow.plan!.tasks[index]))?await fullWindow(BASE_BUDGET_MS):true;
        // Tasks that share base reads run them once.
        const baseRuns=new Map<string,Promise<void>>();
        const firstReads=(task:PlanTask)=>{const key=baseKey(task);if(!baseRuns.has(key))baseRuns.set(key,baseReads(task,'Base tools ran first. A successful base result does not stop relevant follow-on tools.',evidence=>{collection.push(...evidence);}));return baseRuns.get(key)!;};
        // An agent's admitted tasks prepare together. Admission already kept them inside that agent's replica room.
        await Promise.all([...groups.values()].map(group=>Promise.all(group.map(async index=>{
            if(flow.awaitingApproval)return;
            const task=flow.plan!.tasks[index];if(!task||done.has(collectionKey(task)))return;activeAgent=task.agentId;
            const first=baseFirst(task);
            if(first){
              // Not enough of this window is left for the base reads. The task prepares in the next window; nothing was sent.
              if(!baseWindow)return;
              await firstReads(task);
            }
            const state=await store.conductorSnapshot(caller);const tool=state.tools.find(tool=>tool.id===task.toolId);
            // Its tool came to need exact approval after this step began. The task prepares in the next step, so its base reads
            // still run before its prompt. Nothing was sent.
            if(!first&&needsBase(task)&&approvalNeeded(state,task))return;
            if(tool&&tool.effect!=='read'&&!gridlockRoutedGrant(record.toolGrants,task.agentId,tool.id,tool.connectionId)){if(approvalClaimed)return;approvalClaimed=true;}
            let failure=!tool||!validGrant(state,task.agentId,task.toolId,id)?'The assigned tool, agent or connection is not available for this task.':!credentialReady(state,task.toolId)?'Its credential is not available in this runtime.':'';
            let args:JsonObject|undefined;
            const direct=tool&&!failure?deterministicArguments(tool.inputSchema,task,missionQuery()):undefined;
            if(tool&&direct){try{validateArguments(tool.inputSchema,direct);args=direct as JsonObject;}catch{args=undefined;}}
            if(tool&&!failure&&!args){
              try{args=await cognitive(task.agentId,'arguments',async context=>{
                const proposed=z.object({arguments:z.record(z.unknown())}).strict().parse(await clients.generate('arguments',{task,tool:{name:tool.title,inputSchema:tool.inputSchema},priorEvidence:[]},context)).arguments;
                validateArguments(tool.inputSchema,proposed);return proposed as JsonObject;
              });}
              catch(error){if(interrupting(error))throw error;failure=`Arguments could not be prepared: ${safeFailure(error).message}`;}
            }
            let taskId:string|undefined;
            // A storage error or timeout is not a failure of the tool: the step ends as interrupted and prepares the task again.
            if(tool&&args){try{taskId=await store.conductorTask(caller,id,record.token,task.agentId,tool.id,args);}catch(error){if(interrupting(error))throw error;failure=safeFailure(error).message;args=undefined;}}
            // A primary task whose tool cannot be prepared still runs its base reads, once, before tool exhaustion moves it on.
            // The window is checked now, in its own turn, because writing the arguments may have used most of it.
            if((!tool||!args||!taskId)&&needsBase(task)){
              if(!await turnOn(()=>fullWindow(BASE_BUDGET_MS)).catch(()=>false))return;
              await firstReads(task);
            }
            await turnOn(async()=>{
              flow.index=index;
              if(!tool||!args||!taskId){await exhaust(task,failure||'The task could not be prepared.');return;}
              if(tool.effect!=='read'&&!gridlockRoutedGrant(record.toolGrants,task.agentId,tool.id,tool.connectionId)){
                flow.taskId=taskId;flow.wave=[...(flow.wave??[]),{key:collectionKey(task),taskId}];flow.awaitingApproval=true;run.status='blocked';run.blockers=['Approve this exact task to allow the external operation. It may change data, create a job or use provider credits.'];
                run.stages=run.stages.map(stage=>stage.id==='collecting'?{...stage,status:'blocked',detail:'Awaiting approval of the displayed tool and arguments.'}:stage);
                run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Awaiting task approval'}:agent);flow.step='collect';return;
              }
              flow.wave=[...(flow.wave??[]),{key:collectionKey(task),taskId}];
              // While another task waits for exact approval, the prompt keeps that task. This one runs with the wave after the approval.
              if(!flow.awaitingApproval){flow.taskId=taskId;flow.step='collect';}
            });
        }))));
        if(!flow.awaitingApproval&&(flow.wave??[]).length)flow.step='collect';
      } else if(flow.step==='collect'&&(flow.wave??[]).length&&!flow.awaitingApproval) {
        const slots=flow.wave??[];
        const planned=(key:string)=>flow.plan!.tasks.find(task=>collectionKey(task)===key);
        // A primary task's base reads start beside its assigned tool, so a wave that runs them needs their window.
        const withBase=slots.some(slot=>{const task=planned(slot.key);return Boolean(task&&needsBase(task));});
        // Every call gets its full 30 s after its saves before dispatch. A wave this window cannot fit waits for the next window: nothing is reserved, so nothing is replayed.
        if(!await fullWindow(withBase?BASE_BUDGET_MS:CALL_BUDGET_MS+DISPATCH_ALLOWANCE_MS)){
          run.stages=run.stages.map(item=>item.id==='collecting'?{...item,status:'running',detail:`${slots.length} collection ${slots.length===1?'task waits':'tasks wait'} for a fresh step window so each call gets its full 30 seconds.`}:item);
        } else {
        flow.wave=[];
        await stage('collecting','collecting',`Executing ${slots.length} collection ${slots.length===1?'task':'tasks'}.`);
        const agents=slots.map(slot=>planned(slot.key)?.agentId).filter((agentId):agentId is string=>Boolean(agentId));
        run.agents=run.agents.map(agent=>agents.includes(agent.id)?{...agent,status:'Collecting intelligence'}:agent);await save();
        let receiverPrep:Promise<unknown>=Promise.resolve();
        if(flow.pipeline){
          flow.startedCollectors=[...new Set([...(flow.startedCollectors??[]),...agents])];
          const first=collectionWave(flow.plan!);
          const receivers=first.every(agentId=>flow.startedCollectors!.includes(agentId))?run.agents.filter(agent=>!first.includes(agent.id)&&!agent.artifacts&&!flow.receiverFailures?.[agent.id]):[];
          // A failed receiver is noted in its turn, so a result handled meanwhile cannot overwrite the note.
          if(receivers.length)receiverPrep=Promise.all(receivers.map(receiver=>define(receiver.id).catch(error=>turnOn(()=>{const failure=safeFailure(error);(flow.receiverFailures??={})[receiver.id]=failure;run.agents=run.agents.map(agent=>agent.id===receiver.id?{...agent,status:'Preparation needs attention'}:agent);}))));
        }
        // The step's calls share each MCP connection's tool list, and a call may reuse a session another call finished with.
        const sessions=createMcpSessions();
        const waveAdapters={...adapters,mcp:{check:adapters.mcp.check.bind(adapters.mcp),execute:(...args:Parameters<ToolAdapter['execute']>)=>adapters.mcp.execute(args[0],args[1],args[2],{...args[3],mcpSessions:sessions})}};
        type Slot=(typeof slots)[number];
        type Returned={slot:Slot;order:number;executed:Invocation|undefined;executionFailure:string;deferred:boolean};
        // Calls this step started whose results are not handled yet. No result is checked against their evidence.
        const open=new Map<string,Slot>();
        const deferredSlots:Slot[]=[],arrived:Returned[]=[],work:Promise<void>[]=[];
        // Failed calls go to tool exhaustion only while no call of the step is running: moving a slot to another tool rewrites
        // the run's grants, which would stop a call that has not reached its dispatch check. Until then the slot stays held.
        const failures:{slot:Slot;reason:string;invocationId?:string}[]=[];
        // Slots that already ran in this step, and tasks a refill save refused. A repeat of the same slot, such as a search run
        // again, and a refused task wait for the next prepare step.
        const ranSlots=new Set<string>(),refused=new Set<string>();
        // Base evidence this step collected, and when it returned among the step's results.
        const baseEvidence:Evidence[]=[],baseOrder=new Map<string,number>();
        let arrivals=0,started=slots.length,draining=false,drained:Promise<void>=Promise.resolve(),stopped:{error:unknown}|undefined;
        const runCall=async(slot:Slot)=>{
          try{
            const actor:Identity={subject:caller.subject,email:'',role:'worker',missionId:id,taskId:slot.taskId};
            const runtime=createAgentRuntime({store,adapters:waveAdapters,identity:{authenticate:async()=>actor},...callWindow()});
            return {executed:await runtime.execute(slot.taskId) as Invocation|undefined,executionFailure:'',deferred:false};
          }catch(error){
            if(interrupting(error)){
              // A call this slot already finished without success keeps its saved outcome, as a call an earlier step left
              // unsettled does once this step's claim has settled it: its reservation has no outcome record, so it answers with
              // an audit failure. A succeeded call is handled only with its outcome record, which holds its evidence. Any other
              // storage error or timeout before the call was reserved, or while its outcome was saved, ends the step as interrupted.
              const saved=(await store.conductorSnapshot(caller)).invocations.find(item=>item.taskId===slot.taskId&&item.status!=='running'&&item.status!=='succeeded');
              if(!saved)throw error;
              return {executed:saved,executionFailure:'',deferred:false};
            }
            return {executed:undefined as Invocation|undefined,executionFailure:safeFailure(error).message,deferred:windowDeferred(error)};
          }
        };
        // Slots that share base reads run them once in this step, and each of their results waits for them.
        const baseRuns=new Map<string,Promise<void>>();
        // A slot's result is handled once its call has returned and the slot's base reads have returned and been saved.
        const launch=(slot:Slot)=>{
          open.set(slot.taskId,slot);
          const task=planned(slot.key),shared=task?baseKey(task):'';
          if(task)ranSlots.add(slotKey(task));
          if(task&&needsBase(task)&&!baseRuns.has(shared))baseRuns.set(shared,baseReads(task,'Base tools ran beside the assigned tool. A successful base result does not stop relevant follow-on tools.',evidence=>{const order=++arrivals;for(const item of evidence)baseOrder.set(item.id,order);baseEvidence.push(...evidence);}));
          const base=task?baseRuns.get(shared):undefined;
          work.push(Promise.allSettled([runCall(slot),base]).then(([outcome,reads])=>{
            if(reads.status==='rejected'){stopped??={error:reads.reason};return;}
            if(outcome.status==='rejected'){stopped??={error:outcome.reason};return;}
            arrived.push({slot,order:++arrivals,...outcome.value});
            if(!draining)drained=drain();
          }));
        };
        const handle=async(result:Returned,state:RuntimeState)=>{
          // Not started: the window could not give it 30 s. The same task runs in the next window.
          if(result.deferred){deferredSlots.push(result.slot);return;}
          const index=flow.plan!.tasks.findIndex(task=>collectionKey(task)===result.slot.key);
          if(index<0)return;
          flow.index=index;flow.taskId=result.slot.taskId;
          const task=flow.plan!.tasks[index];activeAgent=task.agentId;
          const interrupted=state.invocations.find(item=>item.taskId===result.slot.taskId&&item.status!=='running'&&item.status!=='succeeded');
          // Reserved, but the window ran short before dispatch, so nothing was sent. The slot prepares again with a new task; it is not a tool failure.
          if([result.executed,interrupted].some(item=>item?.status==='failed'&&item.dispatched===false&&item.error?.message===WINDOW_NOT_SENT)){
            flow.taskId=undefined;run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Waiting for a fresh step window'}:agent);return;
          }
          const executed=interrupted?undefined:result.executed,executionFailure=interrupted?interrupted.error?.message??INTERRUPTED_EXECUTION:result.executionFailure;
          if(!executed||executed.status!=='succeeded'){
            const reason=!executed?executionFailure||'The task could not be executed.':executed.status==='indeterminate'||executed.status==='running'?`The outcome is uncertain${executed.error?.message?` (${executed.error.message})`:''}. The call is not repeated.`:executed.error?.message??'The tool returned a confirmed failure.';
            failures.push({slot:result.slot,reason,invocationId:executed?.id??interrupted?.id});
            // Exhaustion reads this step's routing. It starts now, so the reassignment does not wait for it.
            void boundCatalog(state).catch(()=>undefined);
            return;
          }
          const invocation=executed,switchedTool=false;
          // A result is checked only against evidence that returned before it: earlier steps' evidence, the results this step
          // already handled, and base reads that returned first.
          const prior=collection.filter(item=>item.invocationId!==invocation.id&&!open.has(item.taskId)&&(baseOrder.get(item.id)??0)<result.order);
          const returned=collection.filter(item=>item.invocationId===invocation.id);
          const decisions=returned.map(item=>collectionSearchDecision(prior,item));
          const key=`again:${slotKey(task)}`;
          const attempts=(flow.searchAgain??= {})[key]??0;
          const decision=decisions.includes(NO_CREDIBLE_SOURCE)?'no-credible-source':decisions.includes('search-again')?'search-again':'keep';
          let repeatSearch=false;
          if(!switchedTool&&invocation.status==='succeeded'&&task.duty==='search'){
            const claimed=new Set(flow.claimedSources??[]);
            const queued=queueSourceReplicas(flow.plan!.tasks,flow.index,returned.flatMap(item=>identifiedSources(item.data)),claimed,recordedSplitOps(run.agents.find(agent=>agent.id===task.agentId)?.splitOps));
            flow.plan!.tasks=queued.tasks;
            const opened=queued.tasks.filter(item=>item.duty==='extract').map(item=>item.sourceRef).filter((source):source is string=>Boolean(source));
            flow.claimedSources=[...new Set([...(flow.claimedSources??[]),...opened])];
            const waiting=(flow.pendingSources??= {})[task.agentId]??[];
            flow.pendingSources[task.agentId]=[...waiting,...queued.waiting.filter(source=>!waiting.includes(source))];
            if(queued.added+queued.waiting.length===0){
              const empties=(flow.emptySearches??= {})[task.agentId]??0;
              if(empties<SEARCH_AGAIN_LIMIT&&!returned.some(item=>reportsNoCredibleSource(item.data))){
                flow.emptySearches[task.agentId]=empties+1;repeatSearch=true;flow.taskId=undefined;flow.step='prepare-task';
                run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'No new source. Searching again.'}:agent);
              }
            }
            const continuationKey=`continue:${slotKey(task)}`;
            const continuations=(flow.searchContinuations??= {})[continuationKey]??0;
            if(queued.added+queued.waiting.length>0&&returned.some(item=>searchShouldContinue(item.data))&&continuations<SEARCH_CONTINUE_LIMIT){
              flow.searchContinuations![continuationKey]=continuations+1;
              repeatSearch=true;flow.taskId=undefined;flow.step='prepare-task';
              run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Continuing the source search.'}:agent);
            }
          }
          if(!switchedTool&&!repeatSearch&&invocation.status==='succeeded'&&task.duty==='extract'&&task.sourceRef){
            const expanded=new Set(flow.expandedPages??[]);
            const fromPage=new Set(flow.pageLinkSources??[]);
            if(!expanded.has(task.sourceRef)&&!fromPage.has(task.sourceRef)){
              expanded.add(task.sourceRef);flow.expandedPages=[...expanded];
              const links=returned.flatMap(item=>pageLinks(item.data,task.sourceRef));
              // Links already waiting for this agent are not counted again against the page's cap.
              const claimed=new Set([...(flow.claimedSources??[]),...(flow.pendingSources?.[task.agentId]??[])]);
              const queued=queuePageLinks(flow.plan!.tasks,flow.index,links,claimed,recordedSplitOps(run.agents.find(agent=>agent.id===task.agentId)?.splitOps));
              flow.plan!.tasks=queued.tasks;
              flow.claimedSources=[...new Set([...(flow.claimedSources??[]),...queued.opened])];
              flow.pageLinkSources=[...new Set([...(flow.pageLinkSources??[]),...queued.opened,...queued.waiting])];
              const waiting=(flow.pendingSources??= {})[task.agentId]??[];
              flow.pendingSources[task.agentId]=[...waiting,...queued.waiting.filter(source=>!waiting.includes(source))];
            }
          }
          let retasked=false;
          if(!switchedTool&&!repeatSearch&&invocation.status==='succeeded'&&task.duty==='extract'){
            const waiting=flow.pendingSources?.[task.agentId]??[];
            const sourceRef=waiting.find(source=>!(flow.claimedSources??[]).includes(source));
            if(sourceRef){
              if(flow.pendingSources)flow.pendingSources[task.agentId]=waiting.filter(source=>source!==sourceRef);
              flow.claimedSources=[...new Set([...(flow.claimedSources??[]),sourceRef])];
              Object.assign(task,retaskReplica(task,sourceRef,(flow.pageLinkSources??[]).includes(sourceRef)));
              retasked=true;flow.taskId=undefined;flow.step='prepare-task';
              run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Replica finished. Taking the next waiting source.'}:agent);
            }
          }
          if(switchedTool||repeatSearch||retasked){/* The same task is prepared again. */}
          else if(invocation.status==='succeeded'&&collectionSearchStep(attempts,decision)==='search-again'){
            flow.searchAgain[key]=attempts+1;
            if(!task.task.includes(SEARCH_AGAIN_DIRECTIVE))task.task=`${task.task} ${SEARCH_AGAIN_DIRECTIVE}`.slice(0,3000);
            run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Repeated another agent’s source. Searching again for a new source.'}:agent);
            flow.taskId=undefined;flow.step='prepare-task';
          } else {
            if(decision==='no-credible-source')flow.plan!.gaps.push(`Task ${flow.taskId}: No credible source remains.`.slice(0,2000));
            else if(decision==='search-again')flow.plan!.gaps.push(`Task ${flow.taskId}: Repeated a source another agent already provided. ${NO_FAILURE_NOTE}`.slice(0,2000));
            const next=flow.plan!.tasks[flow.index+1];
            const disseminated=task.duty==='extract'&&!(flow.pendingSources?.[task.agentId]?.length)&&!(next&&next.duty==='extract'&&next.agentId===task.agentId);
            run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:invocation.status==='succeeded'?(disseminated?'Disseminated source extracts from replica collectors.':decision==='search-again'?'New source still required. Failure was not recorded.':'Intelligence collected · validation pending'):'Collection gap recorded; reviewing remaining assignments'}:agent);
            markCollected(task);flow.taskId=undefined;
          }
        };
        const exhaustFailures=async()=>{
          for(const failed of failures.splice(0)){
            // A reassignment needs the window. With too little left, the failed slot is handled again in the next step, where a
            // call it already made returns its saved outcome instead of being sent again.
            if(remaining()<STEP_MARGIN_MS+DISPATCH_ALLOWANCE_MS){deferredSlots.push(failed.slot);continue;}
            const index=flow.plan!.tasks.findIndex(task=>collectionKey(task)===failed.slot.key);
            if(index<0)continue;
            flow.index=index;flow.taskId=failed.slot.taskId;
            const task=flow.plan!.tasks[index];activeAgent=task.agentId;
            await exhaust(task,failed.reason,failed.invocationId);
          }
        };
        // A returned call frees its slot. Every waiting task that admission lets start now, that needs no base read, no
        // model-written arguments and no exact approval, and whose slot has not already run in this step starts in this step
        // while the window still gives its call the full 30 seconds. Other tasks wait for the next prepare step.
        const refill=async(state:RuntimeState)=>{
          if(remaining()<CALL_BUDGET_MS+DISPATCH_ALLOWANCE_MS+STEP_MARGIN_MS)return;
          const held=[...open.values(),...deferredSlots,...failures.map(item=>item.slot)];
          const inFlight=new Set(held.map(slot=>slot.key));
          const admitted=admitCollectionWave({tasks:flow.plan!.tasks,done:new Set(flow.collectedKeys??[]),inFlight,splitOps:agentId=>recordedSplitOps(run.agents.find(agent=>agent.id===agentId)?.splitOps)});
          const starts:{task:PlanTask;args:JsonObject}[]=[];
          for(const index of admitted){
            const task=flow.plan!.tasks[index],tool=state.tools.find(item=>item.id===task.toolId),assigned=run.agents.find(agent=>agent.id===task.agentId);
            if(ranSlots.has(slotKey(task))||refused.has(collectionKey(task))||needsBase(task)||!tool||approvalNeeded(state,task)||!assigned?.artifacts||!assigned.toolIds.includes(task.toolId)||!validGrant(state,task.agentId,task.toolId,id)||!credentialReady(state,task.toolId))continue;
            const args=deterministicArguments(tool.inputSchema,task,missionQuery());
            if(!args)continue;
            try{validateArguments(tool.inputSchema,args);}catch{continue;}
            starts.push({task:structuredClone(task),args:args as JsonObject});
          }
          if(!starts.length)return;
          // The step's progress is saved with these tasks before any of them is sent. Its saved wave holds every call whose
          // result is not handled yet, then these tasks, so a step that dies runs them again without sending any call twice.
          // A task the save refuses, or all of them when the save fails, waits for a prepare step.
          let taskIds:(string|null)[];
          try{taskIds=await store.conductorRefill(caller,id,record.token,{...flow,wave:held},starts);}catch{for(const start of starts)refused.add(collectionKey(start.task));return;}
          starts.forEach((start,index)=>{
            const taskId=taskIds[index];if(!taskId){refused.add(collectionKey(start.task));return;}
            run.agents=run.agents.map(agent=>agent.id===start.task.agentId?{...agent,status:'Collecting intelligence'}:agent);
            if(flow.pipeline)flow.startedCollectors=[...new Set([...(flow.startedCollectors??[]),start.task.agentId])];
            started++;launch({key:collectionKey(start.task),taskId});
          });
          run.stages=run.stages.map(item=>item.id==='collecting'?{...item,detail:`Executing ${started} collection ${started===1?'task':'tasks'}.`}:item);
        };
        // Results are handled one batch at a time, in the order they returned. One read of the saved calls and one of the
        // evidence serve every result in a batch. Each batch runs in its own turn, so a receiver's saves never interleave with it.
        const drain=async()=>{
          draining=true;
          try{
            while(arrived.length&&!stopped){
              const batch=arrived.splice(0);
              await turnOn(async()=>{
                const state=await store.conductorSnapshot(caller);
                const read=await store.conductorEvidence(caller,id),saved=new Set(read.map(item=>item.id));
                // Base evidence whose save was refused stays in the collection, so the checkpoint saves it.
                collection=[...read,...baseEvidence.filter(item=>!saved.has(item.id))];
                for(const result of batch){await handle(result,state);open.delete(result.slot.taskId);}
                // Every call the step started has returned, so tool exhaustion can reassign before the freed slots refill.
                const quiet=!open.size&&failures.length>0;
                if(quiet)await exhaustFailures();
                await refill(quiet?await store.conductorSnapshot(caller):state);
              });
            }
          }catch(error){stopped??={error};}
          finally{draining=false;}
        };
        for(const slot of slots)launch(slot);
        // Every call and base read is waited for, also after a failure, so none is still running when the step saves.
        for(let seen=0;seen<work.length||draining;){const pending=work.slice(seen);seen=work.length;await Promise.all([...pending,drained]);}
        await sessions.close();
        await receiverPrep;
        // Base evidence saved after the last evidence read stays in the collection the checkpoint saves.
        const known=new Set(collection.map(item=>item.id));
        collection=[...collection,...baseEvidence.filter(item=>!known.has(item.id))];
        if(stopped)throw stopped.error;
        await exhaustFailures();
        if(deferredSlots.length){flow.wave=deferredSlots;flow.step='collect';}
        else if(!flow.awaitingApproval)nextCollectionStep();
        }
      } else if(flow.step==='collect'&&!flow.awaitingApproval) {
        const task=flow.plan!.tasks[flow.index];activeAgent=task.agentId;
        const interrupted=(await store.conductorSnapshot(caller)).invocations.find(item=>item.taskId===flow.taskId&&item.status!=='running'&&item.status!=='succeeded');
        // Reserved, but not sent before the window ran short: the slot prepares again with a new task instead of counting a tool failure.
        if(interrupted?.status==='failed'&&interrupted.dispatched===false&&interrupted.error?.message===WINDOW_NOT_SENT){flow.taskId=undefined;flow.step='prepare-task';}
        else if(interrupted)await exhaust(task,interrupted.error?.message??INTERRUPTED_EXECUTION,interrupted.id);
        else {
        await stage('collecting','collecting',`Executing task ${flow.index+1} of ${flow.plan!.tasks.length}.`);
        run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Collecting intelligence'}:agent);await save();
        const actor:Identity={subject:caller.subject,email:'',role:'worker',missionId:id,taskId:flow.taskId!};
        if(!await fullWindow(CALL_BUDGET_MS+DISPATCH_ALLOWANCE_MS)){
          run.stages=run.stages.map(item=>item.id==='collecting'?{...item,status:'running',detail:'This collection task waits for a fresh step window so its call gets its full 30 seconds.'}:item);
        } else {
        let dispatched=false,notifyDispatch!:()=>void;
        const dispatchStarted=new Promise<void>(resolve=>{notifyDispatch=resolve;});
        const watched=Object.fromEntries(Object.entries(adapters).map(([kind,adapter])=>[kind,{check:adapter.check.bind(adapter),execute:((...args:Parameters<ToolAdapter['execute']>)=>adapter.execute(args[0],args[1],args[2],{...args[3],beforeDispatch:async()=>{await args[3].beforeDispatch();dispatched=true;notifyDispatch();}}))}])) as typeof adapters;
        const runtime=createAgentRuntime({store,adapters:watched,identity:{authenticate:async()=>actor},...callWindow()});
        const collecting=runtime.execute(flow.taskId!);
        await Promise.race([dispatchStarted,collecting.then(()=>undefined,()=>undefined)]);
        if(flow.pipeline&&dispatched){
          flow.startedCollectors=[...new Set([...(flow.startedCollectors??[]),task.agentId])];
          const first=collectionWave(flow.plan!);
          // Every selected collector, monitor and discovery agent starts before a receiver is generated.
          const receiver=first.every(id=>flow.startedCollectors!.includes(id))?run.agents.find(agent=>!first.includes(agent.id)&&!agent.artifacts&&!flow.receiverFailures?.[agent.id]):undefined;
          if(receiver){
            const preparing=define(receiver.id).catch(error=>{const failure=safeFailure(error);(flow.receiverFailures??={})[receiver.id]=failure;run.agents=run.agents.map(agent=>agent.id===receiver.id?{...agent,status:'Preparation needs attention'}:agent);});
            await Promise.allSettled([collecting,preparing]);
          }
        }
        activeAgent=task.agentId;
        let executed:Invocation|undefined,executionFailure='',deferred=false;
        try{executed=await collecting;}catch(error){if(interrupting(error))throw error;executionFailure=safeFailure(error).message;deferred=windowDeferred(error);}
        if(deferred){/* Not started: the same task runs in the next window. */}
        else if(executed?.status==='failed'&&executed.dispatched===false&&executed.error?.message===WINDOW_NOT_SENT){
          // Reserved, but not sent before the window ran short. The slot prepares again with a new task; it is not a tool failure.
          flow.taskId=undefined;flow.step='prepare-task';
        } else if(!executed||executed.status!=='succeeded'){
          const reason=!executed?executionFailure||'The task could not be executed.':executed.status==='indeterminate'||executed.status==='running'?`The outcome is uncertain${executed.error?.message?` (${executed.error.message})`:''}. The call is not repeated.`:executed.error?.message??'The tool returned a confirmed failure.';
          await exhaust(task,reason,executed?.id);
          collection=await store.conductorEvidence(caller,id);
        } else {
        const invocation=executed,switchedTool=false;
        collection=await store.conductorEvidence(caller,id);
        const prior=collection.filter(item=>item.invocationId!==invocation.id);
        const returned=collection.filter(item=>item.invocationId===invocation.id);
        const decisions=returned.map(item=>collectionSearchDecision(prior,item));
        const key=`again:${slotKey(task)}`;
        const attempts=(flow.searchAgain??= {})[key]??0;
        const decision=decisions.includes(NO_CREDIBLE_SOURCE)?'no-credible-source':decisions.includes('search-again')?'search-again':'keep';
        let repeatSearch=false;
        if(!switchedTool&&invocation.status==='succeeded'&&task.duty==='search'){
          const claimed=new Set(flow.claimedSources??[]);
          const queued=queueSourceReplicas(flow.plan!.tasks,flow.index,returned.flatMap(item=>identifiedSources(item.data)),claimed,recordedSplitOps(run.agents.find(agent=>agent.id===task.agentId)?.splitOps));
          flow.plan!.tasks=queued.tasks;
          const opened=queued.tasks.filter(item=>item.duty==='extract').map(item=>item.sourceRef).filter((id):id is string=>Boolean(id));
          flow.claimedSources=[...new Set([...(flow.claimedSources??[]),...opened])];
          const waiting=(flow.pendingSources??= {})[task.agentId]??[];
          flow.pendingSources[task.agentId]=[...waiting,...queued.waiting.filter(id=>!waiting.includes(id))];
          if(queued.added+queued.waiting.length===0){
            const empties=(flow.emptySearches??= {})[task.agentId]??0;
            if(empties<SEARCH_AGAIN_LIMIT&&!returned.some(item=>reportsNoCredibleSource(item.data))){
              flow.emptySearches[task.agentId]=empties+1;repeatSearch=true;flow.taskId=undefined;flow.step='prepare-task';
              run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'No new source. Searching again.'}:agent);
            }
          }
          const continuationKey=`continue:${slotKey(task)}`;
          const continuations=(flow.searchContinuations??= {})[continuationKey]??0;
          if(queued.added+queued.waiting.length>0&&returned.some(item=>searchShouldContinue(item.data))&&continuations<SEARCH_CONTINUE_LIMIT){
            flow.searchContinuations![continuationKey]=continuations+1;
            repeatSearch=true;flow.taskId=undefined;flow.step='prepare-task';
            run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Continuing the source search.'}:agent);
          }
        }
        if(!switchedTool&&!repeatSearch&&invocation.status==='succeeded'&&task.duty==='extract'&&task.sourceRef){
          const expanded=new Set(flow.expandedPages??[]);
          const fromPage=new Set(flow.pageLinkSources??[]);
          if(!expanded.has(task.sourceRef)&&!fromPage.has(task.sourceRef)){
            expanded.add(task.sourceRef);flow.expandedPages=[...expanded];
            const links=returned.flatMap(item=>pageLinks(item.data,task.sourceRef));
            // Links already waiting for this agent are not counted again against the page's cap.
            const claimed=new Set([...(flow.claimedSources??[]),...(flow.pendingSources?.[task.agentId]??[])]);
            const queued=queuePageLinks(flow.plan!.tasks,flow.index,links,claimed,recordedSplitOps(run.agents.find(agent=>agent.id===task.agentId)?.splitOps));
            flow.plan!.tasks=queued.tasks;
            flow.claimedSources=[...new Set([...(flow.claimedSources??[]),...queued.opened])];
            flow.pageLinkSources=[...new Set([...(flow.pageLinkSources??[]),...queued.opened,...queued.waiting])];
            const waiting=(flow.pendingSources??= {})[task.agentId]??[];
            flow.pendingSources[task.agentId]=[...waiting,...queued.waiting.filter(id=>!waiting.includes(id))];
          }
        }
        let retasked=false;
        if(!switchedTool&&!repeatSearch&&invocation.status==='succeeded'&&task.duty==='extract'){
          const waiting=flow.pendingSources?.[task.agentId]??[];
          const sourceRef=waiting.find(id=>!(flow.claimedSources??[]).includes(id));
          if(sourceRef){
            if(flow.pendingSources)flow.pendingSources[task.agentId]=waiting.filter(id=>id!==sourceRef);
            flow.claimedSources=[...new Set([...(flow.claimedSources??[]),sourceRef])];
            Object.assign(task,retaskReplica(task,sourceRef,(flow.pageLinkSources??[]).includes(sourceRef)));
            retasked=true;flow.taskId=undefined;flow.step='prepare-task';
            run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Replica finished. Taking the next waiting source.'}:agent);
          }
        }
        if(switchedTool||repeatSearch||retasked){/* The same task is prepared again. */}
        else if(invocation.status==='succeeded'&&collectionSearchStep(attempts,decision)==='search-again'){
          flow.searchAgain[key]=attempts+1;
          if(!task.task.includes(SEARCH_AGAIN_DIRECTIVE))task.task=`${task.task} ${SEARCH_AGAIN_DIRECTIVE}`.slice(0,3000);
          run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Repeated another agent’s source. Searching again for a new source.'}:agent);
          flow.taskId=undefined;flow.step='prepare-task';
        } else {
          if(decision==='no-credible-source')flow.plan!.gaps.push(`Task ${flow.taskId}: No credible source remains.`.slice(0,2000));
          else if(decision==='search-again')flow.plan!.gaps.push(`Task ${flow.taskId}: Repeated a source another agent already provided. ${NO_FAILURE_NOTE}`.slice(0,2000));
          const next=flow.plan!.tasks[flow.index+1];
          const disseminated=task.duty==='extract'&&!(flow.pendingSources?.[task.agentId]?.length)&&!(next&&next.duty==='extract'&&next.agentId===task.agentId);
          run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:invocation.status==='succeeded'?(disseminated?'Disseminated source extracts from replica collectors.':decision==='search-again'?'New source still required. Failure was not recorded.':'Intelligence collected · validation pending'):'Collection gap recorded; reviewing remaining assignments'}:agent);
          markCollected(task);flow.taskId=undefined;
        }
        nextCollectionStep();
        }
        }
        }
      } else if(flow.step==='review-learning') {
        // Saved before learning moved after the mission ends. The step now only closes collection.
        finishCollection();
      } else if(flow.step==='validate') {
        await stage('validating','validating','Checking collected evidence, source coverage, quotations and publication dates.');
        if(!collection.length)throw new RuntimeFailure('unavailable','No actual provider evidence was collected. A mission cannot complete with a plan alone.',409);
        const material=collection.map(item=>({id:item.id,text:reviewText(item.data),agentId:item.agentId,invocationId:item.invocationId,taskId:item.taskId,collectedAt:item.collectedAt,sourceUrl:typeof item.data==='object'&&item.data&&'url' in item.data&&typeof (item.data as {url?:unknown}).url==='string'?(item.data as {url:string}).url:''}));
        const progress=flow.validationProgress??={index:0,findings:[],issues:[],passed:true};
        const {findings,issues}=progress;const excludedItems=progress.rejected??=[];
        const queue=validationReplicaQueue(material);
        // Up to VALIDATION_REPLICA_LIMIT sources validate at once, streamed: the first slice always starts, and each
        // finished source frees a slot the next one fills while the step window still has room. Results commit in order,
        // so progress.index stays a contiguous checkpoint across steps. A source that fails is excluded with its reason
        // and never stops the mission; a storage error or timeout ends the step as interrupted and validates again.
        await streamInOrder({
          items:queue,start:progress.index,limit:VALIDATION_REPLICA_LIMIT,
          canAdmitMore:()=>remaining()>=CALL_BUDGET_MS+STEP_MARGIN_MS,
          run:async item=>{
            const prior=material.filter(other=>other.agentId!==item.agentId&&other.sourceUrl).map(other=>other.sourceUrl);
            try{
              if(!item.text)throw new RuntimeFailure('unavailable','The collected result has no readable content.',409);
              const reviewed=await cognitive('a6','validate',async context=>{const parsed=validationSchema.parse(await clients.generate('validate',{evidence:[item],directive:VALIDATION_DIRECTIVE,priorSources:prior},context));verifyCollectedEvidence(record.input,collection.filter(row=>row.id===item.id),parsed,record.governanceVersion==='1',false);return parsed;});
              return {findings:reviewed.findings,excluded:undefined as string|undefined,note:undefined as string|undefined};
            }catch(error){
              // A storage error or timeout is not a validation result: the step ends as interrupted and validates again.
              if(interrupting(error))throw error;
              return {findings:[],excluded:item.id,note:`Excluded source ${item.sourceUrl||item.id}: it did not pass validation (${safeFailure(error).message.slice(0,300)}).`};
            }
          },
          commit:result=>{findings.push(...result.findings);if(result.excluded)excludedItems.push(result.excluded);if(result.note)noteGap(result.note);progress.index++;},
        });
        if(progress.index===queue.length){
        const returned=new Set(flow.scopeReturns??[]);
        const kickbacks=scopeKickbacks(findings,returned);
        const duplicates=duplicateSources(validationUnits(material,item=>item.sourceUrl));
        for(const id of duplicates)flow.plan!.gaps.push(`Source already brought by another collector: ${id}`.slice(0,2000));
        if(kickbacks.length){
          flow.validationProgress=undefined;
          flow.scopeReturns=[...returned,...kickbacks.map(item=>item.sourceUrl)];
          for(const kick of kickbacks){
            const origin=material.find(item=>item.id===kick.evidenceId);
            const planned=flow.plan!.tasks.find(task=>task.agentId===origin?.agentId&&task.toolId);
            if(!origin||!planned)continue;
            flow.plan!.tasks.push({agentId:origin.agentId,toolId:planned.toolId,task:rescopeTaskText(kick.sourceUrl),sources:planned.sources,duty:'extract',sourceRef:kick.sourceUrl});
            flow.plan!.gaps.push(`Out of scope. ${origin.agentId} will read ${kick.sourceUrl} again with tighter specificity.`.slice(0,2000));
          }
          flow.index=flow.plan!.tasks.length-kickbacks.length;flow.taskId=undefined;flow.step='prepare-task';
          run.agents=run.agents.map(agent=>agent.id==='a6'?{...agent,status:'Scope miss. Returning the source to the collector.'}:agent);
          await save();
        } else {
        const excluded=new Set([...duplicates,...excludedItems,...findings.filter(item=>item.assessment?.scope==='out'||!item.relevant).map(item=>item.evidenceId)]);
        const acceptedCollection=collection.filter(item=>!excluded.has(item.id)&&findings.some(finding=>finding.evidenceId===item.id));
        for(const issue of issues)noteGap(`Validation note: ${issue}`);
        if(!acceptedCollection.length){
          run.status='escalated';run.blockers.push('No collected source passed validation, so nothing is asserted as intelligence. Every exclusion and collection gap is recorded with this mission.');
          finish('validating','No collected source passed validation.');flow.step='done';
        } else {
        flow.validation={passed:true,findings:findings.filter(item=>acceptedCollection.some(row=>row.id===item.evidenceId)),issues:[]};
        let reviewedEvidence;
        try{reviewedEvidence=verifyCollectedEvidence(record.input,acceptedCollection,flow.validation,record.governanceVersion==='1');}
        catch(error){noteGap(`Coverage gap: ${safeFailure(error).message.slice(0,400)}`);reviewedEvidence=verifyCollectedEvidence(record.input,acceptedCollection,flow.validation,record.governanceVersion==='1',false);}
        try{assertMissionCoverage(record.mission,flow.validation.findings.map(finding=>finding.sourceCategory));}catch(error){noteGap(`Coverage gap: ${safeFailure(error).message.slice(0,400)}`);}
        const referenceText=`${record.input.missionRequest.objective??''}\n${record.input.missionRequest.text}`;
        const referenceGap=referenceCoverageGap(referenceText,flow.validation.findings.map(finding=>finding.sourceUrl),record.input.missionRequest.searchScope);
        if(referenceGap&&flow.plan!.gaps.length<30&&!flow.plan!.gaps.some(item=>item.startsWith('Source reference coverage')))flow.plan!.gaps.push(referenceGap);
        try{await rememberDiscoveredOutlets(referenceText,flow.validation.findings.map(finding=>({url:finding.sourceUrl,category:finding.sourceCategory})));}catch{/* A missed directory update does not reject collected evidence. */}
        try{const pmesii=await applyCountryPmesii(referenceText,flow.validation.findings.map(finding=>({quote:finding.quote,sourceUrl:finding.sourceUrl,publishedAt:finding.publishedAt})));if(pmesii.updated&&flow.plan!.gaps.length<30&&!flow.plan!.gaps.some(item=>item.startsWith('Country PMESII')))flow.plan!.gaps.push(`Country PMESII recorded ${pmesii.updated} sourced update(s) for ${pmesii.country}. Prior statements stay on the row when a newer finding replaces them.`);}catch{/* A missed PMESII update does not reject collected evidence. */}
        const route=validationRoute(record.input.features,flow.analyticAssignment,`${record.input.missionRequest.objective??''} ${record.input.missionRequest.text}`);flow.supportAgents=route.agents;
        run.result=promoteMissionIntelligence({result:run.result,findings:flow.validation.findings,evidence:reviewedEvidence,features:featureIds.filter(id=>id!=='export'&&record.input.features[id]),generatedAt:new Date().toISOString()});
        run.agents=run.agents.map(agent=>agent.id==='a6'?{...agent,status:route.agents.length?'Evidence validated. Passing sources to the selected analysis agents.':'Evidence validated. Passing sources to QA.'}:agent);finish('validating',route.agents.length?'Validated sources are going to the analytic agents this mission requires.':'Collected evidence passed validation and is going to QA.');flow.step=route.agents.length?'analyze':'consolidate';flow.analysisIndex=0;
        }
        }
        }
      } else if(flow.step==='analyze') {
        const agents=flow.supportAgents??[];
        const pending=agents.slice(flow.analysisIndex??0);
        if(!pending.length)flow.step='consolidate';
        else {
          const state=await store.conductorSnapshot(caller);
          const selected=pending.flatMap(agentId=>{
            const specialist=state.agents.find(item=>item.id===agentId&&item.enabled);
            if(!specialist){flow.plan!.gaps.push(`${agentId} is required by this mission, but that agent is not enabled.`);return [];}
            if(!run.agents.some(agent=>agent.id===agentId))run.agents.push({id:agentId,name:specialist.name,task:agentId===EXTRACTION_AGENT_ID?'Extract requested artifacts from original sources.':'Review validated mission sources.',expertise:[specialist.role],status:'selected',toolIds:[]});
            return [{agentId,name:specialist.name}];
          });
          if(selected.length)run=await store.conductorAssign(caller,id,record.token,run.agents);
          const undefinedAgents=selected.filter(agent=>!run.agents.find(item=>item.id===agent.agentId)?.artifacts);
          if(undefinedAgents.length)await Promise.all(undefinedAgents.map(agent=>define(agent.agentId)));
          else if(selected.length){
            const reviewedEvidence=verifyCollectedEvidence(record.input,collection.filter(item=>flow.validation!.findings.some(finding=>finding.evidenceId===item.id)),flow.validation!,record.governanceVersion==='1');
            const analysisReports=flow.analysisReports??=[];
            const extraction=selected.find(agent=>agent.agentId===EXTRACTION_AGENT_ID);
            const analysts=selected.filter(agent=>agent.agentId!==EXTRACTION_AGENT_ID);
            await Promise.all(analysts.map(async agent=>{
              try{analysisReports.push(await cognitive(agent.agentId,'analyze',async context=>clients.generate('analyze',{evidence:reviewedEvidence,mission:record.input.missionRequest},context)));}
              catch(error){if(interrupting(error))throw error;noteGap(`${agent.name} could not complete its analysis (${safeFailure(error).message.slice(0,300)}). The mission continues with the validated sources.`);}
            }));
            if(extraction){
              const packets=validationReplicaQueue(extractionPackets(reviewedEvidence,analysisReports)),index=flow.extractionIndex??0,batch=packets.slice(index,index+VALIDATION_REPLICA_LIMIT);
              const produced=await Promise.all(batch.map(async packet=>{try{return await cognitive(extraction.agentId,'analyze',async context=>clients.generate('analyze',{originalSource:packet.originalSource,analysis:packet.analysis,directive:EXTRACTION_DIRECTIVE,mission:record.input.missionRequest},context));}catch(error){if(interrupting(error))throw error;noteGap(`${extraction.name} could not complete its analysis (${safeFailure(error).message.slice(0,300)}). The mission continues with the validated sources.`);return undefined;}}));
              for(const report of produced)if(report)analysisReports.push(report);
              flow.extractionIndex=index+batch.length;
              if(flow.extractionIndex<packets.length){flow.supportAgents=[EXTRACTION_AGENT_ID];flow.analysisIndex=0;}
              else flow.analysisIndex=agents.length;
            } else flow.analysisIndex=agents.length;
          } else flow.analysisIndex=agents.length;
          if((flow.analysisIndex??0)>=agents.length)flow.step='consolidate';
        }
      } else if(flow.step==='consolidate') {
        await stage('consolidating','consolidating','QA is consolidating validated intelligence and packaging the requested deliverable.');
        const evidence=verifyCollectedEvidence(record.input,collection.filter(item=>flow.validation!.findings.some(finding=>finding.evidenceId===item.id)),flow.validation!,record.governanceVersion==='1');
        try{
          const consolidated=await cognitive('a11','consolidate',async context=>verifyConsolidation(record.input,evidence,await clients.generate('consolidate',{evidence,validation:flow.validation,reports:flow.analysisReports??[],directive:QA_DIRECTIVE,collectionGaps:flow.plan!.gaps},context)));
          run.result=promoteMissionIntelligence({result:{...consolidated,gaps:[...new Set([...consolidated.gaps,...flow.plan!.gaps])].slice(0,100),evidence,qa:{status:'needs-review'},generatedAt:new Date().toISOString()},findings:flow.validation!.findings,evidence,features:featureIds.filter(id=>id!=='export'&&record.input.features[id]),generatedAt:new Date().toISOString()});
          await save();flow.consolidationGap=undefined;
          run.agents=run.agents.map(agent=>agent.id==='a11'?{...agent,status:'Intelligence consolidated and packaged'}:agent);
          finish('consolidating','QA consolidated the intelligence. Requirements review is next.');
        }catch(error){
          if(interrupting(error))throw error;
          // The validated findings already form the report; a consolidation that cannot finish does not discard them.
          flow.consolidationGap=`QA could not consolidate the package (${safeFailure(error).message.slice(0,300)}). The validated findings are reported as collected.`;
          noteGap(flow.consolidationGap);
          run.result={...run.result!,gaps:[...new Set([...run.result!.gaps,...flow.plan!.gaps])].slice(0,100)};
          run.agents=run.agents.map(agent=>agent.id==='a11'?{...agent,status:'Consolidation incomplete. Reviewing the validated findings.'}:agent);
          finish('consolidating','Consolidation did not complete. QA reviews the validated findings as collected.');
        }
        flow.step='qa';
      } else if(flow.step==='qa') {
        await stage('qa','validating','QA is reviewing the package against the mission, then sending it to the conductor.');
        const evidence=run.result!.evidence;
        const progress=flow.qaProgress??={index:0,evidenceIds:[]};
        const queue=qaReplicaQueue(evidence);
        // Streamed like validation: the first VALIDATION_REPLICA_LIMIT sources start, each finished one frees a slot the
        // next fills while the window has room, and results commit in order so progress.index stays a contiguous checkpoint.
        await streamInOrder({
          items:queue,start:progress.index,limit:VALIDATION_REPLICA_LIMIT,
          canAdmitMore:()=>remaining()>=CALL_BUDGET_MS+STEP_MARGIN_MS,
          run:async source=>{
            try{
              const reviewed=await cognitive('a11','qa',async context=>{
                const parsed=qaSchema.parse(await clients.generate('qa',{result:run.result,source,validation:flow.validation,directive:QA_DIRECTIVE},context));
                if(!parsed.passed||parsed.issues.length)throw new RuntimeFailure('unavailable','QA did not pass. '+parsed.issues.join(' ').slice(0,2500),409);
                return parsed;
              });
              return {ids:reviewed.evidenceIds,issue:undefined as string|undefined};
            }catch(error){return {ids:[] as string[],issue:safeFailure(error).message.slice(0,1500)};}
          },
          commit:result=>{progress.evidenceIds=[...new Set([...progress.evidenceIds,...result.ids])];if(result.issue)(progress.issues??=[]).push(result.issue);progress.index++;},
        });
        if(progress.index===queue.length){
          const cited=reportCitationIds({sections:run.result!.sections.map(section=>({evidenceIds:section.evidenceIds??[]})),formattedReport:run.result!.formattedReport});
          if(progress.evidenceIds.some(id=>!evidence.some(item=>item.id===id))||[...cited].some(id=>!progress.evidenceIds.includes(id))||evidence.some(item=>!progress.evidenceIds.includes(item.id)))(progress.issues??=[]).push('QA did not cover every cited and collected source.');
          if(progress.issues?.length)concludeConditional('QA',progress.issues);
          else flow.step='report';
        }
      } else if(flow.step==='report') {
        await stage('qa','validating','The Mission Conductor is reviewing the saved quality checks and final deliverable.');
        const evidence=run.result!.evidence;
        const packaged=conductorPackage({intelligence:run.result,sources:evidence,artifacts:flow.analysisReports??[],reports:flow.analysisReports??[],deliverable:record.input.missionRequest.expectedDeliverable});
        let objections:string[]=[];
        try{
          await cognitive('a1','report',async context=>{
            const review:z.infer<typeof qaSchema>=qaSchema.parse(await clients.generate('report',packaged,context));
            if(!review.passed||review.issues.length||review.evidenceIds.some(evidenceId=>!evidence.some(item=>item.id===evidenceId)))throw new RuntimeFailure('unavailable','The conductor did not accept the QA package. '+(review.issues.length?review.issues.join(' '):review.passed?'The report review cites evidence outside this package.':'The package was rejected.').slice(0,2500),409);
            return review;
          });
        }catch(error){if(interrupting(error))throw error;objections=[safeFailure(error).message.slice(0,1500)];}
        if(objections.length)concludeConditional('The Mission Conductor',objections);
        // Completion requires QA's consolidated package; findings reported as collected are delivered with that condition.
        else if(flow.consolidationGap)concludeConditional('QA',[flow.consolidationGap]);
        else {run.result!.qa={status:'passed',reviewedAt:new Date().toISOString()};run.status='completed';run.agents=run.agents.map(agent=>({...agent,status:'Completed'}));finish('qa','QA sent the package to the conductor, and the conductor accepted it for reporting.');flow.step='done';}
      }
    } catch(error) {
      // Whatever the outcome, the step's other branches start nothing new from here.
      ended=true;
      const failure=safeFailure(error),interruption=INTERRUPTING_FAILURES.includes(failure.code);
      // A storage error or timeout ends the step as an interrupted one ends: no progress is saved, its lease lapses, and the
      // next step continues from the last save, where unsaved operations are settled as interrupted and never repeated.
      if(interruption&&lapsedInARow(flow)<INTERRUPTED_STEPS_IN_A_ROW)return view(caller,id);
      run.status=failure.code==='provider_error'?'failed':'blocked';
      run.blockers=[...run.blockers,((interruption?`The mission stopped: the ${INTERRUPTED_STEPS_IN_A_ROW} steps before this one ended before saving, and this one ended on a storage error or timeout. `:'')+failure.message).slice(0,4000)];flow.awaitingApproval=false;
      run.agents=run.agents.map(agent=>agent.id===activeAgent?{...agent,status:run.status}:agent);
      run.stages=run.stages.map(stage=>stage.id===activeStage||stage.status==='running'?{...stage,status:run.status==='failed'?'failed':'blocked',detail:failure.message.slice(0,4000)}:stage);
    }
    try {
      // A step that failed may still have base reads running, as a task's error does not wait for the other tasks.
      await Promise.allSettled([...openBaseReads]);
      run=(await store.conductorCheckpoint(caller,id,record.token,{run,workflow:flow,collection},unsavedBaseReads)).run;
      if(terminal(run.status)){try{await publishMissionRepository(repositoryFromRun(run,record.input,collection.map(item=>({id:item.id,text:typeof item.data==='string'?item.data:JSON.stringify(item.data??'')}))));}catch{/* A missed repository write does not erase the saved mission. */}}
    } finally {
      await learnAfterMission(store,caller,id);
    }
    return view(caller,id);
  }
  async function discuss(caller:Caller,id:string,commandId:string,revision:number,expectedDigest:string,message:string,actor:Identity) {
    const claim=await store.conductorBeginPlanDiscussion(caller,id,commandId,revision,expectedDigest,message,actor);
    if(!claim.acquired)return view(caller,id);
    const record=claim.record;const review=record.workflow!.review!;
    try {
      const state=await store.conductorSnapshot(caller),catalog=planningCatalog(state,8,await missionToolMap(state,missionIntake(record)));
      const agent=record.run.agents.find(item=>item.id==='a1')!;
      const worker:Identity={subject:caller.subject,email:'',role:'worker',missionId:id,taskId:`cognitive:${id}:a1`};
      const result:{message:string;plan?:MissionPlan;resolution:PlanDiscussionResolution}=await store.runCognitive('a1',id,{family:'conductor:plan-review',approach:'Apply owner direction to the current mission requirements and proposal',steps:['Require structured completion; continue a completed text-only reply once using only the output tool','Apply clear owner changes or ask a specific contextual clarification','Save requirements, specialist selection and proposal together, then return to owner review'],validation:['Authority is user, then Conductor, then other agents','Quote owner direction for requirements changes and retain unrelated requirements','Block acceptance until pending requests are resolved','Never interpret chat as plan acceptance or invent unavailable collection'],contract:{protocol:PROTOCOL,phase:'plan-review',version:2},parameterShape:{message:'owner-request',plan:'current-proposal',requirements:'owner-revisable'},revisionReason:'Owner-directed plan discussion replaces immutable scope refusal and recovers completed text-only replies with one output-only continuation. Learning stays off until the mission ends, so the discussion consults no recorded failures.',addressesFailures:[]},worker,async(learning,configuration)=>{
        const response=planDiscussionSchema.parse(await clients.generate('plan-review',{...catalog,currentPlan:proposalOnly(review.plan),analyticAssignment:review.analyticAssignment,discussion:review.messages,pendingRequest:pendingPlanDiscussion(review)??null,message,currentRequirements:{...record.input.missionRequest,features:record.input.features,focus:record.mission?.focus,priority:record.mission?.priority,confidence:record.mission?.confidence},authority:OWNER_PLAN_AUTHORITY}, {agent,input:record.input,mission:record.mission,review:learning,configuration,delegationCatalog:catalog,signal:AbortSignal.timeout(100000)}));
        const clarify=(text:string)=>({message:text.includes('?')?text:`${text} How would you like to resolve this for the revised plan?`,resolution:{action:'clarify' as const}});
        if(response.action==='clarify'||response.action==='decline')return clarify(response.message);
        if(response.action==='withdraw')return {message:response.message,resolution:{action:'withdraw'}};
        if(response.action==='answer'){
          if(response.plan||response.requirements)return clarify('The reply contains a proposed change but does not identify a complete revision. Which change should I apply?');
          return {message:response.message,resolution:{action:'answer'}};
        }
        if(!response.plan)return clarify('I need a complete replacement proposal to apply that request. What outcome should the revised plan prioritize?');
        try{
          const next=withOwnerRequirements(record,response.requirements);
          if(next.input.missionRequest.searchScope?.output.mode==='translated')return clarify('The requested translated output needs a translation path that is not available in this workflow. Should the plan retain original-language output or wait for that capability?');
          const plan=validateReviewPlan(next,enforceToolCoverage(response.plan as MissionPlan,catalog,callableTools(state),requestText(next),agentNamed(state)).plan,catalog);
          if(!plan.tasks.length)return clarify(`${response.message} ${plan.blockers.join(' ')}`);
          return {message:response.message,plan,resolution:{action:'revise',requirements:response.requirements??undefined}};
        }catch(error){if(error instanceof RuntimeFailure&&['permission_denied','tool_unavailable'].includes(error.code))return clarify(error.message);throw error;}
      });
      await store.conductorFinishPlanDiscussion(caller,id,record.token,commandId,result.message,result.plan,result.resolution);
    } catch {
      await store.conductorFinishPlanDiscussion(caller,id,record.token,commandId,'I could not finish saving a revised proposal. Your request is still pending, and acceptance is paused so the old plan cannot proceed. Retry your request, or continue here with a clarification.',undefined,{action:'failed'});
    }
    await learnAfterMission(store,caller,id);
    return view(caller,id);
  }
  async function resumeDefinitions(caller:Caller,id:string,commandId:string,revision:number,actor:Identity) {
    if(!clients.preflight)throw new RuntimeFailure('not_configured','Verify AxiomForge readiness before resuming accepted definitions.',503);
    const blockers=[...clients.blockers(),...await clients.preflight()];
    if(blockers.length)throw new RuntimeFailure('not_configured',blockers.join(' ').slice(0,3500),503);
    await store.conductorResumeDefinitions(caller,id,commandId,revision,actor);
    return view(caller,id);
  }
  return {configure:async(caller:Caller,id:string,commandId:string,revision:number,command:SpecificationCommand,actor:Identity)=>{await configureMissionConductor(store,clients,caller,id,commandId,revision,command,actor);return view(caller,id);},view,advance,discuss,resumeDefinitions,capabilities:async(caller:Caller)=>registryCapabilities(await store.conductorSnapshot(caller),clients.blockers()),newCommandId:()=>randomUUID()};
}
