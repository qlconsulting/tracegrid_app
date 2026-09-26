import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { z } from 'zod';
import { RuntimeFailure } from './contracts';
import { decodeJournalState,JOURNAL_MAX_BYTES,JOURNAL_STATE_LIMIT } from './journal-format';

export const JOURNAL_CHUNK_PREFIX='chunks-v1:';
export const JOURNAL_FORMAT_KEY='journal-format:chunks-v1';
export const JOURNAL_FORMAT_VALUE='reader-v1-enabled';
export const JOURNAL_CHUNK_SIZE=240000;
const MAX_PARTS=80;
const hash=(text:string)=>createHash('sha256').update(text).digest('hex');
const digestSchema=z.string().regex(/^[a-f0-9]{64}$/);
const manifestSchema=z.object({version:z.literal(1),commitId:z.string().uuid(),revision:z.number().int().min(1).max(1000000),digest:digestSchema,parts:z.array(z.object({digest:digestSchema,length:z.number().int().min(1).max(JOURNAL_CHUNK_SIZE)}).strict()).min(2).max(MAX_PARTS)}).strict();
export type JournalManifest=z.infer<typeof manifestSchema>;
export type JournalPart={key:string;value:string};
export const journalPartKey=(id:string,revision:number,index:number)=>`runtime-part:${id}:${revision}:${index}`;
export function journalManifest(value:string):JournalManifest|undefined {
 if(!value.startsWith(JOURNAL_CHUNK_PREFIX))return;
 try{return manifestSchema.parse(JSON.parse(value.slice(JOURNAL_CHUNK_PREFIX.length)));}catch{throw new RuntimeFailure('storage_unavailable','The journal manifest failed its integrity check.',503);}
}
export function encodeJournalCommit(raw:string,revision:number):{state:string;parts:JournalPart[]} {
 if(Buffer.byteLength(raw)>JOURNAL_MAX_BYTES)throw new RuntimeFailure('storage_unavailable','The runtime commit exceeds supported storage bounds.',503);
 const encoded=`gz:${gzipSync(Buffer.from(raw)).toString('base64')}`;
 if(encoded.length<=JOURNAL_STATE_LIMIT)return {state:encoded,parts:[]};
 let commit:{commitId?:string;version?:number};try{commit=JSON.parse(raw);}catch{throw new RuntimeFailure('storage_unavailable','The runtime commit is not valid JSON.',503);}
 const values=Array.from({length:Math.ceil(encoded.length/JOURNAL_CHUNK_SIZE)},(_,i)=>encoded.slice(i*JOURNAL_CHUNK_SIZE,(i+1)*JOURNAL_CHUNK_SIZE));
 const manifest=manifestSchema.parse({version:1,commitId:commit.commitId,revision,digest:hash(encoded),parts:values.map(value=>({digest:hash(value),length:value.length}))});
 if(commit.version!==revision)throw new RuntimeFailure('storage_unavailable','The runtime commit revision does not match its manifest.',503);
 return {state:JOURNAL_CHUNK_PREFIX+JSON.stringify(manifest),parts:values.map((value,index)=>({key:journalPartKey(manifest.commitId,revision,index),value}))};
}
export function assembleJournalCommit(manifest:JournalManifest,parts:JournalPart[]):string {
 if(parts.length!==manifest.parts.length||new Set(parts.map(part=>part.key)).size!==parts.length)throw new RuntimeFailure('storage_unavailable','A journal snapshot has missing or duplicate parts.',503);
 const encoded=manifest.parts.map((expected,index)=>{
  const part=parts.find(item=>item.key===journalPartKey(manifest.commitId,manifest.revision,index));
  if(!part||part.value.length!==expected.length||hash(part.value)!==expected.digest)throw new RuntimeFailure('storage_unavailable','A journal snapshot part failed its integrity check.',503);
  return part.value;
 }).join('');
 if(hash(encoded)!==manifest.digest)throw new RuntimeFailure('storage_unavailable','The journal snapshot failed its integrity check.',503);
 const raw=decodeJournalState(encoded);let commit:{commitId?:string;version?:number};try{commit=JSON.parse(raw);}catch{throw new RuntimeFailure('storage_unavailable','The journal snapshot is not valid JSON.',503);}
 if(commit.commitId!==manifest.commitId||commit.version!==manifest.revision)throw new RuntimeFailure('storage_unavailable','The journal snapshot identity does not match its manifest.',503);
 return raw;
}
