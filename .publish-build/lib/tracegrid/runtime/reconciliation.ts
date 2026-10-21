import { randomUUID,createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { RuntimeFailure } from './contracts';
import type { Commit, Journal } from './persistence-types';
import { deploymentConfiguration } from './deployment';

type Pending={id:string;at:string;operation:string;entityKey?:string;commit:Commit;digest:string};
const fingerprint=(commit:Commit)=>createHash('sha256').update(JSON.stringify(commit)).digest('hex');
const recoverable=new Set(['conductor-checkpoint','conductor-progress','conductor-cancel','conductor-conclude','finish-invocation','finish-cognitive-run','reset-workspace','save-workspace']);
/** After an automatic save of a held result fails, the next automatic attempt waits this long; saves are refused meanwhile, as before. */
const SETTLE_PAUSE_MS=5000;
/**
 * Where a commit that was not confirmed stands: saved, its version taken by another commit, or open (nothing saved at its
 * version yet). The row at its version answers, so commits saved on top of it do not hide it. When no row is found there,
 * or the journal cannot read one version, the head answers: a row can show in the head's query before its key read finds it.
 */
export async function commitStanding(journal:Journal,commit:Commit):Promise<'saved'|'taken'|'open'>{
  const id=journal.committed?await journal.committed(commit.version):null;if(id)return id===commit.commitId?'saved':'taken';
  const head=await journal.head();return head.commitId===commit.commitId?'saved':head.version>=commit.version?'taken':'open';
}
/** Stores results only. Reconciliation never calls a provider, model or mission advance. */
export function createRecoverableJournal(base:Journal,config=deploymentConfiguration,options:{settlePauseMs?:number}={}){
  const memory=new Map<string,Pending>();let quietUntil=0;
  async function list():Promise<Pending[]>{
    const settings=config();if(settings.degraded!=='local-queue')return [...memory.values()];
    const files=(await readdir(settings.directory!).catch(error=>{if(error.code==='ENOENT')return [] as string[];throw error;})).filter(file=>/^[a-f0-9-]+\.json$/.test(file));
    const stored=await Promise.all(files.map(async file=>{const data=JSON.parse(await readFile(join(settings.directory!,file),'utf8')) as Pending;if(!data.id||data.commit.commitId!==data.id||`${data.id}.json`!==file||data.digest!==fingerprint(data.commit))throw new RuntimeFailure('storage_unavailable','A pending persistence record failed its integrity check.',503);return data;}));
    // This process's copy is the newest; a file holds it, or one kept by an earlier process.
    return [...new Map([...stored,...memory.values()].map(item=>[item.id,item])).values()];
  }
  async function remove(id:string){memory.delete(id);const settings=config();if(settings.degraded==='local-queue')await unlink(join(settings.directory!,`${id}.json`)).catch(error=>{if(error.code!=='ENOENT')throw error;});}
  /** `at` keeps the time of the first failure when a later send of the same commit replaces its copy. */
  async function retain(commit:Commit,operation:string,entityKey?:string,at=new Date().toISOString()){
    const pending={id:commit.commitId,at,operation,entityKey,commit:structuredClone(commit),digest:fingerprint(commit)};
    memory.set(pending.id,pending);const settings=config();if(settings.degraded==='local-queue'){
      // Written beside the record and renamed over it, so a replaced copy is never half written.
      await mkdir(settings.directory!,{recursive:true,mode:0o700});const file=join(settings.directory!,`${pending.id}.json`);
      await writeFile(`${file}.tmp`,JSON.stringify(pending),{mode:0o600});await rename(`${file}.tmp`,file);
    }
  }
  /** Saves one held-back result as it was kept, with two audit entries, if nothing was saved after it. A head that cannot be
   * read is thrown: storage is not answering. */
  async function save(pending:Pending,by:'administrator'|'runtime'):Promise<'persisted'|'already-persisted'|'moved-on'|'unconfirmed'>{
    const head=await base.head();
    if(head.commitId===pending.id){await remove(pending.id);return 'already-persisted';}
    if(head.version+1!==pending.commit.version){
      // Saved after all, under later commits? Its own version's row answers.
      if(base.committed&&await base.committed(pending.commit.version)===pending.id){await remove(pending.id);return 'already-persisted';}
      return 'moved-on';
    }
    const commit=structuredClone(pending.commit);(commit.state.workspaceAudits??=[]).push(
      {id:randomUUID(),type:'persistence-failure',at:pending.at,actor:'runtime',message:by==='administrator'?`${pending.operation} initially failed to confirm persistence; retained for explicit reconciliation.`:`${pending.operation} initially failed to confirm persistence; retained until storage answered again.`},
      {id:randomUUID(),type:'persistence-reconciled',at:new Date().toISOString(),actor:'runtime',message:by==='administrator'?`Saved pending result ${pending.id} without repeating external work.`:`Saved pending result ${pending.id} automatically once storage answered and no later commit was saved; no external work was repeated.`});
    try{await base.append(commit,pending.operation,pending.entityKey);}catch{
      const standing=await commitStanding(base,commit);if(standing!=='saved')return standing==='taken'?'moved-on':'unconfirmed';
    }
    await remove(pending.id);return 'persisted';
  }
  /** Retry under Admin → Persistence. */
  async function reconcile(id:string){
    const pending=(await list()).find(item=>item.id===id);if(!pending)throw new RuntimeFailure('not_configured','This pending result is not available. Refresh persisted mission status; do not replay provider work.',404);
    const outcome=await save(pending,'administrator');
    if(outcome==='moved-on')throw new RuntimeFailure('storage_unavailable','Saved state advanced after this pending result. Manual reconciliation is required; no state was overwritten or operation replayed.',409);
    if(outcome==='unconfirmed')throw new RuntimeFailure('storage_unavailable','Persistence retry could not be confirmed. The pending result remains retained.',503);
    return {status:outcome};
  }
  /**
   * Saves held-back results, oldest first, while nothing was saved after them, and stops at the first one it cannot save.
   * One whose state moved on stays held for an administrator. After a failed attempt the next waits `SETTLE_PAUSE_MS`, so an
   * outage does not slow every save. A save calls this before it reads the head; a send never does.
   */
  async function settle(){
    if(Date.now()<quietUntil)return;
    const held=(await list()).sort((left,right)=>left.commit.version-right.commit.version||left.at.localeCompare(right.at));
    for(const pending of held){
      let outcome;try{outcome=await save(pending,'runtime');}catch(error){quietUntil=Date.now()+(options.settlePauseMs??SETTLE_PAUSE_MS);throw error;}
      if(outcome!=='persisted'&&outcome!=='already-persisted'){quietUntil=Date.now()+(options.settlePauseMs??SETTLE_PAUSE_MS);return;}
    }
  }
  const journal:Journal={head:()=>base.head(),completions:(id,scope)=>base.completions(id,scope),settle:()=>settle(),
    ...(base.committed?{committed:(version:number)=>base.committed!(version)}:{}),
    async append(commit,operation,entityKey){
      // A copy kept from an earlier send of this same commit is not saved separately: its sender found nothing saved at the
      // commit's version since, and this send stands in for it. The copy goes only once this send is saved or kept.
      const held=await list();const own=held.find(item=>item.id===commit.commitId);
      if(held.some(item=>item.id!==commit.commitId))throw new RuntimeFailure('storage_unavailable','A result is pending persistence reconciliation. External work and reset are blocked until its saved outcome is reconciled.',503);
      try{await base.append(commit,operation,entityKey);}catch(error){
        let standing:'saved'|'taken'|'open'|undefined;try{standing=await commitStanding(base,commit);}catch{/* Uncertain commit acknowledgement: retain the exact candidate. */}
        if(standing==='saved'){if(own)await remove(commit.commitId);return;}
        if(recoverable.has(operation)&&standing!=='taken')await retain(commit,operation,entityKey,own?.at);
        throw error;
      }
      if(own)await remove(commit.commitId);
    }};
  return {journal,async status(){const settings=config();return {durability:settings.degraded==='local-queue'?'approved-local-queue':'process-memory-only',pending:(await list()).map(({id,at,operation})=>({id,at,operation}))};},reconcile};
}
