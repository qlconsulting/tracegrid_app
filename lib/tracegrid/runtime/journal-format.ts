import { RuntimeFailure } from "./contracts";
import type { Commit } from "./persistence-types";
export function parseCommit(raw: string): Commit {
  try {
    const value = JSON.parse(raw) as Commit;
    if (!Number.isSafeInteger(value.version) || value.state.format !== 1 || typeof value.commitId !== "string" || !Array.isArray(value.state.connections) || !Array.isArray(value.state.tasks) || !Array.isArray(value.state.agents) || !Array.isArray(value.state.invocations) || !Array.isArray(value.state.approvedOrigins)) throw new Error("Invalid commit");
    return value;
  } catch { throw new RuntimeFailure("storage_unavailable", "The saved runtime state is invalid. Restore its last intact commit before execution.", 503); }
}
