import type { MissionPlan, StoredRun } from './contracts';
import type { RuntimeState } from '../runtime/persistence-types';
import { sourceScopeGroups } from '../source-governance';
import { COLLECTION_TASK_CAP, collectorLabel } from './gap-refinements';
const sourceNames = new Map<string,string>(sourceScopeGroups.flatMap(group => group.items.map(([id,label]) => [id,label] as [string,string])));
const goals:Record<string,string>={a1:'Coordinate the mission and review the final findings.',a2:'Frame the objective, scope and delivery plan.',a3:'Find relevant public reporting and retain original source passages.',a4:'Identify relevant public signals and changes across selected channels.',a5:'Discover relevant people, organizations and relationships.',a6:'Check relevance, provenance, dates and corroboration.',a7:'Research relevant entities and authoritative records.',a8:'Extract requested artifacts from validated original material.',a9:'Add the regional context needed to interpret the findings.',a10:'Assess technical implications within the requested scope.',a11:'Consolidate findings, check requirements and package the deliverable.',a12:'Assess sentiment and polarization in the relevant material.'};
export const agentConcept=(id:string)=>goals[id]??'Collect the assigned material within the approved mission scope.';
function shorten(value:string,max=280){const text=value.replace(/\s+/g,' ').trim();if(text.length<=max)return text;return text.slice(0,max-1).replace(/\s+\S*$/,'')+'…';}
export function publicPlanText(value:string,state:Pick<RuntimeState,'connections'|'tools'>){
  let text=value.replace(/https?:\/\/\S+/g,'a referenced source');
  const names=[...state.connections.flatMap(connection=>[connection.name,connection.name.replace(/\s*(?:MCP|API)(?:\s.*)?$/i,'')]),...state.tools.flatMap(tool=>[tool.remoteName,tool.title])].filter(name=>name.length>=4&&!/^(?:search|read|list|fetch|query|browse|extract|translate|translation|research|analyze|analysis|summarize)$/i.test(name)).sort((a,b)=>b.length-a.length);
  for(const name of new Set(names))text=text.replace(new RegExp(`(?<!\\w)${name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?!\\w)`,'gi'),/^lookup$/i.test(name)?'review':'available source');
  return text.replace(/https?:\/\/\S+/g,'a referenced source').replace(/\bGRIDLOCK\b/gi,'mission routing').replace(/\bMCP\b/gi,'').replace(/\btools\b/gi,'source routes').replace(/\btool\b/gi,'source route').replace(/\b(?:tool|provider|connection)_[\w-]+\b/g,'source route');
}
export function missionBrief(record:StoredRun,state:Pick<RuntimeState,'connections'|'tools'>){
  const plan=record.workflow?.review?.plan??record.workflow?.plan;
  const tasks=(plan?.tasks??[]) as MissionPlan['tasks'];
  const proposalTasks=tasks.filter(task=>!task.coverage);
  const tasking=[...new Set(proposalTasks.map(task=>task.agentId))].map(agentId=>{const own=proposalTasks.filter(task=>task.agentId===agentId);const intent=[...new Set(own.map(task=>task.task.split('On every mission and every run, search only for sources and signals.')[0].trim()))].join(' ');return {agentId,collector:collectorLabel(agentId),purpose:intent?shorten(publicPlanText(intent,state),300):agentConcept(agentId),sources:[...new Set(own.flatMap(task=>task.sources))].map(id=>sourceNames.get(id)??id)};});
  const technicalCoverage=(plan?.gaps??[]).filter(gap=>/^GRIDLOCK tool coverage\s*[:·]/i.test(gap));
  const other=(plan?.gaps??[]).filter(gap=>!technicalCoverage.includes(gap)&&!/^Conductor (?:adopted|departed)/.test(gap));
  const limitations=[...new Set([...other,...(plan?.blockers??[])].map(gap=>shorten(publicPlanText(gap.replace(/^GRIDLOCK source coverage\s*[:·]\s*/i,'Source coverage: '),state))))];
  if(technicalCoverage.some(gap=>/beyond|not run because|no connected|refused|gained|not routed/i.test(gap)))limitations.push('Some collection routes are unavailable, outside the approved scope, or beyond current capacity; the final report will disclose resulting coverage gaps.');
  const scope=record.input.missionRequest.searchScope;
  return {objective:shorten(publicPlanText(record.input.missionRequest.objective??record.input.missionRequest.text,state),480),tasking,collectionPlan:`${proposalTasks.length} of ${COLLECTION_TASK_CAP} collection tasks`,limitations,
    timeWindow:scope?.start||scope?.end?`${scope.start||'Open start'} — ${scope.end||'Open end'} (${scope.timeZone})`:'The requested timeframe; source dates will be checked.',
    sequence:'Collect relevant material → validate sources → analyze requested aspects → review and deliver findings.',
    activeTask:agentConcept(record.run.agents.find(agent=>/Working|Collecting|Generating/.test(agent.status))?.id??'a1'),
  };
}
export type MissionBrief=ReturnType<typeof missionBrief>;
