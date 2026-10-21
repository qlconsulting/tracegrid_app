import { RuntimeFailure, type Invocation } from "./contracts";

const sensitiveKey = /(authorization|password|secret|api.?key|access.?token|refresh.?token|cookie|encryptedToken|credential.value)/i;
export function sanitize(value: unknown, secrets: string[] = [], depth = 0): unknown {
  if (depth > 24) return "[redacted: nesting limit]";
  if (typeof value === "string") {
    let result = value;
    for (const secret of secrets.filter(Boolean)) result = result.split(secret).join("[redacted]");
    return result.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]").replace(/([?&](?:token|api[_-]?key|key|secret|password)=)[^&\s]+/gi, "$1[redacted]");
  }
  if (Array.isArray(value)) return value.map(item => sanitize(item, secrets, depth + 1));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sensitiveKey.test(key) ? "[redacted]" : sanitize(item, secrets, depth + 1)]));
  return value;
}
/** Schema property names describe inputs; they are not credential values. Literal defaults/examples still get redacted. */
export function sanitizeInputSchema(value: unknown, secrets: string[] = [], depth = 0, credentialProperty = false): unknown {
  if (depth > 24) return '[redacted: nesting limit]';
  if (!value || typeof value !== 'object' || Array.isArray(value)) return sanitize(value, secrets, depth);
  const maps = ['properties', '$defs', 'definitions', 'dependentSchemas', 'patternProperties'];
  const children = ['items', 'additionalItems', 'additionalProperties', 'unevaluatedProperties', 'unevaluatedItems', 'contains', 'propertyNames', 'not', 'if', 'then', 'else'];
  return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    if (maps.includes(key) && item && typeof item === 'object' && !Array.isArray(item)) return [key, Object.fromEntries(Object.entries(item).map(([name, schema]) => [String(sanitize(name, secrets)), sanitizeInputSchema(schema, secrets, depth + 1, sensitiveKey.test(name))]))];
    if (['allOf', 'anyOf', 'oneOf', 'prefixItems'].includes(key) && Array.isArray(item)) return [key, item.map(schema => sanitizeInputSchema(schema, secrets, depth + 1, credentialProperty))];
    if (children.includes(key)) return [key, Array.isArray(item) ? item.map(schema => sanitizeInputSchema(schema, secrets, depth + 1)) : sanitizeInputSchema(item, secrets, depth + 1)];
    if (credentialProperty && ['default', 'const', 'enum', 'examples', 'example'].includes(key) && item !== null && item !== '') return [key, '[redacted]'];
    return [key, sensitiveKey.test(key) ? '[redacted]' : sanitize(item, secrets, depth + 1)];
  }));
}
/** Apply schema-aware redaction only to the runtime's own tool envelopes, never arbitrary provider output. */
export function sanitizeRuntimeResponse(value: unknown): unknown {
  const cleaned = sanitize(value);
  if (!value || typeof value !== 'object' || !cleaned || typeof cleaned !== 'object') return cleaned;
  const source = value as Record<string, unknown>; const result = cleaned as Record<string, unknown>;
  const tool = (entry: unknown) => {
    if (!entry || typeof entry !== 'object' || !('inputSchema' in entry)) return sanitize(entry);
    return { ...(sanitize(entry) as Record<string, unknown>), inputSchema: sanitizeInputSchema(entry.inputSchema) };
  };
  if (Array.isArray(source.tools)) result.tools = source.tools.map(tool);
  if (source.tool) result.tool = tool(source.tool);
  if (source.registry && typeof source.registry === 'object' && 'tools' in source.registry && Array.isArray(source.registry.tools)) result.registry = { ...(result.registry as Record<string, unknown>), tools: source.registry.tools.map(tool) };
  return result;
}
export function safeFailure(error: unknown): NonNullable<Invocation["error"]> {
  if (error instanceof RuntimeFailure) return { code: error.code, message: error.message };
  if (error instanceof Error && /abort|timeout/i.test(error.name)) return { code: "timeout", message: "The external operation timed out. Its outcome may be unknown; it will not be automatically retried." };
  return { code: "provider_error", message: "The provider operation failed. Check the connection, authorization, and tool contract." };
}
export async function deadline<T>(operation: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new RuntimeFailure("timeout", "The operation timed out. Do not repeat it until the provider outcome has been reconciled.", 504)), milliseconds); })]);
  } finally { clearTimeout(timer); }
}
