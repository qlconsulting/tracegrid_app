import { gzipSync, gunzipSync } from "node:zlib";
import { RuntimeFailure } from "./contracts";
import type { Commit,Completion } from "./persistence-types";
/** Teable stores a long-text cell only through 262142 characters. A longer value is saved as null. */
export const JOURNAL_STATE_LIMIT = 262142;
export const JOURNAL_MAX_BYTES = 12 * 1024 * 1024;
export function decodeJournalState(raw: string): string {
  if (!raw.startsWith("gz:")) return raw;
  try { return gunzipSync(Buffer.from(raw.slice(3), "base64"), { maxOutputLength: JOURNAL_MAX_BYTES }).toString("utf8"); }
  catch { throw new RuntimeFailure("storage_unavailable", "The saved runtime state could not be opened.", 503); }
}
export function encodeJournalState(raw: string): string {
  const encoded = `gz:${gzipSync(Buffer.from(raw)).toString("base64")}`;
  if (encoded.length > JOURNAL_STATE_LIMIT) throw new RuntimeFailure("storage_unavailable", "The runtime commit is larger than durable storage can keep. No blank journal row was written.", 503);
  return encoded;
}
export function parseCompletion(raw:string):Completion {
  try{const value=JSON.parse(raw) as Completion;if(!value.invocation?.id||!value.invocation.missionId||!Array.isArray(value.evidence)||value.handoff?.invocationId!==value.invocation.id||value.evidence.some(item=>item.invocationId!==value.invocation.id||item.missionId!==value.invocation.missionId))throw Error('Invalid completion');return value;}
  catch{throw new RuntimeFailure('storage_unavailable','A saved evidence completion failed its provenance check.',503);}
}
export function parseCommit(raw: string): Commit {
  try {
    const value = JSON.parse(decodeJournalState(raw)) as Commit;
    if (!Number.isSafeInteger(value.version) || value.state.format !== 1 || typeof value.commitId !== "string" || !Array.isArray(value.state.connections) || !Array.isArray(value.state.tasks) || !Array.isArray(value.state.agents) || !Array.isArray(value.state.invocations) || !Array.isArray(value.state.approvedOrigins)) throw new Error("Invalid commit");
    return value;
  } catch { throw new RuntimeFailure("storage_unavailable", "The saved runtime state is invalid. Restore its last intact commit before execution.", 503); }
}
