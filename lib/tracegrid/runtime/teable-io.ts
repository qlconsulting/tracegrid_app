"use server";
import { createRuntimeRecord, queryRuntimeRows } from "./native-data";
import { TRACEGRID_BASE_ID } from "../access-policy";
import { RuntimeFailure } from "./contracts";
import { machineCaller } from '../conductor/scope';
const table = `"${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF"`;
async function authorize() { if (machineCaller()) return; const { verifiedIdentity } = await import('./identity'); if (!await verifiedIdentity()) throw new RuntimeFailure("authentication_required", "Sign in with the authorized administrator account.", 401); }
export async function readHeadRow() {
  await authorize();
  const { rows } = await queryRuntimeRows(`SELECT "State" FROM ${table} WHERE "Commit_Key" LIKE 'runtime:%' ORDER BY "Revision" DESC LIMIT 1`);
  if (!rows[0]?.State) throw new RuntimeFailure("storage_unavailable", "The runtime storage has not been initialized.", 503);
  return String(rows[0].State);
}
export async function appendCommitRow(version: number, operation: string, state: string, entityKey: string) {
  await authorize();
  if (!Number.isSafeInteger(version) || version < 1 || version > 1000000 || state.length > 12 * 1024 * 1024) throw new RuntimeFailure("storage_unavailable", "The runtime commit exceeds supported storage bounds.", 503);
  await createRuntimeRecord({ fldR06bQwcmpKsAWp2U: `runtime:${version}`, fldgU81lthIYD45TRip: version, fldBDmtSn3BTuxeClDo: operation, fldiMXv67sddpp3YOEO: state, fld3ova2zOAhtRcJ4kH: entityKey });
}
export async function readCompletionRows(invocationId?: string) {
  await authorize();
  if (invocationId && !/^[a-zA-Z0-9-]{1,100}$/.test(invocationId)) throw new RuntimeFailure("invalid_arguments", "Invalid execution reference.", 400);
  const condition = invocationId ? ` AND "Entity_Key" = '${invocationId}'` : "";
  const { rows } = await queryRuntimeRows(`SELECT "State" FROM ${table} WHERE "Commit_Key" LIKE 'runtime:%' AND "Operation" IN ('finish-invocation', 'rejected-attempt')${condition} ORDER BY "Revision" DESC LIMIT ${invocationId ? 1 : 100}`);
  return rows.map(row => String(row.State));
}
