import { publicResearchUrl } from "@/vendor/writing-studio/lib/assistant-public-url";
import type { ExtractedWebAsset } from "@/vendor/writing-studio/lib/general-chat-tools";
import type { AssistantDocument } from "@/vendor/writing-studio/lib/assistant-documents";
import { POWERPOINT_MIME } from "@/vendor/writing-studio/lib/presentation-designs";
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
  if (v.mimeType === POWERPOINT_MIME) {
    if (typeof v.base64 !== "string" || v.base64.length > 2_700_000 || !/^UEsDB[A-Za-z0-9+/]*={0,2}$/.test(v.base64)) return;
    const name = typeof v.name === "string" && /^[a-zA-Z0-9._ -]{1,100}\.pptx$/.test(v.name) ? v.name : "executive-presentation.pptx";
    return { name, url: "", mimeType: POWERPOINT_MIME, base64: v.base64, assetSaved: v.assetSaved === true, ...(typeof v.slideCount === "number" && Number.isInteger(v.slideCount) && v.slideCount >= 3 && v.slideCount <= 15 ? { slideCount: v.slideCount } : {}) };
  }
  if (v.mimeType !== "application/pdf") return;
  if (typeof v.base64 === "string" && v.base64.length <= 2_700_000 && /^JVBERi0[A-Za-z0-9+/]*={0,2}$/.test(v.base64)) return { name: "executive-assistant.pdf", url: "", mimeType: "application/pdf", base64: v.base64 };
  if (typeof v.url !== "string" || !/^\/api\/assistant-document\?ref=[A-Za-z0-9_-]{40,16000}$/.test(v.url)) return;
  return { name: "research-summary.pdf", url: v.url, mimeType: "application/pdf" };
}
