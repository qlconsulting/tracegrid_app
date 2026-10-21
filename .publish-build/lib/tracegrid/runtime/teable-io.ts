"use server";
import { TRACEGRID_BASE_ID } from '../access-policy';
import { machineCaller } from '../conductor/scope';
import { RuntimeFailure } from './contracts';
import { assembleJournalCommit, journalManifest, journalPartKey } from './journal-chunks';
import { createJournalRecords, journalFields } from './journal-records';
import { queryRuntimeRows } from './native-data';
import { JOURNAL_UNAVAILABLE, journalClient, onJournalDatabaseChange } from './journal-db';
import { createRuntimeJournal } from './journal-store';

const runtimeTable = `"${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF"`;
let journalStore: ReturnType<typeof createRuntimeJournal> | undefined;
let journalCopied = false;
let copying: Promise<void> | undefined;
const copyStartedKey = 'journal-format:ncb-copy-started';
const copyCompleteKey = 'journal-format:ncb-copy-complete';
const copyState = 'legacy-journal-copy-v1';

function runtimeJournal() {
  const client = journalClient();
  if (!client) throw new RuntimeFailure('storage_unavailable', JOURNAL_UNAVAILABLE, 503);
  return journalStore ??= createRuntimeJournal(client);
}
onJournalDatabaseChange(() => { journalStore = undefined; journalCopied = false; });

async function copyManifestParts(journal: NonNullable<ReturnType<typeof runtimeJournal>>, state: string, revision: number) {
  const manifest = journalManifest(state);
  if (!manifest) return;
  const keys = manifest.parts.map((_, index) => journalPartKey(manifest.commitId, manifest.revision, index));
  const { rows } = await queryRuntimeRows(`SELECT "Commit_Key", "State" FROM ${runtimeTable} WHERE "Commit_Key" IN (${keys.map(key => `'${key}'`).join(',')}) LIMIT 81`);
  assembleJournalCommit(manifest, rows.map(part => ({ key: String(part.Commit_Key), value: typeof part.State === 'string' ? part.State : '' })));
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

async function copyLegacyJournal(journal: ReturnType<typeof runtimeJournal>, hasRows: boolean) {
  const marker = async (key: string) => (await journal.query(`SELECT "State" FROM ${runtimeTable} WHERE "Commit_Key" = '${key}' LIMIT 2`)).rows.some(row => row.State === copyState);
  const mark = (key: string) => journal.create({
    [journalFields.key]: key, [journalFields.revision]: 0, [journalFields.operation]: 'journal-copy',
    [journalFields.state]: copyState, [journalFields.entity]: key,
  });
  if (await marker(copyCompleteKey) || hasRows && !await marker(copyStartedKey)) { journalCopied = true; return; }
  if (!process.env.TEABLE_API_URL || !process.env.TEABLE_APP_TOKEN) throw new RuntimeFailure('storage_unavailable', 'Legacy journal migration is unavailable. Previously saved data was not read or deleted.', 503);
  await mark(copyStartedKey);
  const { rows } = await queryRuntimeRows(`SELECT "State", "Revision" FROM ${runtimeTable} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`);
  const intact = rows.filter(row => typeof row.State === 'string' && row.State.length > 0 && Number.isSafeInteger(Number(row.Revision)));
  for (const row of intact) {
    const revision = Number(row.Revision), state = String(row.State);
    await copyManifestParts(journal, state, revision);
    await journal.create({
      [journalFields.key]: `runtime:${revision}`, [journalFields.revision]: revision,
      [journalFields.operation]: 'imported-head', [journalFields.state]: state, [journalFields.entity]: `runtime:${revision}`,
    });
  }
  await mark(copyCompleteKey);
  journalCopied = true;
}

const records = createJournalRecords({
  async query(sql) {
    const journal = runtimeJournal();
    const result = await journal.query(sql);
    if (journalCopied || !journal.isColdHead(sql)) return result;
    copying ??= copyLegacyJournal(journal, result.rows.length > 0).finally(() => { copying = undefined; });
    await copying;
    return journal.query(sql);
  },
  create(fields) {
    return runtimeJournal().create(fields);
  },
});
async function authorize(){if(machineCaller())return;const {verifiedIdentity}=await import('./identity');if(!await verifiedIdentity())throw new RuntimeFailure('authentication_required','Sign in with the authorized administrator account.',401);}
export async function readHeadRow(){await authorize();return records.head();}
export async function appendCommitRow(version:number,operation:string,state:string,entityKey:string){await authorize();return records.append(version,operation,state,entityKey);}
/** The id of the commit saved at one revision, or null when none is. */
export async function readCommitIdAt(version:number){await authorize();return records.committedAt(version);}
export async function readCompletionRows(invocationId?:string){await authorize();return records.completions(invocationId);}
/** Saved completions with their revisions, newest first; with `after`, only those saved above that revision. */
export async function readCompletionHistory(after?:number){await authorize();return records.completionRows(after);}
