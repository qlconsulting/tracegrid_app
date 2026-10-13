import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seedCommit} from './storage-fixtures';
import {administrator} from './runtime-fixtures';
import {createDurableStore} from '../lib/tracegrid/runtime/durable-store';
import {createRecoverableJournal} from '../lib/tracegrid/runtime/reconciliation';
import {RuntimeFailure} from '../lib/tracegrid/runtime/contracts';
import {deploymentConfiguration,deploymentModes} from '../lib/tracegrid/runtime/deployment';
import {initialWorkspace,type Commit,type Journal} from '../lib/tracegrid/runtime/persistence-types';
import {traceGridCaller} from '../lib/tracegrid/conductor/auth';
import {localMissionInput} from '../lib/tracegrid/conductor/local-input';
import {initialEvidenceGovernance,sourceScopeSchema} from '../lib/tracegrid/source-governance';
import {executionGovernancePackage,executionGuidance} from '../lib/tracegrid/governance/execution';
import {hasReviewedMissionResult} from '../lib/tracegrid/conductor/outcome';
import {verifyCollectedEvidence} from '../lib/tracegrid/conductor/service';
import type {Mission} from '../lib/tracegrid/intelligence-types';
const caller=traceGridCaller(administrator);
const mission:Mission={...structuredClone(initialWorkspace.draft),features:{evidence:true},name:'Isolated lifecycle verification',description:'Assess public records for this mission only; preserve source evidence.',focus:['Corporate'],keywords:['supply chain','public filing'],sourceScope:{mode:'selected',sources:['web'],explicit:true}};
function database(options:{queue?:boolean;directory?:string;settlePauseMs?:number}={}){
 const rows:Commit[]=[seedCommit()];const operations:string[]=[];const sent:Commit[]=[];let fail=false,loseAck=false,headFail=false,lag=0;let refuse:((commit:Commit)=>Error|undefined)|undefined;
 // `refuse` answers a send with an error before it is applied; it may also change `rows`, as another server or a late landing would.
 const base:Journal={async head(){if(headFail)throw new RuntimeFailure('storage_unavailable','NoCodeBackend journal storage rejected the request.',503);return structuredClone(rows.at(-1)!);},async committed(version){if(lag>0){lag--;return null;}return rows.find(row=>row.version===version)?.commitId??null;},async append(commit,operation){sent.push(structuredClone(commit));if(fail)throw Error('Storage unavailable');const refusal=refuse?.(commit);if(refusal)throw refusal;if(commit.version!==rows.at(-1)!.version+1)throw Error('CAS conflict');operations.push(operation);rows.push(structuredClone(commit));if(loseAck)throw Error('Lost acknowledgement');},async completions(){return rows.flatMap(row=>row.completion?[row.completion]:[]);}};
 const config=()=>deploymentConfiguration({TRACEGRID_TEABLE_MODE:'TEABLE_CLOUD',TRACEGRID_DEGRADED_PERSISTENCE:options.directory?'local-queue':'retain-memory',TRACEGRID_RECONCILIATION_DIRECTORY:options.directory});
 const recovery=createRecoverableJournal(base,config,{settlePauseMs:options.settlePauseMs??0});const journal=options.queue?recovery.journal:base;const store=createDurableStore(journal);
 return {store,rows,operations,sent,base,recovery,config,get state(){return rows.at(-1)!.state;},set fail(value:boolean){fail=value;},set loseAck(value:boolean){loseAck=value;},set headFail(value:boolean){headFail=value;},set lag(value:number){lag=value;},set refuse(value:((commit:Commit)=>Error|undefined)|undefined){refuse=value;}};
}
/** What the NoCodeBackend journal throws once its own retries found storage silent, and when storage refused the request. */
const silent=()=>Object.assign(new RuntimeFailure('storage_unavailable','NoCodeBackend journal storage rejected the request.',503),{unanswered:true});
const refusal=()=>new RuntimeFailure('storage_unavailable','NoCodeBackend journal storage rejected the request.',503);
/** Another server's commit on top of the current head. */
function another(db:ReturnType<typeof database>){const head=structuredClone(db.rows.at(-1)!);db.rows.push({...head,version:head.version+1,commitId:randomUUID()});}
async function begin(db:ReturnType<typeof database>,requestId=randomUUID()) {return db.store.conductorBegin(caller,requestId,'body',localMissionInput(mission),mission);}

async function claimStep(db:ReturnType<typeof database>,id:string){await db.store.conductorConfigure(caller,id,randomUUID(),0,{action:'choose-conductor',mode:'standard'},administrator);const claimed=await db.store.conductorClaimStep(caller,id,randomUUID());assert(claimed.acquired);return claimed;}

test('new mission clears interim workspace, preserves historical plan and allocates a new identity',async()=>{
 const db=database();db.state.workspace.draft={...mission,name:'Prior draft',supportingMaterial:'Prior source context that must not carry into another mission.'};
 const {record}=await begin(db);assert.equal(db.state.workspace.activeMissionId,record.run.id);assert.equal(db.state.workspace.plan,null);assert.equal(db.state.workspace.briefing,null);assert.equal(db.state.workspace.draft.supportingMaterial,undefined);assert.equal(db.state.workspaceHistory?.[0].workspace.draft.name,'Prior draft');assert.equal(db.state.conductorRuns?.length,1);assert.equal(db.state.tasks.length,1);
});
test('duplicate start stays read-only while the active mission prevents a different submission',async()=>{
 const db=database();const request=randomUUID();const first=await begin(db,request);const count=db.rows.length;const repeated=await begin(db,request);assert.equal(repeated.acquired,false);assert.equal(repeated.record.run.id,first.record.run.id);assert.equal(db.rows.length,count);await assert.rejects(()=>begin(db),{code:'task_busy'});await assert.rejects(()=>db.store.conductorBegin(caller,request,'changed',localMissionInput(mission),mission),{status:409});
});
test('cancel persists outcome, audit and archive in one commit before clearing active state',async()=>{
 const db=database();const {record}=await begin(db);const oldCount=db.rows.length;await db.store.conductorCancel(caller,record.run.id,administrator);assert.equal(db.rows.length,oldCount+1);assert.equal(db.state.workspace.activeMissionId,null);assert.deepEqual(db.state.workspace.draft,initialWorkspace.draft);assert.equal(db.state.conductorRuns?.[0].lifecycle?.status,'Cancelled');assert.equal(db.state.missions.find(item=>item.id===record.run.id)?.state,'closed');assert(db.state.workspaceHistory?.some(item=>item.missionId===record.run.id));assert.equal(db.state.workspaceAudits?.filter(item=>item.missionId===record.run.id).length,2);const finalCount=db.rows.length;await db.store.conductorCancel(caller,record.run.id,administrator);assert.equal(db.rows.length,finalCount);const next=await begin(db);assert.notEqual(next.record.run.id,record.run.id);assert.equal(db.state.conductorRuns?.length,2);
});
test('failed final save leaves active mission and all data intact',async()=>{
 const db=database();const {record}=await begin(db);const before=structuredClone(db.state);db.fail=true;await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator),{code:'storage_unavailable'});assert.deepEqual(db.state,before);db.fail=false;await db.store.conductorCancel(caller,record.run.id,administrator);assert.equal(db.state.workspace.activeMissionId,null);
});
test('a held-back final outcome is saved by the next save once storage answers, without replaying a task or clearing before persistence',async()=>{
 const db=database({queue:true});const {record}=await begin(db);db.fail=true;await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator));assert.equal(db.state.workspace.activeMissionId,record.run.id);const pending=(await db.recovery.status()).pending;assert.equal(pending.length,1);assert.equal(pending[0].operation,'conductor-cancel');
 // While storage stays silent the held result is kept, and nothing is saved over it.
 await assert.rejects(()=>begin(db),{code:'task_busy'});assert.equal((await db.recovery.status()).pending.length,1);assert.equal(db.state.workspace.activeMissionId,record.run.id);
 db.fail=false;const saved=db.rows.length;const next=await begin(db);
 // The held cancellation is saved first, under its own commit, so the new mission starts after it.
 assert.equal(db.rows.length,saved+2);assert.equal(db.rows[saved].commitId,pending[0].id);assert.equal(db.operations.at(-2),'conductor-cancel');
 assert.notEqual(next.record.run.id,record.run.id);assert.equal(db.state.workspace.activeMissionId,next.record.run.id);assert.equal(db.state.conductorRuns?.find(item=>item.run.id===record.run.id)?.run.status,'cancelled');
 assert(db.state.workspaceAudits?.some(item=>item.type==='persistence-failure'&&/retained until storage answered again/.test(item.message)));assert(db.state.workspaceAudits?.some(item=>item.type==='persistence-reconciled'&&/automatically/.test(item.message)));
 assert.equal((await db.recovery.status()).pending.length,0);assert.equal(db.state.invocations.length,0);
});
test('an administrator can still save a held-back result before the next save',async()=>{
 const db=database({queue:true});const {record}=await begin(db);db.fail=true;await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator));const pending=(await db.recovery.status()).pending;db.fail=false;
 assert.deepEqual(await db.recovery.reconcile(pending[0].id),{status:'persisted'});assert.equal(db.state.workspace.activeMissionId,null);assert.equal(db.state.conductorRuns?.[0].run.status,'cancelled');assert(db.state.workspaceAudits?.some(item=>item.type==='persistence-failure'&&/explicit reconciliation/.test(item.message)));assert(db.state.workspaceAudits?.some(item=>item.type==='persistence-reconciled'&&/without repeating external work/.test(item.message)));assert.equal((await db.recovery.status()).pending.length,0);assert.equal(db.operations.at(-1),'conductor-cancel');
 await assert.rejects(()=>db.recovery.reconcile(pending[0].id),{status:404});
});
test('an unanswered save is sent again; one still unanswered is held, then saved by the next save',async()=>{
 const db=database({queue:true});const first=await begin(db);let refusals=2;db.refuse=()=>refusals-->0?silent():undefined;
 await db.store.conductorCancel(caller,first.record.run.id,administrator);const cancel=db.rows.at(-1)!;const sends=db.sent.filter(commit=>commit.commitId===cancel.commitId);
 assert.equal(sends.length,3);assert(sends.every(commit=>JSON.stringify(commit)===JSON.stringify(cancel)));assert.equal(db.state.workspace.activeMissionId,null);
 assert.equal((await db.recovery.status()).pending.length,0);assert.equal(db.state.workspaceAudits?.some(item=>item.type==='persistence-failure'),false);
 const second=await begin(db);db.refuse=()=>silent();
 await assert.rejects(()=>db.store.conductorCancel(caller,second.record.run.id,administrator),/journal storage rejected the request/);
 const held=(await db.recovery.status()).pending;assert.equal(held.length,1);const heldSends=db.sent.filter(commit=>commit.commitId===held[0].id);assert.equal(heldSends.length,4);assert(heldSends.every(commit=>JSON.stringify(commit)===JSON.stringify(heldSends[0])));assert.equal(db.state.workspace.activeMissionId,second.record.run.id);
 db.refuse=undefined;await begin(db);assert.equal(db.state.conductorRuns?.find(item=>item.run.id===second.record.run.id)?.run.status,'cancelled');assert.equal((await db.recovery.status()).pending.length,0);
});
test('a refused save is not sent again',async()=>{
 const db=database({queue:true});const {record}=await begin(db);db.refuse=()=>refusal();
 await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator),/journal storage rejected the request/);
 const held=(await db.recovery.status()).pending;assert.equal(held.length,1);assert.equal(db.sent.filter(commit=>commit.commitId===held[0].id).length,1);
});
test('a save that landed without an answer is found at its version, even under a later commit, and is not applied again',async()=>{
 const db=database({queue:true});const before=db.state.workspace.revision??0;let ours:Commit|undefined;
 db.refuse=commit=>{db.refuse=undefined;ours=structuredClone(commit);db.rows.push(structuredClone(commit));another(db);return silent();};
 await db.store.saveWorkspace({draft:{...mission,name:'Saved once'}},administrator);
 assert.equal(db.sent.filter(commit=>commit.commitId===ours!.commitId).length,1);assert.equal(db.rows.filter(row=>row.commitId===ours!.commitId).length,1);
 assert.equal(db.state.workspace.revision,before+1);assert.equal(db.state.workspace.draft.name,'Saved once');assert.equal((await db.recovery.status()).pending.length,0);
});
test('a save whose own row cannot be read yet, but which the head already shows, is not applied again',async()=>{
 const db=database({queue:true});const before=db.state.workspace.revision??0;
 db.refuse=commit=>{db.refuse=undefined;db.rows.push(structuredClone(commit));db.lag=2;return new RuntimeFailure('storage_unavailable','Durable storage did not keep this runtime commit. No later step was treated as saved.',503);};
 await db.store.saveWorkspace({draft:{...mission,name:'Saved once'}},administrator);
 assert.equal(db.state.workspace.revision,before+1);assert.equal(db.sent.length,1);assert.equal((await db.recovery.status()).pending.length,0);
});
test('a workspace save reported as failed is not saved by the record of its failure',async()=>{
 const db=database({queue:true});const before=structuredClone(db.state.workspace);let unanswered=4;db.refuse=()=>unanswered-->0?silent():undefined;
 await assert.rejects(()=>db.store.saveWorkspace({draft:{...mission,name:'Kept draft'}},administrator,before.revision),/could not persist the workspace change/);
 assert.equal(db.state.workspace.draft.name,before.draft.name);assert.equal(db.state.workspace.revision,before.revision);assert.equal((await db.recovery.status()).pending.length,1);
 // The next save saves the held change first, so a save built on the older revision is refused rather than overwriting it.
 await assert.rejects(()=>db.store.saveWorkspace({draft:{...mission,name:'Next draft'}},administrator,before.revision),{status:409});
 assert.equal(db.state.workspace.draft.name,'Kept draft');assert.equal((await db.recovery.status()).pending.length,0);
});
test('a held result that landed later, under another commit, counts as saved and blocks nothing',async()=>{
 for(const by of ['next save','administrator'] as const){
  const db=database({queue:true});const {record}=await begin(db);db.refuse=()=>silent();
  await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator),/journal storage rejected the request/);
  const held=(await db.recovery.status()).pending;assert.equal(held.length,1);
  // The parked head row lands after all, and another server saves on top of it.
  db.refuse=undefined;db.rows.push(structuredClone(db.sent.filter(commit=>commit.commitId===held[0].id).at(-1)!));another(db);const count=db.rows.length;
  if(by==='administrator')assert.deepEqual(await db.recovery.reconcile(held[0].id),{status:'already-persisted'});
  const next=await begin(db);assert.notEqual(next.record.run.id,record.run.id,by);assert.equal(db.rows.length,count+1,by);
  assert.equal(db.rows.filter(row=>row.commitId===held[0].id).length,1,by);assert.equal((await db.recovery.status()).pending.length,0,by);assert.equal(db.state.workspaceAudits?.some(item=>item.type==='persistence-reconciled'),false,by);
 }
});
test('a save whose version another server took is rebuilt on the newer head, not sent again',async()=>{
 const db=database({queue:true});const {record}=await begin(db);
 db.refuse=()=>{db.refuse=undefined;another(db);return silent();};
 await db.store.conductorCancel(caller,record.run.id,administrator);const cancel=db.rows.at(-1)!;const sends=db.sent.filter(commit=>commit.commitId===cancel.commitId);
 assert.equal(sends.length,2);assert.equal(sends[1].version,sends[0].version+1);assert.equal(db.state.workspace.activeMissionId,null);assert.equal((await db.recovery.status()).pending.length,0);
});
test('a held copy stays held when every later send of its commit loses to another server',async()=>{
 const db=database({queue:true});const {record}=await begin(db);let sends=0;
 db.refuse=()=>{if(sends++===0)return silent();another(db);return undefined;};
 await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator),/durable commit failed/);
 const held=(await db.recovery.status()).pending;assert.equal(held.length,1);assert.equal(db.rows.some(row=>row.commitId===held[0].id),false);
 db.refuse=undefined;await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator),/pending persistence reconciliation/);
 await assert.rejects(()=>db.recovery.reconcile(held[0].id),{status:409});assert.equal((await db.recovery.status()).pending.length,1);
});
test('after a failed automatic save, saves are refused for a pause instead of each trying again',async()=>{
 const db=database({queue:true,settlePauseMs:300});const {record}=await begin(db);db.fail=true;await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator));
 let sends=db.sent.length;await assert.rejects(()=>begin(db),{code:'task_busy'});assert.equal(db.sent.length,sends+1);
 sends=db.sent.length;await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator),/pending persistence reconciliation/);assert.equal(db.sent.length,sends);
 db.fail=false;await new Promise(resolve=>setTimeout(resolve,350));
 const next=await begin(db);assert.notEqual(next.record.run.id,record.run.id);assert.equal((await db.recovery.status()).pending.length,0);
});
test('a held result is kept, and nothing is sent, while the head cannot be read',async()=>{
 const db=database({queue:true});const {record}=await begin(db);db.fail=true;await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator));db.fail=false;
 db.headFail=true;const sends=db.sent.length;await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator),/journal storage rejected the request/);
 assert.equal(db.sent.length,sends);assert.equal((await db.recovery.status()).pending.length,1);
 db.headFail=false;await db.store.conductorCancel(caller,record.run.id,administrator);assert.equal(db.state.workspace.activeMissionId,null);assert.equal((await db.recovery.status()).pending.length,0);
});
test('approved private local queue survives reconstruction and refuses stale reconciliation',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'tracegrid-lifecycle-'));try{
  const db=database({queue:true,directory});const {record}=await begin(db);db.fail=true;await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator));const pending=(await db.recovery.status()).pending[0];assert.equal((await stat(join(directory,`${pending.id}.json`))).mode&0o777,0o600);
  // Every failed send of the commit replaced its copy; one record remains, and no partial file.
  assert(db.sent.filter(commit=>commit.commitId===pending.id).length>1);assert.deepEqual(await readdir(directory),[`${pending.id}.json`]);
  const recovered=createRecoverableJournal(db.base,db.config);assert.equal((await recovered.status()).pending.length,1);db.fail=false;const head=await db.base.head();await db.base.append({...head,version:head.version+1,commitId:randomUUID()},'concurrent-change');await assert.rejects(()=>recovered.reconcile(pending.id),{status:409});assert.equal(db.state.workspace.activeMissionId,record.run.id);assert.equal((await recovered.status()).pending.length,1);
  // Saved state moved on, so the next save does not save it either: it stays held for an administrator.
  await assert.rejects(()=>db.store.conductorCancel(caller,record.run.id,administrator),/pending persistence reconciliation/);assert.equal(db.state.workspace.activeMissionId,record.run.id);assert.equal((await recovered.status()).pending.length,1);
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('stale tabs cannot overwrite or reset a newer workspace, and clients cannot forge active IDs',async()=>{
 const db=database();await db.store.saveWorkspace({draft:mission},administrator,0);await assert.rejects(()=>db.store.saveWorkspace({draft:{...mission,name:'Stale draft'}},administrator,0),{status:409});await assert.rejects(()=>db.store.resetWorkspace(administrator,0),{status:409});await assert.rejects(()=>db.store.saveWorkspace({activeMissionId:'forged'},administrator));await db.store.resetWorkspace(administrator,1);assert.equal(db.state.workspace.draft.name,'');assert.equal(db.state.workspaceHistory?.[0].workspace.draft.name,mission.name);
});
test('running and uncertain work retain the workspace while cancellation waits for settlement',async()=>{
 const db=database();const {record}=await begin(db);await assert.rejects(()=>db.store.resetWorkspace(administrator,db.state.workspace.revision),{code:'task_busy'});await claimStep(db,record.run.id);await db.store.conductorCancel(caller,record.run.id,administrator);assert(db.state.conductorRuns![0].cancellation);assert.equal(db.state.workspace.activeMissionId,record.run.id);const saved=db.state.conductorRuns![0];saved.workflow!.activeCommand=undefined;saved.run.status='indeterminate';await db.store.conductorCancel(caller,record.run.id,administrator);assert.equal(db.state.workspace.activeMissionId,record.run.id);assert.equal(db.state.conductorRuns![0].run.status,'indeterminate');saved.run.status='blocked';saved.workflow!.awaitingApproval=true;await db.store.conductorCancel(caller,record.run.id,administrator);assert.equal(db.state.workspace.activeMissionId,null);
});
test('blocked and escalated closure preserve limitations without claiming completed intelligence',async()=>{
 for(const status of ['blocked','escalated'] as const){const db=database();const {record}=await begin(db);await db.store.conductorConclude(caller,record.run.id,status,'The required source is unavailable and no approved alternative covers it.',administrator);const saved=db.state.conductorRuns![0];assert(saved.lifecycle?.ended);assert.equal(db.state.workspace.activeMissionId,null);assert.equal(hasReviewedMissionResult(saved.run),false);assert.equal(saved.run.blockers.length,1);}
 const db=database();const {record}=await begin(db);await assert.rejects(()=>db.store.conductorConclude(caller,record.run.id,'conditional','No evidence has been collected yet.',administrator),{status:409});
});
test('expired work can be closed only when all recorded operations are settled, without replay',async()=>{
 const db=database();const {record}=await begin(db);await claimStep(db,record.run.id);await assert.rejects(()=>db.store.conductorReconcile(caller,record.run.id,'Preserve this interrupted mission without another provider call.',administrator),{code:'task_busy'});const saved=db.state.conductorRuns![0];saved.deadline=new Date(Date.now()-1000).toISOString();saved.run.status='indeterminate';await assert.rejects(()=>db.store.conductorReconcile(caller,record.run.id,'The provider outcome remains unknown and must not be replayed.',administrator),{code:'task_busy'});saved.run.status='accepted';await db.store.conductorReconcile(caller,record.run.id,'The expired lease has no outstanding provider or cognitive reservation.',administrator);assert.equal(db.state.workspace.activeMissionId,null);assert.equal(db.state.conductorRuns![0].lifecycle?.status,'Escalated');assert.equal(db.state.invocations.length,0);
});
test('all deployment modes use one persistence policy and disabled mode never grants offline execution',()=>{
 for(const mode of deploymentModes){const config=deploymentConfiguration({TRACEGRID_TEABLE_MODE:mode});assert.equal(config.mode,mode);assert.equal(config.available,mode!=='TEABLE_DISABLED_OR_UNAVAILABLE');assert.equal(config.degraded,'retain-memory');}
 assert.throws(()=>deploymentConfiguration({TRACEGRID_TEABLE_MODE:'unknown'}));assert.throws(()=>deploymentConfiguration({TRACEGRID_DEGRADED_PERSISTENCE:'local-queue'}));assert.equal(deploymentConfiguration({}).cloudfilt.status,'removed');
});
test('keywords, selected sources and language remain structured with grounded intake invalidation inputs',()=>{
 const input=localMissionInput({...mission,outputLanguage:{mode:'translated',language:'es'}});assert.deepEqual(input.missionRequest.searchScope?.keywords,mission.keywords);assert.deepEqual(input.missionRequest.searchScope?.sources,['web']);assert.equal(input.missionRequest.searchScope?.output.language,'es');assert.equal(sourceScopeSchema.safeParse({mode:'selected',sources:[]}).success,false);assert.equal(sourceScopeSchema.safeParse({mode:'selected',sources:['web','web']}).success,false);assert.equal(initialEvidenceGovernance('us-government').sourceWeight,'Unknown');
});
test('new governed validation rejects an unassessed claim even with exact provenance',()=>{
 const input=localMissionInput(mission);const evidence={id:'e1',missionId:'m1',agentId:'a3',taskId:'t1',invocationId:'i1',connectionId:'c1',toolId:'tool1',collectedAt:new Date().toISOString(),digest:'x',validation:'pending' as const,data:{text:'An original public filing claim.',url:'https://example.org/report'}};
 const review={passed:true,issues:[],findings:[{evidenceId:'e1',relevant:true,quote:'An original public filing claim.',sourceUrl:'https://example.org/report',sourceCategory:'web' as const,publishedAt:null,publishedAtQuote:null}]};assert.throws(()=>verifyCollectedEvidence(input,[evidence],review,true),/Claim-specific/);
});
test('an empty newest journal row restores the last intact state and advances past the blank revision',async()=>{
 const intact=seedCommit();intact.version=156;intact.state.workspace.draft.name='Intact workspace';
 const {createJournalRecords}=await import('../lib/tracegrid/runtime/journal-records');
 const {parseCommit}=await import('../lib/tracegrid/runtime/journal-format');
 const records=createJournalRecords({query:async(sql)=>{assert(sql.includes('ORDER BY "Revision" DESC LIMIT 25'));return {rows:[{State:null,Revision:157},{State:JSON.stringify(intact),Revision:156}]};},create:async()=>{throw new Error('This read must not write');}});
 const commit=parseCommit(await records.head());assert.equal(commit.version,157);assert.equal(commit.commitId,intact.commitId);assert.equal(commit.state.workspace.draft.name,'Intact workspace');
});
test('historical evidence reader paginates past one hundred records using completion projections',async()=>{
 const {createJournalRecords}=await import('../lib/tracegrid/runtime/journal-records');
 const {parseCompletion}=await import('../lib/tracegrid/runtime/journal-format');let requests=0;
 const reader=createJournalRecords({query:async(sql)=>{assert(sql.includes('SELECT "State", "Revision"'));assert(!sql.includes('::jsonb'));requests++;if(requests===2)assert(sql.includes('"Revision" < 101'));const count=requests===1?100:1;return {rows:Array.from({length:count},(_,index)=>{const id=`inv-${requests}-${index}`;return {Revision:requests===1?200-index:100,State:JSON.stringify({completion:{invocation:{id,missionId:'history-mission'},evidence:[],handoff:{invocationId:id}}})};})};},create:async()=>{throw new Error('History must not write');}});
 const records=await reader.completions();assert.equal(records.length,101);assert.equal(requests,2);assert.equal(parseCompletion(records[100]).invocation.missionId,'history-mission');
});
test('three articles and lifecycle prompt preserve original bytes and reusable loop has fourteen ordered steps',async()=>{
 const pack=executionGovernancePackage();assert.equal(pack.documents.length,4);for(const doc of pack.documents){const data=await readFile(`docs/governance/agent-execution/v1/${doc.id}.md`);assert.equal(data.length,doc.bytes);assert.equal(createHash('sha256').update(data).digest('hex'),doc.sha256);}assert.equal(executionGuidance('a6').loop.length,14);assert.match(executionGuidance('a6').role,/exact claims/);assert.match(executionGuidance('a11').role,/Independently/);assert.match(executionGuidance('a7').toolSelection,/only with the tools listed/);assert.match(executionGuidance('a3').toolSelection,/do not share one tool list/);assert.match(executionGuidance('a3').role,/rtrvr/);assert.match(executionGuidance('a3').role,/Notte only after rtrvr fails/);assert.deepEqual(executionGuidance('a7').tools.map(tool=>tool.id).filter(id=>id==='tracetify-mcp'),['tracetify-mcp']);assert.equal(executionGuidance('a3').tools.some(tool=>tool.id==='tracetify-mcp'),false);
});
