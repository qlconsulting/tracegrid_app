import type { ConductorRun } from '../conductor/contracts';
import type { EvidenceGovernance } from '../source-governance';
import type { Methodology, MethodRevision, LearningReview, CognitiveRun } from './learning';
export type JsonObject = Record<string, unknown>;
export type FailureCode = "authentication_required" | "storage_unavailable" | "permission_denied" | "not_configured" | "connection_disabled" | "destination_blocked" | "unsupported_transport" | "tool_unavailable" | "invalid_arguments" | "unavailable" | "timeout" | "provider_error" | "mcp_error" | "task_busy" | "rate_limited" | "approval_required" | "audit_unavailable" | "learning_unavailable" | "learning_conflict";
export class RuntimeFailure extends Error {
  /** Storage gave no answer (nothing answered, rate limiting or a server error), even after its client's retries, rather than refusing the request. */
  unanswered?: boolean;
  constructor(public code: FailureCode, message: string, public status = 409, public externalRequestReference?: string) { super(message); this.name = "RuntimeFailure"; }
}
export type Identity = { subject: string; email: string; role: "administrator" | "user" | "worker"; workspaceSessionId?: string; taskId?: string; missionId?: string };
export type McpOAuthCredential = { kind: "oauth"; alias: string; audience: string; encryptedToken?: string; hasAccessToken?: boolean; provider?: never };
export type Credential = { kind: "none" } | { kind: "secret" | "token" | "managed"; alias: string; provider?: string } | McpOAuthCredential | { kind: 'worker'; alias: string; audience: string; provider: string };
/** OAuth ciphertext is available only inside the server runtime, never in registry responses. */
export function publicConnection(connection: Connection): Connection {
  if (connection.credential.kind !== "oauth") return connection;
  const { encryptedToken: _encryptedToken, ...credential } = connection.credential;
  return { ...connection, credential: { ...credential, hasAccessToken: Boolean(_encryptedToken) || credential.hasAccessToken === true } };
}
export type Connection = {
  providerId?: string;
  id: string; name: string; kind: "mcp" | "api" | "managed"; transport: "streamable-http" | "https-json" | "teable-managed";
  endpoint: string; enabled: boolean; credential: Credential; revision: number;
  health: "Not configured" | "Authentication required" | "Unavailable" | "Connected" | "Tool unavailable";
  lastCheckedAt: string | null; error: string | null;
};
/** `queryNames` gives the provider's own query parameter name for an argument that is named differently. */
export type ApiBinding = { method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE"; path: string; queryKeys: string[]; sendJsonBody: boolean; pathKeys?: string[]; queryNames?: Record<string, string> };
export type ToolDefinition = {
  id: string; connectionId: string; connectionRevision: number; remoteName: string; title: string; inputSchema: JsonObject;
  effect: "read" | "write" | "unknown"; approvedForHarmlessTest: boolean; available: boolean;
  source: "mcp-discovery" | "registered-api" | "verified-provider-catalog" | "declared-mcp-function";
  schemaDigest: string; api?: ApiBinding; catalogKey?: string;
  /** Server-classified account administration; never delegated to user missions. */
  administratorOnly?: boolean;
};
/** `gridlock` is set only on a mission grant, when that run's GRIDLOCK routing held the tool. */
export type ToolGrant = { agentId: string; connectionId: string; toolId: string; enabled: boolean; schemaDigest: string; connectionRevision: number; gridlock?: true };
export type TaskContext = {
  revision: string;
  mission: { id: string; state: "active" | "paused" | "closed"; authorizedSubjects: string[] };
  agent: { id: string; enabled: boolean; missionId: string; configurationDigest?: string };
  task: { id: string; missionId: string; agentId: string; connectionId: string; toolId: string; arguments: JsonObject; methodology?: MethodRevision; purpose: "collection" | "harmless-test" | "source-retrieval"; writeApproval: { approvedBy: string; taskDigest: string } | null };
  connection: Connection; tool: ToolDefinition; grant: ToolGrant | null;
  /** The run's mission grant records that GRIDLOCK routed this tool to the agent, so a collection task needs no exact-task approval. */
  gridlockRouted?: boolean;
};
export type Invocation = {
  id: string; taskId: string; missionId: string; agentId: string; connectionId: string; toolId: string;
  startedAt: string; finishedAt: string | null; durationMs: number | null; status: "running" | "succeeded" | "failed" | "blocked" | "indeterminate";
  externalRequestReference: string | null; result?: unknown; administratorOnly?: true;
  executedSchemaDigest?: string;
  /** False when the call ended before its dispatch check passed: nothing was sent, so the outcome is known. */
  dispatched?: boolean;
  methodology?: Methodology; learningReview?: LearningReview; conductorReview?: LearningReview; conductorMethodology?: Methodology; error: { code: FailureCode; message: string } | null;
};
/**
 * A Browser Collector or Signal Monitor base read: a provider call made for a primary task beside its assigned tool, or
 * before it when that tool waits for exact approval or cannot be prepared. It is recorded with its outcome so it counts as
 * a retrieval, successful or not. `running` marks base reads in flight for one slot;
 * that record is replaced by one record per call when they return. A base read is never repeated for the same slot.
 * `indeterminate` means a call may have been sent without a confirmed answer. Base reads only read public pages and
 * their slot marker stops any repeat, so an uncertain base read does not hold the mission open the way a tool call does.
 */
export type BaseCall = Omit<Invocation, "result" | "status" | "methodology" | "learningReview" | "conductorReview" | "conductorMethodology"> & {
  kind: "base"; status: "running" | "succeeded" | "failed" | "blocked" | "indeterminate"; slot: string; provider: string; method?: string; evidenceIds?: string[];
};
export type Evidence = { id: string; invocationId: string; missionId: string; taskId: string; agentId: string; connectionId: string; toolId: string; collectedAt: string; digest: string; data: unknown; validation: "pending"; governance?: EvidenceGovernance; governanceHistory?:{at:string;reviewedBy:string;cognitiveRunId:string;previous:EvidenceGovernance;value:EvidenceGovernance}[] };
export type QAHandoff = { invocationId: string; missionId: string; taskId: string; stage: "validation" | "blocked-requirement" | "source-intake"; outcome: "collected" | "failed" | "blocked" | "retrieved"; evidenceIds: string[]; error: Invocation["error"] };
export type Registry = {
  activeMissionId?:string|null;
  connections: Connection[]; tools: ToolDefinition[]; grants: ToolGrant[];
  providerAccess?: { scope: string; name: string; purpose: string; toolTitles: string[]; agentIds: string[] }[];
  agents: { id: string; name: string; role: string }[]; missions: { id: string; name: string }[];
  tasks: { id: string; missionId: string; agentId: string; connectionId: string; toolId: string; status: "queued" | "running" | "finished" | "cancelled" }[];
  invocations: Invocation[]; evidence: Evidence[]; handoffs: QAHandoff[]; cognitiveRuns?: CognitiveRun[];
  conductorRuns?: ConductorRun[];
  sourceRetrievals?: import('../source-retrieval/contracts').BrowserSourceResponse[];
};

/** The deferred learning receipts a tool call carries: its agent's and, for a delegated call, the Conductor's. */
export type LearningReviews = { agent: LearningReview; conductor?: LearningReview; conductorMethodology?: Methodology };
/** Must be backed by existing durable storage; production has no memory/local-file fallback.
 * reserveInvocation MUST atomically compare revision, enforce current grants and enabled flags,
 * claim the task once, and insert its running record using a unique task execution key.
 * It may save the call's learning receipts in that same record and return them as `reviews`;
 * a store that does not saves them through reviewLearning before dispatch.
 * finishInvocation MUST atomically persist the result, task outcome, evidence and QA/QC handoff.
 */
export interface RuntimeStore {
  readonly durable: true;
  registry(identity: Identity): Promise<Registry>;
  getConnection(id: string): Promise<Connection | null>;
  deleteConnection(id: string, identity: Identity): Promise<void>;
  reviewLearning(context: TaskContext, identity: Identity): Promise<LearningReviews>;
  loadTask(taskId: string, identity: Identity): Promise<TaskContext | null>;
  /** Persist an enabled grant for the tool this call is about to use, unless a grant row already exists. */
  ensureCallGrant(taskId: string, identity: Identity): Promise<TaskContext | null>;
  reserveInvocation(context: TaskContext, identity: Identity): Promise<{ acquired: true; invocation: Invocation; reviews?: LearningReviews } | { acquired: false; invocation: Invocation }>;
  finishInvocation(invocation: Invocation, evidence: Evidence[], handoff: QAHandoff): Promise<void>;
  recordRejectedAttempt(taskId: string, identity: Identity, error: NonNullable<Invocation["error"]>): Promise<void>;
  configureConnection(connection: Connection, identity: Identity): Promise<void>;
  replaceDiscoveredTools(connectionId: string, expectedRevision: number, tools: ToolDefinition[], health: Pick<Connection, "health" | "lastCheckedAt" | "error">): Promise<void>;
  setConnectionHealth(connectionId: string, expectedRevision: number, health: Pick<Connection, "health" | "lastCheckedAt" | "error">): Promise<void>;
  registerTool(tool: ToolDefinition, identity: Identity): Promise<void>;
  setGrant(grant: ToolGrant, identity: Identity): Promise<void>;
  setToolAccess(access: { scope: string; agentId: string; enabled: boolean }, identity: Identity): Promise<void>;
  createHarmlessTestTask(input: { missionId: string; agentId: string; toolId: string; connectionId: string; arguments: JsonObject; methodology?: MethodRevision }, identity: Identity): Promise<string>;
}
export interface IdentitySource { authenticate(request?: Request): Promise<Identity | null> }
export type AdapterResult = { data: unknown; administratorOnly?: true; executedSchemaDigest?: string; externalRequestReference?: string; secretValues?: string[] };
/** Coordination metadata for one invocation. `deadlineAt` is the epoch ms at which the task's own deadline elapses. */
export type DispatchContext = { invocationId: string; missionId: string; taskId: string; agentId: string; ownerId: string; workspaceSessionId?: string; approvalRef?: string; deadlineAt: number };
/** `mcpSessions` lets the calls of one step share each MCP connection's tool list and reuse finished sessions. */
export type ExecutionPermit = { signal: AbortSignal; learning?: LearningReview; administrator?: true; dispatch?: DispatchContext; mcpSessions?: import('./mcp-sessions').McpSessions; beforeDispatch(): Promise<void> };
export interface ToolAdapter {
  check(connection: Connection, tools: ToolDefinition[]): Promise<{ tools: ToolDefinition[]; server?: { name: string; version: string } }>;
  execute(connection: Connection, tool: ToolDefinition, args: JsonObject, permit: ExecutionPermit): Promise<AdapterResult>;
}
export interface CredentialVault {
  resolve(credential: Credential): Promise<{ headers: Record<string, string>; secretValues: string[] }>;
  assertManagedGrant(credential: Credential): Promise<void>;
}
