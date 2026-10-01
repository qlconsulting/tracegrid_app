import type { MissionPlan } from './contracts';
import { EXTERNAL_COLLECTOR_IDS, EXTERNAL_SEARCH_DIRECTIVE } from './source-handoff';

/** Every selected collector, monitor and discovery/research role belongs to the first wave. */
export function collectionWave(plan: MissionPlan) {
  const ids = [...new Set(plan.tasks.map(task => task.agentId))];
  return [...EXTERNAL_COLLECTOR_IDS.filter(id => ids.includes(id)), ...ids.filter(id => !(EXTERNAL_COLLECTOR_IDS as readonly string[]).includes(id))];
}
/** Give each selected collection agent its first task before repeating a collector. Preserve every exact assignment. */
export function interleaveCollection(plan: MissionPlan): MissionPlan['tasks'] {
  const groups = collectionWave(plan).map(id => plan.tasks.filter(task => task.agentId === id));
  return Array.from({ length: Math.max(0, ...groups.map(group => group.length)) }, (_, index) => groups.flatMap(group => group[index] ? [group[index]] : [])).flat();
}
/** A discovered source or repeated search cannot keep another selected first-wave agent waiting. */
export function prioritizeUnstartedCollector(plan:MissionPlan,index:number,started:readonly string[]){
  const next=plan.tasks.findIndex((task,position)=>position>=index&&!started.includes(task.agentId));
  if(next>index)plan.tasks.splice(index,0,plan.tasks.splice(next,1)[0]);
}
/** Coverage copies share the proposal's intent. Keep that intent once in the definition, not once per routed operation. */
export function assignedCollectionTask(tasks: MissionPlan['tasks'], objective: string) {
  const proposals = tasks.filter(task => !task.coverage);
  const intent = [...new Set(proposals.map(task => task.task.replace(EXTERNAL_SEARCH_DIRECTIVE, '').trim()))];
  return [...(intent.length ? intent : [objective]), EXTERNAL_SEARCH_DIRECTIVE].join('\n');
}
