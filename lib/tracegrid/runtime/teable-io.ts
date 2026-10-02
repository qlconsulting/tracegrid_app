"use server";
import { TRACEGRID_BASE_ID } from '../access-policy';
import { machineCaller } from '../conductor/scope';
import { RuntimeFailure } from './contracts';
import { journalManifest, journalPartKey } from './journal-chunks';
import { createJournalRecords, journalFields } from './journal-records';
import { createRuntimeRecord, queryRuntimeRows } from './native-data';
import { createNocodebackendClient, nocodebackendConfiguration } from './nocodebackend';
import { createNocodebackendJournal } from './nocodebackend-journal';

const runtimeTable = `"${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF"`;
let journalStore: ReturnType<typeof createNocodebackendJournal> | undefined;
let journalCopied = false;

function ncbJournal() {
  if (process.env.TRACEGRID_JOURNAL_STORE === 'teable') return;
  const config = nocodebackendConfiguration();
  if (!config) return;
  return journalStore ??= createNocodebackendJournal(createNocodebackendClient(config));
}

async function copyManifestParts(journal: NonNullable<ReturnType<typeof ncbJournal>>, state: string, revision: number) {
  const manifest = journalManifest(state);
  if (!manifest) return;
  const keys = manifest.parts.map((_, index) => journalPartKey(manifest.commitId, manifest.revision, index));
  const { rows } = await queryRuntimeRows(`SELECT "Commit_Key", "State" FROM ${runtimeTable} WHERE "Commit_Key" IN (${keys.map(key => `'${key}'`).join(',')}) LIMIT 81`);
  for (const part of rows) {
    if (typeof part.Commit_Key !== 'string' || typeof part.State !== 'string' || !part.State) continue;
    await journal.create({
      [journalFields.key]: part.Commit_Key,
      [journalFields.revision]: revision,
      [journalFields.operation]: 'journal-part',
      [journalFields.state]: part.State,
      [journalFields.entity]: manifest.commitId,
    });
  }
}

const records = createJournalRecords({
  async query(sql) {
    const journal = ncbJournal();
    if (!journal) return queryRuntimeRows(sql);
    const result = await journal.query(sql);
    if (journalCopied || !journal.isColdHead(sql) || result.rows.length > 0 || !process.env.TEABLE_API_URL || !process.env.TEABLE_APP_TOKEN) return result;
    const teable = await queryRuntimeRows(sql);
    const intact = teable.rows.filter(row => typeof row.State === 'string' && row.State.length > 0 && Number.isSafeInteger(Number(row.Revision)));
    for (const row of intact) {
      const revision = Number(row.Revision);
      const state = String(row.State);
      await journal.create({
        [journalFields.key]: `runtime:${revision}`,
        [journalFields.revision]: revision,
        [journalFields.operation]: 'imported-head',
        [journalFields.state]: state,
        [journalFields.entity]: `runtime:${revision}`,
      });
      await copyManifestParts(journal, state, revision);
    }
    journalCopied = true;
    return intact.length ? journal.query(sql) : result;
  },
  create(fields) {
    const journal = ncbJournal();
    return journal ? journal.create(fields) : createRuntimeRecord(fields);
  },
});
async function authorize(){if(machineCaller())return;const {verifiedIdentity}=await import('./identity');if(!await verifiedIdentity())throw new RuntimeFailure('authentication_required','Sign in with the authorized administrator account.',401);}
export async function readHeadRow(){await authorize();return records.head();}
export async function appendCommitRow(version:number,operation:string,state:string,entityKey:string){await authorize();return records.append(version,operation,state,entityKey);}
export async function readCompletionRows(invocationId?:string){await authorize();return records.completions(invocationId);}
