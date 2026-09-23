import { RuntimeFailure } from "./contracts";
import type { Commit,Completion } from "./persistence-types";
export function parseCompletion(raw:string):Completion {
  try{const value=JSON.parse(raw) as Completion;if(!value.invocation?.id||!value.invocation.missionId||!Array.isArray(value.evidence)||value.handoff?.invocationId!==value.invocation.id||value.evidence.some(item=>item.invocationId!==value.invocation.id||item.missionId!==value.invocation.missionId))throw Error('Invalid completion');return value;}
  catch{throw new RuntimeFailure('storage_unavailable','A saved evidence completion failed its provenance check.',503);}
}
export function parseCommit(raw: string): Commit {
  try {
    const value = JSON.parse(raw) as Commit;
    if (!Number.isSafeInteger(value.version) || value.state.format !== 1 || typeof value.commitId !== "string" || !Array.isArray(value.state.connections) || !Array.isArray(value.state.tasks) || !Array.isArray(value.state.agents) || !Array.isArray(value.state.invocations) || !Array.isArray(value.state.approvedOrigins)) throw new Error("Invalid commit");
    return value;
  } catch { throw new RuntimeFailure("storage_unavailable", "The saved runtime state is invalid. Restore its last intact commit before execution.", 503); }
}
