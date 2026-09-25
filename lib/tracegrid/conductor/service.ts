import { z } from 'zod';
import { createSourceRetrievalService } from '../source-retrieval/service';
import { foundationArtifacts, foundationMetadata } from '../governance/foundation';
import { createAgentRuntime } from '../runtime/engine';
import { RuntimeFailure, type Evidence, type Identity, type ToolAdapter } from '../runtime/contracts';
import type { createDurableStore } from '../runtime/durable-store';
import type { RuntimeState } from '../runtime/persistence-types';
import type { LearningReview, MethodRevision } from '../runtime/learning';
import { validateArguments } from '../runtime/validation';
import { safeFailure, sanitize } from '../runtime/sanitize';
import { artifactsSchema, capabilitiesSchema, featureIds, PROTOCOL, sourceIds, terminal, type Caller, type ConductorInput, type ConductorRun, type StoredRun } from './contracts';
import { toolSelectionMandate } from '../governance/execution';
import { agentContract, assertAgentAssignments, handoffFields, tailorAgent } from '../agent-contracts';
import { automationMissionBounds, missionAutomationTailoring } from '../automation-tailoring';
import { readAgentContractReference } from '../agent-contract-table';
import { liveCommandPage, readPlanningContext } from '../combatant-command-sites';
import { referenceCoverageGap, rememberDiscoveredOutlets } from '../command-source-reference';
import { applyCountryPmesii } from '../country-pmesii';
import { relevantRepository, repositoryFromRun } from '../mission-repository';
import { publishMissionRepository, readMissionRepository } from '../mission-repository-table';
import { providerDefinition } from '../provider-catalog';
import { providerAppToolBlocked } from '../result-access';
import { missionToolMap, type ToolMapRow } from '../tool-map';
import { projectedRun, validGrant } from './store';
import { confidenceContributionValues, evidenceGovernanceSchema } from '../source-governance';
import { alternateCollectorTool, widenCollectionPlan } from './wide-net';
import { applyExternalSearchDirective, identifiedSources, queueSourceReplicas, retaskReplica, SEARCH_CONTINUE_LIMIT, searchShouldContinue } from './source-handoff';
import { adoptPlannerDraft, analyticDecisionNote, decideAnalyticAgents, duplicateSources, extractionPackets, EXTRACTION_AGENT_ID, EXTRACTION_DIRECTIVE, rescopeTaskText, scopeKickbacks, validationReplicaQueue, validationRoute, validationUnits, VALIDATION_DIRECTIVE } from './validation-handoff';
import { conductorPackage, QA_DIRECTIVE, qaReplicaQueue } from './qa-handoff';
import { NO_CREDIBLE_SOURCE, SEARCH_AGAIN_LIMIT } from './search-policy';

type Store=ReturnType<typeof createDurableStore>;
export type Phase='plan'|'plan-review'|'arguments'|'validate'|'consolidate'|'analyze'|'qa'|'report';
export type CognitiveContext={delegationCatalog?:ReturnType<typeof planningCatalog>;agent:ConductorRun['agents'][number];input:ConductorInput;mission?:import('../intelligence-types').Mission;configuration:Record<string,unknown>;review:LearningReview;signal:AbortSignal};
import { formattedReportSchema, validateFormattedReport, reportCitationIds } from '../deliverables';
import { promoteMissionIntelligence } from './promotion';
export type ConductorClients={
  blockers():string[];
  preflight?():Promise<string[]>;
  artifacts(context:CognitiveContext):Promise<z.infer<typeof artifactsSchema>>;
  generate(phase:Phase,payload:unknown,context:CognitiveContext):Promise<unknown>;
};
export { planSchema } from './contracts';
import { planSchema } from './contracts';
const validationAssessmentSchema=z.object({sourceAccuracy:z.enum(['pass','fail']),relevance:z.enum(['pass','fail']),scope:z.enum(['in','out']),confidence:z.enum(confidenceContributionValues)}).strict();
export const validationSchema=z.object({passed:z.boolean(),findings:z.array(z.object({evidenceId:z.string(),relevant:z.boolean(),quote:z.string().min(1).max(4000),sourceUrl:z.string().url(),sourceCategory:z.enum(sourceIds),publishedAt:z.string().datetime().nullable(),publishedAtQuote:z.string().max(1000).nullable(),governance:evidenceGovernanceSchema.optional(),assessment:validationAssessmentSchema.optional()}).strict()).max(200),issues:z.array(z.string().max(2000)).max(30)}).strict();
const consolidationSchema=z.object({formattedReport:formattedReportSchema.optional(),summary:z.string().min(1).max(12000),sections:z.array(z.object({feature:z.enum(featureIds),title:z.string().min(1).max(300),content:z.string().min(1).max(8000),evidenceIds:z.array(z.string()).min(1).max(30)}).strict()).max(14),gaps:z.array(z.string().max(2000)).max(50)}).strict();
export const qaSchema=z.object({passed:z.boolean(),issues:z.array(z.string().max(2000)).max(30),evidenceIds:z.array(z.string()).min(1).max(200)}).strict();
export function registryCapabilities(state:RuntimeState,extra:string[]=[]) {
  const tools=state.tools.slice(0,500).map(tool=>{const connection=state.connections.find(item=>item.id===tool.connectionId);return {id:tool.id,connectionId:tool.connectionId,name:String(sanitize(tool.title)),effect:tool.effect,available:Boolean(tool.available&&connection?.enabled&&connection.health==='Connected'&&connection.lastCheckedAt&&tool.connectionRevision===connection.revision),agentIds:state.agents.filter(agent=>validGrant(state,agent.id,tool.id)).map(agent=>agent.id)};});
  const blockers=[...extra];
  try{foundationMetadata();}catch(error){blockers.push(error instanceof RuntimeFailure?error.message:'The locked Mission Conductor foundation is unavailable.');}
  for(const id of ['a1','a6','a11'])if(!state.agents.some(agent=>agent.id===id&&agent.enabled))blockers.push(`Required agent ${id} is disabled or unavailable.`);
  if(!tools.some(tool=>tool.available&&tool.agentIds.some(id=>!['a1','a6','a11'].includes(id))))blockers.push('No connected, available tool can be assigned to an enabled specialist. Check integrations in TraceGrid.');
  if(state.tools.length>500)blockers.push('The registry exceeds this bridge’s 500-tool contract; narrow the reviewed catalog before dispatch.');
  return capabilitiesSchema.parse({protocol:PROTOCOL,ready:blockers.length===0,tools,blockers:blockers.slice(0,50)});
}
export function planningCatalog(state:RuntimeState,maxTasks=8,toolMap?:ToolMapRow[]) {
  const agents=state.agents.filter(agent=>agent.enabled&&!['a1','a6','a11'].includes(agent.id));
  const mapped=new Map((toolMap??[]).map(row=>[row.toolId,new Set(row.agentIds)]));
  const tools=state.tools.filter(tool=>{
    const connection=state.connections.find(item=>item.id===tool.connectionId);
    if(providerAppToolBlocked(connection?.providerId,tool.remoteName,tool.title)||!tool.available)return false;
    if(connection?.kind==='mcp'&&toolMap&&!mapped.has(tool.id))return false;
    const listed=mapped.get(tool.id);
    return !tool.approvedForHarmlessTest&&agents.some(agent=>validGrant(state,agent.id,tool.id)&&(!listed||listed.has(agent.id)));
  }).map(tool=>{const connection=state.connections.find(item=>item.id===tool.connectionId);const listed=mapped.get(tool.id);const purpose=toolMap?.find(row=>row.toolId===tool.id)?.capability??providerDefinition(connection?.providerId??'')?.description??tool.title;const agentIds=agents.filter(agent=>validGrant(state,agent.id,tool.id)&&(!listed||listed.has(agent.id))).map(agent=>agent.id);return {id:tool.id,name:tool.title,provider:connection?.name,providerId:connection?.providerId,purpose:purpose.slice(0,500),effect:tool.effect,parameters:Object.keys((tool.inputSchema.properties??{}) as object).slice(0,40),agentIds};});
  return {maxTasks,selectionRule:`${toolSelectionMandate} MCP assignments come from the Mission Tool Map. Tools that only run inside a provider app, or whose results TraceGrid cannot render, are not in that map and cannot be assigned. Assign a source only when that agent's contract lists it. Assign one task to every collector or signal agent that can search a requested source, and include every in-scope source that agent is designed to search. Do not assign an agent with no overlap. More in-scope sources and signals are better. If a collector's tool fails, its second run uses a different reviewed tool for that same agent. Do not repeat the failed tool. Read Capabilities and Suggested Tools from the Agent Contracts table. A selected source with no designed agent is a gap, not a task. Each return uses the fixed handoff fields.`,agents:agents.map(({id,name,role})=>{const contract=agentContract(id);return {id,name,role,toolIds:tools.filter(tool=>tool.agentIds.includes(id)).map(tool=>tool.id),sources:contract.sources,focus:contract.focus,features:contract.features,handoff:handoffFields};}),tools};
}
const normalize=(value:string)=>value.replace(/\s+/g,' ').trim();
export function actualText(data:unknown) {
  const cleaned=sanitize(data);const parts:string[]=[];
  const visit=(value:unknown)=>{if(typeof value==='string')parts.push(value);else if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')Object.entries(value).forEach(([key,item])=>{parts.push(key);visit(item);});else if(value!=null)parts.push(String(value));};visit(cleaned);
  const text=parts.join('\n');if(!text.trim()||text.length>60000)throw new RuntimeFailure('unavailable','Collected evidence is empty or exceeds the bounded review size. Preserve the provider result and narrow a new mission after reconciliation.',409);return text;
}
export function verifyCollectedEvidence(input:ConductorInput,evidence:Evidence[],review:z.infer<typeof validationSchema>,requireGovernance=false) {
  if(!review.passed||review.issues.length||!evidence.length)throw new RuntimeFailure('unavailable','Validation did not establish relevant collected evidence. '+review.issues.join(' ').slice(0,2000),409);
  const scope=input.missionRequest.searchScope;const findings=new Map(review.findings.map(item=>[item.evidenceId,item]));
  if(scope?.mode==='selected'&&scope.sources.some(id=>!review.findings.some(finding=>finding.sourceCategory===id)))throw new RuntimeFailure('unavailable','Collected evidence does not cover every explicitly selected source category.',409);
  if(findings.size!==evidence.length||review.findings.length!==evidence.length)throw new RuntimeFailure('unavailable','Validation must review each actual evidence record exactly once.',409);
  return evidence.map(item=>{
    const text=actualText(item.data);const finding=findings.get(item.id);const url=finding?new URL(finding.sourceUrl):null;
    if(!finding||!finding.relevant||!normalize(text).includes(normalize(finding.quote))||!text.includes(finding.sourceUrl)||!url||!['https:','http:'].includes(url.protocol)||url.username||url.password||/[?&](token|key|secret|password|api_key)=/i.test(url.search)||scope?.mode==='selected'&&!scope.sources.includes(finding.sourceCategory))throw new RuntimeFailure('unavailable','Evidence relevance, quotations, source provenance or requested source scope could not be verified.',409);
    if(requireGovernance&&(!finding.governance?.claim||finding.governance.validationStatus!=='Validated'||!['Validated','Supported'].includes(finding.governance.evidenceStatus)))throw new RuntimeFailure('unavailable','Claim-specific source assessment and validation are required before synthesis.',409);
    if(scope?.start||scope?.end){const published=Date.parse(finding.publishedAt??'');if(!Number.isFinite(published)||!finding.publishedAtQuote||!normalize(text).includes(normalize(finding.publishedAtQuote))||!finding.publishedAtQuote.includes(finding.publishedAt!.slice(0,10))||scope.start&&published<Date.parse(scope.start)||scope.end&&published>Date.parse(scope.end))throw new RuntimeFailure('unavailable','The requested publication window could not be verified from collected source evidence.',409);}
    return {id:item.id,text,sourceUrl:finding.sourceUrl,invocationId:item.invocationId,agentId:item.agentId,taskId:item.taskId,...(finding.governance?{governance:finding.governance}:{})};
  });
}
export function verifyConsolidation(input:ConductorInput,evidence:{id:string}[],raw:unknown) {
  const result=consolidationSchema.parse(raw);const expected=featureIds.filter(id=>id!=='export'&&input.features[id]);const ids=new Set(evidence.map(item=>item.id));
  if(result.sections.length!==expected.length||new Set(result.sections.map(item=>item.feature)).size!==expected.length||result.sections.some(section=>!expected.includes(section.feature)||section.evidenceIds.some(id=>!ids.has(id))))throw new RuntimeFailure('unavailable','Consolidation must cover exactly the selected features with actual evidence references.',409);
  try{validateFormattedReport(input.missionRequest.expectedDeliverable,result.formattedReport,ids);}catch(error){throw new RuntimeFailure('unavailable',error instanceof Error?error.message:'The report format could not be verified.',409);}return result;
}
export function createConductorService({store,clients,adapters,readCommandPage=liveCommandPage}:{store:Store;clients:ConductorClients;adapters:Record<'mcp'|'api'|'managed',ToolAdapter>;readCommandPage?:typeof liveCommandPage}) {
  const capabilities=async(caller:Caller)=>registryCapabilities(await store.conductorSnapshot(caller),clients.blockers());
  async function submit(caller:Caller,requestId:string,bodyDigest:string,input:ConductorInput) {
    const reservation=await store.conductorBegin(caller,requestId,bodyDigest,input);
    if(!reservation.acquired)return projectedRun(reservation.record);
    const record:StoredRun=reservation.record;let run=record.run;let activeStage='planning';let activeAgent:string|undefined;
    const remaining=()=>Date.parse(record.deadline)-Date.now();
    const signal=()=>{if(remaining()<8000)throw new RuntimeFailure('timeout','The bounded submission cannot safely start another stage. Existing calls require reconciliation; polling will not resume execution.',504);return AbortSignal.timeout(Math.min(30000,remaining()-5000));};
    const save=async()=>{run=await store.conductorSave(caller,run.id,record.token,run);if(terminal(run.status)){try{await publishMissionRepository(repositoryFromRun(run,input));}catch{/* A missed repository write does not erase the saved mission. */}}};
    async function stage(id:string,status:ConductorRun['status']) {activeStage=id;run.status=status;run.stages=run.stages.map(item=>item.id===id?{...item,status:'running'}:item);await save();}
    function completed(id:string,detail?:string) {run.stages=run.stages.map(item=>item.id===id?{...item,status:'completed',...(detail?{detail}: {})}:item);}
    async function cognitive<T>(agentId:string,phase:string,execute:(context:CognitiveContext)=>Promise<T>) {
      activeAgent=agentId;
      const agent=run.agents.find(item=>item.id===agentId);if(!agent)throw new RuntimeFailure('permission_denied','The agent is not selected for this run.',403);
      const state=await store.conductorSnapshot(caller);const revision=state.agents.find(item=>item.id===agentId)?.configuration.learningMethod as MethodRevision|undefined;
      const actor:Identity={subject:caller.subject,email:'',role:'worker',missionId:run.id,taskId:`cognitive:${run.id}:${agentId}`};
      return store.runCognitive(agentId,run.id,{family:`conductor:${phase}`,approach:`Perform ${phase} within the submitted source and feature scope`,steps:['Review the assigned Success and Failure tables',`Apply the agent definition and perform ${phase}`,'Validate output and preserve provenance'],validation:['Respect exact grants and approval requirements','Keep requested source, date, language and analytical scope','Reject invented collection, citations and completion'],contract:{protocol:PROTOCOL,phase,version:1},parameterShape:{input:'qualified-mission',records:'scoped-evidence'},revisionReason:'',addressesFailures:[],...revision},actor,async(review,configuration)=>execute({agent,input,review,configuration,delegationCatalog:agentId==='a1'?planningCatalog(state,phase==='plan'?3:8,phase==='plan'?await missionToolMap(state):undefined):undefined,signal:signal()}));
    }
    async function define(agentId:string) {
      const artifacts=await cognitive(agentId,agentId==='a1'?'foundation':'specify',async context=>artifactsSchema.parse(agentId==='a1'?foundationArtifacts(record.foundationVersion??'1'):await clients.artifacts(context)));
      run.agents=run.agents.map(agent=>agent.id===agentId?{...agent,status:'specified',artifacts:{...artifacts,appliedAt:new Date().toISOString()}}:agent);await save();
    }
    try {
      const initial=await store.conductorSnapshot(caller);const checks=registryCapabilities(initial,clients.blockers());
      if(!checks.ready)throw new RuntimeFailure('not_configured',checks.blockers.join(' ').slice(0,3500),409);
      if(input.missionRequest.searchScope?.output.mode==='translated')throw new RuntimeFailure('tool_unavailable','Translated output requires a reviewed translation tool and its exact agent grant in the TraceGrid workflow. AnyToSpeech is not configured for this stage; no translation fallback was run.',409);
      const roles: [string,string][]=[['a1','Plan authorized collection. Review the QA package and keep dynamic reporting current.'],['a6','Validate relevance, quotations, source categories, provenance and publication dates of the collected records.'],['a11','Consolidate intelligence, independently review it against the mission, package the requested deliverable, and send the full package to the conductor.']];
      run.agents=roles.map(([id,task])=>{const agent=initial.agents.find(item=>item.id===id)!;return {id,name:agent.name,task,expertise:[agent.role],status:'selected',toolIds:[]};});
      run=await store.conductorAssign(caller,run.id,record.token,run.agents);
      await stage('specifying','specifying');await define('a1');
      const place=[input.missionRequest.objective,input.missionRequest.text,record.mission?.intake?.details?.where].filter(Boolean).join('\n');
      const planningContext=await readPlanningContext(place,readCommandPage);
      await stage('planning','planning');
      const catalog=planningCatalog(initial,8,await missionToolMap(initial));let analyticAssignment:string[]=[];
      const planner=initial.agents.find(agent=>agent.id==='a2'&&agent.enabled);
      let plannerDraft:{agentId:string;toolId:string;task:string;sources:string[]}[]|undefined;
      if(planner){
        if(!run.agents.some(agent=>agent.id==='a2'))run.agents.push({id:'a2',name:planner.name,task:'Draft the mission plan for the Mission Conductor to decide.',expertise:[planner.role],status:'selected',toolIds:[]});
        run=await store.conductorAssign(caller,run.id,record.token,run.agents);
        if(!run.agents.find(agent=>agent.id==='a2')?.artifacts)await define('a2');
        const drafted=await cognitive<z.infer<typeof planSchema>>('a2','plan',async context=>{
          const agentReference=await readAgentContractReference();
          const scope=input.missionRequest.searchScope;
          const missionRepository=relevantRepository(await readMissionRepository(),{missionId:run.id,objective:`${input.missionRequest.objective??''} ${input.missionRequest.text}`,sources:scope?.mode==='selected'?[...scope.sources]:[],features:featureIds.filter(id=>input.features[id])});
          return planSchema.parse(await clients.generate('plan',{...catalog,agentReference,missionRepository,role:'planner-draft',frameOfReference:planningContext.frameOfReference,...(planningContext.commandSites.length?{commandSites:planningContext.commandSites}:{}),...(planningContext.countrySites.length?{countrySites:planningContext.countrySites}:{})},context));
        });
        if(!drafted.blockers.length)plannerDraft=drafted.tasks;
      }
      const planned=await cognitive<z.infer<typeof planSchema>>('a1','plan',async context=>{
        const agentReference = await readAgentContractReference();
        const scope=input.missionRequest.searchScope;
        const missionRepository=relevantRepository(await readMissionRepository(),{missionId:run.id,objective:`${input.missionRequest.objective??''} ${input.missionRequest.text}`,sources:scope?.mode==='selected'?[...scope.sources]:[],features:featureIds.filter(id=>input.features[id])});
        const past=[...missionRepository.map(row=>({text:`${row.outcome} ${row.gaps}`})),...context.review.relevantSuccesses.map(entry=>({text:`${entry.lesson} ${entry.result}`})),...context.review.relevantFailures.map(entry=>({text:`${entry.lesson} ${entry.result}`}))];
        const analyticDecision=decideAnalyticAgents(input.features,past,`${input.missionRequest.objective??''} ${input.missionRequest.text}`);analyticAssignment=analyticDecision.assigned;
        const candidate=planSchema.parse(await clients.generate('plan',{...catalog,agentReference,missionRepository,plannerDraft,frameOfReference:planningContext.frameOfReference,...(planningContext.commandSites.length?{commandSites:planningContext.commandSites}:{}),...(planningContext.countrySites.length?{countrySites:planningContext.countrySites}:{})},context));
        if(plannerDraft&&!candidate.blockers.length){
          const adopted=adoptPlannerDraft(plannerDraft,candidate.tasks,past);
          candidate.tasks=adopted.tasks as typeof candidate.tasks;
          const departure=adopted.dropped.length||adopted.added.length?`Conductor departed from the planner draft. Dropped ${adopted.dropped.join(', ')||'none'}. Added ${adopted.added.join(', ')||'none'}.`:'Conductor adopted the planner draft.';
          if(candidate.gaps.length<30)candidate.gaps.push(departure.slice(0,2000));
        }
        const note=analyticDecisionNote(analyticDecision);if(!candidate.blockers.length&&note&&candidate.gaps.length<30)candidate.gaps.push(note);
        if(candidate.tasks.length>8)throw new RuntimeFailure('tool_unavailable','The bounded submission supports at most eight collection tasks, one for each collector or signal agent in scope.',409);
        for(const task of candidate.tasks){if(!catalog.tools.some(tool=>tool.id===task.toolId&&tool.agentIds.includes(task.agentId))||input.missionRequest.searchScope?.mode==='selected'&&task.sources.some(id=>!input.missionRequest.searchScope!.sources.includes(id)))throw new RuntimeFailure('permission_denied','The plan selected a tool, agent or source outside the authorized scope.',403);}
        if(!candidate.blockers.length){
          const widened=widenCollectionPlan(candidate.tasks,candidate.gaps,input.missionRequest.searchScope,catalog.tools);
          candidate.tasks=applyExternalSearchDirective(widened.tasks);candidate.gaps=widened.gaps;
          assertAgentAssignments(candidate.tasks,candidate.gaps,input.missionRequest.searchScope,agentReference);
        }
        return candidate;
      });
      const checkedPlan=planned as z.infer<typeof planSchema>;
      if(checkedPlan.blockers.length)throw new RuntimeFailure('tool_unavailable',checkedPlan.blockers.join(' ').slice(0,3500),409);
      const bounds=automationMissionBounds(input,record.mission);const agentReference=await readAgentContractReference();for(const id of new Set(checkedPlan.tasks.map(task=>task.agentId))){const agent=initial.agents.find(item=>item.id===id)!;run.agents.push({id,name:agent.name,task:checkedPlan.tasks.filter(task=>task.agentId===id).map(task=>task.task).join('\n'),expertise:tailorAgent(id,bounds,agentReference.find(row=>row.agentId===id)).expertise,toolIds:[...new Set(checkedPlan.tasks.filter(task=>task.agentId===id).map(task=>task.toolId))],status:'selected'});}
      const automation=missionAutomationTailoring(`${input.missionRequest.text}\n${input.missionRequest.objective??''}`);if(automation)for(const agent of automation.agents)if(['a3','a4','a5','a7'].includes(agent.agentId)&&!checkedPlan.tasks.some(task=>task.agentId===agent.agentId)&&checkedPlan.gaps.length<30)checkedPlan.gaps.push(`Automation tailoring still needs ${agent.agentId} for ${automation.country} on ${automation.table}.`);
      run=await store.conductorAssign(caller,run.id,record.token,run.agents);completed('planning',checkedPlan.gaps.join(' ').slice(0,4000));await stage('specifying','specifying');
      for(const agent of run.agents.filter(item=>!item.artifacts))await define(agent.id);
      completed('specifying');await stage('collecting','collecting');
      const searchContinuations:Record<string,number>={};const pendingSources:Record<string,string[]>={};const claimedSources=new Set<string>();const emptySearches:Record<string,number>={};
      for(let index=0;index<checkedPlan.tasks.length;index++){
        const task=checkedPlan.tasks[index];let switched=false;
        while(true){
          const current=await store.conductorSnapshot(caller);const tool=current.tools.find(item=>item.id===task.toolId);
          if(!tool||!validGrant(current,task.agentId,task.toolId,run.id))throw new RuntimeFailure('permission_denied','The exact collection grant changed before execution.',403);
          const args=await cognitive(task.agentId,'arguments',async context=>{const proposed=z.object({arguments:z.record(z.unknown())}).strict().parse(await clients.generate('arguments',{task,tool:{name:tool.title,inputSchema:tool.inputSchema},priorEvidence:[]},context)).arguments;validateArguments(tool.inputSchema,proposed);return proposed;});
          const taskId=await store.conductorTask(caller,run.id,record.token,task.agentId,task.toolId,args);
          // The signed caller gets only this server-created task identity, never administrator access.
          const actor:Identity={subject:caller.subject,email:'',role:'worker',missionId:run.id,taskId};
          const runtime=createAgentRuntime({store,adapters,identity:{authenticate:async()=>actor},timeoutMs:Math.min(25000,remaining()-5000)});signal();
          const invocation=await runtime.execute(taskId);
          if(invocation.status==='indeterminate'||invocation.status==='running')throw new RuntimeFailure('timeout','Collection outcome is uncertain. No alternative or retry was dispatched.',409);
          if(invocation.status==='blocked')throw new RuntimeFailure(invocation.error?.code??'permission_denied',invocation.error?.message??'The task is blocked by current authorization.',409);
          if(invocation.status==='succeeded'){
            const collected=await store.conductorEvidence(caller,run.id);
            const returned=collected.filter(item=>item.invocationId===invocation.id);
            const queued=queueSourceReplicas(checkedPlan.tasks,index,returned.flatMap(item=>identifiedSources(item.data)),claimedSources);
            checkedPlan.tasks=queued.tasks;
            queued.tasks.filter(item=>item.duty==='extract'&&item.sourceRef).forEach(item=>claimedSources.add(item.sourceRef!));
            pendingSources[task.agentId]=[...(pendingSources[task.agentId]??[]),...queued.waiting.filter(id=>!(pendingSources[task.agentId]??[]).includes(id))];
            const continuationKey=`${task.agentId}:${index}`;
            const continuations=searchContinuations[continuationKey]??0;
            const fresh=queued.added+queued.waiting.length;
            const again=task.duty==='search'&&fresh>0&&returned.some(item=>searchShouldContinue(item.data))&&continuations<SEARCH_CONTINUE_LIMIT;
            if(again)searchContinuations[continuationKey]=continuations+1;
            const empty=task.duty==='search'&&fresh===0&&!returned.some(item=>item.data&&typeof item.data==='object'&&(item.data as {outcome?:string}).outcome===NO_CREDIBLE_SOURCE)&&(emptySearches[task.agentId]??0)<SEARCH_AGAIN_LIMIT;
            if(empty)emptySearches[task.agentId]=(emptySearches[task.agentId]??0)+1;
            const sourceRef=task.duty==='extract'?pendingSources[task.agentId]?.find(id=>!claimedSources.has(id)):undefined;
            if(sourceRef){pendingSources[task.agentId]=pendingSources[task.agentId].filter(id=>id!==sourceRef);claimedSources.add(sourceRef);Object.assign(task,retaskReplica(task,sourceRef));}
            const next=checkedPlan.tasks[index+1];
            const disseminated=task.duty==='extract'&&!pendingSources[task.agentId]?.length&&!(next&&next.duty==='extract'&&next.agentId===task.agentId);
            run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:sourceRef?'Replica finished. Taking the next waiting source.':empty?'No new source. Searching again.':again?'Continuing the source search.':disseminated?'Disseminated source extracts from replica collectors.':'collected'}:agent);
            await save();
            if(again||empty||sourceRef)index--;
            break;
          }
          checkedPlan.gaps.push(`Task ${taskId}: ${invocation.error?.message??'Confirmed collection failure'}`.slice(0,2000));
          const next=checkedPlan.tasks[index+1];
          const plannedAlternate=Boolean(next&&next.agentId===task.agentId&&next.toolId!==task.toolId);
          const alternate=!switched&&!plannedAlternate?alternateCollectorTool(planningCatalog(current,8,await missionToolMap(current)).tools,task.agentId,task.toolId):undefined;
          if(!alternate){run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,status:'Collection gap; reviewing remaining assigned tasks'}:agent);await save();break;}
          switched=true;task.toolId=alternate.id;
          run.agents=run.agents.map(agent=>agent.id===task.agentId?{...agent,toolIds:[...new Set([...agent.toolIds,alternate.id])],status:'Collection failed. Running again with a different tool.'}:agent);
          run=await store.conductorAssign(caller,run.id,record.token,run.agents);
        }
      }
      completed('collecting');await stage('validating','validating');
      const collected=await store.conductorEvidence(caller,run.id);if(!collected.length)throw new RuntimeFailure('unavailable','No actual provider evidence was collected. Source-only analysis cannot complete a mission.',409);
      const material=collected.map(item=>({id:item.id,text:actualText(item.data),agentId:item.agentId,invocationId:item.invocationId,taskId:item.taskId,collectedAt:item.collectedAt,sourceUrl:typeof item.data==='object'&&item.data&&'url' in item.data&&typeof (item.data as {url?:unknown}).url==='string'?(item.data as {url:string}).url:''}));
      const duplicates=duplicateSources(validationUnits(material,item=>item.sourceUrl));
      const reviewedFindings=[];const reviewedIssues:string[]=[];let reviewPassed=true;
      for(const item of validationReplicaQueue(material)){
        const prior=material.filter(other=>other.agentId!==item.agentId&&other.sourceUrl).map(other=>other.sourceUrl);
        const checked=await cognitive('a6','validate',async context=>{const parsed=validationSchema.parse(await clients.generate('validate',{evidence:[item],directive:VALIDATION_DIRECTIVE,priorSources:prior},context));verifyCollectedEvidence(input,collected.filter(row=>row.id===item.id),parsed,record.governanceVersion==='1');return parsed;});
        reviewedFindings.push(...checked.findings);reviewedIssues.push(...checked.issues);if(!checked.passed)reviewPassed=false;
      }
      const kickbacks=scopeKickbacks(reviewedFindings,new Set());
      for(const kick of kickbacks){
        const origin=material.find(item=>item.id===kick.evidenceId);
        const planned=checkedPlan.tasks.find(task=>task.agentId===origin?.agentId);
        if(origin&&planned)checkedPlan.gaps.push(`Scope return ${kick.sourceUrl} to ${origin.agentId}. ${rescopeTaskText(kick.sourceUrl)}`.slice(0,2000));
      }
      const rejected=new Set([...duplicates,...reviewedFindings.filter(item=>item.assessment?.scope==='out').map(item=>item.evidenceId)]);
      const acceptedMaterial=material.filter(item=>!rejected.has(item.id));
      for(const id of duplicates)checkedPlan.gaps.push(`Source already brought by another collector: ${id}`.slice(0,2000));
      const reviewed={passed:reviewPassed,findings:reviewedFindings.filter(item=>!rejected.has(item.evidenceId)),issues:reviewedIssues};
      if(!acceptedMaterial.length)throw new RuntimeFailure('unavailable','Validation did not establish relevant collected evidence. '+reviewed.issues.join(' ').slice(0,2000),409);
      const acceptedCollected=collected.filter(item=>acceptedMaterial.some(row=>row.id===item.id));
      const evidence=verifyCollectedEvidence(input,acceptedCollected,reviewed,record.governanceVersion==='1');
      const referenceText=`${input.missionRequest.objective??''}\n${input.missionRequest.text}`;
      const referenceGap=referenceCoverageGap(referenceText,evidence.map(item=>item.sourceUrl),input.missionRequest.searchScope);
      if(referenceGap&&checkedPlan.gaps.length<30&&!checkedPlan.gaps.some(item=>item.startsWith('Source reference coverage')))checkedPlan.gaps.push(referenceGap);
      try{await rememberDiscoveredOutlets(referenceText,reviewed.findings.map(finding=>({url:finding.sourceUrl,category:finding.sourceCategory})));}catch{/* A missed directory update does not reject collected evidence. */}
      try{const pmesii=await applyCountryPmesii(referenceText,reviewed.findings.map(finding=>({quote:finding.quote,sourceUrl:finding.sourceUrl,publishedAt:finding.publishedAt})));if(pmesii.updated&&checkedPlan.gaps.length<30&&!checkedPlan.gaps.some(item=>item.startsWith('Country PMESII')))checkedPlan.gaps.push(`Country PMESII recorded ${pmesii.updated} sourced update(s) for ${pmesii.country}. Prior statements stay on the row when a newer finding replaces them.`);}catch{/* A missed PMESII update does not reject collected evidence. */}
      const route=validationRoute(input.features,analyticAssignment,`${input.missionRequest.objective??''} ${input.missionRequest.text}`);const analysisReports:unknown[]=[];
      const validationStatus=route.destination==='qa'?'Evidence validated. Passing sources to QA.':`Evidence validated. Passing sources to ${route.agents.join(', ')}.`;
      run.agents=run.agents.map(agent=>agent.id==='a6'?{...agent,status:validationStatus}:agent);
      for(const agentId of route.agents){
        const specialist=initial.agents.find(item=>item.id===agentId&&item.enabled);
        if(!specialist){checkedPlan.gaps.push(`${agentId} is required by this mission, but that agent is not enabled.`);continue;}
        if(!run.agents.some(agent=>agent.id===agentId))run.agents.push({id:agentId,name:specialist.name,task:agentId===EXTRACTION_AGENT_ID?'Extract requested artifacts from the original sources, using the analytic report only as context.':'Review only the validated sources from this mission.',expertise:[specialist.role],status:'selected',toolIds:[]});
        run=await store.conductorAssign(caller,run.id,record.token,run.agents);
        if(!run.agents.find(agent=>agent.id===agentId)?.artifacts)await define(agentId);
        if(agentId===EXTRACTION_AGENT_ID){
          for(const packet of validationReplicaQueue(extractionPackets(evidence,analysisReports)))await cognitive(agentId,'analyze',async context=>clients.generate('analyze',{originalSource:packet.originalSource,analysis:packet.analysis,directive:EXTRACTION_DIRECTIVE,mission:input.missionRequest},context));
        } else analysisReports.push(await cognitive(agentId,'analyze',async context=>clients.generate('analyze',{evidence,mission:input.missionRequest},context)));
      }
      const features=featureIds.filter(id=>id!=='export'&&input.features[id]);
      run.result=promoteMissionIntelligence({findings:reviewed.findings,evidence,features,generatedAt:new Date().toISOString()});await save();completed('validating');await stage('consolidating','consolidating');
      const consolidated=await cognitive<ReturnType<typeof verifyConsolidation>>('a11','consolidate',async context=>verifyConsolidation(input,evidence,await clients.generate('consolidate',{evidence,validation:reviewed,reports:analysisReports,directive:QA_DIRECTIVE,collectionGaps:checkedPlan.gaps},context)));
      run.result=promoteMissionIntelligence({result:{...consolidated,gaps:[...new Set([...consolidated.gaps,...checkedPlan.gaps])].slice(0,100),evidence,qa:{status:'needs-review'},generatedAt:new Date().toISOString()},findings:reviewed.findings,evidence,features,generatedAt:new Date().toISOString()});run.agents=run.agents.map(agent=>agent.id==='a11'?{...agent,status:'Intelligence consolidated and packaged'}:agent);await save();completed('consolidating');await stage('qa','validating');
      const qaFindings:z.infer<typeof qaSchema>[]=[];
      for(const source of qaReplicaQueue(evidence)){
        const qa:z.infer<typeof qaSchema>=await cognitive('a11','qa',async context=>{
          const parsed=qaSchema.parse(await clients.generate('qa',{result:run.result,source,validation:reviewed,directive:QA_DIRECTIVE},context));
          if(!parsed.passed||parsed.issues.length){run.result!.qa={status:'failed',reviewedAt:new Date().toISOString()};throw new RuntimeFailure('unavailable','QA/QC did not pass. '+parsed.issues.join(' ').slice(0,2500),409);}
          return parsed;
        });
        qaFindings.push(qa);
      }
      const qaIssues=qaFindings.flatMap(item=>item.issues);
      const qaEvidenceIds=[...new Set(qaFindings.flatMap(item=>item.evidenceIds))];
      const citations=reportCitationIds(consolidated);
      if(qaFindings.some(item=>!item.passed)||qaIssues.length||qaEvidenceIds.some(id=>!evidence.some(item=>item.id===id))||[...citations].some(id=>!qaEvidenceIds.includes(id))){run.result!.qa={status:'failed',reviewedAt:new Date().toISOString()};throw new RuntimeFailure('unavailable','QA/QC did not pass. '+qaIssues.join(' ').slice(0,2500),409);}
      const packaged=conductorPackage({intelligence:run.result,sources:evidence,artifacts:analysisReports,reports:analysisReports,deliverable:input.missionRequest.expectedDeliverable});
      await cognitive('a1','report',async context=>{
        const review:z.infer<typeof qaSchema>=qaSchema.parse(await clients.generate('report',packaged,context));
        if(!review.passed||review.issues.length){run.result!.qa={status:'failed',reviewedAt:new Date().toISOString()};throw new RuntimeFailure('unavailable','The conductor did not accept the QA package. '+review.issues.join(' ').slice(0,2500),409);}
        return review;
      });
      run.result.qa={status:'passed',reviewedAt:new Date().toISOString()};completed('qa','QA packaged the intelligence and the conductor accepted it for reporting.');run.status='completed';run.agents=run.agents.map(agent=>({...agent,status:'completed'}));await save();return run;
    } catch(error) {
      const failure=safeFailure(error);run.status=['timeout','audit_unavailable','storage_unavailable'].includes(failure.code)?'indeterminate':failure.code==='provider_error'?'failed':'blocked';
      run.agents=run.agents.map(agent=>agent.id===activeAgent?{...agent,status:run.status}:agent);
      run.blockers=[...run.blockers,failure.message.slice(0,4000)];run.stages=run.stages.map(item=>item.id===activeStage?{...item,status:run.status==='failed'?'failed':'blocked',detail:failure.message.slice(0,4000)}:item.status==='running'?{...item,status:'blocked',detail:'The submission stopped before this stage completed.'}:item);await save();return run;
    }
  }
  return {capabilities,submit,retrieveSource:createSourceRetrievalService({store,adapters}).retrieve,status:(caller:Caller,id:string)=>store.conductorRead(caller,id)};
}
