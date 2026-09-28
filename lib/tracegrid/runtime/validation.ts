import { createHash } from "node:crypto";
import Ajv from "ajv";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { z } from "zod";
import { instructionShaped } from "../intake/suggestion-grounding";
import { RuntimeFailure, type JsonObject } from "./contracts";

export const aliasSchema = z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/).refine(alias => !/^(TEABLE_|NEXT_|NODE_|VERCEL_|AWS_|MCP_TOKEN_VAULT_KEY$|TRACEGRID_MCP_TOKEN_VAULT_KEY$|NETLIFY_ACCESS_TOKEN$|TRACEGRID_WORKER_SIGNING_KEY$)/.test(alias), "Use an app-granted credential alias, not a platform environment variable.");
const credentialSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }).strict(),
  z.object({ kind: z.enum(["secret", "token", "managed"]), alias: aliasSchema, provider: z.string().max(80).optional() }).strict(),
]);
export const connectionInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  kind: z.enum(["mcp", "api", "managed"]),
  transport: z.enum(["streamable-http", "https-json", "teable-managed"]),
  endpoint: z.string().max(1000), enabled: z.boolean(), credential: credentialSchema,
}).strict().superRefine((value, context) => {
  const supported = { mcp: "streamable-http", api: "https-json", managed: "teable-managed" };
  if (value.transport !== supported[value.kind]) context.addIssue({ code: "custom", message: "This connection transport is unsupported." });
  if (value.kind === "mcp") context.addIssue({ code: "custom", message: "Configure MCP using Server URL and an OAuth access token." });
  if (value.kind === "managed" && value.credential.kind !== "managed") context.addIssue({ code: "custom", message: "Managed providers require an app-granted connection." });
  if (value.kind !== "managed" && value.credential.kind === "managed") context.addIssue({ code: "custom", message: "Tokenless connections must use the managed provider adapter." });
});
export const mcpConfigurationSchema = z.object({
  action: z.literal("configure-mcp"),
  connectionId: z.string().min(1).max(100).optional(),
  endpoint: z.string().trim().url().max(1000),
  accessToken: z.string().max(16010).optional(),
}).strict();
export const apiToolInputSchema = z.object({
  remoteName: z.string().regex(/^[a-zA-Z0-9_.-]{1,100}$/), title: z.string().min(1).max(160),
  inputSchema: z.record(z.unknown()), effect: z.enum(["read", "write", "unknown"]), approvedForHarmlessTest: z.boolean(),
  api: z.object({ method: z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]), path: z.string().min(1).max(500), queryKeys: z.array(z.string().max(80)).max(30), sendJsonBody: z.boolean() }).strict(),
}).strict()
  .refine(value => value.effect !== "read" || ["GET", "HEAD"].includes(value.api.method), "Generic API operations other than GET/HEAD require write or unknown classification and exact-task approval.")
  .refine(value => !value.approvedForHarmlessTest || (value.effect === "read" && ["GET", "HEAD"].includes(value.api.method)), "A harmless API test must be an explicitly reviewed GET or HEAD operation.");
export const toolGrantSchema = z.object({ agentId: z.string().min(1).max(100), connectionId: z.string().min(1).max(100), toolId: z.string().min(1).max(150), enabled: z.boolean() }).strict();
export const methodologySchema = z.object({ approach: z.string().trim().min(10).max(1000), steps: z.array(z.string().trim().min(3).max(1000)).min(1).max(20), validation: z.array(z.string().trim().min(3).max(1000)).min(1).max(10), revisionReason: z.string().max(2000), addressesFailures: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(100) }).strict();
export const testTaskSchema = z.object({ methodology: methodologySchema.optional(), missionId: z.string().min(1).max(100), agentId: z.string().min(1).max(100), connectionId: z.string().min(1).max(100), toolId: z.string().min(1).max(150), arguments: z.record(z.unknown()) }).strict();

export function digest(value: unknown): string { return createHash("sha256").update(JSON.stringify(value)).digest("hex"); }
export function toolIdentity(connectionId: string, name: string): string { return `tool_${digest([connectionId, name]).slice(0, 32)}`; }

function boundDocument(value: unknown, schema: boolean, depth = 0): void {
  if (depth > 20) throw new RuntimeFailure("invalid_arguments", "The input contract or arguments exceed the supported nesting limit.", 400);
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (schema && key === "patternProperties") throw new RuntimeFailure("tool_unavailable", "This tool matches property names by regex, which the bounded validator does not run.");
    if (schema && key === "$ref" && (typeof child !== "string" || !child.startsWith("#/"))) throw new RuntimeFailure("tool_unavailable", "Remote and recursive root schema references are not supported.");
    if (!schema && /^(authorization|api[-_]?key|access[-_]?token|refresh[-_]?token|password|secret|cookie)$/i.test(key)) throw new RuntimeFailure("invalid_arguments", "Credentials must be supplied through an app grant, not tool arguments.", 400);
    boundDocument(child, schema, depth + 1);
  }
}
/** A provider's regex never runs in TraceGrid; the provider enforces its own `pattern` constraints. A `pattern` keyword is always a string, a property named "pattern" never is. */
function withoutPatterns(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutPatterns);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key, child]) => !(key === "pattern" && typeof child === "string")).map(([key, child]) => [key, withoutPatterns(child)]));
}
export function compileInputContract(schema: JsonObject) {
  if (JSON.stringify(schema).length > 24000 || schema.type !== "object") throw new RuntimeFailure("tool_unavailable", "A bounded JSON object input schema is required.");
  boundDocument(schema, true);
  const ajv = String(schema.$schema ?? "").includes("2020") ? new Ajv2020({ strict: false, allErrors: false, validateFormats: true }) : new Ajv({ strict: false, allErrors: false, validateFormats: true });
  addFormats(ajv);
  try { return ajv.compile(withoutPatterns(schema) as JsonObject); }
  catch { throw new RuntimeFailure("tool_unavailable", "The tool input schema is invalid or unsupported."); }
}
function rejectInstructions(value: unknown, depth = 0): void {
  if (depth > 20) return;
  if (typeof value === "string") {
    if (instructionShaped(value)) throw new RuntimeFailure("invalid_arguments", "Tool arguments cannot carry instructions to the conductor.", 400);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const child of Object.values(value)) rejectInstructions(child, depth + 1);
}
export function validateArguments(schema: JsonObject, args: JsonObject): void {
  if (JSON.stringify(args).length > 16000) throw new RuntimeFailure("invalid_arguments", "Tool arguments exceed the size limit.", 400);
  boundDocument(args, false);
  rejectInstructions(args);
  if (!compileInputContract(schema)(args)) throw new RuntimeFailure("invalid_arguments", "Tool arguments do not match the registered input contract.", 400);
}
