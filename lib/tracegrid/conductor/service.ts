import type { AgentSpecification } from './specification-contract';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { createNativeSourceRetrievalService } from '../source-retrieval/native-service';
import { foundationMetadata } from '../governance/foundation';
import { RuntimeFailure, type Evidence, type ToolAdapter } from '../runtime/contracts';
import type { createDurableStore } from '../runtime/durable-store';
import type { RuntimeState } from '../runtime/persistence-types';
import type { LearningReview } from '../runtime/learning';
import { sanitize } from '../runtime/sanitize';
import { artifactsSchema, capabilitiesSchema, featureIds, PROTOCOL, sourceIds, type Caller, type ConductorInput, type ConductorRun } from './contracts';
import { COMMAND_TOOL_RULE } from '../governance/command-tool-authority';
import { SPLIT_OPS_RULE } from '../governance/split-ops';
import { toolSelectionMandate } from '../governance/execution';
import { agentContract, handoffFields } from '../agent-contracts';
import type { liveCommandPage } from '../combatant-command-sites';
import { nativeMapTool } from '../native-fact-check';
import { providerDefinition } from '../provider-catalog';
import { providerAppToolBlocked } from '../result-access';
import { housekeeping } from '../gridlock/binding';
import { NATIVE_DOCTRINE_LOOKUP } from '../native-doctrine';
import { NATIVE_WEG_LOOKUP } from '../native-weg';
import { SOURCE_SCOPE_RULE, TOOL_COVERAGE_RULE } from './tool-coverage';
import type { MissionRouting } from '../gridlock/planner';
import { projectedRun, validGrant } from './store';
import { confidenceContributionValues, evidenceGovernanceSchema } from '../source-governance';
import { formattedReportSchema, validateFormattedReport } from '../deliverables';
import '../deliverable-templates';
import { attachGridiconToHandoff } from '../vader/gridicon-handoff';
import { collectedEvidenceUrl } from '../source-retrieval/url';
import { evidenceServesMission } from '../intake/mission-anchor';

/** Private channels never receive GRIDICON scoring. Matches the governance lock. */
const GRIDICON_PRIVATE_CHANNELS: ReadonlySet<string> = new Set(['whatsapp', 'signal', 'discord', 'telegram', 'wechat']);

export { planSchema } from './contracts';
type Store=ReturnType<typeof createDurableStore>;
export type Phase='tailor-specification'|'plan'|'plan-review'|'arguments'|'validate'|'consolidate'|'analyze'|'qa'|'report';
export type CognitiveContext={specificationState?:AgentSpecification;delegationCatalog?:ReturnType<typeof planningCatalog>;agent:ConductorRun['agents'][number];input:ConductorInput;mission?:import('../intelligence-types').Mission;configuration:Record<string,unknown>;review:LearningReview;signal:AbortSignal};
export type ConductorClients={
  blockers():string[];
  preflight?():Promise<string[]>;
  manualArtifacts?(context:CognitiveContext,state:AgentSpecification):Promise<z.infer<typeof artifactsSchema>>;
  artifacts(context:CognitiveContext):Promise<z.infer<typeof artifactsSchema>>;
  generate(phase:Phase,payload:unknown,context:CognitiveContext):Promise<unknown>;
};
const validationAssessmentSchema=z.object({sourceAccuracy:z.enum(['pass','fail']),relevance:z.enum(['pass','fail']),scope:z.enum(['in','out']),confidence:z.enum(confidenceContributionValues)}).strict();
export const validationSchema=z.object({passed:z.boolean(),findings:z.array(z.object({evidenceId:z.string(),relevant:z.boolean(),quote:z.string().min(1).max(4000),sourceUrl:z.string().url(),sourceCategory:z.enum(sourceIds),publishedAt:z.string().datetime().nullable(),publishedAtQuote:z.string().max(1000).nullable(),language:z.string().min(2).max(8).optional(),governance:evidenceGovernanceSchema.optional(),assessment:validationAssessmentSchema.optional()}).strict()).max(200),issues:z.array(z.string().max(2000)).max(30)}).strict();
const consolidationSchema=z.object({formattedReport:formattedReportSchema.optional(),summary:z.string().min(1).max(12000),sections:z.array(z.object({feature:z.enum(featureIds),title:z.string().min(1).max(300),content:z.string().min(1).max(8000),evidenceIds:z.array(z.string()).min(1).max(200)}).strict()).max(14),gaps:z.array(z.string().max(2000)).max(50)}).strict();
export const qaSchema=z.object({passed:z.boolean(),issues:z.array(z.string().max(2000)).max(30),evidenceIds:z.array(z.string()).min(1).max(200)}).strict();
export function registryCapabilities(state:RuntimeState,extra:string[]=[]) {
  // Aggregate already-bounded provider catalogs without truncating readiness.
  const tools=state.tools.map(tool=>{const connection=state.connections.find(item=>item.id===tool.connectionId);return {id:tool.id,connectionId:tool.connectionId,name:String(sanitize(tool.title)),effect:tool.effect,available:Boolean(tool.available&&connection?.enabled&&connection.health==='Connected'&&connection.lastCheckedAt&&tool.connectionRevision===connection.revision),agentIds:state.agents.filter(agent=>validGrant(state,agent.id,tool.id)).map(agent=>agent.id)};});
  const blockers=[...extra];
  try{foundationMetadata();}catch(error){blockers.push(error instanceof RuntimeFailure?error.message:'The locked Mission Conductor foundation is unavailable.');}
  for(const id of ['a1','a2','a6','a11'])if(!state.agents.some(agent=>agent.id===id&&agent.enabled))blockers.push(`Required agent ${id} is disabled or unavailable.`);
  if(!tools.some(tool=>tool.available&&tool.agentIds.some(id=>!['a1','a6','a11'].includes(id))))blockers.push('No connected, available tool can be assigned to an enabled specialist. Check integrations in TraceGrid.');
  return capabilitiesSchema.parse({protocol:PROTOCOL,ready:blockers.length===0,tools,blockers:blockers.slice(0,50)});
}
const GRIDLOCK_RULE='GRIDLOCK bound this mission\'s MCP tools by Abstract MCP Category: only tools in the categories it resolved from the intake are listed, primary categories first, and each carries its category. A resolved category with no connected server is a gap, not an invented call. TraceGrid\'s API and native tools have Mission Tool Map rows too and are bound the same way, including the reference lookups. When the intake selects Source Scope inputs, GRIDLOCK also binds every connected tool whose row lists one of them, and gridlock.sources counts the direct and broad tools for each input.';
type PlanningRow = MissionRouting['rows'][number];
type ListedRow = { toolId: string; agentIds: readonly string[]; capability?: string; abstractCategory?: PlanningRow['category']; category?: PlanningRow['category']; rank?: number; sourceScope?: PlanningRow['sources']; sources?: PlanningRow['sources']; sourceReach?: PlanningRow['reach']; reach?: PlanningRow['reach'] };
/** Callers pass either GRIDLOCK's routing object or the Mission Tool Map rows it was built from. */
function asRouting(supplied?: MissionRouting | readonly ListedRow[]): MissionRouting | undefined {
  if (!supplied) return undefined;
  if ('gridlock' in supplied) return supplied;
  return { rows: supplied.map((row, index) => {
    const sources = row.sources ?? row.sourceScope, reach = row.reach ?? row.sourceReach;
    return { toolId: row.toolId, agentIds: [...row.agentIds], capability: row.capability ?? '', category: row.abstractCategory ?? row.category ?? 'OPEN_WEB_INTEL', rank: row.rank ?? index, ...(sources ? { sources: [...sources] } : {}), ...(reach ? { reach } : {}) };
  }), gridlock: { status: 'PASS', source: 'Mission Tool Map', categories: [], excluded: [], notes: [] } };
}
export function planningCatalog(state:RuntimeState,maxTasks=8,supplied?:MissionRouting | readonly ListedRow[]) {
  const routing=asRouting(supplied);
  const agents=state.agents.filter(agent=>agent.enabled&&!['a1','a6','a11'].includes(agent.id));
  const mapped=new Map((routing?.rows??[]).map(row=>[row.toolId,row]));
  const listedFor=(toolId:string)=>{const row=mapped.get(toolId);return row?new Set(row.agentIds):undefined;};
  const tools=state.tools.filter(tool=>{
    const connection=state.connections.find(item=>item.id===tool.connectionId);
    if(providerAppToolBlocked(connection?.providerId,tool.remoteName,tool.title)||!tool.available)return false;
    if((connection?.kind==='mcp'||connection?.kind==='api'&&connection.providerId||nativeMapTool(connection?.providerId,tool.remoteName))&&routing&&!mapped.has(tool.id))return false;
    const listed=listedFor(tool.id);
    return !tool.approvedForHarmlessTest&&agents.some(agent=>validGrant(state,agent.id,tool.id)&&(!listed||listed.has(agent.id)));
  }).map(tool=>{const connection=state.connections.find(item=>item.id===tool.connectionId);const row=mapped.get(tool.id);const listed=listedFor(tool.id);const purpose=row?.capability??providerDefinition(connection?.providerId??'')?.description??tool.title;const agentIds=agents.filter(agent=>validGrant(state,agent.id,tool.id)&&(!listed||listed.has(agent.id))).map(agent=>agent.id);return {id:tool.id,name:tool.title,provider:connection?.name,providerId:connection?.providerId,purpose:purpose.slice(0,500),...(row?{category:row.category,...(row.sources?{sources:row.sources}:{}),...(row.reach?{reach:row.reach}:{})}:{}),effect:tool.effect,parameters:Object.keys((tool.inputSchema.properties??{}) as object).slice(0,40),agentIds};});
  // GRIDLOCK's category order leads, account and health tools follow the tools that collect, and discovery order breaks ties.
  if(routing){
    for (const lookup of [NATIVE_WEG_LOOKUP, NATIVE_DOCTRINE_LOOKUP]) {
      const row=routing.rows.find(item=>item.toolId===lookup.toolId);
      const listed=row?agents.filter(agent=>row.agentIds.includes(agent.id)).map(agent=>agent.id):[];
      if(row&&listed.length&&!tools.some(tool=>tool.id===row.toolId))tools.push({id:row.toolId,name:lookup.name,provider:lookup.provider,providerId:lookup===NATIVE_WEG_LOOKUP?'native-weg':'native-doctrine',purpose:row.capability.slice(0,500),category:row.category,effect:lookup.effect,parameters:lookup.parameters.split(', '),agentIds:listed});
    }
    tools.sort((left,right)=>(mapped.get(left.id)?.rank??Infinity)-(mapped.get(right.id)?.rank??Infinity)||Number(housekeeping(left.name))-Number(housekeeping(right.name)));
  }
  return {maxTasks,selectionRule:`${toolSelectionMandate} ${COMMAND_TOOL_RULE} ${SPLIT_OPS_RULE} ${TOOL_COVERAGE_RULE} ${SOURCE_SCOPE_RULE} MCP assignments come from the Mission Tool Map. A reviewed API operation is listed only when its connection, endpoint, effect and schema match the catalog. Tools that only run inside a provider app, or whose results TraceGrid cannot render, are not in that map and cannot be assigned. Assign a source only when that agent's contract lists it. Propose one task for every collector or signal agent that can search a requested source, and include every in-scope source that agent is designed to search. Do not propose an agent with no overlap. These proposals wait for explicit owner acceptance before tasking. If a collector's tool fails after acceptance, its second run uses a different reviewed tool for that same agent. Do not repeat the failed tool. Read Capabilities and Suggested Tools from the Agent Contracts table. A selected source with no designed agent is a gap, not a task. Each return uses the fixed handoff fields.${routing?` ${GRIDLOCK_RULE}`:''}`,agents:agents.map(({id,name,role})=>{const contract=agentContract(id);return {id,name,role,toolIds:tools.filter(tool=>tool.agentIds.includes(id)).map(tool=>tool.id),sources:contract.sources,focus:contract.focus,features:contract.features,handoff:handoffFields};}),tools,...(routing?{gridlock:routing.gridlock}:{})};
}
const normalize=(value:string)=>value.replace(/\s+/g,' ').trim();
export function actualText(data:unknown) {
  const cleaned=sanitize(data);const parts:string[]=[];
  const visit=(value:unknown)=>{if(typeof value==='string')parts.push(value);else if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')Object.entries(value).forEach(([key,item])=>{parts.push(key);visit(item);});else if(value!=null)parts.push(String(value));};visit(cleaned);
  const text=parts.join('\n');if(!text.trim()||text.length>60000)throw new RuntimeFailure('unavailable','Collected evidence is empty or exceeds the bounded review size. Preserve the provider result and narrow a new mission after reconciliation.',409);return text;
}
export function verifyCollectedEvidence(input:ConductorInput,evidence:Evidence[],review:z.infer<typeof validationSchema>,requireGovernance=false,requireScopeCoverage=true) {
  if(!review.passed||review.issues.length||!evidence.length)throw new RuntimeFailure('unavailable','Validation did not establish relevant collected evidence. '+review.issues.join(' ').slice(0,2000),409);
  const scope=input.missionRequest.searchScope;const findings=new Map(review.findings.map(item=>[item.evidenceId,item]));
  if(requireScopeCoverage&&scope?.mode==='selected'&&scope.sources.some(id=>!review.findings.some(finding=>finding.sourceCategory===id)))throw new RuntimeFailure('unavailable','Collected evidence does not cover every explicitly selected source category.',409);
  if(findings.size!==evidence.length||review.findings.length!==evidence.length)throw new RuntimeFailure('unavailable','Validation must review each actual evidence record exactly once.',409);
  return evidence.map(item=>{
    const text=actualText(item.data);const finding=findings.get(item.id);
    let url:URL|null=null;
    try{if(finding?.sourceUrl)url=collectedEvidenceUrl(finding.sourceUrl);}catch{url=null;}
    const missionText=[input.missionRequest.text,input.missionRequest.objective??'',...(input.missionRequest.searchScope?.keywords??[]),...(input.missionRequest.searchScope?.targets??[]).map(target=>target.value)].join('\n');
    if(!finding||!finding.relevant||!evidenceServesMission(missionText,text)||!normalize(text).includes(normalize(finding.quote))||!text.includes(finding.sourceUrl)||!url||scope?.mode==='selected'&&!scope.sources.includes(finding.sourceCategory))throw new RuntimeFailure('unavailable','Evidence relevance, quotations, source provenance or requested source scope could not be verified.',409);
    if(requireGovernance&&(!finding.governance?.claim||finding.governance.validationStatus!=='Validated'||!['Validated','Supported'].includes(finding.governance.evidenceStatus)))throw new RuntimeFailure('unavailable','Claim-specific source assessment and validation are required before synthesis.',409);
    if(scope?.start||scope?.end){const published=Date.parse(finding.publishedAt??'');if(!Number.isFinite(published)||!finding.publishedAtQuote||!normalize(text).includes(normalize(finding.publishedAtQuote))||!finding.publishedAtQuote.includes(finding.publishedAt!.slice(0,10))||scope.start&&published<Date.parse(scope.start)||scope.end&&published>Date.parse(scope.end))throw new RuntimeFailure('unavailable','The requested publication window could not be verified from collected source evidence.',409);}
    const base = {id:item.id,text,sourceUrl:finding.sourceUrl,invocationId:item.invocationId,agentId:item.agentId,taskId:item.taskId,...(finding.governance?{governance:finding.governance}:{})};
    if (GRIDICON_PRIVATE_CHANNELS.has(finding.sourceCategory)) return base;
    const enriched = attachGridiconToHandoff({
      quotation: finding.quote,
      quotationLanguage: finding.language ?? 'eng',
    });
    return enriched.gridicon ? { ...base, gridicon: enriched.gridicon } : base;
  });
}
export function verifyConsolidation(input:ConductorInput,evidence:{id:string;text?:string}[],raw:unknown) {
  const result=consolidationSchema.parse(raw);const expected=featureIds.filter(id=>id!=='export'&&input.features[id]);const ids=new Set(evidence.map(item=>item.id));
  if(result.sections.length!==expected.length||new Set(result.sections.map(item=>item.feature)).size!==expected.length||result.sections.some(section=>!expected.includes(section.feature)||section.evidenceIds.some(id=>!ids.has(id))))throw new RuntimeFailure('unavailable','Consolidation must cover exactly the selected features with actual evidence references.',409);
  if(result.formattedReport){
    const cited=new Set(result.formattedReport.sections.flatMap(section=>section.evidenceIds));
    const missing=evidence.filter(item=>!cited.has(item.id));
    if(evidence.length<=200){if(missing.length)throw new RuntimeFailure('unavailable','The report must cite every validated source.',409);}
    else if(missing.length&&!result.gaps.some(gap=>/\bnot cited\b/i.test(gap)))throw new RuntimeFailure('unavailable','The report must name how many validated sources it does not cite.',409);
  }
  const missionText=[input.missionRequest.text,input.missionRequest.objective??'',input.missionRequest.expectedDeliverable?.specifics??''].join('\n');
  try{validateFormattedReport(input.missionRequest.expectedDeliverable,result.formattedReport,ids,evidence.map(item=>item.text??'').join('\n'),missionText);}catch(error){throw new RuntimeFailure('unavailable',error instanceof Error?error.message:'The report format could not be verified.',409);}return result;
}

/** Programmatic submission shares the interactive planning stages and always stops for human acceptance. */
export function createConductorService({store,clients,adapters,readCommandPage}:{store:Store;clients:ConductorClients;adapters:Record<'mcp'|'api'|'managed',ToolAdapter>;readCommandPage?:typeof liveCommandPage}) {
  const capabilities=async(caller:Caller)=>registryCapabilities(await store.conductorSnapshot(caller),clients.blockers());
  async function submit(caller:Caller,requestId:string,bodyDigest:string,input:ConductorInput) {
    const reservation=await store.conductorBegin(caller,requestId,bodyDigest,input);
    if(!reservation.acquired)return projectedRun(reservation.record);
    const {createInteractiveConductor}=await import('./interactive');
    const interactive=createInteractiveConductor({store,clients,adapters,readCommandPage});
    let waiting=await interactive.view(caller,reservation.record.run.id);
    for(let step=0;step<8&&waiting.execution==='ready';step++)waiting=await interactive.advance(caller,waiting.run.id,randomUUID());
    return waiting.run;
  }
  return {capabilities,submit,retrieveSource:createNativeSourceRetrievalService({store}).retrieve,status:(caller:Caller,id:string)=>store.conductorRead(caller,id)};
}
