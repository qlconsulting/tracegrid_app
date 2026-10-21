import { createHash } from 'node:crypto';
import { TRACEGRID_BASE_ID } from '../access-policy';
import { RuntimeFailure } from './contracts';
import { decodeJournalState,JOURNAL_STATE_LIMIT } from './journal-format';
import { assembleJournalCommit,encodeJournalCommit,journalManifest,journalPartKey,JOURNAL_FORMAT_KEY,JOURNAL_FORMAT_VALUE,type JournalManifest,type JournalPart } from './journal-chunks';
import { applyJournalDelta,decodeJournalDelta,diffJournalState,encodeJournalDelta,isJournalDelta,JOURNAL_DELTA_CHAIN_CHARS,JOURNAL_DELTA_CHARS,JOURNAL_DELTA_DEPTH,JOURNAL_DELTA_FORMAT_KEY,JOURNAL_DELTA_FORMAT_VALUE,JOURNAL_DELTA_READ_DEPTH,type JournalDelta } from './journal-delta';

type Rows={rows:Record<string,unknown>[]};
type IO={query:(sql:string)=>Promise<Rows>;create:(fields:Record<string,unknown>)=>Promise<unknown>};
/** A commit whose content has been verified. `value` is its runtime row's State; rows are immutable, so an identical value proves the copy is current. */
type Verified={revision:number;commitId:string;value:string;state:Record<string,unknown>;raw:string;depth:number;chain:number};
const table=`"${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF"`;
export const journalFields={key:'fldR06bQwcmpKsAWp2U',revision:'fldgU81lthIYD45TRip',operation:'fldBDmtSn3BTuxeClDo',state:'fldiMXv67sddpp3YOEO',entity:'fld3ova2zOAhtRcJ4kH'} as const;
const MARKER_TTL_MS=60000;
const sha256=(text:string)=>createHash('sha256').update(text).digest('hex');
const intact=(row:Record<string,unknown>)=>typeof row.State==='string'&&row.State.length>0;
const invalidState=()=>new RuntimeFailure('storage_unavailable','The saved runtime state is invalid. Restore its last intact commit before execution.',503);
const runtimeRows=(condition='')=>`SELECT "State", "Revision" FROM ${table} WHERE "Commit_Key" LIKE 'runtime:%'${condition} ORDER BY "Revision" DESC LIMIT 25`;

/** Parts are immutable and verified before the revision's manifest becomes visible. */
export function createJournalRecords(io:IO){
 let latest:Verified|undefined;let marker:{enabled:boolean;at:number}|undefined;
 async function partsFor(manifest:JournalManifest):Promise<JournalPart[]>{
  const keys=manifest.parts.map((_,i)=>journalPartKey(manifest.commitId,manifest.revision,i));
  const {rows}=await io.query(`SELECT "Commit_Key", "State" FROM ${table} WHERE "Commit_Key" IN (${keys.map(key=>`'${key}'`).join(',')}) LIMIT 81`);
  return rows.map(row=>({key:String(row.Commit_Key),value:typeof row.State==='string'?row.State:''}));
 }
 async function open(value:string,revision?:number){
  const manifest=journalManifest(value);if(!manifest)return decodeJournalState(value);
  if(revision!==undefined&&manifest.revision!==revision)throw new RuntimeFailure('storage_unavailable','The stored journal revision does not match its manifest.',503);
  return assembleJournalCommit(manifest,await partsFor(manifest));
 }
 async function createRow(key:string,revision:number,operation:string,value:string,entityKey:string){
  if(value.length>JOURNAL_STATE_LIMIT)throw new RuntimeFailure('storage_unavailable','A journal record exceeds its text-cell bound.',503);
  const created=await io.create({[journalFields.key]:key,[journalFields.revision]:revision,[journalFields.operation]:operation,[journalFields.state]:value,[journalFields.entity]:entityKey}) as {records?:{fields?:Record<string,unknown>}[]};
  if(created.records?.[0]?.fields?.[journalFields.state]!==value)throw new RuntimeFailure('storage_unavailable','Durable storage did not keep this runtime commit. No later step was treated as saved.',503);
 }
 function snapshot(revision:number,value:string,raw:string):Verified{
  let commit:{commitId?:unknown;state?:unknown};try{commit=JSON.parse(raw);}catch{throw invalidState();}
  if(typeof commit?.commitId!=='string'||typeof commit.state!=='object'||commit.state===null||Array.isArray(commit.state))throw invalidState();
  return {revision,commitId:commit.commitId,value,state:commit.state as Record<string,unknown>,raw,depth:0,chain:0};
 }
 /** Replays change records onto their base. Only the resulting head is returned, so its digest covers every record in the chain. */
 function replay(base:Verified,links:{revision:number;value:string;delta:JournalDelta}[]):Verified{
  let state:unknown=base.state,previous={revision:base.revision,commitId:base.commitId,depth:base.depth},chain=base.chain;
  for(const {revision,value,delta} of links){
   if(delta.base.revision!==previous.revision||delta.base.commitId!==previous.commitId||delta.depth!==previous.depth+1)throw new RuntimeFailure('storage_unavailable','A journal change record does not match its base commit.',503);
   state=applyJournalDelta(state,delta.ops);previous={revision,commitId:delta.commit.commitId,depth:delta.depth};chain+=value.length;
  }
  const head=links.at(-1)!,json=JSON.stringify(state);
  if(sha256(json)!==head.delta.digest)throw new RuntimeFailure('storage_unavailable','A journal change record failed its integrity check.',503);
  return {revision:head.revision,commitId:head.delta.commit.commitId,value:head.value,state:state as Record<string,unknown>,raw:`${JSON.stringify(head.delta.commit).slice(0,-1)},"state":${json}}`,depth:head.delta.depth,chain};
 }
 /** Walks change records back to this process's verified copy or a full snapshot. */
 async function resolve(revision:number,value:string,rows:Record<string,unknown>[]):Promise<Verified>{
  const known=new Map(rows.filter(intact).map(row=>[Number(row.Revision),String(row.State)]));
  const links:{revision:number;value:string;delta:JournalDelta}[]=[];let current={revision,value};
  for(;;){
   if(latest?.revision===current.revision&&latest.value===current.value)return links.length?replay(latest,links.reverse()):latest;
   if(!isJournalDelta(current.value)){const base=snapshot(current.revision,current.value,await open(current.value,current.revision));return links.length?replay(base,links.reverse()):base;}
   if(links.length>=JOURNAL_DELTA_READ_DEPTH)throw new RuntimeFailure('storage_unavailable','A journal change chain exceeds its supported length.',503);
   const delta=decodeJournalDelta(current.value,current.revision);links.push({...current,delta});
   if(!known.has(delta.base.revision))for(const row of (await io.query(runtimeRows(` AND "Revision" < ${delta.base.revision+1}`))).rows)if(intact(row))known.set(Number(row.Revision),String(row.State));
   const base=known.get(delta.base.revision);if(base===undefined)throw new RuntimeFailure('storage_unavailable','A journal change record is missing its base commit.',503);
   current={revision:delta.base.revision,value:base};
  }
 }
 async function deltasEnabled(){
  if(marker&&Date.now()-marker.at<MARKER_TTL_MS)return marker.enabled;
  const {rows}=await io.query(`SELECT "State" FROM ${table} WHERE "Commit_Key" = '${JOURNAL_DELTA_FORMAT_KEY}' LIMIT 2`);
  marker={enabled:rows.length===1&&rows[0].State===JOURNAL_DELTA_FORMAT_VALUE,at:Date.now()};return marker.enabled;
 }
 /** Saves only the changes from the verified copy. Anything that cannot be reproduced exactly, or would grow the chain past its bounds, is saved as a full snapshot. */
 async function changeRecord(version:number,raw:string):Promise<Verified|undefined>{
  const base=latest;if(!base||base.depth>=JOURNAL_DELTA_DEPTH||!await deltasEnabled().catch(()=>false))return;
  try{
   const {state,...commit}=JSON.parse(raw) as {state:unknown}&JournalDelta['commit'];
   if(commit.version!==version||typeof state!=='object'||state===null||Array.isArray(state))return;
   const ops=diffJournalState(base.state,state),next=applyJournalDelta(base.state,ops),json=JSON.stringify(next);
   if(json!==JSON.stringify(state))return;
   const value=encodeJournalDelta({version:1,commit,base:{revision:base.revision,commitId:base.commitId},depth:base.depth+1,digest:sha256(json),ops});
   if(value.length>JOURNAL_DELTA_CHARS||base.chain+value.length>JOURNAL_DELTA_CHAIN_CHARS)return;
   return {revision:version,commitId:commit.commitId,value,state:next as Record<string,unknown>,raw,depth:base.depth+1,chain:base.chain+value.length};
  }catch{return;}
 }
 /** Saved completions, newest first: one invocation's, those saved above `after`, or all of them. */
 async function completionRows(scope:{invocationId?:string;after?:number}){
  const condition=(scope.invocationId?` AND "Entity_Key" = '${scope.invocationId}'`:'')+(scope.after!==undefined?` AND "Revision" > ${scope.after}`:'');
  const results:{revision:number;value:string}[]=[];let before:number|undefined;
  for(;;){
   const cursor=before===undefined?'':` AND "Revision" < ${before}`;
   const {rows}=await io.query(`SELECT "State", "Revision" FROM ${table} WHERE "Commit_Key" LIKE 'runtime:%' AND "Operation" IN ('finish-invocation', 'rejected-attempt')${condition}${cursor} ORDER BY "Revision" DESC LIMIT ${scope.invocationId?1:100}`);
   // A change record carries its commit's completion, so history never replays state.
   for(const row of rows){if(typeof row.State!=='string'||!row.State)continue;let completion;try{completion=isJournalDelta(row.State)?decodeJournalDelta(row.State,Number(row.Revision)).commit.completion:JSON.parse(await open(row.State,Number(row.Revision))).completion;}catch{throw new RuntimeFailure('storage_unavailable','A saved evidence completion failed its provenance check.',503);}if(completion)results.push({revision:Number(row.Revision),value:JSON.stringify(completion)});}
   if(scope.invocationId||rows.length<100)return results;
   const next=Number(rows.at(-1)?.Revision);if(!Number.isSafeInteger(next)||next<1||before!==undefined&&next>=before)throw new RuntimeFailure('storage_unavailable','Evidence history pagination returned an invalid revision.',503);before=next;
  }
 }
 return {
  /** The id of the commit saved at one revision, or null when none is. That revision's own row answers, so commits saved on top of it do not hide it. */
  async committedAt(revision:number):Promise<string|null>{
   if(!Number.isSafeInteger(revision)||revision<1||revision>1000000)return null;
   const value=(await io.query(`SELECT "State" FROM ${table} WHERE "Commit_Key" = 'runtime:${revision}' LIMIT 2`)).rows.find(intact)?.State;
   if(typeof value!=='string')return null;
   if(isJournalDelta(value))return decodeJournalDelta(value,revision).commit.commitId;
   const manifest=journalManifest(value);if(manifest)return manifest.commitId;
   return snapshot(revision,value,await open(value,revision)).commitId;
  },
  async head(){
   let {rows}=await io.query(runtimeRows(latest?` AND "Revision" >= ${latest.revision}`:''));let row=rows.find(intact);
   if(latest&&(!row||Number(row.Revision)<latest.revision)){latest=undefined;({rows}=await io.query(runtimeRows()));row=rows.find(intact);}
   if(!row?.State)return JSON.stringify({version:0,commitId:'empty-journal',state:{format:1,connections:[],tools:[],grants:[],agents:[],missions:[],tasks:[],invocations:[],approvedOrigins:[],workspace:{draft:{name:'',description:'',priority:null,startDate:'',endDate:'',focus:[],confidence:null,keywords:[],searchTargets:[],features:{},sourceScope:{mode:'selected',sources:[],explicit:false}},plan:null,briefing:null,activeMissionId:null,activeMissionStartedAt:null,revision:0}}});
   const current=await resolve(Number(row.Revision),String(row.State),rows);latest=Number.isSafeInteger(current.revision)?current:undefined;
   const maxRevision=Number(rows[0]?.Revision);
   if(Number.isSafeInteger(maxRevision)&&Number.isSafeInteger(current.revision)&&maxRevision>current.revision){
    try{const parsed=JSON.parse(current.raw) as {version?:number};if(Number.isSafeInteger(parsed.version)&&parsed.version! < maxRevision){parsed.version=maxRevision;return JSON.stringify(parsed);}}catch{/* parseCommit reports invalid snapshots. */}
   }
   return current.raw;
  },
  async append(version:number,operation:string,state:string,entityKey:string){
   if(!Number.isSafeInteger(version)||version<1||version>1000000)throw new RuntimeFailure('storage_unavailable','The runtime commit exceeds supported storage bounds.',503);
   if(latest&&latest.revision>=version)throw new RuntimeFailure('storage_unavailable','A newer runtime commit is already saved. Reload before saving again.',503);
   const change=await changeRecord(version,state);
   if(change){await createRow(`runtime:${version}`,version,operation,change.value,entityKey);latest=change;return;}
   const encoded=encodeJournalCommit(state,version);
   if(encoded.parts.length){
    const {rows}=await io.query(`SELECT "State" FROM ${table} WHERE "Commit_Key" = '${JOURNAL_FORMAT_KEY}' LIMIT 2`);
    if(rows.length!==1||rows[0].State!==JOURNAL_FORMAT_VALUE)throw new RuntimeFailure('storage_unavailable','Publish the compatible journal reader before enabling large snapshots. No journal format was changed.',503);
    const manifest=journalManifest(encoded.state)!;const existing=await partsFor(manifest);
    if(new Set(existing.map(part=>part.key)).size!==existing.length)throw new RuntimeFailure('storage_unavailable','Duplicate journal parts require reconciliation.',503);
    for(const part of encoded.parts){
     const saved=existing.find(item=>item.key===part.key);
     if(saved){if(saved.value!==part.value)throw new RuntimeFailure('storage_unavailable','A saved journal part differs from this commit.',503);continue;}
     try{await createRow(part.key,version,'journal-part',part.value,manifest.commitId);}catch(error){
      // Resolve an uncertain acknowledgement by reading the same immutable key, never by repeating its write.
      const confirmed=(await partsFor(manifest)).filter(item=>item.key===part.key);
      if(confirmed.length!==1||confirmed[0].value!==part.value)throw error;
     }
    }
    assembleJournalCommit(manifest,await partsFor(manifest));
   }
   await createRow(`runtime:${version}`,version,operation,encoded.state,entityKey);
   try{latest=snapshot(version,encoded.state,state);}catch{latest=undefined;}
  },
  async completions(invocationId?:string){
   if(invocationId&&!/^[a-zA-Z0-9-]{1,100}$/.test(invocationId))throw new RuntimeFailure('invalid_arguments','Invalid execution reference.',400);
   return (await completionRows({invocationId})).map(row=>row.value);
  },
  /** Completion rows newest first, each with its revision. With `after`, only rows saved above that revision are read. */
  async completionRows(after?:number){
   if(after!==undefined&&(!Number.isSafeInteger(after)||after<0))throw new RuntimeFailure('invalid_arguments','Invalid journal revision.',400);
   return completionRows({after});
  },
 };
}
