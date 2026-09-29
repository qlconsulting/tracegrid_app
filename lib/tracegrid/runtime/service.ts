import { fixedMediaEffect } from '../media-mcp-policy';
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createAgentRuntime, requireAccount, requireAdministrator } from "./engine";
import { administrativeView, customerRegistry } from './customer-view';
import { authorizeDestination } from "./network";
import { RuntimeFailure, publicConnection, type McpOAuthCredential, type Connection, type IdentitySource, type RuntimeStore, type ToolAdapter, type ToolDefinition, type ToolGrant, type JsonObject, type Identity } from "./contracts";
import { mcpConfigurationSchema, apiToolInputSchema, compileInputContract, connectionInputSchema, digest, testTaskSchema, toolGrantSchema, toolIdentity } from "./validation";
import { safeFailure } from "./sanitize";
import { normalizeAccessToken } from "./mcp-token";

export const runtimeRequestSchema = z.discriminatedUnion("action", [
  mcpConfigurationSchema,
  z.object({ action: z.literal("approve-origin"), endpoint: z.string().url().max(1000) }).strict(),
  z.object({ action: z.literal("configure"), connectionId: z.string().optional(), connection: connectionInputSchema }).strict(),
  z.object({ action: z.literal("check"), connectionId: z.string() }).strict(),
  z.object({ action: z.literal('delete-connection'), connectionId: z.string().min(1).max(100) }).strict(),
  z.object({ action: z.literal("register-api-tool"), connectionId: z.string(), tool: apiToolInputSchema }).strict(),
  z.object({ action: z.literal("review-mcp-tool"), toolId: z.string(), effect: z.enum(["read", "write", "unknown"]), approvedForHarmlessTest: z.boolean() }).strict(),
  z.object({ action: z.literal("grant"), grant: toolGrantSchema }).strict(),
  z.object({ action: z.literal("set-tool-access"), access: z.object({ scope: z.string().min(1).max(160), agentId: z.string().min(1).max(100), enabled: z.boolean() }).strict() }).strict(),
  z.object({ action: z.literal("harmless-test"), task: testTaskSchema }).strict(),
  z.object({ action: z.literal("execute"), taskId: z.string().min(1).max(100) }).strict(),
]);

type RuntimeCommand =
  | { action: "configure-mcp"; connectionId?: string; endpoint: string; accessToken?: string }
  | { action: "approve-origin"; endpoint: string }
  | { action: "configure"; connectionId?: string; connection: Omit<Connection, "id" | "revision" | "health" | "lastCheckedAt" | "error"> }
  | { action: "check"; connectionId: string }
  | { action: 'delete-connection'; connectionId: string }
  | { action: "register-api-tool"; connectionId: string; tool: Pick<ToolDefinition, "remoteName" | "title" | "inputSchema" | "effect" | "approvedForHarmlessTest" | "api"> }
  | { action: "review-mcp-tool"; toolId: string; effect: ToolDefinition["effect"]; approvedForHarmlessTest: boolean }
  | { action: "grant"; grant: Pick<ToolGrant, "agentId" | "connectionId" | "toolId" | "enabled"> }
  | { action: "set-tool-access"; access: { scope: string; agentId: string; enabled: boolean } }
  | { action: "harmless-test"; task: { missionId: string; agentId: string; connectionId: string; toolId: string; arguments: JsonObject } }
  | { action: "execute"; taskId: string };

export function createRuntimeService(dependencies: { identity: IdentitySource; store: RuntimeStore | null; adapters: Record<"mcp" | "api" | "managed", ToolAdapter>; allowedOrigins: readonly string[] | (() => Promise<readonly string[]>); approveOrigin?: (endpoint: string, actor: Identity) => Promise<unknown>; sealMcpToken?: (accessToken: string, connectionId: string, endpoint: string) => McpOAuthCredential }) {
  const runtime = createAgentRuntime(dependencies);
  async function registry(request?: Request) {
    const actor = await runtime.identity(request);
    requireAccount(actor);
    const saved = await runtime.storage().registry(actor);
    return administrativeView(actor) ? saved : customerRegistry(saved);
  }
  async function command(untrustedInput: unknown, request?: Request) {
    const checked = runtimeRequestSchema.safeParse(untrustedInput);
    if (!checked.success) throw new RuntimeFailure("invalid_arguments", "The operation does not match its input contract.", 400);
    // The runtime schema proves required fields even when the host tsconfig disables strictNullChecks.
    const input = checked.data as RuntimeCommand;
    if (input.action === "execute") return runtime.execute(input.taskId, request);
    const actor = await runtime.identity(request);
    requireAdministrator(actor);
    const store = runtime.storage();
    if (input.action === 'delete-connection') { await store.deleteConnection(input.connectionId, actor); return { deleted: true }; }
    if (input.action === "approve-origin") {
      if (!dependencies.approveOrigin) throw new RuntimeFailure("storage_unavailable", "Destination approval is unavailable.", 503);
      return dependencies.approveOrigin(input.endpoint, actor);
    }
    const origins = async () => typeof dependencies.allowedOrigins === "function" ? dependencies.allowedOrigins() : dependencies.allowedOrigins;
    if (input.action === "configure-mcp") {
      const existing = input.connectionId ? await store.getConnection(input.connectionId) : null;
      if (input.connectionId && !existing) throw new RuntimeFailure("not_configured", "The selected connection does not exist.", 404);
      if (existing && existing.kind !== "mcp") throw new RuntimeFailure("invalid_arguments", "Add a separate MCP connection for this server.", 400);
      // Saving as an administrator also approves this destination. DNS is checked on every dispatch.
      const endpoint = authorizeDestination(input.endpoint, [new URL(input.endpoint).origin]).href;
      const id = existing?.id ?? randomUUID();
      const token = input.accessToken?.trim() ? normalizeAccessToken(input.accessToken) : undefined;
      let credential: McpOAuthCredential;
      if (token) {
        if (!dependencies.sealMcpToken) throw new RuntimeFailure("authentication_required", "Secure MCP token storage is unavailable.", 503);
        credential = dependencies.sealMcpToken(token, id, endpoint);
      } else {
        if (existing?.credential.kind !== "oauth" || !existing.credential.encryptedToken || existing.endpoint !== endpoint) throw new RuntimeFailure("authentication_required", "Enter an OAuth access token for this server URL.", 400);
        credential = existing.credential;
      }
      if (!dependencies.approveOrigin) throw new RuntimeFailure("storage_unavailable", "Destination approval is unavailable.", 503);
      await dependencies.approveOrigin(endpoint, actor);
      const connection: Connection = { id, ...(existing?.providerId ? { providerId: existing.providerId } : {}), name: existing?.name ?? new URL(endpoint).hostname.slice(0, 100), kind: "mcp", transport: "streamable-http", endpoint, enabled: true, credential, revision: (existing?.revision ?? 0) + 1, health: "Not configured", lastCheckedAt: null, error: null };
      await store.configureConnection(connection, actor);
      return { connection: publicConnection(connection) };
    }
    if (input.action === "configure") {
      if (input.connection.kind !== "managed") authorizeDestination(input.connection.endpoint, await origins());
      else if (input.connection.endpoint) throw new RuntimeFailure("destination_blocked", "Managed providers use the verified platform tool catalog, not a browser-supplied endpoint.", 400);
      const existing = input.connectionId ? await store.getConnection(input.connectionId) : null;
      if (input.connectionId && !existing) throw new RuntimeFailure("not_configured", "The selected connection does not exist.", 404);
      if (existing?.credential.kind === 'worker') throw new RuntimeFailure('invalid_arguments', 'Manage this encoded provider through Supplied tool integrations.', 400);
      if (existing?.kind === "mcp") throw new RuntimeFailure("invalid_arguments", "Use the MCP Server URL and access-token settings for this connection.", 400);
      const connection: Connection = { ...input.connection, id: existing?.id ?? randomUUID(), revision: (existing?.revision ?? 0) + 1, health: "Not configured", lastCheckedAt: null, error: null };
      await store.configureConnection(connection, actor);
      return { connection };
    }
    if (input.action === "set-tool-access") {
      await store.setToolAccess(input.access, actor);
      return { saved: true };
    }
    if (input.action === "grant") {
      const saved = await store.registry(actor);
      const previous = saved.grants.find(grant => grant.agentId === input.grant.agentId && grant.toolId === input.grant.toolId && grant.connectionId === input.grant.connectionId);
      if (!input.grant.enabled && previous) {
        await store.setGrant({ ...previous, enabled: false }, actor);
        return { saved: true };
      }
      const connection = saved.connections.find(item => item.id === input.grant.connectionId);
      const tool = saved.tools.find(item => item.id === input.grant.toolId && item.connectionId === connection?.id && item.connectionRevision === connection?.revision && item.available);
      if (!saved.agents.some(agent => agent.id === input.grant.agentId) || !tool) throw new RuntimeFailure("tool_unavailable", "The agent and current connection-scoped tool must exist in the durable registry.", 400);
      await store.setGrant({ ...input.grant, schemaDigest: tool.schemaDigest, connectionRevision: tool.connectionRevision }, actor);
      return { saved: true };
    }
    if (input.action === "review-mcp-tool") {
      const saved = await store.registry(actor);
      const tool = saved.tools.find(item => item.id === input.toolId && item.source === "mcp-discovery");
      if (!tool) throw new RuntimeFailure("tool_unavailable", "Review requires an actually discovered MCP tool.");
      if (input.approvedForHarmlessTest && input.effect !== "read") throw new RuntimeFailure("approval_required", "Only an explicitly reviewed read-only tool can be used for a harmless test.");
      const connection = saved.connections.find(item => item.id === tool.connectionId);
      const fixedEffect = connection ? fixedMediaEffect(connection, tool) : undefined;
      if (fixedEffect && input.effect !== fixedEffect) throw new RuntimeFailure('permission_denied', 'Media tool effects are fixed by their reviewed operation contracts.', 403);
      await store.registerTool({ ...tool, effect: input.effect, approvedForHarmlessTest: input.approvedForHarmlessTest }, actor);
      return { saved: true };
    }
    if (input.action === "harmless-test") {
      const saved = await store.registry(actor);
      const tool = saved.tools.find(item => item.id === input.task.toolId && item.connectionId === input.task.connectionId);
      if (!tool || !tool.approvedForHarmlessTest || tool.effect !== "read") throw new RuntimeFailure("approval_required", "Choose a reviewed read-only test tool.");
      validateTestScope(saved, input.task);
      const taskId = await store.createHarmlessTestTask(input.task, actor);
      return runtime.execute(taskId, request);
    }
    const connection = await store.getConnection(input.connectionId);
    if (!connection) throw new RuntimeFailure("not_configured", "Configure a connection first.");
    if (input.action === "register-api-tool") {
      if (connection.kind !== "api") throw new RuntimeFailure("tool_unavailable", "API operations can only be registered on an HTTPS API connection.");
      compileInputContract(input.tool.inputSchema);
      if (!input.tool.api.path.startsWith("/") || input.tool.api.path.startsWith("//") || input.tool.api.path.includes("?") || input.tool.api.path.includes("#")) throw new RuntimeFailure("destination_blocked", "Register a fixed local API path without query parameters.");
      authorizeDestination(new URL(input.tool.api.path, connection.endpoint).href, await origins());
      const tool = { ...input.tool, id: toolIdentity(connection.id, input.tool.remoteName), connectionId: connection.id, connectionRevision: connection.revision, source: "registered-api" as const, available: true, schemaDigest: digest(input.tool.inputSchema) };
      await store.registerTool(tool, actor);
      return { tool };
    }
    if (!connection.enabled) throw new RuntimeFailure("connection_disabled", "Enable the configured connection before checking it.");
    try {
      const saved = await store.registry(actor);
      const existingTools = saved.tools.filter(tool => tool.connectionId === connection.id && tool.connectionRevision === connection.revision);
      const checked = await dependencies.adapters[connection.kind].check(connection, existingTools);
      const reviewedTools = checked.tools.map(tool => {
        const previous = existingTools.find(item => item.id === tool.id && item.connectionRevision === connection.revision && item.schemaDigest === tool.schemaDigest);
        return previous && fixedMediaEffect(connection,tool) === undefined ? { ...tool, effect: previous.effect, approvedForHarmlessTest: previous.approvedForHarmlessTest } : tool;
      });
      const health = { health: "Connected" as const, lastCheckedAt: new Date().toISOString(), error: null };
      await store.replaceDiscoveredTools(connection.id, connection.revision, reviewedTools, health);
      return { ...health, tools: reviewedTools, server: checked.server };
    } catch (error) {
      const failure = safeFailure(error);
      await store.setConnectionHealth(connection.id, connection.revision, { health: failure.code === "authentication_required" ? "Authentication required" : failure.code === "tool_unavailable" ? "Tool unavailable" : "Unavailable", lastCheckedAt: new Date().toISOString(), error: failure.message });
      throw error;
    }
  }
  return { registry, command, execute: runtime.execute, identity: runtime.identity };
}
function validateTestScope(registry: Awaited<ReturnType<RuntimeStore["registry"]>>, task: z.infer<typeof testTaskSchema>) {
  if (!registry.missions.some(item => item.id === task.missionId) || !registry.agents.some(item => item.id === task.agentId)) throw new RuntimeFailure("permission_denied", "The test must reference an existing mission and assigned agent.", 403);
}
