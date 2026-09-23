import { RuntimeFailure, type Invocation } from "./contracts";

const sensitiveKey = /(authorization|password|secret|api.?key|access.?token|refresh.?token|cookie|encryptedToken|credential.value)/i;
export function sanitize(value: unknown, secrets: string[] = [], depth = 0): unknown {
  if (depth > 24) return "[redacted: nesting limit]";
  if (typeof value === "string") {
    let result = value;
    for (const secret of secrets.filter(Boolean)) result = result.split(secret).join("[redacted]");
    return result.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]").replace(/([?&](?:token|api_key|key|secret|password)=)[^&\s]+/gi, "$1[redacted]");
  }
  if (Array.isArray(value)) return value.map(item => sanitize(item, secrets, depth + 1));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sensitiveKey.test(key) ? "[redacted]" : sanitize(item, secrets, depth + 1)]));
  return value;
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
