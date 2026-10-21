import type { ConversationTurn } from "@/vendor/writing-studio/lib/conversation-context";
const MEDIUM = /\b(?:presentations?|slide(?:\s+(?:deck|presentation))?s?|decks?|power\s?point|pptx)\b/i;
const CREATE = /\b(?:create|make|produce|generate|build|prepare|design|develop|convert|turn|export|download|give|deliver|want|need|requested|asked)\b/i;
const ADVICE = /^(?:(?:please|can you|could you)\s+)*(?:explain|what (?:is|are|does)|how (?:do|does|can|should|to)|tell me (?:about|how)|review|critique|summarize)\b/i;
export function requestsPresentation(question: string, history: ConversationTurn[] = []): boolean {
  const text = question.trim();
  if (ADVICE.test(text) || /\b(?:do not|don['’]t|never|no need to)\s+(?:create|make|render|generate|build|produce)\b/i.test(text)) return false;
  if (/\b(?:outline|script|speaker notes|talking points)\s+only\b|\bonly\s+(?:an?\s+|the\s+)?(?:outline|script|speaker notes|talking points)\b/i.test(text)) return false;
  // An explicit outline request remains writing unless the user contrasts it with an actual file.
  if (/\b(?:write|create|draft|make|give|prepare)\b[\s\S]*\boutline\b/i.test(text) && !/\b(?:actual|downloadable|pptx|powerpoint|instead of|rather than|not an? outline)\b/i.test(text)) return false;
  if (/\b(?:use|with|through)\s+(?:the\s+)?(?:alternate|secondary|backup|webhook(?:-based)?)\b[\s\S]{0,80}\b(?:presentation|slides?|deck|powerpoint|pptx)\b/i.test(text)) return true;
  if (MEDIUM.test(text) && (CREATE.test(text) || /\b(?:as|into)\s+(?:an?\s+)?(?:presentation|slides?|deck|powerpoint|pptx)\b/i.test(text))) return true;
  if (text.length > 450 || /\b(?:new topic|forget that|unrelated|instead.*(?:memo|article|report))\b/i.test(text)) return false;
  const previous = history.filter(turn => turn.role === "user").slice(-3).reverse().find(turn => MEDIUM.test(turn.content) && CREATE.test(turn.content));
  if (!previous) return false;
  const last = history.at(-1);
  if (last?.role === "assistant" && /\?\s*$/.test(last.content.trim()) && !/\b(?:thanks|thank you|never mind|cancel)\b/i.test(text)) return true;
  return /\b(?:try again|retry|go ahead|proceed|yes|make (?:it|that)|create (?:it|that)|convert (?:it|that)|export (?:it|that)|download (?:it|that)|actual file|actual presentation|instead of.*outline|slides? instead|use pixel\s*drive|use autoscaled|use (?:the )?(?:alternate|secondary|backup)(?: tool| workflow| provider)?(?: instead)?)\b/i.test(text);
}
