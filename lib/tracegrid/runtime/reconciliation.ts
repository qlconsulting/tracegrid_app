import { randomUUID,createHash } from 'node:crypto';
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { RuntimeFailure } from './contracts';
import type { Commit, Journal } from './persistence-types';
import { deploymentConfiguration } from './deployment';

type Pending={id:string;at:string;operation:string;entityKey?:string;commit:Commit;digest:string};
const fingerprint=(commit:Commit)=>createHash('sha256').update(JSON.stringify(commit)).digest('hex');
const recoverable=new Set(['conductor-checkpoint','conductor-progress','conductor-cancel','conductor-conclude','finish-invocation','finish-cognitive-run','reset-workspace','save-workspace']);
/** Stores results only. Reconciliation never calls a provider, model or mission advance. */
export function createRecoverableJournal(base:Journal,config=deploymentConfiguration){
  const memory=new Map<string,Pending>();
  async function list():Promise<Pending[]>{
    const settings=config();if(settings.degraded!=='local-queue')return [...memory.values()];
    const files=(await readdir(settings.directory!).catch(error=>{if(error.code==='ENOENT')return [] as string[];throw error;})).filter(file=>/^[a-f0-9-]+\.json$/.test(file));
    const stored=await Promise.all(files.map(async file=>{const data=JSON.parse(await readFile(join(settings.directory!,file),'utf8')) as Pending;if(!data.id||data.commit.commitId!==data.id||`${data.id}.json`!==file||data.digest!==fingerprint(data.commit))throw new RuntimeFailure('storage_unavailable','A pending persistence record failed its integrity check.',503);return data;}));return [...new Map([...memory.values(),...stored].map(item=>[item.id,item])).values()];
  }
  async function remove(id:string){memory.delete(id);const settings=config();if(settings.degraded==='local-queue')await unlink(join(settings.directory!,`${id}.json`)).catch(error=>{if(error.code!=='ENOENT')throw error;});}
  async function retain(commit:Commit,operation:string,entityKey?:string){
    const pending={id:commit.commitId,at:new Date().toISOString(),operation,entityKey,commit:structuredClone(commit),digest:fingerprint(commit)};
    memory.set(pending.id,pending);const settings=config();if(settings.degraded==='local-queue'){await mkdir(settings.directory!,{recursive:true,mode:0o700});await writeFile(join(settings.directory!,`${pending.id}.json`),JSON.stringify(pending),{mode:0o600,flag:'wx'}).catch(error=>{if(error.code!=='EEXIST')throw error;});}
  }
  const journal:Journal={head:()=>base.head(),completions:(id,scope)=>base.completions(id,scope),async append(commit,operation,entityKey){
    if((await list()).length)throw new RuntimeFailure('storage_unavailable','A result is pending persistence reconciliation. External work and reset are blocked until its saved outcome is reconciled.',503);
    try{await base.append(commit,operation,entityKey);}catch(error){
      let head:Commit|undefined;try{head=await base.head();}catch{/* Uncertain commit acknowledgement: retain the exact candidate. */}
      if(head?.commitId===commit.commitId)return;
      if(recoverable.has(operation)&&(!head||head.version<commit.version))await retain(commit,operation,entityKey);
      throw error;
    }
  }};
  return {journal,async status(){const settings=config();return {durability:settings.degraded==='local-queue'?'approved-local-queue':'process-memory-only',pending:(await list()).map(({id,at,operation})=>({id,at,operation}))};},async reconcile(id:string){
    const pending=(await list()).find(item=>item.id===id);if(!pending)throw new RuntimeFailure('not_configured','This pending result is not available. Refresh persisted mission status; do not replay provider work.',404);
    const head=await base.head();if(head.commitId===id){await remove(id);return {status:'already-persisted' as const};}
    if(head.version+1!==pending.commit.version)throw new RuntimeFailure('storage_unavailable','Saved state advanced after this pending result. Manual reconciliation is required; no state was overwritten or operation replayed.',409);
    const commit=structuredClone(pending.commit);(commit.state.workspaceAudits??=[]).push({id:randomUUID(),type:'persistence-failure',at:pending.at,actor:'runtime',message:`${pending.operation} initially failed to confirm persistence; retained for explicit reconciliation.`},{id:randomUUID(),type:'persistence-reconciled',at:new Date().toISOString(),actor:'runtime',message:`Saved pending result ${id} without repeating external work.`});
    try{await base.append(commit,pending.operation,pending.entityKey);}catch{if((await base.head()).commitId!==id)throw new RuntimeFailure('storage_unavailable','Persistence retry could not be confirmed. The pending result remains retained.',503);}
    await remove(id);return {status:'persisted' as const};
  }};
}
