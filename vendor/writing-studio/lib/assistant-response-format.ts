// Pure response policy shared by server normalization and saved-chat presentation.
export const ASSISTANT_RESPONSE_FORMATS = ["direct", "practical", "analysis", "research", "report", "executive-brief", "research-brief", "academic-paper", "literature-review", "email", "letter", "draft", "json", "code", "table", "numbered-list", "chronology", "source-digest", "current-news", "short-summary"] as const;
export type AssistantResponseFormat = typeof ASSISTANT_RESPONSE_FORMATS[number];
export type AssistantTurnKind = "initial" | "continuation" | "material-change" | "new-inquiry";
export type AssistantResponsePlan = { format: AssistantResponseFormat; turn: AssistantTurnKind; exact: boolean; requestedCount?: number };
export type AssistantResponseMeta = {
  version: 1;
  format: AssistantResponseFormat;
  turn: AssistantTurnKind;
  generatedAt: string;
  research: "not-requested" | "available" | "partial" | "unavailable";
  answerStatus: "ready" | "incomplete";
  sourceCount: number;
  notices: Array<"partial-research" | "research-unavailable" | "workspace-partial" | "analysis-incomplete" | "unverified-citations" | "execution-claim" | "document-unavailable">;
};

export function assistantResponsePlan(question: string, hasContext = false): AssistantResponsePlan {
  const q = question.trim();
  const newInquiry = /^(?:new|different|unrelated) (?:topic|question|subject|inquiry)\b|^forget (?:that|the previous)/i.test(q);
  const turn: AssistantTurnKind = newInquiry ? "new-inquiry" : !hasContext ? "initial"
    : /\b(?:instead|change|replace|revise|correction|actually|now assume|budget is now)\b/i.test(q) ? "material-change" : "continuation";
  const exact = /\b(?:only|nothing else|no (?:introduction|commentary|heading|preamble)|exactly|verbatim)\b/i.test(q);
  let format: AssistantResponseFormat;
  // Explicit delivery formats take precedence over subject, depth, and inherited topic.
  if (/\bjson\b/i.test(q)) format = "json";
  else if (/\b(?:code only|only (?:the )?code|return (?:a |the )?(?:python|javascript|typescript|sql|bash)\b|write (?:a |the )?(?:(?:python|javascript|typescript|sql|bash) )?(?:function|script|query))\b/i.test(q)) format = "code";
  else if (/\b(?:comparison table|evidence matrix|as a table|in a table|table (?:only|with|of|comparing)|tabular)\b/i.test(q)) format = "table";
  else if (/\b(?:numbered (?:list|steps)|\d+ numbered|list of \d+)\b/i.test(q)) format = "numbered-list";
  else if (/\b(?:timeline|chronology|chronological)\b/i.test(q)) format = "chronology";
  else if (/\b(?:source digest|annotated bibliography|summari[sz]e (?:each|the) sources)\b/i.test(q)) format = "source-digest";
  else if (/\b(?:(?:latest|current|recent|today.s) (?:\d+ )?(?:news|stories|headlines)|news (?:roundup|digest))\b/i.test(q)) format = "current-news";
  else if (/\b(?:write|draft|compose|rewrite|edit)\b[\s\S]*\bemail\b/i.test(q)) format = "email";
  else if (/\b(?:write|draft|compose|rewrite|edit)\b[\s\S]*\bletter\b/i.test(q)) format = "letter";
  else if (/\b(?:literature review)\b/i.test(q)) format = "literature-review";
  else if (/\b(?:academic paper|research paper|essay)\b/i.test(q)) format = "academic-paper";
  else if (/\b(?:research brief)\b/i.test(q)) format = "research-brief";
  else if (/\b(?:executive (?:brief|summary)|decision brief|briefing note)\b/i.test(q)) format = "executive-brief";
  else if (/\b(?:short summary|brief summary|tldr|tl;dr|summari[sz]e.*(?:sentences|words))\b/i.test(q)) format = "short-summary";
  else if (/\b(?:write|prepare|produce|give|full|detailed|comprehensive)\b[\s\S]*\breport\b|\b(?:full|comprehensive) assessment\b/i.test(q)) format = "report";
  else if (/\b(?:write|draft|compose|rewrite|edit|polish|translate)\b/i.test(q) || /\b(?:poem|haiku|final copy)\b/i.test(q)) format = "draft";
  else if (hasContext && !newInquiry && !/\b(?:full|comprehensive|in.depth|detailed|research|investigate)\b/i.test(q)) format = "direct";
  else if (/\b(?:research|investigate|find|identify|locate|compare)\b[\s\S]*\b(?:sources|papers|studies|companies|vendors|prospects|competitors|evidence|markets)\b|\b(?:research|investigate)\b/i.test(q)) format = "research";
  else if (/\b(?:analy[sz]e|analysis|strategy|strategic|assessment|business model)\b/i.test(q)) format = "analysis";
  else if (/\b(?:how (?:to|do|can|should)|recommend|steps|process|plan|help me|choose|decide|compare|trade.?offs?)\b/i.test(q)) format = "practical";
  else format = "direct";
  const count = q.match(/\b(?:top|latest|current|recent|exactly|first|give(?: me)?|list|find)\s+(\d{1,2})\b/i)?.[1];
  return { format, turn, exact: exact || format === "json" || format === "code", ...(count ? { requestedCount: Math.max(1, Math.min(20, Number(count))) } : {}) };
}

export function assistantFormatInstruction(plan: AssistantResponsePlan): string {
  const common = `ADAPTIVE RESPONSE: format=${plan.format}; turn=${plan.turn}. The current user's explicitly requested format takes precedence over depth templates, source skill templates, and formats used in prior turns. ${plan.turn === "continuation" || plan.turn === "material-change" ? "Answer the follow-up or changed assumption directly; carry forward relevant context without regenerating the baseline report. Do not require the user to repeat supplied details." : "Lead with the useful answer; state scope only where it affects interpretation."} Use one primary answer, never duplicate it with a second legacy analysis. Do not add empty sections or invent facts to fill a template.\n`;
  const rules: Record<AssistantResponseFormat, string> = {
    direct: "Use a concise answer, normally without headings. At most two short sections when clarification actually helps. No default report, source-coverage preamble, or action menu for a simple fact.",
    practical: "Give the recommended approach, why it fits, concrete ordered steps, material dependencies, and a next action only when useful. Omit generic filler.",
    analysis: "Lead with the conclusion or recommendation. Organize substantial analysis into relevant context/scope, findings and evidence, implications/options, and limitations/next action. Distinguish the user's facts from assumptions and your assessment.",
    research: "For a substantial research answer use conclusion, scope/context, findings/evidence, source perspectives and material agreements or contradictions, limitations, and recommended next action, in that logical order. Omit inapplicable sections. Discovery requests still put actual results before extended interpretation. State what was covered and what remains unknown; no claim of comprehensive coverage from a small sample.",
    report: "Use a title and connected prose with descriptive headings. Start with an executive conclusion, then relevant scope/context, evidence/findings, perspectives or contradictions, implications, limitations and recommendation. Paragraphs are the default; lists/tables are permitted when specifically useful or requested. Do not fabricate missing sections.",
    "executive-brief": "Lead with the decision or recommendation, followed by key supporting facts, options/tradeoffs, material uncertainty, and one next action. Be brief and decision-oriented; avoid a long research wrapper.",
    "research-brief": "Give a short research brief: conclusion, strongest findings with citations, any material disagreement, and key limits. Use a few concise paragraphs or short sections. No report status/date/depth header block or duplicated source appendix; the source panel contains metadata. Respect a requested word limit.",
    "academic-paper": "Use the requested academic genre and connected prose with appropriate headings. Preserve methodology and uncertainty distinctions; never invent literature, citations, data, or results. Do not turn it into a generic executive bullet report.",
    "literature-review": "Use connected thematic synthesis, evidence quality/methodology, agreements and disagreements, and knowledge gaps. Cite only actual supplied sources and distinguish abstracts from full texts.",
    email: "Return the actual email in connected prose with a subject only if appropriate. No report headings, source appendix, scope or confidence boilerplate; requested edit notes are optional unless final-copy-only.",
    letter: "Return the actual letter in connected prose and its appropriate salutation/signoff. No analytical wrapper or extra report.",
    draft: "Deliver the requested artifact or edited text in its intended genre. Preserve protected text and supplied facts; no forced analytical report. Follow Human Touch's edit-versus-audit distinction and the user's requested notes.",
    json: "Return only valid JSON matching the user's requested schema: no Markdown fence, preamble, headings, citation cleanup markers, or appended notes. Do not invent fields or values; encode uncertainty within the requested schema where possible.",
    code: "Deliver the requested code/query in the requested format. If code-only, include no analytical wrapper. Preserve literal syntax, numeric arrays, URLs, and code examples; do not reinterpret them as citations.",
    table: "Deliver the requested table or comparison matrix. At most one brief supporting paragraph if needed; no duplicated prose restating every row. Keep unknown cells explicit. Do not invent rows to satisfy the requested count.",
    "numbered-list": `Use a numbered list${plan.requestedCount ? ` with at most ${plan.requestedCount} supported items` : ""}; respect the requested number and length, with no unrequested report wrapper.`,
    chronology: "Order dated events chronologically. Retain dates and source support; mark unknown dates rather than inventing a sequence. Do not present a publication date as an event date.",
    "source-digest": "Summarize the actual supplied sources individually, their perspective, review level, and contribution. Separate a source's claims from corroborated facts and your interpretation.",
    "current-news": `Give a concise scope/time-window line, then a numbered Current stories list with at most ${plan.requestedCount || 10} distinct supported stories. Include dates only when known. Add a short coverage limitation when relevant; source prominence is not popularity, consensus, or exhaustive coverage. Research time is not the event date. Never invent stories to reach the requested count.`,
    "short-summary": "Use at most two short paragraphs or sections; preserve the requested word/sentence limit. Answer the summary request without regenerating the source report.",
  };
  return `${common}${rules[plan.format]}${plan.exact ? "\nEXACT OUTPUT: Preserve the user's precise format; no extra headings, preamble, change notes, or follow-on suggestions unless explicitly requested." : ""}`;
}

const noticeText: Record<AssistantResponseMeta["notices"][number], string> = {
  "partial-research": "Public research returned some evidence, but coverage is incomplete. Review the source limitations below.",
  "research-unavailable": "Public research did not return usable evidence. Current external facts remain unverified.",
  "document-unavailable": "The PDF could not be prepared. Your answer and source links are still available.",
  "workspace-partial": "Some workspace records could not be loaded. This answer uses only the available context.",
  "analysis-incomplete": "The requested analysis is incomplete. Any available source evidence is retained below.",
  "unverified-citations": "Unsupported citation references were omitted; the affected claims still need verification.",
  "execution-claim": "The generated response claimed an action that this chat did not perform. That response was withheld.",
};
export function assistantResponseNotice(notice: AssistantResponseMeta["notices"][number]): string { return noticeText[notice]; }

// Saved browser data is untrusted. Keep only bounded, known metadata and fixed notices.
export function storedAssistantResponseMeta(value: unknown): AssistantResponseMeta | undefined {
  if (!value || typeof value !== "object") return;
  const v = value as Partial<AssistantResponseMeta>;
  if (v.version !== 1 || !ASSISTANT_RESPONSE_FORMATS.includes(v.format!) || !["initial", "continuation", "material-change", "new-inquiry"].includes(v.turn || "") || !Number.isFinite(Date.parse(v.generatedAt || ""))) return;
  if (!["not-requested", "available", "partial", "unavailable"].includes(v.research || "") || !["ready", "incomplete"].includes(v.answerStatus || "")) return;
  return { version: 1, format: v.format!, turn: v.turn!, generatedAt: new Date(v.generatedAt!).toISOString(), research: v.research!, answerStatus: v.answerStatus!, sourceCount: Math.max(0, Math.min(20, Math.trunc(Number(v.sourceCount) || 0))), notices: Array.isArray(v.notices) ? [...new Set(v.notices.filter(n => Object.hasOwn(noticeText, n)))].slice(0, 5) : [] };
}
