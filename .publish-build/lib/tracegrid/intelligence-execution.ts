import 'server-only';
import { currentSearchHintsSchema } from './search-hints';
import {durableStore} from './runtime/bootstrap';
import {generateBriefing,generatePlan,IntelligenceError} from './ai';
// Registers the server-only TraceGrid Report Standard guidance used by generateBriefing.
import './deliverable-templates';
import type {Mission} from './intelligence-types';
import type {Identity} from './runtime/contracts';
import type {Methodology,MethodRevision} from './runtime/learning';
import { hasKnownSkillAgents, skillRoster } from './skills';
import { connectedMcpProviders, refreshOptimization } from './intake/mission-optimize';
export async function executeIntelligence(operation:'plan'|'briefing',mission:Mission|undefined,actor:Identity){
 const registry=await durableStore.registry(actor),workspace=await durableStore.workspace(actor);const chosen=operation==='briefing'?(workspace.activeMissionId?workspace.draft:undefined):mission;
 if(!chosen)throw new IntelligenceError('Save a mission before generating a briefing.',409);
 await durableStore.intakeRefinementReady(actor,chosen);
 const current=refreshOptimization(chosen,connectedMcpProviders(registry.connections));
 const hints=currentSearchHintsSchema.safeParse(current);if(!hints.success)throw new IntelligenceError(hints.error.issues[0].message,400);
 if(!hasKnownSkillAgents(current,registry.agents))throw new IntelligenceError('Choose an existing agent for every mission skill assignment.',400);
 const savedMission=registry.missions.find(item=>item.id===workspace.activeMissionId),evidence=registry.evidence.filter(item=>item.missionId===savedMission?.id);
 if(operation==='briefing'&&!evidence.length)throw new IntelligenceError('No collected evidence is available for this mission. Complete collection first.',409);
 const procedure:Omit<Methodology,'configurationDigest'>={family:`teable-ai:${operation}`,approach:operation==='plan'?'Analyze the mission and assign scoped collection requirements':'Synthesize a briefing from recorded mission evidence',steps:operation==='plan'?['Review all agent successes and failures','Analyze mission objectives and completion criteria','Match requirements to specialist roles and available tools','Generate a structured plan for operator review']:['Review successful and failed methods','Read this mission’s collected evidence','Synthesize findings with exact evidence IDs','Reject unsupported citations and invalid output'],validation:['Validate the output schema','Do not claim unrecorded collection or verification'],contract:{operation,version:2,agents:registry.agents.map(({id,role})=>({id,role})),tools:registry.tools.map(({id,schemaDigest})=>({id,schemaDigest}))},parameterShape:{mission:'mission specification',evidence:operation==='briefing'?'collected records':'none'},revisionReason:'',addressesFailures:[]};
 const configs=await durableStore.missionAgentConfigurations(actor),revision=configs.find(item=>item.id==='a1')?.configuration.learningMethod as MethodRevision|undefined;if(revision)Object.assign(procedure,revision);
 const agents=skillRoster(registry.agents,configs,current);
 procedure.contract={...(procedure.contract as Record<string,unknown>),skillAssignments:agents.map(({id,skills})=>({agentId:id,skillIds:skills.map(skill=>skill.id)}))};
 return durableStore.runCognitive('a1',savedMission?.id??`planning:${actor.subject}`,procedure,actor,async(review,configuration)=>{if(operation==='plan')return generatePlan(current,{review,configuration,agents,evidence:[]});return generateBriefing(current,{review,configuration,agents,evidence});},current);
}
