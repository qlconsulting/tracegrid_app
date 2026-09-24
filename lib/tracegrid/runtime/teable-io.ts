"use server";
import { createRuntimeRecord, queryRuntimeRows } from "./native-data";
import { TRACEGRID_BASE_ID } from "../access-policy";
import { RuntimeFailure } from "./contracts";
import { decodeJournalState, encodeJournalState } from "./journal-format";
import { machineCaller } from '../conductor/scope';
const table = `"${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF"`;
async function authorize() { if (machineCaller()) return; const { verifiedIdentity } = await import('./identity'); if (!await verifiedIdentity()) throw new RuntimeFailure("authentication_required", "Sign in with the authorized administrator account.", 401); }
export async function readHeadRow() {
  await authorize();
  // A failed write can leave a newer revision with an empty State. Keep the last intact snapshot and move the cursor past that hole so the next commit does not reuse the blank key.
  const { rows } = await queryRuntimeRows(`SELECT "State", "Revision" FROM ${table} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 25`);
  const intact = rows.find(row => typeof row.State === "string" && row.State.length > 0);
  if (!intact?.State) throw new RuntimeFailure("storage_unavailable", "The runtime storage has not been initialized.", 503);
  const intactRevision = Number(intact.Revision);
  const maxRevision = Number(rows[0]?.Revision);
  const state = decodeJournalState(String(intact.State));
  if (!Number.isSafeInteger(maxRevision) || !Number.isSafeInteger(intactRevision) || maxRevision <= intactRevision) return state;
  try {
    const parsed = JSON.parse(state) as { version?: number };
    if (Number.isSafeInteger(parsed.version) && parsed.version < maxRevision) {
      parsed.version = maxRevision;
      return JSON.stringify(parsed);
    }
  } catch { /* parseCommit reports an invalid snapshot. */ }
  return state;
}
export async function appendCommitRow(version: number, operation: string, state: string, entityKey: string) {
  await authorize();
  if (!Number.isSafeInteger(version) || version < 1 || version > 1000000 || state.length > 12 * 1024 * 1024) throw new RuntimeFailure("storage_unavailable", "The runtime commit exceeds supported storage bounds.", 503);
  const encoded = encodeJournalState(state);
  const created = await createRuntimeRecord({ fldR06bQwcmpKsAWp2U: `runtime:${version}`, fldgU81lthIYD45TRip: version, fldBDmtSn3BTuxeClDo: operation, fldiMXv67sddpp3YOEO: encoded, fld3ova2zOAhtRcJ4kH: entityKey }) as { records?: { fields?: Record<string, unknown> }[] };
  const stored = created.records?.[0]?.fields?.fldiMXv67sddpp3YOEO;
  if (stored !== encoded) throw new RuntimeFailure("storage_unavailable", "Durable storage did not keep this runtime commit. No later step was treated as saved.", 503);
}
export async function readCompletionRows(invocationId?: string) {
  await authorize();
  if (invocationId && !/^[a-zA-Z0-9-]{1,100}$/.test(invocationId)) throw new RuntimeFailure("invalid_arguments", "Invalid execution reference.", 400);
  const condition = invocationId ? ` AND "Entity_Key" = '${invocationId}'` : "";
  const results:string[]=[];let before:number|undefined;
  for(;;){
    const cursor=before===undefined?'':` AND "Revision" < ${before}`;
    const {rows}=await queryRuntimeRows(`SELECT "State", "Revision" FROM ${table} WHERE "Commit_Key" LIKE 'runtime:%' AND "Operation" IN ('finish-invocation', 'rejected-attempt')${condition}${cursor} ORDER BY "Revision" DESC LIMIT ${invocationId?1:100}`);
    for(const row of rows){if(typeof row.State!=='string'||!row.State)continue;let completion;try{completion=JSON.parse(decodeJournalState(row.State)).completion;}catch{throw new RuntimeFailure('storage_unavailable','A saved evidence completion failed its provenance check.',503);}if(completion)results.push(JSON.stringify(completion));}
    if(invocationId||rows.length<100)return results;
    const next=Number(rows.at(-1)?.Revision);if(!Number.isSafeInteger(next)||next<1||before!==undefined&&next>=before)throw new RuntimeFailure('storage_unavailable','Evidence history pagination returned an invalid revision.',503);before=next;
  }
}
