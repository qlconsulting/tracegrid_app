import { missionBrief, publicPlanText } from './plan-brief';
import { assignedCollectionTask, collectionWave, interleaveCollection, prioritizeUnstartedCollector } from './collection-pipeline';
import { inheritSpecification, tailoringSchema } from './specification-contract';
import { acceptedConductorSpecification, agentSpecificationDigest, missionAgentSpecifications, specificationSetupView } from './specification-policy';
import { configureMissionConductor } from './specification-service';
import type { SpecificationCommand } from './specification-store';
import { broadLearningStatus } from './learning-review';
import { randomUUID } from 'node:crypto';
import { recoverableDefinitions, recoverablePlannerPreparation } from './definition-recovery';
import { reviewedDefinitionRevision } from './definition-method';
import { reportCitationIds } from '../deliverables';
import { foundationArtifacts } from '../governance/foundation';
import type { createDurableStore } from '../runtime/durable-store';
import { createAgentRuntime, taskApprovalDigest } from '../runtime/engine';
import { RuntimeFailure, type Identity, type ToolAdapter } from '../runtime/contracts';
import type { MethodRevision } from '../runtime/learning';
import { safeFailure } from '../runtime/sanitize';
import { validateArguments } from '../runtime/validation';
import type { RuntimeState } from '../runtime/persistence-types';
import { hasUnsettledWork } from '../runtime/lifecycle';
import { artifactsSchema, featureIds, PROTOCOL, sourceIds, terminal, concluded, type Caller, type ConductorRun, type MissionPlan, type EvidenceReview, type StoredRun } from './contracts';
import { promoteMissionIntelligence } from './promotion';
import { actualText, planSchema, planningCatalog, qaSchema, registryCapabilities, validationSchema, verifyCollectedEvidence, verifyConsolidation, type CognitiveContext, type ConductorClients } from './service';
import { missionToolMap } from '../tool-map';
import { missionIntake, workspaceHistory } from '../gridlock/mission';
import { routingGaps, type MissionRouting } from '../gridlock/planner';
import { assertAgentAssignments, tailorAgent } from '../agent-contracts';
import { automationMissionBounds, missionAutomationTailoring } from '../automation-tailoring';
import { readAgentContractReference } from '../agent-contract-table';
import { referenceCoverageGap, rememberDiscoveredOutlets } from '../command-source-reference';
import type { liveCommandPage } from '../combatant-command-sites';
import { applyCountryPmesii } from '../country-pmesii';
import { relevantRepository, repositoryFromRun } from '../mission-repository';
import { publishMissionRepository, readMissionRepository } from '../mission-repository-table';
import { acceptedPlan, newPlanReview, reviewForRecord, validateReviewPlan } from './plan-review';
import { planDiscussionSchema, type PlanDiscussionResolution } from './contracts';
import { OWNER_PLAN_AUTHORITY, withOwnerRequirements } from './plan-requirements';
import { pendingPlanDiscussion } from './plan-discussion-state';
import { canReplan, ownedRun, projectedRun, validGrant } from './store';
import { LEGACY_STEP_NOT_STARTED, PLANNING_STEP_NOT_STARTED, recoverablePlanningDraft, reviewedPlanningRevision } from './planning-recovery';
import { collectionSearchDecision, collectionSearchStep, NO_CREDIBLE_SOURCE, NO_FAILURE_NOTE, SEARCH_AGAIN_DIRECTIVE, SEARCH_AGAIN_LIMIT } from './search-policy';
import { alternateCollectorTool, widenCollectionPlan } from './wide-net';
import { allocateAgentTools, SPLIT_OPS_NAME, splitOpsDirective } from '../governance/split-ops';
import { agentToolNeeds, recordedSplitOps } from './tool-needs';
import { callableTools, coverageDrift, enforceToolCoverage, gridlockRoutedIds, proposalOnly } from './tool-coverage';
import { gridlockRoutedGrant } from './gridlock-grants';
import { applyExternalSearchDirective, identifiedSources, pageLinks, queuePageLinks, queueSourceReplicas, retaskReplica, SEARCH_CONTINUE_LIMIT, searchShouldContinue } from './source-handoff';
import { adoptPlannerDraft, analyticDecisionNote, decideAnalyticAgents, duplicateSources, extractionPackets, EXTRACTION_AGENT_ID, EXTRACTION_DIRECTIVE, rescopeTaskText, scopeKickbacks, validationReplicaQueue, validationRoute, validationUnits, VALIDATION_DIRECTIVE } from './validation-handoff';
import { conductorPackage, QA_DIRECTIVE, qaReplicaQueue } from './qa-handoff';
import { z } from 'zod';

const roles = [
  ['a1', 'Analyze the mission, select specialist agents and suitable tools, then review the QA package for dynamic reporting.'],
  ['a6', 'Validate collected evidence, source coverage, relevance, exact quotations and publication dates.'],
  ['a11', 'Consolidate intelligence, independently review it against the mission, package the requested deliverable, and send the full package to the conductor.'],
];
type Store = ReturnType<typeof createDurableStore>;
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
  const record=ownedRun(state,caller,id);const savedRun=projectedRun(record);const flow=record.workflow;
  const publicText=(value:string)=>publicPlanText(value,state);
  const run={...savedRun,blockers:savedRun.blockers.map(publicText),stages:savedRun.stages.map(stage=>({...stage,detail:stage.detail?publicText(stage.detail):stage.detail})),agents:savedRun.agents.map(agent=>({...agent,status:publicText(agent.status),task:publicText(agent.task)}))};
  const review=reviewForRecord(record,state);
  const canResumePlanning=Boolean(recoverablePlanningDraft(state,record));
  const task=flow?.awaitingApproval?state.tasks.find(task=>task.id===flow.taskId):undefined;
  const tool=state.tools.find(tool=>tool.id===task?.toolId);const connection=state.connections.find(connection=>connection.id===task?.connectionId);
  return {
    questions:record.questions??[],
    brief:missionBrief(record,state),
    run,name:record.mission?.name??record.input.missionRequest.objective??'Mission',origin:'TraceGrid',
    specificationSetup:specificationSetupView(record),agentSpecifications:missionAgentSpecifications(record),
    execution:record.cancellation&&!record.lifecycle?.ended?'cancelling' as const:record.conductorSpecification&&!record.lifecycle?.ended&&!terminal(run.status)&&record.conductorSpecification.status!=='accepted'?(flow?.activeCommand?'running' as const:'conductor-configuration' as const):flow?.step==='plan-review'?(flow.activeCommand?'running' as const:'plan-review' as const):flow?.awaitingLearning?'learning-review' as const:flow?.awaitingApproval?'approval' as const:terminal(run.status)?'terminal' as const:flow?.activeCommand?'running' as const:'ready' as const,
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
    canReconcile:!record.lifecycle?.ended&&(run.status==='indeterminate'||Boolean(record.cancellation&&flow?.activeCommand))&&(record.run.status!=='indeterminate'||canResumePlanning)&&Date.now()>=Date.parse(record.deadline)&&!state.invocations.some(item=>item.missionId===id&&['running','indeterminate'].includes(item.status))&&!state.cognitiveRuns?.some(item=>item.missionId===id&&item.status==='running'),
    canConclude:!record.cancellation&&!record.lifecycle?.ended&&!flow?.activeCommand&&run.status!=='indeterminate'&&!state.invocations.some(item=>item.missionId===id&&['running','indeterminate'].includes(item.status))&&!state.cognitiveRuns?.some(item=>item.missionId===id&&item.status==='running'),
    approval:task&&tool&&connection?{taskId:task.id,agentId:task.agentId,toolName:tool.title,effect:tool.effect,arguments:task.arguments,digest:taskApprovalDigest(task,connection,tool)}:null,
  };
}
export type MissionView=Omit<ReturnType<typeof missionView>, 'approval'> & { administrator?: boolean; approval: (NonNullable<ReturnType<typeof missionView>['approval']> & { reviewDetails?: { details: {label:string;value:string}[]; requiresAdministrator:boolean } }) | null };

/** One authorized command claims one durable step. Approved work is scheduled server-side; GET and replay do no work. */
export function createInteractiveConductor({store,clients,adapters}:{store:Store;clients:ConductorClients;adapters:Record<'mcp'|'api'|'managed',ToolAdapter>;readCommandPage?:typeof liveCommandPage}) {
  const view=async(caller:Caller,id:string)=>missionView(await store.conductorSnapshot(caller),caller,id);
  async function advance(caller:Caller,id:string,commandId:string) {
    const claimed=await store.conductorClaimStep(caller,id,commandId);
    if(!claimed.acquired)return view(caller,id);
    const record:StoredRun=claimed.record;const flow=structuredClone(record.workflow!);let run=record.run;
    let collection=record.collection??[];let activeAgent:string|undefined;let activeStage='planning';
    const remaining=()=>Date.parse(record.deadline)-Date.now();
    const signal=()=>{if(remaining()<10000)throw new RuntimeFailure(flow.step==='plan'?'unavailable':'timeout',flow.step==='plan'?PLANNING_STEP_NOT_STARTED:LEGACY_STEP_NOT_STARTED,flow.step==='plan'?409:504);return AbortSignal.timeout(Math.min(60000,remaining()-8000));};
    const save=async()=>{run=await store.conductorSave(caller,id,record.token,run);};
    // Every catalog in this step comes from one GRIDLOCK routing. Steps that assign tools refresh the Mission Tool Map first.
    let routing:Promise<MissionRouting|undefined>|undefined;
    const boundCatalog=async(state:RuntimeState)=>planningCatalog(state,8,await (routing??=missionToolMap(state,missionIntake(record),workspaceHistory(state,record),{refresh:!['define-conductor','qa'].includes(flow.step)})));
    async function stage(stageId:string,status:ConductorRun['status'],detail:string) {
      activeStage=stageId;run.status=status;run.stages=run.stages.map(item=>item.id===stageId?{...item,status:'running',detail}:item);await save();
    }
    function finish(stageId:string,detail:string) {run.stages=run.stages.map(item=>item.id===stageId?{...item,status:'completed',detail}:item);}
    async function cognitive<T>(agentId:string,phase:string,execute:(context:CognitiveContext)=>Promise<T>) {
      activeAgent=agentId;run.agents=run.agents.map(agent=>agent.id===agentId?{...agent,status:phase==='specify'?'Generating AxiomForge specification':`Working: ${phase}`} : agent);await save();
      const agent=run.agents.find(item=>item.id===agentId)!;
      // Learning stays off until the post-execution review for this plan is complete.
      const learning=record.workflow?.learningPolicy!=='post-plan/1'||record.learningReview?.status==='completed'&&record.learningReview.planDigest===record.workflow?.review?.digest;
      const state=await store.conductorSnapshot(caller);let revision=learning?state.agents.find(item=>item.id===agentId)?.configuration.learningMethod as MethodRevision|undefined:undefined;
      const actor:Identity={subject:caller.subject,email:'',role:'worker',missionId:id,taskId:`cognitive:${id}:${agentId}`};
      if(learning&&phase==='specify'&&clients.preflight&&!revision) {
        const failures=(await store.conductorLearning(agentId,id,actor)).failure.filter(entry=>entry.method.family==='conductor:specify');
        const reviewed=reviewedDefinitionRevision(failures);
        if(reviewed&&!(await clients.preflight()).length)revision=reviewed;
      }
      if(learning&&flow.step==='plan'&&phase==='plan'&&!revision) {
        const failures=(await store.conductorLearning(agentId,id,actor)).failure.filter(entry=>entry.method.family==='conductor:plan');
        revision=reviewedPlanningRevision(failures);
      }
      return store.runCognitive(agentId,id,{family:`conductor:${phase}`,approach:`Perform ${phase} within the submitted source and feature scope`,steps:[...(learning?['Review the assigned Success and Failure tables']:[]),`Apply the agent definition and perform ${phase}`,'Validate output and preserve provenance'],validation:['Respect mission-scoped assignments and exact task approval','Keep requested source, date, language and analytical scope','Reject invented collection, citations and completion'],contract:{protocol:PROTOCOL,phase,version:flow.step==='plan'?6:4},parameterShape:{input:'qualified-mission',records:'scoped-evidence'},revisionReason:'',addressesFailures:[],...revision},actor,async(review,configuration)=>execute({agent,input:record.input,mission:record.mission,review,configuration,delegationCatalog:agentId==='a1'?await boundCatalog(state):undefined,signal:signal()}));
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
      const artifacts=await cognitive(agentId,agentId==='a1'?'foundation':'specify',async context=>artifactsSchema.parse(agentId==='a1'?foundationArtifacts(record.foundationVersion??'1'):await clients.artifacts({...context,specificationState})));
      run.agents=run.agents.map(agent=>agent.id===agentId?{...agent,status:agentId==='a1'?'Locked foundation applied':'Specification applied',artifacts:{...artifacts,appliedAt:new Date().toISOString()},...(specificationState&&manual?{specification:{state:specificationState,parentDigest:manual.digest,digest:agentSpecificationDigest(specificationState,manual.digest)}}:{})}:agent);
    }
    async function finishCollection() {
      await store.conductorSaveLearning(caller,id);
      const learned=await store.conductorReviewLearning(caller,id);
      if(learned.status!=='completed'){flow.awaitingLearning=true;run.status='validating';run.blockers=['The Conductor system learning review needs attention. Retry its saved review to continue; completed agent execution is retained.'];flow.step=collection.length?'validate':'done';}
      else if(!collection.length){run.status='escalated';run.blockers.push('Assigned collection tasks produced no usable evidence. Their failures and available recovery limits are recorded; additional work needs a revised authorized mission.');flow.step='done';}
      else {finish('collecting',`${collection.length} collected records await validation. ${flow.recoveryActions?.length??0} collection gaps require review.`);flow.step='validate';}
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
            const scope=record.input.missionRequest.searchScope;
            const missionRepository=relevantRepository(await readMissionRepository(),{missionId:id,objective:`${record.input.missionRequest.objective??''} ${record.input.missionRequest.text}`,sources:scope?.mode==='selected'?[...scope.sources]:[],features:featureIds.filter(feature=>record.input.features[feature])});
            return planSchema.parse(await clients.generate('plan',{...catalog,agentReference,missionRepository,role:'planner-draft',frameOfReference:planningContext.frameOfReference,...(planningContext.commandSites.length?{commandSites:planningContext.commandSites}:{}),...(planningContext.countrySites.length?{countrySites:planningContext.countrySites}:{})},context));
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
          const missionRepository=relevantRepository(await readMissionRepository(),{missionId:id,objective:`${record.input.missionRequest.objective??''} ${record.input.missionRequest.text}`,sources:scope?.mode==='selected'?[...scope.sources]:[],features:featureIds.filter(feature=>record.input.features[feature])});
          const past=[...missionRepository.map(row=>({text:`${row.outcome} ${row.gaps}`})),...context.review.relevantSuccesses.map(entry=>({text:`${entry.lesson} ${entry.result}`})),...context.review.relevantFailures.map(entry=>({text:`${entry.lesson} ${entry.result}`}))];
          const analyticDecision=decideAnalyticAgents(record.input.features,past,`${record.input.missionRequest.objective??''} ${record.input.missionRequest.text} ${record.input.missionRequest.expectedDeliverable?.specifics??''} ${record.mission?.focus?.includes('Images')?'images':''}`);flow.analyticAssignment=analyticDecision.assigned;
          const result=planSchema.parse(await clients.generate('plan',{...catalog,agentReference,missionRepository,plannerDraft,frameOfReference:planningContext.frameOfReference,...(planningContext.commandSites.length?{commandSites:planningContext.commandSites}:{}),...(planningContext.countrySites.length?{countrySites:planningContext.countrySites}:{})},context)) as MissionPlan;
          if(plannerDraft&&!result.blockers.length){
            const adopted=adoptPlannerDraft(plannerDraft,result.tasks,past);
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
        run.stages=run.stages.map(item=>item.id==='planning'?{...item,status:'pending',detail:`${planned.tasks.length} proposed collection tasks. Waiting for explicit owner acceptance on Collection.`}:item.status==='running'?{...item,status:'completed'}:item);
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
          const dropped=planned.tasks.filter(task=>task.agentId===agentId&&allocation.unassigned.includes(task.toolId));
          for(const task of dropped)if(planned.gaps.length<30)planned.gaps.push(`${agent.name} was not given ${task.toolId}: ${SPLIT_OPS_NAME} holds at most 30 required tools. This task was not run.`);
          planned.tasks=planned.tasks.filter(task=>!dropped.includes(task));
          const tasks=planned.tasks.filter(task=>task.agentId===agentId);
          const directive=allocation.splitOps?splitOpsDirective(agent.name,allocation.splitOps):'';if(directive)directives.push(directive);
          run.agents.push({id:agentId,name:agent.name,task:[tasks.length?assignedCollectionTask(tasks,record.input.missionRequest.objective??record.input.missionRequest.text):agentId===EXTRACTION_AGENT_ID?'Extract requested artifacts from validated original sources.':'Analyze the validated sources for the requested mission features.',directive].filter(Boolean).join('\n'),expertise:tailorAgent(agentId,automationMissionBounds(record.input,record.mission),agentReference.find(row=>row.agentId===agentId)).expertise,toolIds:allocation.toolIds,...(allocation.splitOps?{splitOps:allocation.splitOps}:{}),status:allocation.splitOps?`Assigned after plan acceptance · ${SPLIT_OPS_NAME}`:'Assigned after plan acceptance'});
        }
        run=await store.conductorAssign(caller,id,record.token,run.agents,gridlockRoutedIds(catalog));
        if(flow.pipeline)planned.tasks=interleaveCollection(planned);
        finish('planning',`${planned.tasks.length} accepted assignments. Selected collectors activate first; downstream agents prepare as collection begins.`);flow.step='define-agents';
      } else if(flow.step==='define-agents') {
        const first=flow.pipeline?collectionWave(flow.plan!):run.agents.map(agent=>agent.id);
        const agent=first.map(id=>run.agents.find(agent=>agent.id===id)).find(agent=>agent&&!agent.artifacts);
        await stage('specifying','specifying',agent?`Preparing ${agent.name} for the accepted mission.`:'Selected collection agents are ready.');
        if(agent)await define(agent.id);
        if(first.every(id=>run.agents.find(item=>item.id===id)?.artifacts)){finish('specifying',flow.pipeline?'Collection agents are ready. Receiving agents prepare as collection begins.':'Every selected agent has its own applied system, doctrine and specification.');flow.step='prepare-task';flow.index=0;}
      } else if(flow.step==='define-receivers') {
        const agent=run.agents.find(agent=>!agent.artifacts);
        if(agent){
          const failure=flow.receiverFailures?.[agent.id];
          if(failure)throw new RuntimeFailure(failure.code,failure.message,409);
          await stage('specifying','collecting',`Preparing ${agent.name} to receive the saved collection.`);await define(agent.id);
        }
        if(run.agents.every(agent=>agent.artifacts)){finish('specifying','All selected agents are ready to receive their assigned inputs.');flow.step='review-learning';}
      } else if(flow.step==='prepare-task') {
        const task=flow.plan!.tasks[flow.index];activeAgent=task.agentId;
        await stage('collecting','collecting',`Preparing task ${flow.index+1} of ${flow.plan!.tasks.length}.`);
        const state=await store.conductorSnapshot(caller);const tool=state.tools.find(tool=>tool.id===task.toolId);
        if(!tool||!validGrant(state,task.agentId,task.toolId,id))throw new RuntimeFailure('permission_denied','The assigned tool, agent or connection changed before task preparation.',403);
        const args=await cognitive(task.agentId,'arguments',async context=>{
          const proposed=z.object({arguments:z.record(z.unknown())}).strict().parse(await clients.generate('arguments',{task,tool:{name:tool.title,inputSchema:tool.inputSchema},priorEvidence:[]},context)).arguments;
          validateArguments(tool.inputSchema,proposed);return proposed;
        });
        flow.taskId=await store.conductorTask(caller,id,record.token,task.agentId,tool.id,args);flow.step='collect';
        if(tool.effect!=='read'&&!gridlockRoutedGrant(record.toolGrants,task.agentId,tool.id,tool.connectionId)) {
          flow.awaitingApproval=true;run.status='blocked';run.blockers=['Approve this exact task to allow the external operation. It may change data, create a job or use provider credits.'];
          run.stages=run.stages.map(stage=>stage.id==='collecting'?{...stage,status:'blocked',detail:'Awaiting approval of the displayed tool and arguments.'}:stage);
          run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Awaiting task approval'}:agent);
        }
      } else if(flow.step==='collect') {
        const task=flow.plan!.tasks[flow.index];activeAgent=task.agentId;
        await stage('collecting','collecting',`Executing task ${flow.index+1} of ${flow.plan!.tasks.length}.`);
        run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Collecting intelligence'}:agent);await save();
        const actor:Identity={subject:caller.subject,email:'',role:'worker',missionId:id,taskId:flow.taskId!};signal();
        let dispatched=false,notifyDispatch!:()=>void;
        const dispatchStarted=new Promise<void>(resolve=>{notifyDispatch=resolve;});
        const watched=Object.fromEntries(Object.entries(adapters).map(([kind,adapter])=>[kind,{check:adapter.check.bind(adapter),execute:((...args:Parameters<ToolAdapter['execute']>)=>adapter.execute(args[0],args[1],args[2],{...args[3],beforeDispatch:async()=>{await args[3].beforeDispatch();dispatched=true;notifyDispatch();}}))}])) as typeof adapters;
        const runtime=createAgentRuntime({store,adapters:watched,identity:{authenticate:async()=>actor},timeoutMs:Math.min(30000,remaining()-8000)});
        const collecting=runtime.execute(flow.taskId!);
        await Promise.race([dispatchStarted,collecting.then(()=>undefined)]);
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
        const invocation=await collecting;
        if(invocation.status==='indeterminate'||invocation.status==='running')throw new RuntimeFailure('timeout','The provider outcome is uncertain. Reconcile it before any alternative or retry.',409);
        if(invocation.status==='blocked')throw new RuntimeFailure(invocation.error?.code??'permission_denied',invocation.error?.message??'The task is blocked by current authorization.',409);
        let switchedTool=false;
        if(invocation.status!=='succeeded'){
          const reason=invocation.error?.message??'The assigned collection task returned a confirmed failure.';
          const retryKey=`${task.agentId}:${flow.index}`;
          const next=flow.plan!.tasks[flow.index+1];
          const plannedAlternate=Boolean(next&&next.agentId===task.agentId&&next.toolId!==task.toolId);
          const retried=(flow.toolRetry??= {})[retryKey]??0;
          const state=await store.conductorSnapshot(caller);
          const current=retried<1&&!plannedAlternate?await boundCatalog(state):undefined;
          const replacement=current?alternateCollectorTool(current.tools.filter(tool=>!flow.plan!.tasks.some(item=>item!==task&&item.agentId===task.agentId&&item.toolId===tool.id)),task.agentId,task.toolId):undefined;
          const holder=run.agents.find(agent=>agent.id===task.agentId);
          const withReplacement=replacement?flow.plan!.tasks.map((item,index)=>index===flow.index?{...item,toolId:replacement.id}:item):[];
          const allocation=replacement?allocateAgentTools(agentToolNeeds(task.agentId,withReplacement,holder?.toolIds??[])):undefined;
          const alternate=allocation&&withReplacement.every(item=>item.agentId!==task.agentId||allocation.toolIds.includes(item.toolId))?replacement:undefined;
          switchedTool=Boolean(alternate);
          flow.plan!.gaps.push(`Task ${flow.taskId}: ${reason}`.slice(0,2000));
          if(replacement&&!alternate)flow.plan!.gaps.push(`No replacement tool was assigned to ${holder?.name??task.agentId}: it already holds the 30 required tools ${SPLIT_OPS_NAME} allows.`);
          (flow.recoveryActions??=[]).push({taskId:flow.taskId!,invocationId:invocation.id,at:new Date().toISOString(),reason,nextAction:alternate?'Run the same collector again with a different reviewed tool.':flow.index+1<flow.plan!.tasks.length?'Continue only with the next independently planned and authorized task.':'No remaining assigned collection task; disclose coverage limits and escalate if validation cannot pass.'});
          if(alternate&&allocation){
            flow.toolRetry![retryKey]=retried+1;task.toolId=alternate.id;
            const directive=allocation.splitOps&&!holder?.splitOps?splitOpsDirective(holder?.name??task.agentId,allocation.splitOps):'';
            run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,task:directive?`${agent.task}\n${directive}`:agent.task,toolIds:allocation.toolIds,splitOps:allocation.splitOps,status:allocation.splitOps?`Collection failed. Running again with a different tool under ${SPLIT_OPS_NAME}.`:'Collection failed. Running again with a different tool.'}:agent);
            run=await store.conductorAssign(caller,id,record.token,run.agents,current?gridlockRoutedIds(current):undefined);
            flow.taskId=undefined;flow.step='prepare-task';
          }
        }
        collection=await store.conductorEvidence(caller,id);for(const evidence of collection)actualText(evidence.data);
        const prior=collection.filter(item=>item.invocationId!==invocation.id);
        const returned=collection.filter(item=>item.invocationId===invocation.id);
        const decisions=returned.map(item=>collectionSearchDecision(prior,item));
        const key=`${task.agentId}:${flow.index}`;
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
            if(empties<SEARCH_AGAIN_LIMIT&&!returned.some(item=>item.data&&typeof item.data==='object'&&(item.data as {outcome?:string}).outcome===NO_CREDIBLE_SOURCE)){
              flow.emptySearches[task.agentId]=empties+1;repeatSearch=true;flow.taskId=undefined;flow.step='prepare-task';
              run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'No new source. Searching again.'}:agent);
            }
          }
          const continuationKey=`${task.agentId}:${flow.index}`;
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
            const links=returned.flatMap(item=>pageLinks(item.data));
            const claimed=new Set(flow.claimedSources??[]);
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
          flow.index++;flow.taskId=undefined;
        }
        if(flow.pipeline)prioritizeUnstartedCollector(flow.plan!,flow.index,flow.startedCollectors??[]);
        if(flow.index<flow.plan!.tasks.length)flow.step='prepare-task';
        else if(flow.pipeline&&run.agents.some(agent=>!agent.artifacts))flow.step='define-receivers';
        else flow.step='review-learning';
      } else if(flow.step==='review-learning') {
        await finishCollection();
      } else if(flow.step==='validate') {
        await stage('validating','validating','Checking collected evidence, source coverage, quotations and publication dates.');
        if(!collection.length)throw new RuntimeFailure('unavailable','No actual provider evidence was collected. A mission cannot complete with a plan alone.',409);
        const material=collection.map(item=>({id:item.id,text:actualText(item.data),agentId:item.agentId,invocationId:item.invocationId,taskId:item.taskId,collectedAt:item.collectedAt,sourceUrl:typeof item.data==='object'&&item.data&&'url' in item.data&&typeof (item.data as {url?:unknown}).url==='string'?(item.data as {url:string}).url:''}));
        const progress=flow.validationProgress??={index:0,findings:[],issues:[],passed:true};
        const {findings,issues}=progress;let passed=progress.passed;
        const queue=validationReplicaQueue(material);
        for(const item of queue.slice(progress.index,progress.index+1)){
          const prior=material.filter(other=>other.agentId!==item.agentId&&other.sourceUrl).map(other=>other.sourceUrl);
          const checked=await cognitive('a6','validate',async context=>{const parsed=validationSchema.parse(await clients.generate('validate',{evidence:[item],directive:VALIDATION_DIRECTIVE,priorSources:prior},context));verifyCollectedEvidence(record.input,collection.filter(row=>row.id===item.id),parsed,record.governanceVersion==='1',false);return parsed;});
          findings.push(...checked.findings);issues.push(...checked.issues);if(!checked.passed)passed=false;progress.index++;progress.passed=passed;
        }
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
        const rejected=new Set([...duplicates,...findings.filter(item=>item.assessment?.scope==='out').map(item=>item.evidenceId)]);
        const acceptedCollection=collection.filter(item=>!rejected.has(item.id));
        flow.validation={passed,findings:findings.filter(item=>!rejected.has(item.evidenceId)),issues};
        verifyCollectedEvidence(record.input,acceptedCollection,flow.validation,record.governanceVersion==='1');assertMissionCoverage(record.mission,flow.validation.findings.map(finding=>finding.sourceCategory));
        const referenceText=`${record.input.missionRequest.objective??''}\n${record.input.missionRequest.text}`;
        const referenceGap=referenceCoverageGap(referenceText,flow.validation.findings.map(finding=>finding.sourceUrl),record.input.missionRequest.searchScope);
        if(referenceGap&&flow.plan!.gaps.length<30&&!flow.plan!.gaps.some(item=>item.startsWith('Source reference coverage')))flow.plan!.gaps.push(referenceGap);
        try{await rememberDiscoveredOutlets(referenceText,flow.validation.findings.map(finding=>({url:finding.sourceUrl,category:finding.sourceCategory})));}catch{/* A missed directory update does not reject collected evidence. */}
        try{const pmesii=await applyCountryPmesii(referenceText,flow.validation.findings.map(finding=>({quote:finding.quote,sourceUrl:finding.sourceUrl,publishedAt:finding.publishedAt})));if(pmesii.updated&&flow.plan!.gaps.length<30&&!flow.plan!.gaps.some(item=>item.startsWith('Country PMESII')))flow.plan!.gaps.push(`Country PMESII recorded ${pmesii.updated} sourced update(s) for ${pmesii.country}. Prior statements stay on the row when a newer finding replaces them.`);}catch{/* A missed PMESII update does not reject collected evidence. */}
        const reviewedEvidence=verifyCollectedEvidence(record.input,acceptedCollection,flow.validation,record.governanceVersion==='1');
        const route=validationRoute(record.input.features,flow.analyticAssignment,`${record.input.missionRequest.objective??''} ${record.input.missionRequest.text}`);flow.supportAgents=route.agents;
        run.result=promoteMissionIntelligence({result:run.result,findings:flow.validation.findings,evidence:reviewedEvidence,features:featureIds.filter(id=>id!=='export'&&record.input.features[id]),generatedAt:new Date().toISOString()});
        run.agents=run.agents.map(agent=>agent.id==='a6'?{...agent,status:route.agents.length?'Evidence validated. Passing sources to the selected analysis agents.':'Evidence validated. Passing sources to QA.'}:agent);finish('validating',route.agents.length?'Validated sources are going to the analytic agents this mission requires.':'Collected evidence passed validation and is going to QA.');flow.step=route.agents.length?'analyze':'consolidate';flow.analysisIndex=0;
        }
        }
      } else if(flow.step==='analyze') {
        const agentId=flow.supportAgents?.[flow.analysisIndex??0];
        if(!agentId)flow.step='consolidate';
        else {
          const state=await store.conductorSnapshot(caller),specialist=state.agents.find(item=>item.id===agentId&&item.enabled);
          if(!specialist){flow.plan!.gaps.push(`${agentId} is required by this mission, but that agent is not enabled.`);flow.analysisIndex=(flow.analysisIndex??0)+1;}
          else {
            if(!run.agents.some(agent=>agent.id===agentId))run.agents.push({id:agentId,name:specialist.name,task:agentId===EXTRACTION_AGENT_ID?'Extract requested artifacts from original sources.':'Review validated mission sources.',expertise:[specialist.role],status:'selected',toolIds:[]});
            run=await store.conductorAssign(caller,id,record.token,run.agents);
            if(!run.agents.find(agent=>agent.id===agentId)?.artifacts)await define(agentId);
            else {
              const reviewedEvidence=verifyCollectedEvidence(record.input,collection.filter(item=>flow.validation!.findings.some(finding=>finding.evidenceId===item.id)),flow.validation!,record.governanceVersion==='1');
              const analysisReports=flow.analysisReports??=[];
              if(agentId===EXTRACTION_AGENT_ID){
                const packets=validationReplicaQueue(extractionPackets(reviewedEvidence,analysisReports)),index=flow.extractionIndex??0,packet=packets[index];
                if(packet)analysisReports.push(await cognitive(agentId,'analyze',async context=>clients.generate('analyze',{originalSource:packet.originalSource,analysis:packet.analysis,directive:EXTRACTION_DIRECTIVE,mission:record.input.missionRequest},context)));
                flow.extractionIndex=index+1;if(flow.extractionIndex>=packets.length)flow.analysisIndex=(flow.analysisIndex??0)+1;
              } else {analysisReports.push(await cognitive(agentId,'analyze',async context=>clients.generate('analyze',{evidence:reviewedEvidence,mission:record.input.missionRequest},context)));flow.analysisIndex=(flow.analysisIndex??0)+1;}
            }
          }
          if((flow.analysisIndex??0)>=(flow.supportAgents??[]).length)flow.step='consolidate';
        }
      } else if(flow.step==='consolidate') {
        await stage('consolidating','consolidating','QA is consolidating validated intelligence and packaging the requested deliverable.');
        const evidence=verifyCollectedEvidence(record.input,collection.filter(item=>flow.validation!.findings.some(finding=>finding.evidenceId===item.id)),flow.validation!,record.governanceVersion==='1');
        const consolidated=await cognitive('a11','consolidate',async context=>verifyConsolidation(record.input,evidence,await clients.generate('consolidate',{evidence,validation:flow.validation,reports:flow.analysisReports??[],directive:QA_DIRECTIVE,collectionGaps:flow.plan!.gaps},context)));
        run.result=promoteMissionIntelligence({result:{...consolidated,gaps:[...new Set([...consolidated.gaps,...flow.plan!.gaps])].slice(0,100),evidence,qa:{status:'needs-review'},generatedAt:new Date().toISOString()},findings:flow.validation!.findings,evidence,features:featureIds.filter(id=>id!=='export'&&record.input.features[id]),generatedAt:new Date().toISOString()});
        await save();
        run.agents=run.agents.map(agent=>agent.id==='a11'?{...agent,status:'Intelligence consolidated and packaged'}:agent);
        finish('consolidating','QA consolidated the intelligence. Requirements review is next.');flow.step='qa';
      } else if(flow.step==='qa') {
        await stage('qa','validating','QA is reviewing the package against the mission, then sending it to the conductor.');
        const evidence=run.result!.evidence;
        const progress=flow.qaProgress??={index:0,evidenceIds:[]};
        const queue=qaReplicaQueue(evidence);
        for(const source of queue.slice(progress.index,progress.index+1)){
          const checked=await cognitive('a11','qa',async context=>{
            const parsed=qaSchema.parse(await clients.generate('qa',{result:run.result,source,validation:flow.validation,directive:QA_DIRECTIVE},context));
            if(!parsed.passed||parsed.issues.length){run.result!.qa={status:'failed',reviewedAt:new Date().toISOString()};throw new RuntimeFailure('unavailable','QA did not pass. '+parsed.issues.join(' ').slice(0,2500),409);}
            return parsed;
          });
          progress.index++;progress.evidenceIds=[...new Set([...progress.evidenceIds,...checked.evidenceIds])];
        }
        if(progress.index===queue.length){
          const cited=reportCitationIds({sections:run.result!.sections.map(section=>({evidenceIds:section.evidenceIds??[]})),formattedReport:run.result!.formattedReport});
          if(progress.evidenceIds.some(id=>!evidence.some(item=>item.id===id))||[...cited].some(id=>!progress.evidenceIds.includes(id))||evidence.some(item=>!progress.evidenceIds.includes(item.id))) {
            run.result!.qa={status:'failed',reviewedAt:new Date().toISOString()};throw new RuntimeFailure('unavailable','QA did not cover every cited and collected source.',409);
          }
          flow.step='report';
        }
      } else if(flow.step==='report') {
        await stage('qa','validating','The Mission Conductor is reviewing the saved quality checks and final deliverable.');
        const evidence=run.result!.evidence;
        const packaged=conductorPackage({intelligence:run.result,sources:evidence,artifacts:flow.analysisReports??[],reports:flow.analysisReports??[],deliverable:record.input.missionRequest.expectedDeliverable});
        await cognitive('a1','report',async context=>{
          const review:z.infer<typeof qaSchema>=qaSchema.parse(await clients.generate('report',packaged,context));
          if(!review.passed||review.issues.length||review.evidenceIds.some(evidenceId=>!evidence.some(item=>item.id===evidenceId))){run.result!.qa={status:'failed',reviewedAt:new Date().toISOString()};throw new RuntimeFailure('unavailable','The conductor did not accept the QA package. '+(review.issues.length?review.issues.join(' '):review.passed?'The report review cites evidence outside this package.':'The package was rejected.').slice(0,2500),409);}
          return review;
        });
        run.result!.qa={status:'passed',reviewedAt:new Date().toISOString()};run.status='completed';run.agents=run.agents.map(agent=>({...agent,status:'Completed'}));finish('qa','QA sent the package to the conductor, and the conductor accepted it for reporting.');flow.step='done';
      }
    } catch(error) {
      const failure=safeFailure(error);run.status=['timeout','audit_unavailable','storage_unavailable'].includes(failure.code)?'indeterminate':failure.code==='provider_error'?'failed':'blocked';
      run.blockers=[...run.blockers,failure.message.slice(0,4000)];flow.awaitingApproval=false;
      run.agents=run.agents.map(agent=>agent.id===activeAgent?{...agent,status:run.status}:agent);
      run.stages=run.stages.map(stage=>stage.id===activeStage||stage.status==='running'?{...stage,status:run.status==='failed'?'failed':'blocked',detail:failure.message.slice(0,4000)}:stage);
    }
    run=(await store.conductorCheckpoint(caller,id,record.token,{run,workflow:flow,collection})).run;
    if(terminal(run.status)){try{await publishMissionRepository(repositoryFromRun(run,record.input,collection.map(item=>({id:item.id,text:typeof item.data==='string'?item.data:JSON.stringify(item.data??'')}))));}catch{/* A missed repository write does not erase the saved mission. */}}
    return view(caller,id);
  }
  async function discuss(caller:Caller,id:string,commandId:string,revision:number,expectedDigest:string,message:string,actor:Identity) {
    const claim=await store.conductorBeginPlanDiscussion(caller,id,commandId,revision,expectedDigest,message,actor);
    if(!claim.acquired)return view(caller,id);
    const record=claim.record;const review=record.workflow!.review!;
    try {
      const state=await store.conductorSnapshot(caller),catalog=planningCatalog(state,8,await missionToolMap(state,missionIntake(record),workspaceHistory(state,record)));
      const agent=record.run.agents.find(item=>item.id==='a1')!;
      const worker:Identity={subject:caller.subject,email:'',role:'worker',missionId:id,taskId:`cognitive:${id}:a1`};
      const result:{message:string;plan?:MissionPlan;resolution:PlanDiscussionResolution}=await store.runCognitive('a1',id,{family:'conductor:plan-review',approach:'Apply owner direction to the current mission requirements and proposal',steps:['Require structured completion; continue a completed text-only reply once using only the output tool','Apply clear owner changes or ask a specific contextual clarification','Save requirements, specialist selection and proposal together, then return to owner review'],validation:['Authority is user, then Conductor, then other agents','Quote owner direction for requirements changes and retain unrelated requirements','Block acceptance until pending requests are resolved','Never interpret chat as plan acceptance or invent unavailable collection'],contract:{protocol:PROTOCOL,phase:'plan-review',version:2},parameterShape:{message:'owner-request',plan:'current-proposal',requirements:'owner-revisable'},revisionReason:'Owner-directed plan discussion replaces immutable scope refusal and recovers completed text-only replies with one output-only continuation. Learning stays off until after agent execution, so the discussion consults no recorded failures.',addressesFailures:[]},worker,async(learning,configuration)=>{
        const response=planDiscussionSchema.parse(await clients.generate('plan-review',{...catalog,currentPlan:proposalOnly(review.plan),analyticAssignment:review.analyticAssignment,discussion:review.messages,pendingRequest:pendingPlanDiscussion(review)??null,message,currentRequirements:{...record.input.missionRequest,features:record.input.features,focus:record.mission?.focus,priority:record.mission?.priority,confidence:record.mission?.confidence},authority:OWNER_PLAN_AUTHORITY}, {agent,input:record.input,mission:record.mission,review:learning,configuration,delegationCatalog:catalog,signal:AbortSignal.timeout(60000)}));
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
