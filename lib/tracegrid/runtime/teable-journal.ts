import "server-only";
import { readHeadRow, appendCommitRow, readCompletionRows } from "./teable-io";
import { parseCommit,parseCompletion } from "./journal-format";
import type { Commit,Journal,Completion } from "./persistence-types";
import { createHeadCache } from './head-cache';
let historyCache:{revision:number;expires:number;records:Completion[]}|undefined;
import { assertPersistenceEnabled } from './deployment';
import { createRecoverableJournal } from './reconciliation';
const heads=createHeadCache<Commit>(2000);
async function readHead(){assertPersistenceEnabled();return heads.read(async()=>parseCommit(await readHeadRow()));}
const backend:Journal={
  head:()=>readHead(),
  async append(commit,operation,entityKey=''){assertPersistenceEnabled();historyCache=undefined;const raw=JSON.stringify(commit);try{await heads.write(()=>appendCommitRow(commit.version,operation,raw,entityKey),()=>parseCommit(raw));}finally{historyCache=undefined;}},
  async completions(invocationId){assertPersistenceEnabled();if(invocationId)return (await readCompletionRows(invocationId)).map(parseCompletion);const head=await readHead();if(historyCache?.revision===head.version&&historyCache.expires>Date.now())return structuredClone(historyCache.records);const records=(await readCompletionRows()).map(parseCompletion);historyCache={revision:head.version,expires:Date.now()+15000,records};return structuredClone(records);},
};
export const persistenceRecovery=createRecoverableJournal(backend);
export const teableJournal:Journal=persistenceRecovery.journal;
