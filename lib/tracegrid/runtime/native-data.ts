import "server-only";
import { getConfig } from "@/lib/request";
import { TRACEGRID_BASE_ID } from "../access-policy";
import { RuntimeFailure } from "./contracts";

// The shipped request helper has no custom-header option. Its normal compressed
// responses can lose encoding metadata in the managed transport. This narrowly
// scoped adapter uses the same app credentials and requests plain JSON instead.
// Teable allows 10 requests per second for this token, shared by every server
// instance. The dashboard reads the workspace and the registry together, so one
// instance stays near 5 per second. A rejected read waits and tries again. A
// write is not sent again, because a repeated insert could duplicate a commit.
const STORAGE_SPACING_MS = 200;
const STORAGE_ATTEMPT_LIMIT = 4;
const STORAGE_RETRY_BUDGET_MS = 12_000;
const STORAGE_RETRY_CAP_MS = 4_000;
let nextStorageRequestAt = 0;
let storageCooldownUntil = 0;
const inflightReads = new Map<string, Promise<{ rows: Record<string, unknown>[] }>>();

export function storageRetryWait(retryAfter: string | null, attempt: number, now = Date.now()): number {
  const header = retryAfter?.trim() ?? "";
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds)) return Math.min(STORAGE_RETRY_CAP_MS, Math.max(0, Math.ceil(seconds * 1000)));
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.min(STORAGE_RETRY_CAP_MS, Math.max(0, date - now));
  }
  return Math.min(STORAGE_RETRY_CAP_MS, 400 * 2 ** attempt);
}

export function resetNativeStorageForTests() {
  nextStorageRequestAt = 0;
  storageCooldownUntil = 0;
  inflightReads.clear();
}

async function pace() {
  const slot = Math.max(Date.now(), nextStorageRequestAt, storageCooldownUntil);
  nextStorageRequestAt = slot + STORAGE_SPACING_MS;
  const delay = slot - Date.now();
  if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
}

async function nativeRequest<T>(path: string, body?: unknown, method: "POST" | "DELETE" = "POST", retry = false): Promise<T> {
  const started = Date.now();
  for (let attempt = 0; attempt < (retry ? STORAGE_ATTEMPT_LIMIT : 1); attempt++) {
    await pace();
    const { baseUrl, token } = await getConfig();
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/api${path}`, {
      method, cache: "no-store", signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json", "Accept-Encoding": "identity" },
      body: JSON.stringify(body),
    });
    if (response.ok) return response.json() as Promise<T>;
    await response.body?.cancel().catch(() => undefined);
    if (response.status === 429) {
      const wait = storageRetryWait(response.headers.get("retry-after"), attempt);
      storageCooldownUntil = Math.max(storageCooldownUntil, Date.now() + wait);
      if (retry && attempt + 1 < STORAGE_ATTEMPT_LIMIT && Date.now() - started < STORAGE_RETRY_BUDGET_MS) continue;
    }
    throw new RuntimeFailure("storage_unavailable", `Teable storage rejected the request (HTTP ${response.status}).`, 503);
  }
  throw new RuntimeFailure("storage_unavailable", "Teable storage rejected the request (HTTP 429).", 503);
}

async function readRuntimeRows(sql: string) {
  const data = await nativeRequest<{ rows: unknown }>(`/base/${TRACEGRID_BASE_ID}/sql-query`, { sql }, "POST", true);
  if (!Array.isArray(data.rows)) throw new RuntimeFailure("storage_unavailable", "The storage query returned an invalid result.", 503);
  return { rows: data.rows as Record<string, unknown>[] };
}

export async function queryRuntimeRows(sql: string) {
  const existing = inflightReads.get(sql);
  if (existing) return existing.then(data => structuredClone(data));
  const request = readRuntimeRows(sql).finally(() => { if (inflightReads.get(sql) === request) inflightReads.delete(sql); });
  inflightReads.set(sql, request);
  return request.then(data => structuredClone(data));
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
