import { gunzipSync,gzipSync } from 'node:zlib';
import { z } from 'zod';
import { RuntimeFailure } from './contracts';
import { JOURNAL_MAX_BYTES } from './journal-format';

export const JOURNAL_DELTA_PREFIX='delta-v1:';
export const JOURNAL_DELTA_FORMAT_KEY='journal-format:delta-v1';
export const JOURNAL_DELTA_FORMAT_VALUE='reader-v1-enabled';
/** A full snapshot follows at most this many change records, so a cold reader finds the whole chain in one 25-row head query. */
export const JOURNAL_DELTA_DEPTH=24;
/** Larger changes, and chains that have grown past the cumulative bound, are saved as full snapshots. */
export const JOURNAL_DELTA_CHARS=60000;
export const JOURNAL_DELTA_CHAIN_CHARS=240000;
/** Readers accept deeper chains than writers produce, so the write bound can change without a new format. */
export const JOURNAL_DELTA_READ_DEPTH=64;
const WINDOW=16;

type Key=string|number;
type Container=Record<Key,unknown>;
export type DeltaOp={s:Key[];v:unknown}|{d:Key[]}|{a:Key[];i:number;n:number;v:unknown[]};
const key=z.union([z.string().max(1000).refine(value=>value!=='__proto__'),z.number().int().min(0)]);
const path=z.array(key).max(200);
const opSchema=z.union([z.object({s:path,v:z.unknown()}).strict(),z.object({d:path.min(1)}).strict(),z.object({a:path,i:z.number().int().min(0),n:z.number().int().min(0),v:z.array(z.unknown())}).strict()]);
const identity=z.object({revision:z.number().int().min(1).max(1000000),commitId:z.string().min(1).max(200)}).strict();
const deltaSchema=z.object({
 version:z.literal(1),
 commit:z.object({version:z.number().int().min(1).max(1000000),commitId:z.string().min(1).max(200),completion:z.unknown().optional(),rejection:z.unknown().optional()}).strict(),
 base:identity,depth:z.number().int().min(1).max(JOURNAL_DELTA_READ_DEPTH),digest:z.string().regex(/^[a-f0-9]{64}$/),ops:z.array(opSchema),
}).strict();
export type JournalDelta={version:1;commit:{version:number;commitId:string;completion?:unknown;rejection?:unknown};base:{revision:number;commitId:string};depth:number;digest:string;ops:DeltaOp[]};

const own=(value:object,name:string)=>Object.prototype.hasOwnProperty.call(value,name);
const record=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null&&!Array.isArray(value);
const invalid=()=>new RuntimeFailure('storage_unavailable','A journal change record does not apply to its base commit.',503);

export const isJournalDelta=(value:string)=>value.startsWith(JOURNAL_DELTA_PREFIX);
export function encodeJournalDelta(delta:JournalDelta):string {
 return JOURNAL_DELTA_PREFIX+gzipSync(Buffer.from(JSON.stringify(deltaSchema.parse(delta)))).toString('base64');
}
export function decodeJournalDelta(value:string,revision:number):JournalDelta {
 let delta:JournalDelta;
 try{delta=deltaSchema.parse(JSON.parse(gunzipSync(Buffer.from(value.slice(JOURNAL_DELTA_PREFIX.length),'base64'),{maxOutputLength:JOURNAL_MAX_BYTES}).toString('utf8'))) as JournalDelta;}
 catch{throw new RuntimeFailure('storage_unavailable','A journal change record failed its integrity check.',503);}
 if(delta.commit.version!==revision||delta.base.revision>=revision)throw new RuntimeFailure('storage_unavailable','A journal change record does not match its revision.',503);
 return delta;
}

/** Equality of parsed JSON, including key order, because key order is part of the saved text. */
function same(a:unknown,b:unknown):boolean {
 if(a===b)return true;
 if(typeof a!=='object'||typeof b!=='object'||a===null||b===null)return false;
 if(Array.isArray(a)){if(!Array.isArray(b)||a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(!same(a[i],b[i]))return false;return true;}
 if(Array.isArray(b))return false;
 const left=Object.keys(a),right=Object.keys(b);if(left.length!==right.length)return false;
 for(let i=0;i<left.length;i++)if(left[i]!==right[i]||!same((a as Container)[left[i]],(b as Container)[right[i]]))return false;
 return true;
}
/** Operations that turn one parsed state into another. Replaying them reproduces the target's exact JSON text. */
export function diffJournalState(base:unknown,next:unknown):DeltaOp[] {const ops:DeltaOp[]=[];diff(base,next,[],ops);return ops;}
function diff(base:unknown,next:unknown,at:Key[],ops:DeltaOp[]):void {
 if(base===next)return;
 if(Array.isArray(base)&&Array.isArray(next))return diffArray(base,next,at,ops);
 if(record(base)&&record(next))return diffObject(base,next,at,ops);
 ops.push({s:[...at],v:next});
}
function diffObject(base:Record<string,unknown>,next:Record<string,unknown>,at:Key[],ops:DeltaOp[]) {
 const before=Object.keys(base),after=Object.keys(next),kept=before.filter(name=>own(next,name));
 // Replay keeps existing keys in place and appends new ones; any other order is replaced whole.
 if(before.includes('__proto__')||after.includes('__proto__')||kept.some((name,index)=>after[index]!==name)){ops.push({s:[...at],v:next});return;}
 for(const name of before)if(!own(next,name))ops.push({d:[...at,name]});
 for(const name of kept){at.push(name);diff(base[name],next[name],at,ops);at.pop();}
 for(const name of after.slice(kept.length))ops.push({s:[...at,name],v:next[name]});
}
function diffArray(base:unknown[],next:unknown[],at:Key[],ops:DeltaOp[]) {
 let i=0,j=0;
 while(i<base.length||j<next.length){
  if(i<base.length&&j<next.length&&same(base[i],next[j])){i++;j++;continue;}
  let removed=base.length-i,added=next.length-j;
  search:for(let span=1;span<=WINDOW;span++)for(let skip=0;skip<=span;skip++)if(i+skip<base.length&&j+span-skip<next.length&&same(base[i+skip],next[j+span-skip])){removed=skip;added=span-skip;break search;}
  const paired=Math.min(removed,added);
  for(let k=0;k<paired;k++){
   const nested:DeltaOp[]=[];at.push(j+k);diff(base[i+k],next[j+k],at,nested);
   if(nested.length>1&&JSON.stringify(nested).length>JSON.stringify(next[j+k]).length)ops.push({s:[...at],v:next[j+k]});else for(const op of nested)ops.push(op);
   at.pop();
  }
  if(removed>paired)ops.push({a:[...at],i:j+paired,n:removed-paired,v:[]});
  else if(added>paired)ops.push({a:[...at],i:j+paired,n:0,v:next.slice(j+paired,j+added)});
  i+=removed;j+=added;
 }
}

function member(container:unknown,name:Key):unknown {
 if(Array.isArray(container)){if(typeof name!=='number'||name>=container.length)throw invalid();return container[name];}
 if(record(container)&&typeof name==='string'&&name!=='__proto__'&&own(container,name))return container[name];
 throw invalid();
}
/** Copy-on-write replay: containers on changed paths are copied and everything else stays shared with the base, which is never modified. */
export function applyJournalDelta(base:unknown,ops:readonly DeltaOp[]):unknown {
 const fresh=new Set<object>();
 const writable=(value:unknown):Container=>{
  if(typeof value!=='object'||value===null)throw invalid();
  if(fresh.has(value))return value as Container;
  const copy=Array.isArray(value)?value.slice():{...value};fresh.add(copy);return copy as Container;
 };
 let root=base;
 for(const op of ops){
  const at='s' in op?op.s:'d' in op?op.d:op.a;
  if('s' in op&&!at.length){root=op.v;continue;}
  let target=writable(root);root=target;
  for(let index=0;index<('a' in op?at.length:at.length-1);index++){const child=writable(member(target,at[index]));target[at[index]]=child;target=child;}
  if('a' in op){
   if(!Array.isArray(target)||op.i+op.n>target.length)throw invalid();
   const items=target.slice(0,op.i).concat(op.v,target.slice(op.i+op.n));target.length=0;for(const item of items)target.push(item);
  }else if('d' in op){
   const name=at[at.length-1];if(!record(target)||typeof name!=='string'||!own(target,name))throw invalid();delete target[name];
  }else{
   const name=at[at.length-1];
   if(Array.isArray(target)?typeof name!=='number'||name>=target.length:!record(target)||typeof name!=='string'||name==='__proto__')throw invalid();
   target[name]=op.v;
  }
 }
 return root;
}
