import { z } from "zod";
import type { StoredRun } from '../conductor/contracts';
import type { StoredSourceRetrieval } from '../source-retrieval/contracts';
import type { StoredIntakeOperation } from '../intake/contracts';
import type { NetlifySource } from '../netlify-settings';
import type { LearningEntry, CognitiveRun } from './learning';
import { briefingSchema, emptyMission, missionDraftSchema, missionSchema, planSchema } from "../intelligence-types";
import type { Connection, Evidence, Invocation, QAHandoff, TaskContext, ToolDefinition, ToolGrant } from "./contracts";
const generated = { generatedAt: z.string(), modelLabel: z.string(), billing: z.enum(["tracegrid-axiomforge", "teable-credits"]) };
export const workspaceSchema = z.object({ draft: missionDraftSchema, plan: z.object({ ...generated, result: planSchema, mission: missionSchema }).nullable(), briefing: z.object({ ...generated, result: briefingSchema, missionName: z.string(), evidenceMode: z.literal("runtime-evidence") }).nullable() });
export type Workspace = z.infer<typeof workspaceSchema>;
export const initialWorkspace: Workspace = { draft: emptyMission, plan: null, briefing: null };
export type RuntimeState = {
  pendingLearning?: LearningEntry[]; cognitiveRuns?: CognitiveRun[];
  conductorRuns?: StoredRun[];
  sourceRetrievals?: StoredSourceRetrieval[];
  intakeOperations?: StoredIntakeOperation[];
  netlifySource?: NetlifySource | null;
  format: 1; connections: Connection[]; tools: ToolDefinition[]; grants: ToolGrant[];
  agents: { id: string; name: string; role: string; enabled: boolean; missionIds: string[]; configuration: Record<string, unknown> }[];
  missions: (TaskContext["mission"] & { name: string; specification: z.infer<typeof missionSchema> })[];
  tasks: (TaskContext["task"] & { status: "queued" | "running" | "finished" })[];
  invocations: Omit<Invocation, "result">[]; workspace: Workspace; approvedOrigins: string[];
};
export type Completion = { invocation: Invocation; evidence: Evidence[]; handoff: QAHandoff };
export type Commit = { version: number; commitId: string; state: RuntimeState; completion?: Completion; rejection?: { taskId: string; subject: string; error: Invocation["error"]; at: string } };
export interface Journal { head(): Promise<Commit>; append(commit: Commit, operation: string, entityKey?: string): Promise<void>; completions(invocationId?: string): Promise<Completion[]> }
