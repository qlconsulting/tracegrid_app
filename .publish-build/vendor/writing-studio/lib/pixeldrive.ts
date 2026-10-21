import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import "server-only";
import { randomUUID } from "node:crypto";
import { PRESENTATION_DESIGNS, type PresentationDesign } from "@/vendor/writing-studio/lib/presentation-designs";

const MCP_URL = "https://pixeldrive.pro/mcp";
const RENDER_URL = "https://render.pixeldrive.pro/v1/render";
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const READ_TOOLS = new Set(["describe_capabilities", "list_templates", "get_template", "get_template_variables", "list_gallery_templates", "list_fonts"]);
type JsonRecord = Record<string, unknown>;
export type PixelDriveTextPayload = Record<string, { text: string; color?: string; fontSize?: number }>;
export type PixelDriveFormat = "png" | "jpeg" | "webp" | "avif" | "pdf";
export type PixelDriveRender = { url: string; format: PixelDriveFormat; fromCache: boolean; creditsRemaining?: number };
export class PixelDriveError extends Error {
  constructor(readonly code: "configuration" | "input" | "authorization" | "credits" | "rate" | "provider" | "uncertain") {
    super("The presentation renderer could not complete this request.");
  }
}
const object = (value: unknown): JsonRecord => value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
export function pixelDriveConfigured(): boolean { return Boolean(process.env.PIXEL_DRIVE_API_KEY?.trim()) && Object.values(PRESENTATION_DESIGNS).every(id => UUID.test(id)); }
function authorization(): string {
  const key = process.env.PIXEL_DRIVE_API_KEY?.trim();
  if (!key || /[\r\n]/.test(key)) throw new PixelDriveError("configuration");
  return `Bearer ${key}`;
}
async function boundedBody(response: Response): Promise<string> {
  if (!response.body) throw new PixelDriveError("provider");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw new PixelDriveError("provider");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
  return Buffer.concat(chunks).toString("utf8");
}
async function request(url: string, body: unknown, headers: Record<string, string> = {}, paid = false): Promise<{ response: Response; body: string }> {
  const bearer = authorization();
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", headers: { ...headers, Authorization: bearer, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify(body), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(paid ? 50_000 : 20_000) });
  } catch { throw new PixelDriveError(paid ? "uncertain" : "provider"); }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    const code = response.status === 401 || response.status === 403 ? "authorization" : response.status === 402 ? "credits" : response.status === 429 ? "rate" : paid && response.status >= 500 ? "uncertain" : "provider";
    throw new PixelDriveError(code);
  }
  try { return { response, body: await boundedBody(response) }; }
  catch { throw new PixelDriveError(paid ? "uncertain" : "provider"); }
}
function rpcResult(body: string, id: string): JsonRecord {
  const candidates = [body, ...body.split(/\r?\n\r?\n/).map(event => event.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n"))];
  for (const candidate of candidates) {
    let parsed: JsonRecord;
    try { parsed = object(JSON.parse(candidate)); } catch { continue; }
    if (parsed.id !== id || parsed.jsonrpc !== "2.0") continue;
    if (parsed.error || !parsed.result || typeof parsed.result !== "object" || Array.isArray(parsed.result)) throw new PixelDriveError("provider");
    const result = object(parsed.result);
    if (result.isError) throw new PixelDriveError("provider");
    return result;
  }
  throw new PixelDriveError("provider");
}
async function rpc(method: "tools/list" | "tools/call", params: JsonRecord, paid = false): Promise<JsonRecord> {
  const initId = randomUUID();
  const init = await request(MCP_URL, { jsonrpc: "2.0", id: initId, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "leverage-lab", version: "1.0.0" } } });
  const initialized = rpcResult(init.body, initId);
  const version = initialized.protocolVersion;
  if (typeof version !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(version)) throw new PixelDriveError("provider");
  const session = init.response.headers.get("mcp-session-id");
  const headers: Record<string, string> = { "MCP-Protocol-Version": version };
  if (session) {
    if (session.length > 512 || /[\r\n]/.test(session)) throw new PixelDriveError("provider");
    headers["Mcp-Session-Id"] = session;
  }
  // Notifications have no JSON-RPC response body. Never retry a tool automatically.
  const response = await fetch(MCP_URL, { method: "POST", headers: { ...headers, Authorization: authorization(), "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20_000) }).catch(() => { throw new PixelDriveError("provider"); });
  await response.body?.cancel().catch(() => undefined);
  if (!response.ok) throw new PixelDriveError("provider");
  const id = randomUUID();
  const result = await request(MCP_URL, { jsonrpc: "2.0", id, method, params }, headers, paid);
  try { return rpcResult(result.body, id); }
  catch { throw new PixelDriveError(paid ? "uncertain" : "provider"); }
}
export async function discoverPixelDriveTools(): Promise<JsonRecord> { return rpc("tools/list", {}); }
export async function readPixelDriveTool(tool: string, args: JsonRecord = {}): Promise<JsonRecord> {
  if (!READ_TOOLS.has(tool)) throw new PixelDriveError("input");
  const checked: JsonRecord = {};
  if (["get_template", "get_template_variables"].includes(tool)) {
    if (typeof args.templateId !== "string" || !UUID.test(args.templateId) || Object.keys(args).some(key => key !== "templateId")) throw new PixelDriveError("input");
    checked.templateId = args.templateId;
  } else if (["list_templates", "list_gallery_templates"].includes(tool)) {
    if (Object.keys(args).some(key => !["limit", "search"].includes(key))) throw new PixelDriveError("input");
    if (args.limit !== undefined) {
      if (!Number.isInteger(args.limit) || Number(args.limit) < 1 || Number(args.limit) > 100) throw new PixelDriveError("input");
      checked.limit = args.limit;
    }
    if (args.search !== undefined) {
      if (typeof args.search !== "string" || args.search.length > 200) throw new PixelDriveError("input");
      checked.search = args.search;
    }
  } else if (Object.keys(args).length) throw new PixelDriveError("input");
  return rpc("tools/call", { name: tool, arguments: checked });
}
function textPayload(payload: PixelDriveTextPayload): PixelDriveTextPayload {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || Object.keys(payload).length > 40) throw new PixelDriveError("input");
  const entries = Object.entries(payload).map(([name, input]) => {
    const value = object(input);
    if (!name.trim() || name.length > 200 || ["__proto__", "constructor", "prototype"].includes(name) || typeof value.text !== "string" || value.text.length > 6000 || Object.keys(value).some(key => !["text", "color", "fontSize"].includes(key))) throw new PixelDriveError("input");
    if (value.color !== undefined && (typeof value.color !== "string" || !/^#[0-9a-f]{6}$/i.test(value.color))) throw new PixelDriveError("input");
    if (value.fontSize !== undefined && (typeof value.fontSize !== "number" || !Number.isFinite(value.fontSize) || value.fontSize < 1 || value.fontSize > 500)) throw new PixelDriveError("input");
    return [name, { text: value.text, ...(value.color ? { color: value.color } : {}), ...(value.fontSize ? { fontSize: value.fontSize } : {}) }];
  });
  const result = Object.fromEntries(entries) as PixelDriveTextPayload;
  if (Buffer.byteLength(JSON.stringify(result), "utf8") > 60_000) throw new PixelDriveError("input");
  return result;
}
/** Generate only approved, content-free presentation backgrounds through MCP. */
export async function renderPresentationDesign(design: PresentationDesign): Promise<string> {
  if (!Object.hasOwn(PRESENTATION_DESIGNS, design)) throw new PixelDriveError("input");
  const templateId = PRESENTATION_DESIGNS[design];
  // No model-controlled template, payload, account or URL reaches this operation.
  const result = await rpc("tools/call", { name: "generate_image", arguments: { templateId, payload: {} } }, true);
  try {
    const blocks = Array.isArray(result.content) ? result.content : [];
    const text = blocks.map(object).filter(block => block.type === "text").map(block => block.text).join("\n");
    const value = object(JSON.parse(text));
    const raw = value.url || value.imageUrl;
    if (typeof raw !== "string") throw new Error();
    const url = new URL(raw);
    if (url.origin !== "https://render.pixeldrive.pro" || url.username || url.password || url.search || url.hash || !new RegExp(`^/img/t/${templateId}/[a-zA-Z0-9_-]+\\.png$`, "i").test(url.pathname)) throw new Error();
    return url.href;
  } catch { throw new PixelDriveError("uncertain"); }
}

/** Server primitive only. Callers must authenticate, apply editorial/privacy policy and reserve creation before calling. */
export async function renderPixelDriveSlide(input: { templateId: string; payload: PixelDriveTextPayload; format?: PixelDriveFormat }): Promise<PixelDriveRender> {
  if (!input || typeof input.templateId !== "string" || !UUID.test(input.templateId)) throw new PixelDriveError("input");
  const format = input.format ?? "png";
  if (!["png", "jpeg", "webp", "avif", "pdf"].includes(format)) throw new PixelDriveError("input");
  const payload = textPayload(input.payload);
  const result = await request(RENDER_URL, { templateId: input.templateId, payload, format, pixelRatio: 1 }, {}, true);
  try {
    const data = object(JSON.parse(result.body));
    if (typeof data.url !== "string") throw new Error();
    const url = new URL(data.url);
    const extension = format === "jpeg" ? "(?:jpeg|jpg)" : format;
    if (url.origin !== "https://render.pixeldrive.pro" || url.username || url.password || url.search || url.hash || !new RegExp(`^/img/t/${input.templateId}/[a-zA-Z0-9_-]+\\.${extension}$`, "i").test(url.pathname)) throw new Error();
    return { url: url.href, format, fromCache: data.fromCache === true || data.fromCache === "redis" || data.fromCache === "db", ...(typeof data.creditsRemaining === "number" && Number.isFinite(data.creditsRemaining) && data.creditsRemaining >= 0 ? { creditsRemaining: data.creditsRemaining } : {}) };
  } catch { throw new PixelDriveError("uncertain"); }
}
