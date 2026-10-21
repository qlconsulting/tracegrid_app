import type { GeneralChatPersona } from "@/vendor/writing-studio/lib/general-chat-tools";
import type { ManagedSelection } from "@/vendor/writing-studio/lib/managed-ai";

export function chatModelSelection(question: string, persona: GeneralChatPersona): ManagedSelection {
  const reasoning = persona === "business" || persona === "academic"
    || /\b(analy[sz]e|compare|evaluate|strategy|strategic|research|evidence|math|calculate|code|debug|forecast|trade.?offs?|reason|prove)\b/i.test(question);
  const writing = persona === "social" || /\b(write|draft|rewrite|edit|tone|caption|post|story|brainstorm|summari[sz]e|translate)\b/i.test(question);
  return {
    creditsOnly: true,
    task: reasoning ? "reasoning" : writing ? "writing" : "conversation",
    tier: reasoning || question.length > 1_200 ? "lg" : "md",
  };
}

export function generalChatSpecialist(question: string): "business" | "academic" | null {
  // Legacy specialist actions choose evidence expertise here.
  // Automatic TraceGrid Assistant research uses bounded public readers instead.
  if (/\b(find|search|research|review)\b/i.test(question) && /\b(peer.reviewed|papers|academic|scholarly|studies|literature)\b/i.test(question)) return "academic";
  if (/\b(research|find|investigate)\b/i.test(question) && /\b(companies|competitors|vendors|markets|prospects)\b/i.test(question)) return "business";
  return null;
}

export function clientSafeChatText(value: string): string {
  return value
    .replace(/https?:\/\/(?:[^\s/]+\.)?(?:qolaba\.ai|rtrvr\.ai|pretty-prompt\.com|tryfuse\.ai|fuseai\.com|paperguide\.ai|plutusdoc\.com|feedboss\.ai|notte\.cc|miromiro\.app|proshare\.in|customjs\.(?:io|space))\S*/gi, "")
    .replace(/\b(?:Qolaba|PaperGuide|PlutusDoc|FeedBoss|Pretty Prompt|Fuse AI|Retriever AI|Notte|MiroMiro|CustomJS|Proshare)\b/gi, "TraceGrid")
    .replace(/\brtrvr(?:\.ai)?\b/gi, "the workspace")
    .replace(/\b(?:aiGateway|openRouter)@[^\s]+/gi, "workspace intelligence")
    .trim();
}
