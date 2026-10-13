import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { seedCommit } from './storage-fixtures';
import { administrator } from './runtime-fixtures';
import { controlledLearning } from './learning-fixtures';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Commit,Journal } from '../lib/tracegrid/runtime/persistence-types';
import { parseCommit } from '../lib/tracegrid/runtime/journal-format';
import { JOURNAL_FORMAT_KEY,JOURNAL_FORMAT_VALUE } from '../lib/tracegrid/runtime/journal-chunks';
import { applyJournalDelta,decodeJournalDelta,diffJournalState,encodeJournalDelta,isJournalDelta,JOURNAL_DELTA_DEPTH,JOURNAL_DELTA_FORMAT_KEY,JOURNAL_DELTA_FORMAT_VALUE } from '../lib/tracegrid/runtime/journal-delta';
import { createJournalRecords,journalFields as fields } from '../lib/tracegrid/runtime/journal-records';

const entropy=randomBytes(340000).toString('base64');
function large(version=2){const value=seedCommit();value.version=version;value.state.agents[0].configuration={verification:entropy};return value;}
function next(commit:Commit,change:(state:Commit['state'])=>void):Commit{const value=structuredClone(commit);value.version++;value.commitId=crypto.randomUUID();change(value.state);return value;}
function database(deltas=true){
 const rows:Record<string,unknown>[]=[{Commit_Key:JOURNAL_FORMAT_KEY,State:JOURNAL_FORMAT_VALUE}];
 if(deltas)rows.push({Commit_Key:JOURNAL_DELTA_FORMAT_KEY,State:JOURNAL_DELTA_FORMAT_VALUE});
 const stats={queries:0,partReads:0,creates:0};let fault:((row:Record<string,unknown>)=>void)|undefined;
 const io={async query(sql:string){stats.queries++;if(sql.includes('"Commit_Key" IN ('))stats.partReads++;let result=rows.filter(row=>{
   if(sql.includes("LIKE 'runtime:%'")&&!String(row.Commit_Key).startsWith('runtime:'))return false;
   const exact=sql.match(/"Commit_Key" = '([^']+)'/);if(exact&&row.Commit_Key!==exact[1])return false;
   const list=sql.match(/"Commit_Key" IN \(([^)]+)\)/);if(list&&!list[1].split(',').map(x=>x.trim().slice(1,-1)).includes(String(row.Commit_Key)))return false;
   if(sql.includes("'finish-invocation', 'rejected-attempt'")&&!['finish-invocation','rejected-attempt'].includes(String(row.Operation)))return false;
   const entity=sql.match(/"Entity_Key" = '([^']+)'/);if(entity&&row.Entity_Key!==entity[1])return false;
   const below=sql.match(/"Revision" < (\d+)/);if(below&&!(Number(row.Revision)<Number(below[1])))return false;
   const from=sql.match(/"Revision" >= (\d+)/);return !from||Number(row.Revision)>=Number(from[1]);
  });if(sql.includes('ORDER BY'))result=result.sort((a,b)=>Number(b.Revision)-Number(a.Revision));return {rows:structuredClone(result.slice(0,Number(sql.match(/LIMIT (\d+)/)?.[1]??100)))};},
  async create(input:Record<string,unknown>){
   const row={Commit_Key:input[fields.key],Revision:input[fields.revision],Operation:input[fields.operation],State:input[fields.state],Entity_Key:input[fields.entity]};
   if(rows.some(x=>x.Commit_Key===row.Commit_Key))throw Error('Unique key conflict');rows.push(row);stats.creates++;fault?.(row);return {records:[{fields:input}]};
  }};
 const journalFor=(records=createJournalRecords(io)):Journal=>({async head(){return parseCommit(await records.head());},async append(commit,operation,entityKey){return records.append(commit.version,operation,JSON.stringify(commit),entityKey??'');},async completions(id){return (await records.completions(id)).map(value=>JSON.parse(value));}});
 const runtime=(revision:number)=>rows.find(row=>row.Commit_Key===`runtime:${revision}`)!;
 return {rows,io,stats,journal:journalFor(),journalFor,runtime,setFault(value:typeof fault){fault=value;}};
}
async function seeded(deltas=true){const db=database(deltas),first=large();await db.journal.append(first,'seed-large');await db.journal.head();return {db,first};}

function random(seed:number){let value=seed>>>0;return ()=>{value=(value*1664525+1013904223)>>>0;return value/2**32;};}
function value(rand:()=>number,depth:number):unknown{
 const pick=rand();
 if(depth>3||pick<0.35)return [null,true,false,Math.floor(rand()*1000)-500,rand()*1e6,`text-${Math.floor(rand()*50)}`,'é “quoted” \\ \n'][Math.floor(rand()*7)];
 if(pick<0.65)return Array.from({length:Math.floor(rand()*6)},()=>value(rand,depth+1));
 return Object.fromEntries(Array.from({length:Math.floor(rand()*6)},(_,i)=>[rand()<0.15?String(Math.floor(rand()*20)):`k${Math.floor(rand()*12)}_${i}`,value(rand,depth+1)]));
}
function containers(node:unknown,out:unknown[]=[]):unknown[]{if(node&&typeof node==='object'){out.push(node);for(const child of Object.values(node))containers(child,out);}return out;}
function mutate(root:unknown,rand:()=>number){
 const all=containers(root);if(!all.length)return;const node=all[Math.floor(rand()*all.length)],choice=rand();
 if(Array.isArray(node)){
  const target:unknown[]=node,at=Math.floor(rand()*(target.length+1));
  if(choice<0.25)target.push(value(rand,2));else if(choice<0.4)target.unshift(value(rand,2));else if(choice<0.6&&target.length)target.splice(at%target.length,1+Math.floor(rand()*2));else if(choice<0.8)target.splice(at,0,value(rand,2),value(rand,2));else if(target.length)target[at%target.length]=value(rand,2);
 }else{
  const target=node as Record<string,unknown>,keys=Object.keys(target);
  if(choice<0.3)target[`n${Math.floor(rand()*30)}`]=value(rand,2);else if(choice<0.5&&keys.length)delete target[keys[Math.floor(rand()*keys.length)]];else if(choice<0.7&&keys.length)target[keys[Math.floor(rand()*keys.length)]]=value(rand,2);
  else if(keys.length>1){const entries=Object.entries(target).reverse();for(const key of keys)delete target[key];Object.assign(target,Object.fromEntries(entries));}
  else target[String(Math.floor(rand()*9))]=value(rand,2);
 }
}

test('change records reproduce the exact saved JSON for random edits and never modify their base',()=>{
 for(let round=0;round<400;round++){
  const rand=random(round+1),base={format:1,items:value(rand,0),nested:{list:[value(rand,1),value(rand,1)],map:value(rand,1)}};
  const target=structuredClone(base);for(let edits=1+Math.floor(rand()*5);edits>0;edits--)mutate(target,rand);
  const before=JSON.stringify(base),expected=JSON.stringify(target),ops=diffJournalState(base,JSON.parse(expected));
  assert.equal(JSON.stringify(applyJournalDelta(base,ops)),expected,`round ${round}`);assert.equal(JSON.stringify(base),before,`round ${round} modified its base`);
 }
 assert.deepEqual(diffJournalState({a:[1,2,3]},{a:[1,2,3,4]}),[{a:['a'],i:3,n:0,v:[4]}]);
 assert.throws(()=>applyJournalDelta({a:1},[{s:['missing','x'],v:1}]),/does not apply/);assert.throws(()=>applyJournalDelta({list:[]},[{a:['list'],i:1,n:0,v:[1]}]),/does not apply/);
});

test('saves remain full snapshots until the change-record rollout marker is enabled',async()=>{
 const {db,first}=await seeded(false);const second=next(first,state=>{state.agents[0].configuration.prompt='p';});await db.journal.append(second,'save');
 assert(!isJournalDelta(String(db.runtime(3).State)));assert.deepEqual(await db.journalFor().head(),second);
});

test('a small change saves one small record that a cold reader reproduces exactly',async()=>{
 const {db,first}=await seeded(),creates=db.stats.creates,second=next(first,state=>{state.agents[0].configuration.prompt='only this changed';});
 await db.journal.append(second,'save');
 const row=String(db.runtime(3).State);assert(isJournalDelta(row));assert(row.length<1000,`record is ${row.length} characters`);assert.equal(db.stats.creates-creates,1);
 const cold=await createJournalRecords(db.io).head();assert.equal(JSON.stringify(JSON.parse(cold).state),JSON.stringify(second.state));assert.deepEqual(parseCommit(cold),second);
});

test('a warm reader answers from its verified copy with one query and no snapshot reads',async()=>{
 const {db,first}=await seeded();await db.journal.append(next(first,state=>{state.agents[0].configuration.prompt='p';}),'save');
 const {queries,partReads}=db.stats;await db.journal.head();assert.equal(db.stats.queries-queries,1);assert.equal(db.stats.partReads,partReads);
});

test('full snapshots resume at the chain bound and for large changes',async()=>{
 const {db,first}=await seeded();let commit=first;
 for(let i=0;i<JOURNAL_DELTA_DEPTH+6;i++){commit=next(commit,state=>{state.agents[0].configuration.prompt=`revision ${i}`;});await db.journal.append(commit,'save');await db.journal.head();}
 const depths=db.rows.filter(row=>String(row.Commit_Key).startsWith('runtime:')&&row.Operation==='save').map(row=>isJournalDelta(String(row.State))?decodeJournalDelta(String(row.State),Number(row.Revision)).depth:0);
 assert(Math.max(...depths)===JOURNAL_DELTA_DEPTH);assert.equal(depths.filter(depth=>depth===0).length,1);assert.deepEqual(await db.journalFor().head(),commit);
 commit=next(commit,state=>{state.agents[0].configuration.notes=randomBytes(120000).toString('base64');});await db.journal.append(commit,'save');
 assert(!isJournalDelta(String(db.runtime(commit.version).State)));assert.deepEqual(await db.journalFor().head(),commit);
});

test('separate app instances read each other\'s change records and resolve concurrent saves',async()=>{
 const {db}=await seeded();const a=createDurableStore(db.journalFor(),controlledLearning()),b=createDurableStore(db.journalFor(),controlledLearning());
 await Promise.all([a.saveAgentConfiguration('agent-1','prompt','p',administrator),b.saveAgentConfiguration('agent-1','documentation','d',administrator)]);
 await a.saveAgentConfiguration('agent-1','specification','s',administrator);await b.saveAgentConfiguration('agent-1','prompt','q',administrator);
 const state=(await db.journalFor().head()).state;assert.equal(state.agents[0].configuration.prompt,'q');assert.equal(state.agents[0].configuration.documentation,'d');assert.equal(state.agents[0].configuration.specification,'s');assert.equal(state.agents[0].configuration.verification,entropy);
 assert(db.rows.filter(row=>isJournalDelta(String(row.State??''))).length>=3);
});

test('tampered, foreign or missing change records fail closed for a cold reader',async()=>{
 const {db,first}=await seeded(),second=next(first,state=>{state.agents[0].configuration.prompt='p';});await db.journal.append(second,'save');
 const row=db.runtime(3),saved=String(row.State),delta=decodeJournalDelta(saved,3);
 const cold=()=>createJournalRecords(db.io).head();
 row.State=saved.slice(0,-8)+'AAAAAAA=';await assert.rejects(cold,/integrity check/);
 row.State=encodeJournalDelta({...delta,digest:'0'.repeat(64)});await assert.rejects(cold,/integrity check/);
 row.State=encodeJournalDelta({...delta,base:{...delta.base,commitId:crypto.randomUUID()}});await assert.rejects(cold,/does not match its base/);
 row.State=saved;db.rows.splice(db.rows.indexOf(db.runtime(2)),1);await assert.rejects(cold,/missing its base commit/);
});

test('evidence history reads completions from change records without replaying state',async()=>{
 const {db,first}=await seeded(),second=next(first,state=>{state.agents[0].configuration.prompt='p';});
 second.completion={invocation:{id:'verification-invocation',missionId:'mission'},evidence:[],handoff:{invocationId:'verification-invocation'}} as Commit['completion'];
 await db.journal.append(second,'finish-invocation','verification-invocation');assert(isJournalDelta(String(db.runtime(3).State)));
 db.rows.splice(db.rows.indexOf(db.runtime(2)),1);
 assert.deepEqual(await db.journal.completions('verification-invocation'),[second.completion]);assert.deepEqual(await db.journal.completions(),[second.completion]);
 await assert.rejects(()=>createJournalRecords(db.io).head(),/missing its base commit/);
});

test('a blank newest row still advances the next save past its revision',async()=>{
 const {db,first}=await seeded(),second=next(first,state=>{state.agents[0].configuration.prompt='p';});await db.journal.append(second,'save');
 db.rows.push({Commit_Key:'runtime:4',Revision:4,Operation:'save',State:null,Entity_Key:''});
 const head=await db.journal.head();assert.equal(head.version,4);assert.equal(head.commitId,second.commitId);
 const third=next(head,state=>{state.agents[0].configuration.prompt='after blank';});await db.journal.append(third,'save');
 const delta=decodeJournalDelta(String(db.runtime(5).State),5);assert.equal(delta.base.revision,3);assert.deepEqual(await db.journalFor().head(),third);
});

test('a lost acknowledgement is confirmed by reading the change record back, without a second write',async()=>{
 const {db}=await seeded();let lost=false;db.setFault(row=>{if(!lost&&isJournalDelta(String(row.State))){lost=true;throw Error('Acknowledgement lost');}});
 const store=createDurableStore(db.journalFor(),controlledLearning());await store.saveAgentConfiguration('agent-1','prompt','p',administrator);
 assert(lost);assert.equal(db.rows.filter(row=>row.Commit_Key==='runtime:3').length,1);assert.equal((await db.journalFor().head()).state.agents[0].configuration.prompt,'p');
});

test('the commit saved at a revision is named by that revision\'s own row, under later commits', async () => {
 const {db,first}=await seeded();const second=next(first,state=>{state.agents[0].name='Second';});await db.journal.append(second,'second');
 const third=next(second,state=>{state.agents[0].name='Third';});await db.journal.append(third,'third');
 assert(isJournalDelta(String(db.runtime(second.version).State)));
 const reader=createJournalRecords(db.io);
 assert.equal(await reader.committedAt(first.version),first.commitId);assert.equal(await reader.committedAt(second.version),second.commitId);assert.equal(await reader.committedAt(third.version),third.commitId);assert.equal(await reader.committedAt(third.version+1),null);
 const plain=database(false),small=seedCommit();await plain.journal.append(small,'seed');
 assert.equal(await createJournalRecords(plain.io).committedAt(small.version),small.commitId);
});
