import { z } from "zod";
import type { StoredRun } from '../conductor/contracts';
import type { StoredSourceRetrieval } from '../source-retrieval/contracts';
import type { StoredIntakeOperation } from '../intake/contracts';
import type { LearningEntry, CognitiveRun } from './learning';
import { briefingSchema, emptyMission, missionDraftSchema, missionSchema, planSchema } from "../intelligence-types";
import type { BaseCall, Connection, Evidence, Invocation, QAHandoff, TaskContext, ToolDefinition, ToolGrant } from "./contracts";
import type { ToolAccessOverride } from '../tool-access';
import { currentSearchHintsSchema } from '../search-hints';
const generated = { generatedAt: z.string(), modelLabel: z.string(), billing: z.enum(["tracegrid-axiomforge", "teable-credits"]) };
export const workspaceSchema = z.object({ draft: missionDraftSchema, plan: z.object({ ...generated, result: planSchema, mission: missionSchema }).nullable(), briefing: z.object({ ...generated, result: briefingSchema, missionName: z.string(), evidenceMode: z.literal("runtime-evidence") }).nullable(), activeMissionId: z.string().max(200).nullable().default(null), activeMissionStartedAt: z.string().datetime().nullable().default(null), revision:z.number().int().nonnegative().default(0) });
export const workspacePatchSchema=workspaceSchema.pick({draft:true,plan:true,briefing:true}).partial().strict().superRefine((patch,ctx)=>{for(const [path,mission] of [['draft',patch.draft],['plan',patch.plan?.mission]] as const){if(!mission)continue;const hints=currentSearchHintsSchema.safeParse(mission);if(!hints.success)for(const issue of hints.error.issues)ctx.addIssue({...issue,path:[path,...(path==='plan'?['mission']:[]),...issue.path]});}});
export type Workspace = z.infer<typeof workspaceSchema>;
export const initialWorkspace: Workspace = { draft: emptyMission, plan: null, briefing: null, activeMissionId: null, activeMissionStartedAt: null, revision:0 };
export type RuntimeState = {
  pendingLearning?: LearningEntry[]; cognitiveRuns?: CognitiveRun[];
  /** Base reads by mission, with their outcomes. See `BaseCall`. */
  baseCalls?: BaseCall[];
  agentHandoffs?: import('./agent-handoff').AgentHandoff[];
  conductorRuns?: StoredRun[];
  /** Owner-only daily usage caps: reserved Information Domain runs. See `../governance/usage-limits`. */
  informationDomainRuns?: { id: string; subject: string; at: string; status: 'running' | 'succeeded' }[];
  /** Owner-only daily usage caps: reserved Entity Search runs, a pool of its own. See `../governance/usage-limits`. */
  entitySearchRuns?: { id: string; subject: string; at: string; status: 'running' | 'succeeded' }[];
  sourceRetrievals?: StoredSourceRetrieval[];
  intakeOperations?: StoredIntakeOperation[];
  workspaceAudits?: WorkspaceAudit[];
  sessionWorkspaces?: Record<string, { workspace: Workspace; updatedAt: string }>;
  workspaceHistory?: {id:string;at:string;actor:string;reason:string;missionId?:string;workspace:Workspace}[];
  format: 1; connections: Connection[]; tools: ToolDefinition[]; grants: ToolGrant[];
  toolAccess?: ToolAccessOverride[];
  agents: { id: string; name: string; role: string; enabled: boolean; missionIds: string[]; configuration: Record<string, unknown> }[];
  missions: (TaskContext["mission"] & { name: string; specification: z.infer<typeof missionSchema>; lifecycleStatus?: import('../conductor/contracts').MissionLifecycleStatus; finalizedAt?: string; persistenceStatus?: 'persisted'|'pending'|'failed' })[];
  tasks: (TaskContext["task"] & { status: "queued" | "running" | "finished" | "cancelled" })[];
  invocations: Omit<Invocation, "result">[]; workspace: Workspace; approvedOrigins: string[];
};
export type Completion = { invocation: Invocation; evidence: Evidence[]; handoff: QAHandoff };
export type WorkspaceAudit = { id:string; type:'persistence-failure'|'persistence-reconciled'|'workspace-reset'|'mission-finalized'; at:string; actor:string; missionId?:string; message:string };
export type Commit = { version: number; commitId: string; state: RuntimeState; completion?: Completion; rejection?: { taskId: string; subject: string; error: Invocation["error"]; at: string } };
/**
 * Limits a completion read to one mission. A journal may ignore it, so callers still filter. `invocationIds` lists that
 * mission's calls the caller saw saved with a completion; a journal that keeps completions in memory reads storage again
 * when one of them is missing.
 */
export type CompletionScope = { missionId: string; invocationIds?: readonly string[] };
export interface Journal {
  head(): Promise<Commit>; append(commit: Commit, operation: string, entityKey?: string): Promise<void>; completions(invocationId?: string, scope?: CompletionScope): Promise<Completion[]>;
  /** Saves results held back after an unanswered save, while nothing was saved after them. Called before a save reads the head. */
  settle?(): Promise<void>;
  /** The id of the commit saved at one version, or null when none is. That version's own row answers, so later commits do not hide it. */
  committed?(version: number): Promise<string | null>;
}
