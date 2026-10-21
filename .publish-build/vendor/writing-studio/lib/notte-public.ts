import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import { publicResearchUrl } from "@/vendor/writing-studio/lib/assistant-public-url";

type Json = Record<string, unknown>;
const object = (value: unknown): Json => value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
export function usablePublicText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 60 && !/verify (?:you are|you're|that you are) (?:a )?human|access denied|checking your browser|captcha|unusual traffic|^\s*(?:log in|sign in) to (?:continue|view)/i.test(value.slice(0, 1200));
}
// The current MCP catalogue exposes browser sessions. Use Notte's documented one-shot
// Search/Scrape APIs for these public reads, without opening persistent browser sessions.
export async function nottePublicRequest(key: string | undefined, operation: "search" | "scrape", body: Json, timeout = 18000): Promise<Json> {
  if (!key?.trim()) throw new Error("PUBLIC_RESEARCH_UNAVAILABLE");
  if (operation === "scrape" && (typeof body.url !== "string" || !publicResearchUrl(body.url))) throw new Error("PUBLIC_TARGET_INVALID");
  if (operation === "search" && (typeof body.q !== "string" || !body.q.trim() || body.q.length > 700 || /\b(?:api[_ -]?key|password|access[_ -]?token|secret)\s*[:=]/i.test(body.q))) throw new Error("PUBLIC_QUERY_INVALID");
  try {
    const response = await fetch(`https://api.notte.cc/${operation}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(Math.max(1, timeout)) });
    if (!response.ok || !response.body) throw new Error("PUBLIC_RESEARCH_UNAVAILABLE");
    const reader = response.body.getReader(), decoder = new TextDecoder(); let text = "", size = 0;
    try { while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > 1_000_000) throw new Error("PUBLIC_RESPONSE_TOO_LARGE"); text += decoder.decode(value, { stream: true }); } text += decoder.decode(); } finally { await reader.cancel(); }
    const result = object(JSON.parse(text)); if (result.success === false || result.error) throw new Error("PUBLIC_RESEARCH_UNAVAILABLE"); return result;
  } catch { throw new Error("PUBLIC_RESEARCH_UNAVAILABLE"); }
}
export async function nottePublicTab(key: string | undefined, url: string, timeout = 18000): Promise<Json> {
  const result = await nottePublicRequest(key, "scrape", { url, only_main_content: true, scrape_links: true, scrape_images: true, solve_captchas: false, max_duration_minutes: 1, idle_timeout_minutes: 1 }, timeout);
  if (!usablePublicText(result.markdown)) throw new Error("PUBLIC_EVIDENCE_UNAVAILABLE");
  const links = [...result.markdown.matchAll(/\]\((https?:\/\/[^\s)]+)\)/g)].map(match => match[1]).filter(publicResearchUrl).slice(0, 100);
  return { url, status: "success", content: result.markdown, tree: result.markdown, elementLinkRecord: Object.fromEntries(links.map((link, index) => [index, link])) };
}
export async function nottePublicSearch(key: string | undefined, query: string, timeout = 18000): Promise<Json[]> {
  const result = await nottePublicRequest(key, "search", { q: query, depth: "fast", outputType: "searchResults" }, timeout);
  return (Array.isArray(result.results) ? result.results : []).slice(0, 5).map(object).filter(row => typeof row.url === "string" && publicResearchUrl(row.url) && usablePublicText(row.content || row.snippet));
}
