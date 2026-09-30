import { providerAccountTool, PROVIDER_ACCOUNT_RULE } from '../provider-account-tools';
import { mediaApprovalRequired, mediaEvidenceReady, reviewedTubeOnStatus } from '../media-mcp-policy';
import { randomUUID } from "node:crypto";
import { AUTHORIZED_EMAIL, chosenAdministratorEmail } from "../access-policy";
import { RuntimeFailure, type Identity, type IdentitySource, type Invocation, type RuntimeStore, type TaskContext, type ToolAdapter } from "./contracts";
import { digest, validateArguments } from "./validation";
import { deadline, safeFailure, sanitize } from "./sanitize";
import { toolMethod, reviewReceipt } from './learning';
import { PROVIDER_APP_BLOCK, providerAppToolBlocked } from '../result-access';
import { initialEvidenceGovernance } from '../source-governance';
import { reviewedPublicPageRead } from '../source-retrieval/public-read-contract';
import { MISSION_TOOL_CONTAINMENT_NAME, missionToolContainmentViolation } from '../governance/mission-tool-containment';

export function requireAdministrator(identity: Identity): void {
  if (identity.role !== "administrator" || !chosenAdministratorEmail(identity.email)) throw new RuntimeFailure("permission_denied", "Only a chosen TraceGrid administrator can change this configuration.", 403);
}
export function requireAccount(identity: Identity): void {
  if (identity.role === "administrator") { requireAdministrator(identity); return; }
  if (identity.role !== "user" || !identity.email.trim()) throw new RuntimeFailure("permission_denied", "Sign in with a TraceGrid user account.", 403);
}
export function taskApprovalDigest(task:TaskContext['task'],connection:TaskContext['connection'],tool:TaskContext['tool']) {
  return digest({taskId:task.id,missionId:task.missionId,agentId:task.agentId,connectionId:connection.id,connectionRevision:connection.revision,toolId:tool.id,arguments:task.arguments,schemaDigest:tool.schemaDigest});
}
export function authorizeTask(context: TaskContext, identity: Identity): void {
  const { task, mission, agent, connection, tool, grant } = context;
  if (!mission.authorizedSubjects.includes(identity.subject)) throw new RuntimeFailure("permission_denied", "This identity is not assigned to the mission.", 403);
  if (identity.role === "administrator") requireAdministrator(identity);
  else if (identity.taskId !== task.id || identity.missionId !== mission.id) throw new RuntimeFailure("permission_denied", "The runtime identity is not authorized for this task.", 403);
  if (providerAccountTool(tool) && identity.role !== 'administrator') throw new RuntimeFailure('permission_denied', PROVIDER_ACCOUNT_RULE, 403);
  const administratorProbe = task.purpose === "harmless-test" && identity.role === "administrator" && mission.state !== "closed";
  if ((!administratorProbe && mission.state !== "active") || !agent.enabled || agent.missionId !== mission.id || task.missionId !== mission.id || task.agentId !== agent.id) throw new RuntimeFailure("permission_denied", "The mission or assigned agent is inactive or mismatched.", 403);
  if (!connection.enabled) throw new RuntimeFailure("connection_disabled", "This connection is disabled.");
  if (task.connectionId !== connection.id || task.toolId !== tool.id || tool.connectionId !== connection.id) throw new RuntimeFailure("permission_denied", "The task references a different connection or tool identity.", 403);
  if (providerAppToolBlocked(connection.providerId, tool.remoteName, tool.title)) throw new RuntimeFailure("tool_unavailable", PROVIDER_APP_BLOCK, 409);
  if (!tool.available || tool.connectionRevision !== connection.revision) throw new RuntimeFailure("tool_unavailable", "This tool is unavailable. Check discovery and its input contract.");
  if (!grant?.enabled || grant.agentId !== agent.id || grant.connectionId !== connection.id || grant.toolId !== tool.id || grant.schemaDigest !== tool.schemaDigest || grant.connectionRevision !== connection.revision) throw new RuntimeFailure("permission_denied", "The assigned agent does not have this tool grant, or it was revoked.", 403);
  if (connection.health !== "Connected" || !connection.lastCheckedAt) throw new RuntimeFailure("not_configured", "The connection needs a successful live capability check before execution.");
  validateArguments(tool.inputSchema, task.arguments);
  if (task.purpose === "harmless-test" && (tool.effect !== "read" || !tool.approvedForHarmlessTest)) throw new RuntimeFailure("approval_required", "A harmless test requires a reviewed read-only tool.", 403);
  const reviewedRead = task.purpose === 'source-retrieval' && reviewedPublicPageRead(connection,tool,task.arguments) || reviewedTubeOnStatus(connection,tool,task.arguments);
  const contained = missionToolContainmentViolation(identity.role, { providerId: connection.providerId, remoteName: tool.remoteName, title: tool.title, effect: tool.effect }, reviewedRead);
  if (contained) throw new RuntimeFailure("permission_denied", `${MISSION_TOOL_CONTAINMENT_NAME}: this tool is available only to administrator accounts because ${contained}`, 403);
  // A collection task on a tool GRIDLOCK routed for the run needs no approval. Containment and account tools above have already applied.
  const gridlockRouted = task.purpose === "collection" && context.gridlockRouted === true;
  if ((tool.effect !== "read" || mediaApprovalRequired(connection,tool,task.arguments)) && !reviewedRead && !gridlockRouted) {
    const boundDigest = taskApprovalDigest(task,connection,tool);
    if (!task.writeApproval || task.writeApproval.approvedBy !== AUTHORIZED_EMAIL || task.writeApproval.taskDigest !== boundDigest) throw new RuntimeFailure("approval_required", "This exact task requires explicit administrator approval before any external mutation.", 403);
  }
}

export function createAgentRuntime(dependencies: {
  identity: IdentitySource; store: RuntimeStore | null; adapters: Record<"mcp" | "api" | "managed", ToolAdapter>; timeoutMs?: number; signal?: AbortSignal;
}) {
  async function identity(request?: Request) {
    const actor = await dependencies.identity.authenticate(request);
    if (!actor) throw new RuntimeFailure("authentication_required", "TraceGrid requires a verified platform identity. Sign-in has not been configured.", 401);
    return actor;
  }
  function storage() {
    if (!dependencies.store?.durable) throw new RuntimeFailure("storage_unavailable", "Durable configuration and task storage is not connected. No external request was made.", 503);
    return dependencies.store;
  }
  async function execute(taskId: string, request?: Request): Promise<Invocation> {
    const actor = await identity(request);
    const store = storage();
    let context: TaskContext;
    try {
      const loaded = await store.ensureCallGrant(taskId, actor);
      if (!loaded) throw new RuntimeFailure("permission_denied", "The task is unavailable to this identity.", 403);
      context = loaded;
      authorizeTask(context, actor);
    } catch (error) {
      await store.recordRejectedAttempt(taskId, actor, safeFailure(error));
      throw error;
    }
    // The durable adapter must atomically re-check the registry revision and claims.
    // A revoked permission or disabled connection cannot acquire a new reservation.
    const reservation = await store.reserveInvocation(context, actor);
    if (!reservation.acquired) {
      if (reservation.invocation.status === "running") throw new RuntimeFailure("task_busy", "This task is already running. No duplicate call was made.");
      return reservation.invocation;
    }
    const record = reservation.invocation;
    record.methodology = toolMethod(context);
    const started = Date.now();
    let evidence: Parameters<RuntimeStore["finishInvocation"]>[1] = [];
    try {
      // Re-read immediately before transport execution, including revocations after reservation.
      const latest = await store.loadTask(taskId, actor);
      if (!latest || latest.revision !== context.revision) throw new RuntimeFailure("permission_denied", "Task permissions or configuration changed before execution.", 403);
      authorizeTask(latest, actor);
      const reviews = await store.reviewLearning(latest, actor);
      Object.assign(record, { learningReview: reviewReceipt(reviews.agent), conductorReview: reviews.conductor ? reviewReceipt(reviews.conductor) : undefined, conductorMethodology: reviews.conductorMethodology });
      const limit = Math.max(1,(dependencies.timeoutMs ?? 30000)-(Date.now()-started));
      const signal = AbortSignal.any([AbortSignal.timeout(limit),...(dependencies.signal?[dependencies.signal]:[])]);
      const beforeDispatch = async () => {
        if (signal.aborted) throw new RuntimeFailure("timeout", "The task deadline elapsed before tool dispatch.", 504);
        const dispatchContext = await store.loadTask(taskId, actor);
        if (!dispatchContext || dispatchContext.revision !== context.revision) throw new RuntimeFailure("permission_denied", "The tool grant or configuration changed before dispatch.", 403);
        authorizeTask(dispatchContext, actor);
        const reviewed = await store.reviewLearning(dispatchContext, actor);
        Object.assign(record, { learningReview: reviewReceipt(reviewed.agent), conductorReview: reviewed.conductor ? reviewReceipt(reviewed.conductor) : undefined, conductorMethodology: reviewed.conductorMethodology });
        if (signal.aborted) throw new RuntimeFailure("timeout", "The task deadline elapsed before tool dispatch.", 504);
      };
      const dispatch = { invocationId: record.id, missionId: latest.mission.id, taskId: latest.task.id, agentId: latest.agent.id, ownerId: actor.subject, deadlineAt: Date.now() + limit, ...(actor.workspaceSessionId ? { workspaceSessionId: actor.workspaceSessionId } : {}), ...(latest.task.writeApproval ? { approvalRef: latest.task.writeApproval.taskDigest } : {}) };
      const output = await deadline(dependencies.adapters[latest.connection.kind].execute(latest.connection, latest.tool, latest.task.arguments, { signal, beforeDispatch, learning: reviews.agent, dispatch, ...(actor.role === 'administrator' ? { administrator: true as const } : {}) }), limit);
      const result = sanitize(output.data, output.secretValues);
      record.result = result;
      if(output.administratorOnly||providerAccountTool(latest.tool))record.administratorOnly=true;
      if(output.executedSchemaDigest)record.executedSchemaDigest=output.executedSchemaDigest;
      record.status = "succeeded";
      record.externalRequestReference = output.externalRequestReference ? String(sanitize(output.externalRequestReference, output.secretValues)).slice(0, 200) : null;
      evidence = latest.task.purpose === 'source-retrieval' || record.administratorOnly || !mediaEvidenceReady(latest.connection,latest.tool,latest.task.arguments,result) ? [] : [{ id: randomUUID(), invocationId: record.id, missionId: record.missionId, taskId: record.taskId, agentId: record.agentId, connectionId: record.connectionId, toolId: record.toolId, collectedAt: new Date().toISOString(), digest: digest(result), data: result, validation: "pending", governance: initialEvidenceGovernance() }];
    } catch (error) {
      record.error = safeFailure(error);
      if (error instanceof RuntimeFailure && error.externalRequestReference) record.externalRequestReference = String(sanitize(error.externalRequestReference)).slice(0, 200);
      record.status = record.error.code === "timeout" ? "indeterminate" : ["permission_denied", "connection_disabled", "authentication_required", "not_configured", "tool_unavailable", "approval_required", "learning_unavailable", "learning_conflict"].includes(record.error.code) ? "blocked" : "failed";
    }
    record.finishedAt = new Date().toISOString();
    record.durationMs = Date.now() - started;
    try {
      await store.finishInvocation(record, evidence, {
        invocationId: record.id, missionId: record.missionId, taskId: record.taskId,
        stage: context.task.purpose === 'source-retrieval' ? 'source-intake' : record.status === "succeeded" ? "validation" : "blocked-requirement",
        outcome: record.status === "succeeded" ? context.task.purpose === 'source-retrieval' ? 'retrieved' : "collected" : record.status === "blocked" ? "blocked" : "failed",
        evidenceIds: evidence.map(item => item.id), error: record.error,
      });
    } catch { throw new RuntimeFailure("audit_unavailable", "The execution result could not be recorded. Do not retry: reconcile the reserved task with the provider first.", 503); }
    return record;
  }
  return { execute, identity, storage };
}
