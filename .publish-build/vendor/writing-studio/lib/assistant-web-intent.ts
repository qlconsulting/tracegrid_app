export type AssistantWebIntent = { kind: "images" | "videos" | "audio" | "code" | "extract" | "read"; primary: boolean; pdf: boolean };
export function assistantWebIntent(question: string): AssistantWebIntent {
  const current = question.split(/\n\nConversation topic and constraints:/)[0];
  const media = /\b(?:extract|scrape|collect|download|show|retrieve|get|find|pull|grab|main|lead|hero|featured)\b/i.test(current)
    && !/\b(?:transcri(?:be|pts?|ption)|captions?|subtitles?|statistics?|metrics?|engagement|sponsors?)\b/i.test(current);
  const kind = /\b(?:extract|scrape|copy|clone|rebuild|port)\b/i.test(current) && /\b(?:code|html|css|jsx|vue|tailwind|component)\b/i.test(current) ? "code"
    : media && /\b(?:audio|podcasts?|sound files?)\b/i.test(current) ? "audio"
    : media && /\b(?:images?|photos?|pictures?|logos?)\b/i.test(current) ? "images"
    : media && /\bvideos?\b/i.test(current) ? "videos"
    : /\b(?:extract|scrape|pull|collect)\b/i.test(current) || /\b(?:summari[sz]e|read|review)\b[\s\S]*\b(?:website|homepage|webpage)\b/i.test(current) ? "extract" : "read";
  return { kind, primary: /\b(?:main|lead|hero|featured|primary)\b/i.test(current), pdf: !/^\s*(?:how (?:do|can|should)|explain how|what is)\b/i.test(current) && /\bpdf\b/i.test(current) && /\b(?:make|create|generate|produce|download|export|give|save|prepare|turn|convert|as|into)\b/i.test(current) };
}

export function compactSourceExcerpt(value: string, max = 220): string {
  return value.replace(/\[PARTIAL_PAGE_STATE[^\]]*\]/g, "").replace(/\[(?:link|image|img)[^\]]*\]/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ").trim().slice(0, max);
}
