import "server-only";
import { getConfig } from "@/lib/request";
import { TRACEGRID_BASE_ID } from "../access-policy";
import { RuntimeFailure } from "./contracts";

// The shipped request helper has no custom-header option. Its normal compressed
// responses can lose encoding metadata in the managed transport. This narrowly
// scoped adapter uses the same app credentials and requests plain JSON instead.
let nextStorageRequestAt = 0;
async function nativeRequest<T>(path: string, body?: unknown, method: "POST" | "DELETE" = "POST"): Promise<T> {
  const slot = Math.max(Date.now(), nextStorageRequestAt); nextStorageRequestAt = slot + 150;
  if (slot > Date.now()) await new Promise(resolve => setTimeout(resolve, slot - Date.now()));
  const { baseUrl, token } = await getConfig();
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/api${path}`, {
    method, cache: "no-store", signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json", "Accept-Encoding": "identity" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new RuntimeFailure("storage_unavailable", `Teable storage rejected the request (HTTP ${response.status}).`, 503);
  return response.json() as Promise<T>;
}
export async function queryRuntimeRows(sql: string) {
  const data = await nativeRequest<{ rows: Record<string, unknown>[] }>(`/base/${TRACEGRID_BASE_ID}/sql-query`, { sql });
  if (!Array.isArray(data.rows)) throw new RuntimeFailure("storage_unavailable", "The storage query returned an invalid result.", 503);
  return data;
}
export async function createLearningRecord(tableId: string, fields: Record<string, unknown>) {
  if (!/^tbl[a-zA-Z0-9]+$/.test(tableId)) throw new Error('Invalid learning table');
  return nativeRequest(`/table/${tableId}/record`, { fieldKeyType: 'id', records: [{ fields }] });
}
export async function createRuntimeRecord(fields: Record<string, unknown>) {
  return nativeRequest(`/table/tblxoLPeQMQt0CYUwoF/record`, { fieldKeyType: "id", records: [{ fields }] });
}
// Used only to remove isolated verification records; production commits are append-only.
export async function deleteVerificationRecord(id: string) {
  if (!/^rec[a-zA-Z0-9]+$/.test(id)) throw new Error("Invalid verification record ID");
  const { rows } = await queryRuntimeRows(`SELECT "Commit_Key" FROM "${TRACEGRID_BASE_ID}"."tblxoLPeQMQt0CYUwoF" WHERE "__id" = '${id}' LIMIT 1`);
  if (!String(rows[0]?.Commit_Key ?? "").startsWith("verification-")) throw new Error("Only isolated verification records can be deleted");
  return nativeRequest(`/table/tblxoLPeQMQt0CYUwoF/record/${id}`, undefined, "DELETE");
}
