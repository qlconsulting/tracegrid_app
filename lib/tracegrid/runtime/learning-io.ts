"use server";
import tables from './learning-tables.json';
import { createLearningRecord,queryRuntimeRows } from './native-data';
import { readHeadRow } from './teable-io';
import { requireAdministrator } from './engine';
import { RuntimeFailure } from './contracts';
import { machinePublication,methodKey,type LearningEntry } from './learning';
import { parseCommit } from './journal-format';
import { digest } from './validation';
import { allowMachineLearningRead, machineCaller } from '../conductor/scope';
type Table=(typeof tables)['a1']['success'];
/** Learning stores the method outcome only. Mission text and user-supplied results stay out of Teable. */
export function userAgnosticLearningRecord(entry:LearningEntry):LearningEntry {
 return {...entry,result:entry.outcome,lesson:entry.outcome==='success'?'This procedure completed under the recorded contract and configuration.':'Address the recorded failure condition before another attempt.'};
}
function tableFor(agentId:string,outcome:string):Table {const pair=(tables as Record<string,{success:Table;failure:Table}>)[agentId];if(!pair||!['success','failure'].includes(outcome))throw new RuntimeFailure('learning_unavailable','Agent learning tables are not provisioned.',503);return pair[outcome as 'success'|'failure'];}
async function authorize(){const {verifiedIdentity}=await import('./identity');const actor=await verifiedIdentity();if(!actor)throw new RuntimeFailure('authentication_required','Sign in to access learning.',401);requireAdministrator(actor);}
export async function readLearningPage(agentId:string,outcome:'success'|'failure',after=0){
 if(!allowMachineLearningRead(agentId))await authorize();if(!Number.isSafeInteger(after)||after<0)throw new RuntimeFailure('invalid_arguments','Invalid learning cursor.',400);const table=tableFor(agentId,outcome);
 const {rows}=await queryRuntimeRows(`SELECT "__auto_number", "${table.fields.Record.dbFieldName}" AS "record" FROM ${table.dbTableName} WHERE "__auto_number" > ${after} ORDER BY "__auto_number" ASC LIMIT 100`);
 return rows.map(row=>{const entry=JSON.parse(String(row.record)) as LearningEntry;if(entry.agentId!==agentId||entry.outcome!==outcome||methodKey(entry.method)!==entry.key)throw new RuntimeFailure('learning_unavailable','Learning record ownership or methodology integrity check failed.',503);return {cursor:Number(row.__auto_number),entry};});
}
export async function appendLearningEntry(entry:LearningEntry){
 const caller=machineCaller();
 if(caller){if(!machinePublication(parseCommit(await readHeadRow()).state,entry,caller.subject))throw new RuntimeFailure('permission_denied','Learning publication is limited to this caller’s assigned mission agents.',403);}else await authorize();
 const table=tableFor(entry.agentId,entry.outcome);if(!/^[a-f0-9]{64}$/.test(entry.key)||methodKey(entry.method)!==entry.key)throw new RuntimeFailure('invalid_arguments','Invalid method key.',400);
 const exists=async()=>{const {rows}=await queryRuntimeRows(`SELECT "${table.fields.Record.dbFieldName}" AS "record" FROM ${table.dbTableName} WHERE "${table.fields['Method Key'].dbFieldName}" = '${entry.key}' LIMIT 1`);return rows.some(row=>{const saved=JSON.parse(String(row.record));return saved.agentId===entry.agentId&&saved.outcome===entry.outcome&&saved.key===entry.key&&saved.key===methodKey(saved.method);});};
 if(await exists())return;const head=parseCommit(await readHeadRow());if(!head.state.pendingLearning?.some(item=>digest(item)===digest(entry))){if(await exists())return;throw new RuntimeFailure('permission_denied','Only committed execution outcomes may enter learning.',403);}
 const stored=userAgnosticLearningRecord(entry);
 const values:Record<string,unknown>={'Method Key':stored.key,Methodology:`${stored.method.approach}\nSteps:\n${stored.method.steps.join('\n')}\nValidation:\n${stored.method.validation.join('\n')}\nRevision: ${stored.method.revisionReason||'Initial methodology'}`,Outcome:stored.outcome,'Run ID':stored.runId,'Task ID':stored.taskId,'Mission ID':stored.missionId,'Source Agent':stored.sourceAgentId,'Recorded At':stored.recordedAt,Record:JSON.stringify(stored)};
 try{await createLearningRecord(table.id,Object.fromEntries(Object.entries(values).map(([name,value])=>[table.fields[name as keyof typeof table.fields].id,value])));}catch(error){if(!await exists())throw error;}
}
