import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import catalog from "../docs/proshare-mcp-tools.json";
import { SOCIAL_PLATFORMS } from "./social-source-policy";

type Json = Record<string, unknown>;
export const proshareObject = (value: unknown): Json => value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
// Frozen, reviewed snapshot: new upstream tools are never granted dynamically.
export const PROSHARE_INTELLIGENCE_TOOLS = catalog.tools.map(tool => tool.name);
export type ProshareIntelligenceTool = string;
export const PROSHARE_TOOL_GUIDE = catalog.tools.map(tool => ({ name: tool.name, description: tool.description, schema: tool.inputSchema }));
export type ProshareReadResult = { data: unknown; retrievedAt: string; tool: string; args: Json };
const platformKey = (tool: string) => tool.split("_")[1] === "insta" ? "instagram" : tool.split("_")[1];

export function prosharePublicUrl(value: unknown, tool?: string): string {
  if (typeof value !== "string" || value.length > 4096) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || [...url.searchParams.keys()].some(key => /token|secret|password|api.?key|signature|credential|auth/i.test(key))) return "";
    const platforms = tool ? SOCIAL_PLATFORMS.filter(item => item.key === platformKey(tool)) : SOCIAL_PLATFORMS;
    const hosts: string[] = platforms.flatMap(item => [...item.hosts]);
    if (!tool || platformKey(tool) === "tiktok") hosts.push("ads.tiktok.com", "library.tiktok.com", "vm.tiktok.com", "vt.tiktok.com");
    if (!tool || platformKey(tool) === "reddit") hosts.push("v.redd.it");
    if (!tool || platformKey(tool) === "google") hosts.push("adstransparency.google.com");
    if (!hosts.includes(url.hostname)) return "";
    url.hash = ""; return url.href;
  } catch { return ""; }
}

export function proshareArguments(tool: string, value: unknown): Json {
  const schema = catalog.tools.find(item => item.name === tool)?.inputSchema;
  if (!schema || !/^(?:fetch|search)_/.test(tool)) throw new Error("SOCIAL_TOOL_UNAVAILABLE");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("SOCIAL_QUERY_INVALID");
  const args = proshareObject(value), result: Json = {}, properties = proshareObject(schema.properties);
  for (const required of schema.required || []) if (!(required in args)) throw new Error("SOCIAL_QUERY_INVALID");
  for (const [name, raw] of Object.entries(args)) {
    const rule = proshareObject(properties[name]);
    if (!rule.type || typeof raw !== rule.type || (Array.isArray(rule.enum) && !rule.enum.includes(raw))) throw new Error("SOCIAL_QUERY_INVALID");
    if (typeof raw === "string" && (!raw.trim() || raw.length > (/query|keyword|hashtag/.test(name) ? 300 : 4096))) throw new Error("SOCIAL_QUERY_INVALID");
    if (typeof raw === "number" && (!Number.isSafeInteger(raw) || raw < 0)) throw new Error("SOCIAL_QUERY_INVALID");
    if (typeof raw === "string" && (/\b(?:api[_ -]?key|password|access[_ -]?token|secret)\s*[:=]|\b(?:confidential|private client|internal records)\b/i.test(raw) || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(raw))) throw new Error("SOCIAL_QUERY_INVALID");
    result[name] = typeof raw === "string" ? raw.trim() : raw;
  }
  for (const name of ["url", "ad_id"]) if (typeof result[name] === "string" && (name === "url" || String(result[name]).startsWith("http"))) {
    const url = prosharePublicUrl(result[name], tool);
    const shortcode = tool === "fetch_insta_post_info" && /^[\w-]{5,80}$/.test(String(result[name]));
    if (!url && !shortcode) throw new Error("SOCIAL_QUERY_INVALID");
    if (url) result[name] = url;
  }
  if (typeof result.domain === "string" && !/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(result.domain)) throw new Error("SOCIAL_QUERY_INVALID");
  if (result.download_media === true) throw new Error("SOCIAL_QUERY_INVALID"); // Mirroring creates hosted copies, not an analysis read.
  if (properties.trim) result.trim = true;
  if (properties.download_media) result.download_media = false;
  // Existing captions first unless the planner explicitly needs AI transcription.
  if (properties.use_ai_as_fallback) {
    if (result.use_ai_as_fallback === undefined) result.use_ai_as_fallback = "false";
    if (!["true", "false"].includes(String(result.use_ai_as_fallback))) throw new Error("SOCIAL_QUERY_INVALID");
  }
  return result;
}

export async function proshareRpc(token: string | undefined, method: "tools/list" | "tools/call", params: Json, timeoutMs = 45000): Promise<Json> {
  if (!token?.trim()) throw new Error("SOCIAL_RESEARCH_UNAVAILABLE");
  try {
    const response = await fetch("https://backend.proshare.in/mcp", { method: "POST", headers: { Authorization: `Bearer ${token.trim()}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(Math.max(1, timeoutMs)) });
    if (!response.ok || !response.body) throw new Error("SOCIAL_RESEARCH_UNAVAILABLE");
    const reader = response.body.getReader(), decoder = new TextDecoder(); let size = 0, text = "";
    try { while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > 2_000_000) throw new Error("SOCIAL_RESPONSE_TOO_LARGE"); text += decoder.decode(value, { stream: true }); } text += decoder.decode(); } finally { await reader.cancel(); }
    let envelope: Json = {};
    if (response.headers.get("content-type")?.includes("text/event-stream") || text.startsWith("event:")) {
      for (const event of text.split(/\r?\n\r?\n/)) {
        const data = event.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n");
        if (!data) continue; const parsed = proshareObject(JSON.parse(data));
        if (parsed.result || parsed.error) { envelope = parsed; break; }
      }
    } else envelope = proshareObject(JSON.parse(text));
    if (envelope.error || !envelope.result || proshareObject(envelope.result).isError) throw new Error("SOCIAL_RESEARCH_UNAVAILABLE");
    return proshareObject(envelope.result);
  } catch { throw new Error("SOCIAL_RESEARCH_UNAVAILABLE"); }
}
export async function executeProshareRead(token: string | undefined, tool: string, args: unknown, timeoutMs = 45000): Promise<ProshareReadResult> {
  const checked = proshareArguments(tool, args);
  const result = await proshareRpc(token, "tools/call", { name: tool, arguments: checked }, timeoutMs);
  let data: unknown = result.structuredContent;
  if (!data) for (const block of Array.isArray(result.content) ? result.content : []) {
    const item = proshareObject(block); if (item.type !== "text" || typeof item.text !== "string") continue;
    try { data = JSON.parse(item.text); break; } catch { /* No raw HTML or executable output enters a client view. */ }
  }
  if (!data || proshareObject(data).success === false || proshareObject(data).error) throw new Error("SOCIAL_RESEARCH_UNAVAILABLE");
  return { tool, args: checked, data, retrievedAt: new Date().toISOString() };
}
