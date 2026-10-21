import "server-only";

import type { GeneralChatScrapeSource } from "@/vendor/writing-studio/lib/general-chat-tools";
import { groundedChatLinks } from "@/vendor/writing-studio/lib/general-chat-contract";
import type { AssistantResponseMeta, AssistantResponsePlan } from "@/vendor/writing-studio/lib/assistant-response-format";

// Conservative guard for completed external actions in analytical assistant narration.
// Drafts, code, quotations and hypothetical/future statements are not execution reports.
export function unsupportedAssistantExecution(content: string, plan: AssistantResponsePlan): boolean {
  if (["email", "letter", "draft", "code", "json"].includes(plan.format)) return false;
  const prose = content.replace(/```[\s\S]*?```|`[^`\n]*`/g, "").replace(/^\s*>.*$/gm, "").replace(/[“"][^”"\n]*[”"]/g, "");
  return prose.split(/\n|(?<=[.!?])\s+/).some(sentence => {
    const s = sentence.replace(/^[\s*#_-]+/, "");
    if (/^(?:if|when|suppose|for example|example|draft|quote|sample|a (?:user|customer)|the (?:source|user))\b/i.test(s)) return false;
    return /^(?:I|we|the assistant)(?:['’](?:ve|d))?\s+(?:(?:have|has|just|already|successfully|also|now)\s+)*(?:sent|emailed|published|scheduled|deleted|updated|created|saved|triggered|started|stopped|executed|ran)\s+(?:(?:your|the|a|an|all|new|requested|these|those|that|this)\s+)*(?:emails?|messages?|campaigns?|posts?|records?|tasks?|automations?|workflows?|webhooks?|pipelines?|exports?|lead lists?|prospect lists?)\b/i.test(s)
      || /^(?:I|we)(?:['’]ve)?\s+(?:(?:have|just|already|successfully)\s+)*(?:sent|emailed)\s+(?:(?:the|your)\s+)?(?:draft|reply|response|report)\b/i.test(s);
  });
}

export function compactAssistantSources(content: string, question: string): string {
  if (/\b(?:bibliography|source digest|references section|source list|list (?:all |the )?sources|academic paper|literature review)\b/i.test(question)) return content;
  // Remove only standalone source appendices; retain inline citations and later analytical sections.
  return content.replace(/^(#{1,6})\s+(?:sources(?:\s*\/\s*evidence)?|references|source list|sources reviewed)\s*:?\s*\n[\s\S]*?(?=^#{1,6}\s|$(?![\s\S]))/gim, "").trim();
}

export function finalizeAssistantResponse(input: {
  content: string; question: string; plan: AssistantResponsePlan; sources: GeneralChatScrapeSource[];
  attempted: boolean; unavailable: boolean; partial?: boolean; contextUnavailable?: boolean; incomplete?: boolean; now?: string; suppliedReferences?: string;
}): { content: string; responseMeta: AssistantResponseMeta } {
  const { plan, sources } = input;
  let content = ["json", "code", "draft"].includes(plan.format) ? input.content.trim() : compactAssistantSources(input.content.trim(), input.question);
  let incomplete = Boolean(input.incomplete);
  const notices: AssistantResponseMeta["notices"] = [];
  const research: AssistantResponseMeta["research"] = !input.attempted ? "not-requested"
    : !sources.length ? "unavailable" : input.unavailable || input.partial ? "partial" : "available";
  if (input.contextUnavailable) notices.push("workspace-partial");
  if (research === "partial") notices.push("partial-research");
  if (research === "unavailable") notices.push("research-unavailable");
  if (unsupportedAssistantExecution(content, plan)) {
    content = "I can help prepare the requested material or explain the next steps. No external action was performed by this chat.";
    notices.push("execution-claim"); incomplete = true;
  }
  // Keep structured artifacts intact. Markdown citation/URL rewriting must not corrupt JSON or code.
  if (plan.format === "json" && !incomplete) {
    content = content.replace(/^```(?:json)?\s*\n([\s\S]*?)\n```\s*$/i, "$1").trim();
    try { JSON.parse(content); } catch {
      if (!sources.length) throw new Error("CHAT_INVALID_JSON_RESPONSE");
      incomplete = true;
      content = "The requested JSON response could not be prepared correctly. The retrieved source evidence remains available below.";
    }
  } else if (plan.format !== "code") {
    if (input.attempted || sources.length) {
      content = content.split(/(```[\s\S]*?```|`[^`\n]+`)/g).map(part => {
        if (part.startsWith("`")) return part;
        return part.replace(/(?<!!)\[(\d+(?:\s*,\s*\d+)*)\](?!\(|\[[^\d])/g, (_match, raw: string) => {
          const numbers = [...new Set(raw.split(",").map(Number))];
          const valid = numbers.filter(n => Number.isInteger(n) && n >= 1 && n <= sources.length);
          if (valid.length !== numbers.length && !notices.includes("unverified-citations")) notices.push("unverified-citations");
          return valid.map(n => `[${n}](${sources[n - 1].url})`).join(" ") || "[Unverified citation omitted]";
        });
      }).join("");
    }
    content = groundedChatLinks(content, sources, `${input.question}\n${input.suppliedReferences || ""}`,  plan.exact || ["draft", "email", "letter"].includes(plan.format));
    if (content.includes("[Unverified citation omitted]") && !notices.includes("unverified-citations")) notices.push("unverified-citations");
  }
  if (incomplete) notices.push("analysis-incomplete");
  return { content, responseMeta: { version: 1, format: incomplete ? "direct" : plan.format, turn: plan.turn, generatedAt: input.now || new Date().toISOString(), research, answerStatus: incomplete ? "incomplete" : "ready", sourceCount: sources.length, notices } };
}
