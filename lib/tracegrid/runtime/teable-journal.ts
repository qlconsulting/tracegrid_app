import "server-only";
import { readHeadRow, appendCommitRow, readCommitIdAt, readCompletionRows, readCompletionHistory } from "./teable-io";
import { parseCommit,parseCompletion } from "./journal-format";
import type { Commit,Journal } from "./persistence-types";
import { createHeadCache } from './head-cache';
import { createCompletionHistory } from './completion-history';
import { assertPersistenceEnabled } from './deployment';
import { createRecoverableJournal } from './reconciliation';
const heads=createHeadCache<Commit>(2000);
async function readHead(){assertPersistenceEnabled();return heads.read(async()=>parseCommit(await readHeadRow()));}
// Saved completions never change: the history is read in full once, then only rows saved since are read.
const history=createCompletionHistory({
  headVersion:async()=>(await readHead()).version,
  rows:async after=>(await readCompletionHistory(after)).map(row=>({revision:row.revision,completion:parseCompletion(row.value)})),
  one:async invocationId=>(await readCompletionRows(invocationId)).map(parseCompletion),
});
const backend:Journal={
  head:()=>readHead(),
  async append(commit,operation,entityKey=''){assertPersistenceEnabled();const raw=JSON.stringify(commit);await heads.write(()=>appendCommitRow(commit.version,operation,raw,entityKey),()=>parseCommit(raw));},
  async completions(invocationId,scope){assertPersistenceEnabled();return history.completions(invocationId,scope);},
  async committed(version){assertPersistenceEnabled();return readCommitIdAt(version);},
};
export const persistenceRecovery=createRecoverableJournal(backend);
export const teableJournal:Journal=persistenceRecovery.journal;
