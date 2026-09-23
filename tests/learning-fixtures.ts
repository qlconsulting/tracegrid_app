import type {LearningEntry,LearningRepository} from '../lib/tracegrid/runtime/learning';
export function controlledLearning(agentIds=['agent-1','a1','a2']){
 const entries:LearningEntry[]=[],reads:string[]=[];let failed=false;
 const repository:LearningRepository={agentIds,async read(agentId,outcome){if(failed)throw Error('Storage unavailable');reads.push(`${agentId}:${outcome}`);return structuredClone(entries.filter(entry=>entry.agentId===agentId&&entry.outcome===outcome));},async append(entry){if(failed)throw Error('Storage unavailable');if(!entries.some(item=>item.agentId===entry.agentId&&item.outcome===entry.outcome&&item.key===entry.key))entries.push(structuredClone(entry));}};
 return {...repository,entries,reads,fail(){failed=true;},restore(){failed=false;}};
}
