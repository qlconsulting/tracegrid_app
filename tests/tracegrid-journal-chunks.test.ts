import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { test } from 'node:test';
import { seedCommit } from './storage-fixtures';
import { administrator } from './runtime-fixtures';
import { controlledLearning } from './learning-fixtures';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Commit,Journal } from '../lib/tracegrid/runtime/persistence-types';
import { decodeJournalState,encodeJournalState,parseCommit,JOURNAL_MAX_BYTES,JOURNAL_STATE_LIMIT } from '../lib/tracegrid/runtime/journal-format';
import { encodeJournalCommit,journalManifest,assembleJournalCommit,JOURNAL_FORMAT_KEY,JOURNAL_FORMAT_VALUE } from '../lib/tracegrid/runtime/journal-chunks';
import { createJournalRecords,journalFields as fields } from '../lib/tracegrid/runtime/journal-records';
const entropy=randomBytes(340000).toString('base64');
function large(version=2){const value=seedCommit();value.version=version;value.state.agents[0].configuration={verification:entropy};return value;}
function database(enabled=true){
 const seed=seedCommit();const rows:Record<string,unknown>[]=[{Commit_Key:'runtime:1',Revision:1,Operation:'seed',State:encodeJournalState(JSON.stringify(seed)),Entity_Key:''}];
 if(enabled)rows.push({Commit_Key:JOURNAL_FORMAT_KEY,State:JOURNAL_FORMAT_VALUE});
 let fault:((row:Record<string,unknown>,saved:boolean)=>void)|undefined;const writes:string[]=[];
 const io={async query(sql:string){assert(!/JOIN/i.test(sql));let result=rows.filter(row=>{
  if(sql.includes("LIKE 'runtime:%'")&&!String(row.Commit_Key).startsWith('runtime:'))return false;
  const exact=sql.match(/"Commit_Key" = '([^']+)'/);if(exact&&row.Commit_Key!==exact[1])return false;
  const list=sql.match(/"Commit_Key" IN \(([^)]+)\)/);if(list&&!list[1].split(',').map(x=>x.trim().slice(1,-1)).includes(String(row.Commit_Key)))return false;
  if(sql.includes("'finish-invocation', 'rejected-attempt'")&&!['finish-invocation','rejected-attempt'].includes(String(row.Operation)))return false;
  const entity=sql.match(/"Entity_Key" = '([^']+)'/);if(entity&&row.Entity_Key!==entity[1])return false;
  const before=sql.match(/"Revision" < (\d+)/);return !before||Number(row.Revision)<Number(before[1]);
 });if(sql.includes('ORDER BY'))result=result.sort((a,b)=>Number(b.Revision)-Number(a.Revision));const limit=Number(sql.match(/LIMIT (\d+)/)?.[1]??100);return {rows:structuredClone(result.slice(0,limit))};},async create(input:Record<string,unknown>){
  const row={Commit_Key:input[fields.key],Revision:input[fields.revision],Operation:input[fields.operation],State:input[fields.state],Entity_Key:input[fields.entity]};fault?.(row,false);
  assert(String(row.State).length<=JOURNAL_STATE_LIMIT);if(rows.some(x=>x.Commit_Key===row.Commit_Key))throw Error('Unique key conflict');rows.push(row);writes.push(String(row.Commit_Key));fault?.(row,true);return {records:[{fields:input}]};
 }};
 const records=createJournalRecords(io);
 const journal:Journal={async head(){return parseCommit(await records.head());},async append(commit,operation,entityKey){return records.append(commit.version,operation,JSON.stringify(commit),entityKey??'');},async completions(id){return (await records.completions(id)).map(value=>JSON.parse(value));}};
 return {seed,rows,writes,io,records,journal,setFault(value:typeof fault){fault=value;}};
}

test('large snapshots retain exact content across bounded cells and a reader restart',async()=>{
 const db=database(),commit=large(),raw=JSON.stringify(commit);assert.throws(()=>encodeJournalState(raw));await db.journal.append(commit,'conductor-checkpoint');
 assert(db.writes.length>2);assert.equal(db.writes.at(-1),'runtime:2');assert(db.rows.filter(x=>String(x.Commit_Key).startsWith('runtime-part:')).every(x=>String(x.State).length<=240000));
 const reopened=createJournalRecords(db.io);assert.equal(await reopened.head(),raw);assert.deepEqual(await db.journal.head(),commit);assert.equal(decodeJournalState(JSON.stringify(db.seed)),JSON.stringify(db.seed));
});

test('large writes remain disabled until the shared reader rollout marker is enabled',async()=>{
 const db=database(false);await assert.rejects(()=>db.journal.append(large(),'conductor-checkpoint'),/Publish the compatible journal reader/);assert.equal(db.writes.length,0);assert.deepEqual(await db.journal.head(),db.seed);
});

test('partial part writes never advance the head and retries reuse exact immutable parts',async()=>{
 const db=database(),commit=large();let parts=0;db.setFault((row,saved)=>{if(!saved&&row.Operation==='journal-part'&&++parts===2)throw Error('Storage unavailable');});
 await assert.rejects(()=>db.journal.append(commit,'conductor-checkpoint'));assert.equal((await db.journal.head()).version,1);assert.equal(db.writes.length,1);const first=db.writes[0];
 db.setFault(undefined);await db.journal.append(commit,'conductor-checkpoint');assert.equal(db.writes.filter(key=>key===first).length,1);assert.deepEqual(await db.journal.head(),commit);
});

test('lost part acknowledgements are resolved by reads without another write',async()=>{
 const db=database(),commit=large();db.setFault((row,saved)=>{if(saved&&row.Operation==='journal-part')throw Error('Acknowledgement lost');});await db.journal.append(commit,'conductor-checkpoint');assert.deepEqual(await db.journal.head(),commit);assert.equal(new Set(db.writes).size,db.writes.length);
});

test('corruption, missing parts, duplicates and foreign snapshot identities fail closed',async()=>{
 const encoded=encodeJournalCommit(JSON.stringify(large()),2),manifest=journalManifest(encoded.state)!;
 for(const changed of [encoded.parts.slice(1),[...encoded.parts,encoded.parts[0]],encoded.parts.map((p,i)=>i===0?{...p,value:p.value.slice(0,-1)+'!'}:p)])assert.throws(()=>assembleJournalCommit(manifest,changed));
 assert.throws(()=>assembleJournalCommit({...manifest,commitId:randomUUID()},encoded.parts));assert.throws(()=>journalManifest('chunks-v1:{"parts":[]}'));
 const db=database(),commit=large();await db.journal.append(commit,'conductor-checkpoint');db.rows.find(x=>String(x.Commit_Key).startsWith('runtime-part:'))!.State='corrupt';await assert.rejects(()=>createJournalRecords(db.io).head(),/integrity check/);assert.deepEqual(await db.journal.head(),commit);
});

test('completion history loads large and legacy records without returning orphan parts',async()=>{
 const db=database(),commit=large();commit.completion={invocation:{id:'verification-invocation',missionId:'mission'},evidence:[],handoff:{invocationId:'verification-invocation'}} as Commit['completion'];await db.journal.append(commit,'finish-invocation','verification-invocation');assert.deepEqual(await db.journal.completions('verification-invocation'),[commit.completion]);assert.deepEqual(await db.journal.completions(),[commit.completion]);assert.deepEqual(await db.journal.completions('absent'),[]);
});

test('large concurrent CAS writes preserve independent settings and keep parts revision-specific',async()=>{
 const db=database(),first=large();await db.journal.append(first,'seed-large');const a=createDurableStore(db.journal,controlledLearning()),b=createDurableStore(db.journal,controlledLearning());
 await Promise.all([a.saveAgentConfiguration('agent-1','prompt','p',administrator),b.saveAgentConfiguration('agent-1','documentation','d',administrator)]);
 const state=(await db.journal.head()).state;assert.equal(state.agents[0].configuration.prompt,'p');assert.equal(state.agents[0].configuration.documentation,'d');assert.equal(state.agents[0].configuration.verification,entropy);
});

test('decoded snapshot sizes remain bounded and malformed revision identities are rejected',()=>{
 const oversized='a'.repeat(JOURNAL_MAX_BYTES+1);assert.throws(()=>encodeJournalCommit(oversized,1));assert.throws(()=>decodeJournalState('gz:'+gzipSync(oversized).toString('base64')));assert.throws(()=>encodeJournalCommit(JSON.stringify(large()),3),/revision/);
});
