import "server-only";
import { readHeadRow, appendCommitRow, readCompletionRows } from "./teable-io";
import { parseCommit,parseCompletion } from "./journal-format";
import type { Journal,Completion } from "./persistence-types";
let historyCache:{revision:number;expires:number;records:Completion[]}|undefined;
import { assertPersistenceEnabled } from './deployment';
import { createRecoverableJournal } from './reconciliation';
const backend:Journal={
  async head(){assertPersistenceEnabled();return parseCommit(await readHeadRow());},
  async append(commit,operation,entityKey=''){assertPersistenceEnabled();historyCache=undefined;await appendCommitRow(commit.version,operation,JSON.stringify(commit),entityKey);},
  async completions(invocationId){assertPersistenceEnabled();if(invocationId)return (await readCompletionRows(invocationId)).map(parseCompletion);const head=parseCommit(await readHeadRow());if(historyCache?.revision===head.version&&historyCache.expires>Date.now())return structuredClone(historyCache.records);const records=(await readCompletionRows()).map(parseCompletion);historyCache={revision:head.version,expires:Date.now()+15000,records};return structuredClone(records);},
};
export const persistenceRecovery=createRecoverableJournal(backend);
export const teableJournal:Journal=persistenceRecovery.journal;
