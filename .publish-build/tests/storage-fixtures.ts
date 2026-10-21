import { randomUUID } from "node:crypto";
import { initialWorkspace, type Commit } from "../lib/tracegrid/runtime/persistence-types";
import { taskContext } from "./runtime-fixtures";
export function seedCommit(): Commit {
  const c = taskContext();
  return { version: 1, commitId: randomUUID(), state: { format: 1, connections: [c.connection], tools: [c.tool], grants: [c.grant!], agents: [{ id: c.agent.id, name: "Controlled collector", role: "Collection", enabled: true, missionIds: [c.mission.id], configuration: {} }], missions: [{ ...c.mission, name: "Controlled storage verification", specification: { ...initialWorkspace.draft, name: "Controlled storage verification", description: "Verify storage without external collection.", focus: ["Corporate"] } }], tasks: [{ ...c.task, status: "queued" }], invocations: [], workspace: structuredClone(initialWorkspace), approvedOrigins: ["https://tools.example.test"] } };
}
