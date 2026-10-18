"use server";
import { agentManifestTable, TEABLE_BASE } from '../agents/governance';
import { queryRuntimeRows } from './native-data';
import { readHeadRow } from './teable-io';
import { requireAdministrator } from './engine';
import { RuntimeFailure } from './contracts';
import { machinePublication,methodKey,type LearningEntry } from './learning';
import { parseCommit } from './journal-format';
import { digest } from './validation';
import { allowMachineLearningRead, machineCaller } from '../conductor/scope';
import { RUN_PUBLICATION_HELD } from '../governance/run-publication';
type ManifestTable = { id: string; kind: 'Success' | 'Failure'; dbTableName: string };
/** Learning stores the method outcome only. Mission text and user-supplied results stay out of Teable. */
export async function userAgnosticLearningRecord(entry:LearningEntry):Promise<LearningEntry> {
 return {...entry,result:entry.outcome,lesson:entry.outcome==='success'?'This procedure completed under the recorded contract and configuration.':'Address the recorded failure condition before another attempt.'};
}
/** Success and Failure rows live in the agent's own manifest table, distinguished by Record Kind. */
function tableFor(agentId:string,outcome:string):ManifestTable {
 const id=agentManifestTable(agentId);
 if(!id||(outcome!=='success'&&outcome!=='failure'))throw new RuntimeFailure('learning_unavailable','Agent learning tables are not provisioned.',503);
 const kind=outcome==='success'?'Success':'Failure';
 return { id, kind, dbTableName: `"${TEABLE_BASE.baseId}"."${id}"` };
}
async function authorize(){const {verifiedIdentity}=await import('./identity');const actor=await verifiedIdentity();if(!actor)throw new RuntimeFailure('authentication_required','Sign in to access learning.',401);requireAdministrator(actor);}
export async function readLearningPage(agentId:string,outcome:'success'|'failure',after=0){
 if(!allowMachineLearningRead(agentId))await authorize();if(!Number.isSafeInteger(after)||after<0)throw new RuntimeFailure('invalid_arguments','Invalid learning cursor.',400);const table=tableFor(agentId,outcome);
 const {rows}=await queryRuntimeRows(`SELECT "__auto_number", "Record" AS "record" FROM ${table.dbTableName} WHERE "Record_Kind" = '${table.kind}' AND "__auto_number" > ${after} ORDER BY "__auto_number" ASC LIMIT 100`);
 return rows.map(row=>{const entry=JSON.parse(String(row.record)) as LearningEntry;if(entry.agentId!==agentId||entry.outcome!==outcome||methodKey(entry.method)!==entry.key)throw new RuntimeFailure('learning_unavailable','Learning record ownership or methodology integrity check failed.',503);return {cursor:Number(row.__auto_number),entry};});
}
export async function appendLearningEntry(entry:LearningEntry){
 const caller=machineCaller();
 if(caller){if(!machinePublication(parseCommit(await readHeadRow()).state,entry,caller.subject))throw new RuntimeFailure('permission_denied','Learning publication is limited to this caller’s assigned mission agents.',403);}else await authorize();
 const table=tableFor(entry.agentId,entry.outcome);if(!/^[a-f0-9]{64}$/.test(entry.key)||methodKey(entry.method)!==entry.key)throw new RuntimeFailure('invalid_arguments','Invalid method key.',400);
 const head=parseCommit(await readHeadRow());if(!head.state.pendingLearning?.some(item=>digest(item)===digest(entry)))throw new RuntimeFailure('permission_denied','Only committed execution outcomes may enter learning.',403);
 const stored=await userAgnosticLearningRecord(entry);
 const fields:Record<string,unknown>={'Record Kind':table.kind,'Method Key':stored.key,Methodology:`${stored.method.approach}\nSteps:\n${stored.method.steps.join('\n')}\nValidation:\n${stored.method.validation.join('\n')}\nRevision: ${stored.method.revisionReason||'Initial methodology'}`,Outcome:stored.outcome,'Run ID':stored.runId,'Task ID':stored.taskId,'Mission ID':stored.missionId,'Source Agent':stored.sourceAgentId,'Recorded At':stored.recordedAt,Record:JSON.stringify(stored)};
 // The owner's development hold drops the outcome here: the store clears it from pending learning and Teable never receives it.
 if(RUN_PUBLICATION_HELD)return;
 // The mission step only queues the row. The minute drain writes Teable under the shared budget.
 const { enqueueDeferredTeable } = await import('../intelligence/deferred-teable');
 await enqueueDeferredTeable({ id: `learning:${stored.key}`, kind: 'learning', payload: JSON.stringify({ tableId: table.id, fieldKeyType: 'name', fields }) });
}
