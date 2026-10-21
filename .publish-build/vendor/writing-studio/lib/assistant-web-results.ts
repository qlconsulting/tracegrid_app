import { publicResearchUrl } from "@/vendor/writing-studio/lib/assistant-public-url";
import type { ExtractedWebAsset } from "@/vendor/writing-studio/lib/general-chat-tools";
import type { AssistantDocument } from "@/vendor/writing-studio/lib/assistant-documents";
export function storedExtractedAssets(value: unknown, sourceUrl: string): ExtractedWebAsset[] {
  if (!Array.isArray(value) || !publicResearchUrl(sourceUrl)) return [];
  return value.slice(0, 8).flatMap(item => {
    if (!item || typeof item !== "object" || !["image", "video", "audio"].includes(item.kind) || typeof item.url !== "string") return [];
    const url = publicResearchUrl(item.url); if (!url) return [];
    return [{ url, kind: item.kind, sourceUrl, alt: typeof item.alt === "string" ? item.alt.slice(0, 300) : "", position: typeof item.position === "string" ? item.position.slice(0, 200) : undefined }];
  });
}
export function storedAssistantDocument(value: unknown): AssistantDocument | undefined {
  if (!value || typeof value !== "object") return;
  const v = value as Partial<AssistantDocument>;
  // Documents are protected PDFs only; a file of any other kind kept in an earlier conversation is not offered.
  if (v.mimeType !== "application/pdf") return;
  if (typeof v.base64 === "string" && v.base64.length <= 2_700_000 && /^JVBERi0[A-Za-z0-9+/]*={0,2}$/.test(v.base64)) {
    // A deck keeps its name and slide count; any other assistant PDF its usual name.
    const deck = typeof v.slideCount === "number" && Number.isInteger(v.slideCount) && v.slideCount >= 3 && v.slideCount <= 15;
    const name = deck && typeof v.name === "string" && /^[a-zA-Z0-9._ -]{1,100}\.pdf$/.test(v.name) ? v.name : "executive-assistant.pdf";
    return { name, url: "", mimeType: "application/pdf", base64: v.base64, ...(deck ? { slideCount: v.slideCount } : {}) };
  }
  if (typeof v.url !== "string" || !/^\/api\/assistant-document\?ref=[A-Za-z0-9_-]{40,16000}$/.test(v.url)) return;
  return { name: "research-summary.pdf", url: v.url, mimeType: "application/pdf" };
}
