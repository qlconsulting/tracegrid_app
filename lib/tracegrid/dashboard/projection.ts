import type { Identity, Evidence } from '../runtime/contracts';
import type { RuntimeState, Completion } from '../runtime/persistence-types';
import { traceGridCaller } from '../conductor/auth';
import { projectedRun } from '../conductor/store';
import { reviewedEvidence } from '../runtime/evidence-governance';
import { customerText } from '../runtime/customer-view';
import { clusterGlobePoints } from './globe-plot';
import { commanderSynopsis, evidenceSources, type SourceCatalog } from './signal-source';
import { COMBATANT_MEDIA } from '../combatant-media';
import { publicToolRef } from '../intelligence/invert';
import { TRACEGRID_ORGANIZATION_ID, TRACEGRID_TENANT_ID } from '../intelligence/tenant';
import { agentContracts } from '../agent-contracts';
const text=(value:unknown)=>typeof value==='string'?customerText(value):'';
const date=(value:string|null|undefined)=>value&&Number.isFinite(Date.parse(value))?value:null;
const label=(value:string)=>value.replaceAll('-',' ').replaceAll('_',' ');
const displayTime=(value:string|null)=>value?new Date(value).toISOString().slice(11,19)+' UTC':'—';
const safeUrl=(value:unknown)=>{try{const url=new URL(String(value));return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}};
const object=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const executionTrend=(calls:{status:string;startedAt:string}[],commandStarted?:string)=>{
 const running=calls.filter(item=>item.status==='running');
 const inStep=running.filter(item=>!commandStarted||item.startedAt>=commandStarted).length;
 return running.length>inStep?`${inStep} in this step · ${running.length-inStep} unfinished earlier`:`${inStep} in this step`;
};
const catalog:SourceCatalog[]=COMBATANT_MEDIA.map(item=>({domain:item.domain,outlet:item.outlet,country:item.country}));
const publicName=(value:string)=>value&&!/hidden|private|secret|token|password|do_not_expose|^tool_/i.test(value)?value:'';
const group=(category:string)=>['x','facebook','instagram','tiktok','youtube','linkedin','reddit','threads','bluesky','mastodon','pinterest','twitch','snapchat','weibo'].includes(category)?'social':category.includes('government')?'official':['academic','think-tanks','intelligence','media-journals'].includes(category)?'research':category.includes('media')||category.includes('local')?'media':'other';
/** No fallback to history, a draft, a reference or another session's run. */
export function currentDashboardRun(state:RuntimeState,actor:Identity){
 if(!actor.workspaceSessionId||!state.workspace.activeMissionId)return null;
 const caller=traceGridCaller(actor);
 return state.conductorRuns?.find(record=>record.run.id===state.workspace.activeMissionId&&record.workspaceSessionId===actor.workspaceSessionId&&record.caller.subject===caller.subject&&record.caller.appId===caller.appId&&record.caller.baseId===caller.baseId&&!record.lifecycle?.ended)??null;
}
/** Completion history is joined only onto this run's collection tasks. Other phases do not need that scan. */
export function dashboardNeedsCompletions(state:RuntimeState,actor:Identity){
 const record=currentDashboardRun(state,actor);if(!record)return false;
 return state.tasks.some(task=>task.missionId===record.run.id&&task.purpose==='collection');
}
export function emptyDashboard(){return {
 mission:null as null|{id:string;code:string;name:string;description:string;conductor:string;phase:string;status:string;timeRange:string;region:string;language:string;entityTypesAssessed:string;metrics:{label:string;value:string;suffix:string;trend:string}[]},
 observedAt:null as string|null,performanceSeries:[] as {time:string;value:number}[],collected24h:0,sourceCount:0,sourceCategories:0,
 agentRows:[] as {id:string;name:string;jobs:number;status:string;task:string;mission:string;completed:number;total:number;started:string;active:boolean}[],
 feedEvents:[] as {id:string;label:string;kind:'task'|'evidence'|'agent';timestamp:string|null;time:string;date:string;status:string;action:string;href:string;agentId:string}[],
 mapSignals:[] as {id:string;lat:number;lng:number;type:string;sourceGroup:string;label:string;source:string;timestamp:string;volume:number}[],
 mapZones:[] as {lat:number;lng:number;volume:number;count:number;type:string;intensity:number}[],mapArcs:[],
 chatLogs:[] as {id:string;role:string;text:string}[],
 timelineEvents:[] as {id:string;phase:string;title:string;description:string;time:string;status:string;details:string[];progress:number|null}[],
 alerts:{gaps:0,failures:0,executions:0,pendingValidation:0,unmappedEvidence:0},
 refs:[] as {toolId:string;country:string;alert:string}[],
 tenantId:TRACEGRID_TENANT_ID,organizationId:TRACEGRID_ORGANIZATION_ID,
};}
export type DashboardSnapshot=ReturnType<typeof emptyDashboard>;
/** A read-only, allowlisted projection. No inferred measurements or execution. */
export function dashboardSnapshot(state:RuntimeState,actor:Identity,completions:Completion[],now=Date.now()):DashboardSnapshot{
 const output=emptyDashboard(),record=currentDashboardRun(state,actor);if(!record)return output;
 const run=projectedRun(record,state),mission=record.mission,id=run.id;
 const tasks=state.tasks.filter(task=>task.missionId===id&&task.purpose==='collection');
 const taskIds=new Set(tasks.map(task=>task.id));
 const saved=completions.filter(item=>item.invocation.missionId===id&&taskIds.has(item.invocation.taskId));
 const invocations=[...new Map([...state.invocations.filter(item=>item.missionId===id&&taskIds.has(item.taskId)),...saved.map(item=>item.invocation)].map(item=>[item.id,item])).values()];
 const successful=new Map(invocations.filter(item=>item.status==='succeeded').map(item=>[item.id,item]));
 const evidence=[...new Map([...saved.flatMap(item=>item.evidence),...(record.collection??[])].filter(item=>{const call=successful.get(item.invocationId);return item.missionId===id&&taskIds.has(item.taskId)&&call?.taskId===item.taskId&&call.agentId===item.agentId;}).map(item=>[item.id,item])).values()].map(item=>reviewedEvidence(state,item));
 const cognition=(state.cognitiveRuns??[]).filter(item=>item.missionId===id&&run.agents.some(agent=>agent.id===item.agentId));
 const sourceUrl=(item:Evidence)=>safeUrl(record.workflow?.validation?.findings.find(finding=>finding.evidenceId===item.id)?.sourceUrl)??safeUrl(object(item.data).sourceUrl)??safeUrl(object(item.data).url);
 const phase=record.workflow?.step==='plan-review'?'Awaiting plan approval':record.workflow?.awaitingApproval?'Awaiting task approval':label(run.status);
 const briefing=commanderSynopsis(text(mission?.description)||text(record.input.missionRequest.objective));
 output.mission={id,code:id.replace(/^conductor_/,'').slice(0,8).toUpperCase(),name:text(mission?.name)||'Current mission',description:briefing,conductor:run.agents.find(agent=>agent.id==='a1')?'Mission Conductor':'—',phase,status:run.status,timeRange:mission?.startDate||mission?.endDate?`${mission.startDate||'Open start'} — ${mission.endDate||'Open end'}${mission.timeZone?' · '+mission.timeZone:''}`:'—',region:(mission?.searchTargets??[]).filter(target=>target.kind==='place').map(target=>text(target.value)).join(', ')||'—',language:mission?.outputLanguage?.mode==='translated'?mission.outputLanguage.language:mission?.outputLanguage?.mode==='original'?'Original':'—',entityTypesAssessed:'—',metrics:[
 {label:'Average Confidence',value:'—',suffix:'',trend:'No measured numeric score'},
 {label:'Evidence Count',value:String(evidence.length),suffix:'',trend:`${evidence.filter(item=>item.governance?.reviewedAt).length} reviewed`},
 {label:'Active Missions',value:['accepted','planning','specifying','collecting','validating','consolidating'].includes(run.status)?'1':'0',suffix:'',trend:'Current session only'},
 {label:'Recorded Executions',value:String(invocations.length),suffix:'',trend:executionTrend(invocations,record.workflow?.activeCommand?.startedAt)},]};
 output.observedAt=new Date(now).toISOString();
 const start=Math.floor(now/3600000)*3600000-23*3600000;
 output.performanceSeries=Array.from({length:24},(_,index)=>({time:new Date(start+index*3600000).toISOString().slice(11,16),value:0}));
 for(const item of evidence){const at=Date.parse(item.collectedAt);if(at>=start&&at<=now){output.collected24h++;output.performanceSeries[Math.floor((at-start)/3600000)].value++;}}
 const commandStarted=record.workflow?.activeCommand?.startedAt??'';
 const sourcesOf=(item:Evidence)=>evidenceSources(item.data,catalog);
 const sourceLabel=(sources:ReturnType<typeof evidenceSources>)=>sources.find(source=>source.label)?.label??'';
 const urls=new Set(evidence.flatMap(item=>[sourceUrl(item),...sourcesOf(item).map(source=>source.url)]).filter((value):value is string=>Boolean(value)));
 output.sourceCategories=new Set(evidence.map(item=>item.governance?.sourceCategory).filter(Boolean)).size;
 output.sourceCount=urls.size;
 output.agentRows=run.agents.map(agent=>{
 const assigned=tasks.filter(task=>task.agentId===agent.id),calls=invocations.filter(item=>item.agentId===agent.id),thinking=cognition.filter(item=>item.agentId===agent.id);
 const live=(startedAt:string,status:string)=>status==='running'&&(!commandStarted||startedAt>=commandStarted);
 const active=calls.filter(item=>live(item.startedAt,item.status)).length+thinking.filter(item=>live(item.startedAt,item.status)).length;
 return {id:agent.id,name:text(agent.name),jobs:active,status:active?'Running':text(agent.status)||'Assigned',task:text(agent.task),mission:output.mission!.name,completed:calls.filter(item=>item.status==='succeeded').length,total:Math.max(assigned.length,calls.length),started:displayTime(date([...calls,...thinking].map(item=>item.startedAt).sort()[0])),active:active>0};});
 const lane=(agentId:string)=>agentContracts.find(contract=>contract.id===agentId)?.lane;
 const agentName=(agentId:string)=>output.agentRows.find(item=>item.id===agentId)?.name??lane(agentId)??'TraceGrid agent';
 const conduit=(connectionId?:string)=>publicName(text(state.connections.find(item=>item.id===connectionId)?.name??''));
 const toolLabel=(toolId?:string)=>publicName(text(state.tools.find(item=>item.id===toolId)?.title??''));
 const feed=(id:string,kind:'task'|'evidence'|'agent',title:string,at:string|null,status:string,agentId:string)=>({id,kind,label:text(title),timestamp:at,time:displayTime(at),date:at?new Date(at).toISOString().slice(0,10):'—',status:label(status),action:kind==='evidence'?'View evidence':'View mission',href:kind==='evidence'?'/evidence':'/mission',agentId});
 const handoffs=(state.agentHandoffs??[]).filter(item=>item.missionId===id);
 const titled=(title:string,source:string)=>source?`${title} · ${source}`:title;
 output.feedEvents=[...tasks.map(task=>{const latest=invocations.filter(item=>item.taskId===task.id).sort((a,b)=>b.startedAt.localeCompare(a.startedAt))[0];const source=conduit(task.connectionId)||toolLabel(task.toolId)||sourceLabel(evidence.filter(item=>item.taskId===task.id).flatMap(item=>sourcesOf(item)));return feed('task:'+task.id,'task',titled(agentName(task.agentId),source),date(latest?.finishedAt??latest?.startedAt),latest?.status??task.status,task.agentId);}),...evidence.map(item=>feed('evidence:'+item.id,'evidence',titled(agentName(item.agentId)+' · evidence',sourceLabel(sourcesOf(item))),date(item.collectedAt),item.governance?.validationStatus??'Pending validation',item.agentId)),...cognition.map(item=>feed('agent:'+item.id,'agent',agentName(item.agentId)+' · preparation',date(item.finishedAt??item.startedAt),item.status,item.agentId)),...handoffs.map(item=>feed('handoff:'+item.id,'agent',titled(`Signal with ${agentName(item.agentId)}`,conduit(item.conduits?.[0])),date(item.at),'Handed on',item.agentId))].sort((a,b)=>(b.timestamp??'').localeCompare(a.timestamp??''));
 let plottedEvidence=0;
 for(const item of evidence){const page=sourceUrl(item),plotted=sourcesOf(item).filter(source=>source.lat!==null&&source.lng!==null&&(source.url||page));if(!plotted.length)continue;plottedEvidence++;
 for(const [index,source] of plotted.entries()){const href=source.url||page;if(!href)continue;const host=source.host||new URL(href).hostname;output.mapSignals.push({id:index?`${item.id}:${index}`:item.id,lat:source.lat!,lng:source.lng!,type:'web',sourceGroup:group(item.governance?.sourceCategory??''),label:`${source.label} · ${source.place}`,source:host,timestamp:item.collectedAt,volume:1});}}
 output.mapZones=clusterGlobePoints(output.mapSignals);
 output.timelineEvents=run.stages.map((stage,index)=>({id:stage.id,phase:`Phase ${String(index+1).padStart(2,'0')}`,title:stage.id==='collecting'?'Source collection':text(stage.label),description:text(stage.detail)||label(stage.status),time:'—',status:stage.status==='completed'?'complete':stage.status==='running'?'active':stage.status,details:[`Recorded status: ${label(stage.status)}`,...(stage.detail?[text(stage.detail)]:[])],progress:stage.status==='completed'?100:stage.status==='pending'?0:null}));
 output.chatLogs=(record.workflow?.review?.messages??[]).map(message=>({id:message.commandId+':'+message.role,role:message.role==='user'?'operator':'conductor',text:text(message.text)}));
 output.alerts={gaps:record.workflow?.plan?.gaps.length??record.workflow?.review?.plan.gaps.length??run.result?.gaps.length??0,failures:invocations.filter(item=>['failed','blocked','indeterminate'].includes(item.status)).length,executions:invocations.length,pendingValidation:evidence.filter(item=>!item.governance?.reviewedAt).length,unmappedEvidence:evidence.length-plottedEvidence};
 const country=output.mission?.region&&output.mission.region!=='—'?output.mission.region:'';
 const toolIds:string[]=[];
 for(const toolId of [...tasks.map(task=>task.toolId),...invocations.filter(item=>['failed','blocked','indeterminate'].includes(item.status)).map(item=>item.toolId)]){if(!toolId||toolIds.includes(toolId)||toolIds.length>=32)continue;toolIds.push(toolId);}
 output.refs=toolIds.map(toolId=>({toolId:publicToolRef(toolId),country,alert:invocations.find(item=>item.toolId===toolId&&['failed','blocked','indeterminate'].includes(item.status))?.status??''}));
 return output;
}
