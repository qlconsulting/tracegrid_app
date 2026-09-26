import { TRACEGRID_BASE_ID } from '../access-policy';
import { RuntimeFailure } from './contracts';
import { decodeJournalState,JOURNAL_STATE_LIMIT } from './journal-format';
import { assembleJournalCommit,encodeJournalCommit,journalManifest,journalPartKey,JOURNAL_FORMAT_KEY,JOURNAL_FORMAT_VALUE,type JournalManifest,type JournalPart } from './journal-chunks';

type Rows={rows:Record<string,unknown>[]};
type IO={query:(sql:string)=>Promise<Rows>;create:(fields:Record<string,unknown>)=>Promise<unknown>};
const table=`"${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF"`;
export const journalFields={key:'fldR06bQwcmpKsAWp2U',revision:'fldgU81lthIYD45TRip',operation:'fldBDmtSn3BTuxeClDo',state:'fldiMXv67sddpp3YOEO',entity:'fld3ova2zOAhtRcJ4kH'} as const;

/** Parts are immutable and verified before the revision's manifest becomes visible. */
export function createJournalRecords(io:IO){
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
 return {
  async head(){
   const {rows}=await io.query(`SELECT "State", "Revision" FROM ${table} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`);
   const intact=rows.find(row=>typeof row.State==='string'&&row.State.length>0);
   if(!intact?.State)throw new RuntimeFailure('storage_unavailable','The runtime storage has not been initialized.',503);
   const intactRevision=Number(intact.Revision),maxRevision=Number(rows[0]?.Revision);
   const state=await open(String(intact.State),intactRevision);
   if(Number.isSafeInteger(maxRevision)&&Number.isSafeInteger(intactRevision)&&maxRevision>intactRevision){
    try{const parsed=JSON.parse(state) as {version?:number};if(Number.isSafeInteger(parsed.version)&&parsed.version! < maxRevision){parsed.version=maxRevision;return JSON.stringify(parsed);}}catch{/* parseCommit reports invalid snapshots. */}
   }
   return state;
  },
  async append(version:number,operation:string,state:string,entityKey:string){
   if(!Number.isSafeInteger(version)||version<1||version>1000000)throw new RuntimeFailure('storage_unavailable','The runtime commit exceeds supported storage bounds.',503);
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
  },
  async completions(invocationId?:string){
   if(invocationId&&!/^[a-zA-Z0-9-]{1,100}$/.test(invocationId))throw new RuntimeFailure('invalid_arguments','Invalid execution reference.',400);
   const condition=invocationId?` AND "Entity_Key" = '${invocationId}'`:'';const results:string[]=[];let before:number|undefined;
   for(;;){
    const cursor=before===undefined?'':` AND "Revision" < ${before}`;
    const {rows}=await io.query(`SELECT "State", "Revision" FROM ${table} WHERE "Commit_Key" LIKE 'runtime:%' AND "Operation" IN ('finish-invocation', 'rejected-attempt')${condition}${cursor} ORDER BY "Revision" DESC LIMIT ${invocationId?1:100}`);
    for(const row of rows){if(typeof row.State!=='string'||!row.State)continue;let completion;try{completion=JSON.parse(await open(row.State,Number(row.Revision))).completion;}catch{throw new RuntimeFailure('storage_unavailable','A saved evidence completion failed its provenance check.',503);}if(completion)results.push(JSON.stringify(completion));}
    if(invocationId||rows.length<100)return results;
    const next=Number(rows.at(-1)?.Revision);if(!Number.isSafeInteger(next)||next<1||before!==undefined&&next>=before)throw new RuntimeFailure('storage_unavailable','Evidence history pagination returned an invalid revision.',503);before=next;
   }
  },
 };
}
