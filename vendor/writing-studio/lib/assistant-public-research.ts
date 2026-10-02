import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import "server-only";

import { publicResearchUrl } from "@/vendor/writing-studio/lib/assistant-public-url";
export { publicResearchUrl } from "@/vendor/writing-studio/lib/assistant-public-url";
import { assistantWebIntent } from "@/vendor/writing-studio/lib/assistant-web-intent";
import { extractPublicPage, resolveExtractionTarget } from "@/vendor/writing-studio/lib/assistant-web-extraction";
import { clientSafeChatText } from "@/vendor/writing-studio/lib/general-chat-policy";
import { runGeneralChatWebScrape, type GeneralChatScrapeSource } from "@/vendor/writing-studio/lib/general-chat-tools";
import { automaticResearchEnabled, containsResearchSecrets } from "@/vendor/writing-studio/lib/assistant-research-policy";

type Json = Record<string, unknown>;
const object = (value: unknown): Json => value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
const text = (value: unknown, max = 6000) => typeof value === "string" ? clientSafeChatText(value).slice(0, max) : "";
const BLOCKED = /verify (?:you are|you're|that you are) (?:a )?human|access denied|checking your browser|captcha|unusual traffic/i;

async function boundedJson(response: Response): Promise<Json> {
  if (!response.ok || !response.body) throw new Error("PUBLIC_RESEARCH_UNAVAILABLE");
  const reader = response.body.getReader(); const decoder = new TextDecoder(); let raw = ""; let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      bytes += value.byteLength; if (bytes > 1_000_000) throw new Error("PUBLIC_RESEARCH_TOO_LARGE");
      raw += decoder.decode(value, { stream: true });
    }
  } finally { await reader.cancel(); }
  raw += decoder.decode();
  if (response.headers.get("content-type")?.includes("text/event-stream")) {
    const replies = raw.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => { try { return object(JSON.parse(line.slice(5))); } catch { return {}; } });
    return replies.find(reply => reply.result || reply.error) || {};
  }
  return object(JSON.parse(raw));
}

function source(url: string, title: string, content: string, excerpt = false): GeneralChatScrapeSource | null {
  if (!publicResearchUrl(url) || !content.trim() || BLOCKED.test(content.slice(0, 1200))) return null;
  const clean = text(content, 10000);
  return { url, title: text(title, 300) || new URL(url).hostname, content: clean,
    evidence: clean.split(/\n\n+/).filter(Boolean).slice(0, 4).map(value => value.slice(0, 600)),
    publisher: new URL(url).hostname, retrievedAt: new Date().toISOString(),
    reviewType: excerpt ? "search-excerpt" : "page-extract",
    verification: excerpt ? "Search excerpts reviewed" : "Page extract reviewed", confidence: excerpt ? "Preliminary" : "Source-dependent",
    limitation: excerpt ? "Search evidence only; the full page was not independently reviewed." : "Public page extract; claims have not been independently corroborated." };
}

// MiroMiro is a visual evidence specialist, not a general web search engine.
async function visualEvidence(url: string, question: string): Promise<GeneralChatScrapeSource[]> {
  const key = process.env.MIRO_MIRO_API_KEY?.trim(); if (!key || !publicResearchUrl(url)) return [];
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  const signal = AbortSignal.timeout(22000);
  const rpc = async (body: Json) => {
    const response = await fetch("https://miromiro.app/mcp", { method: "POST", headers, body: JSON.stringify(body), cache: "no-store", redirect: "manual", signal });
    if (response.headers.get("mcp-session-id")) headers["MCP-Session-Id"] = response.headers.get("mcp-session-id")!;
    if (!response.ok) throw new Error("PUBLIC_RESEARCH_UNAVAILABLE");
    if (body.id === undefined) { await response.body?.cancel(); return {}; }
    const reply = await boundedJson(response); if (reply.error) throw new Error("PUBLIC_RESEARCH_UNAVAILABLE");
    return object(reply.result);
  };
  try {
    const initialized = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "workspace", version: "1.0" } } });
    headers["MCP-Protocol-Version"] = text(initialized.protocolVersion, 40) || "2025-03-26";
    await rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
    const name = /\bvideos?\b/i.test(question) ? "extract_videos" : /\b(?:images?|assets?)\b/i.test(question) ? "extract_assets" : "extract_brand";
    const result = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: { url, response_format: "concise" } } });
    if (result.isError) return [];
    let data = object(result.structuredContent);
    if (!Object.keys(data).length && Array.isArray(result.content)) {
      const block = result.content.map(object).find(item => item.type === "text");
      try { data = object(JSON.parse(String(block?.text))); } catch { return []; }
    }
    if (data.error || data.success === false || !Object.keys(data).length) return [];
    // Exclude provider billing, operational hints, and instructions from evidence.
    const { usage: _usage, next: _next, hint: _hint, ...evidence } = data;
    const item = source(url, `Visual evidence from ${new URL(url).hostname}`, `Observed visual extraction (inferred brand values are not official declarations):\n${JSON.stringify(evidence)}`);
    return item ? [item] : [];
  } finally {
    if (headers["MCP-Session-Id"]) {
      try { const response = await fetch("https://miromiro.app/mcp", { method: "DELETE", headers, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(2000) }); await response.body?.cancel(); } catch { /* Expiring read-only session. */ }
    }
  }
}

export async function retrieveAutomaticPublicEvidence(input: { question: string; currentQuestion?: string; searchQueries?: string[]; webTarget?: string }) {
  if (!automaticResearchEnabled() || containsResearchSecrets(input.question) || containsResearchSecrets(input.webTarget || "") || input.searchQueries?.some(containsResearchSecrets)) return { sources: [], needsTarget: false, unavailable: true };
  const current = input.currentQuestion || input.question;
  if (containsResearchSecrets(current)) return { sources: [], needsTarget: false, unavailable: true };
  const intent = assistantWebIntent(current);
  if (intent.kind !== "read") {
    try {
      const url = await resolveExtractionTarget(current, input.webTarget || input.question);
      if (url) {
        const sources = await extractPublicPage(url, current);
        return { sources, needsTarget: false, unavailable: !sources.length, partial: (intent.kind === "images" || intent.kind === "videos") && !sources.some(source => source.assets?.length) };
      }
    } catch { /* Preserve the targeted request without substituting an image search. */ }
    return { sources: [], needsTarget: true, unavailable: true };
  }
  const target = input.webTarget || input.question;
  const candidates = (target.match(/https?:\/\/[^\s<>"'`\])}]+/gi) || []).map(url => url.replace(/[.,;!?]+$/, ""));
  // Reject the entire target rather than leak an internal/signed address into a search fallback.
  if (candidates.some(url => !publicResearchUrl(url))) return { sources: [], needsTarget: false, unavailable: true };
  const urls = [...new Set(candidates)].slice(0, 3);
  const visual = /\b(?:brand (?:identity|colors?|fonts?)|design tokens?|color palette|fonts?|logos?|images?|videos?|visual design|media assets?)\b/i.test(input.question);
  let sources: GeneralChatScrapeSource[] = [];
  let partial = false;
  try {
    const result = await runGeneralChatWebScrape(urls.length ? urls.join("\n") : target, { search: !urls.length, scrape: true }, input.searchQueries);
    sources = result.sources;
    partial = Boolean(result.partial) || (urls.length > 0 && urls.some(url => !sources.some(item => new URL(item.url).href === new URL(url).href)));
  } catch { /* Preserve an honest unavailable state after the ordered readers fail. */ }
  if (visual && (urls[0] || sources[0]?.url)) {
    try { sources.push(...await visualEvidence(urls[0] || sources[0].url, input.question)); } catch { partial = true; /* Preserve public page evidence if specialist fails. */ }
  }
  const reviewed = sources.filter(item => publicResearchUrl(item.url)).slice(0, 20);
  return { sources: reviewed, needsTarget: false, unavailable: !reviewed.length, partial: partial && reviewed.length > 0 };
}
