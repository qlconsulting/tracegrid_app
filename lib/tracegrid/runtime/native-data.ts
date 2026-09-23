import "server-only";
import { request } from "@/lib/request";
import { TRACEGRID_BASE_ID } from "../access-policy";
// The managed transport can omit response encoding metadata. Plain JSON avoids
// decoding failures for large state/evidence responses without changing the SDK.
const headers = { "Accept-Encoding": "identity" };
export async function queryRuntimeRows(sql: string) {
  return request<{ rows: Record<string, unknown>[] }>(`/base/${TRACEGRID_BASE_ID}/sql-query`, { method: "POST", headers, body: { sql } });
}
export async function createRuntimeRecord(fields: Record<string, unknown>) {
  return request(`/table/tblxoLPeQMQt0CYUwoF/record`, { method: "POST", headers, body: { fieldKeyType: "id", records: [{ fields }] } });
}
