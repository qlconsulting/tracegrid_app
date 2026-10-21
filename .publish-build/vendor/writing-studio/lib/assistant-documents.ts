import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import "server-only";
import { archiveDocumentFile } from "@/lib/tracegrid/writing-studio/document-assets";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { customJsPdf } from "@/vendor/writing-studio/lib/customjs-pdf";
import type { GeneralChatScrapeSource } from "@/vendor/writing-studio/lib/general-chat-tools";
import type { GovernedReportInput } from "@/vendor/writing-studio/lib/writing-report";

/** A document the assistant made: always a protected PDF TraceGrid issued (a deck carries its slide count). */
export type AssistantDocument = { name: string; url: string; mimeType: "application/pdf"; base64?: string; assetSaved?: boolean; slideCount?: number };
function key() {
  const token = process.env.TEABLE_APP_TOKEN; if (!token) throw new Error("DOCUMENT_UNAVAILABLE");
  return createHash("sha256").update(`assistant-document:${process.env.TEABLE_APP_ID}:${token}`).digest();
}
function providerFileUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password
    && ((u.hostname === "firebasestorage.googleapis.com" && u.pathname.startsWith("/v0/b/rtrvr-extension-functions.firebasestorage.app/o/"))
      || (u.hostname === "storage.googleapis.com" && u.pathname.startsWith("/rtrvr-extension-functions.firebasestorage.app/"))) ? u.href : ""; } catch { return ""; }
}
export function documentReference(url: string, userId: string, name: string): AssistantDocument {
  if (!providerFileUrl(url) || !userId || userId === "anonymous") throw new Error("DOCUMENT_UNAVAILABLE");
  const iv = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const payload = Buffer.from(JSON.stringify({ url, userId, name, expires: Date.now() + 5 * 60 * 60 * 1000 }));
  const bytes = Buffer.concat([cipher.update(payload), cipher.final()]);
  const ref = Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString("base64url");
  return { name, mimeType: "application/pdf", url: `/api/assistant-document?ref=${ref}` };
}
export async function readAssistantDocument(ref: string, userId: string): Promise<{ bytes: Uint8Array; name: string }> {
  if (!ref || ref.length > 16000) throw new Error("DOCUMENT_UNAVAILABLE");
  const raw = Buffer.from(ref, "base64url"); const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12)); decipher.setAuthTag(raw.subarray(12, 28));
  const data = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString());
  if (data.userId !== userId || data.expires < Date.now() || !providerFileUrl(data.url)) throw new Error("DOCUMENT_UNAVAILABLE");
  const response = await fetch(data.url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000) });
  if (!response.ok || !response.body) throw new Error("DOCUMENT_UNAVAILABLE");
  const chunks: Uint8Array[] = []; let size = 0; const reader = response.body.getReader();
  try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 10_000_000) throw new Error("DOCUMENT_TOO_LARGE"); chunks.push(value); } } finally { await reader.cancel(); }
  const bytes = Buffer.concat(chunks); if (bytes.subarray(0, 5).toString() !== "%PDF-") throw new Error("DOCUMENT_UNAVAILABLE");
  return { bytes: new Uint8Array(bytes), name: String(data.name).replace(/[^a-zA-Z0-9._ -]/g, "").slice(0, 100) || "research-summary.pdf" };
}

export async function createAssistantPdf(sources: GeneralChatScrapeSource[], publicAnswer: string, userId: string, options: { allowPublicFallback?: boolean; report?: GovernedReportInput } = {}): Promise<AssistantDocument> {
  if (!userId || userId === "anonymous") throw new Error("DOCUMENT_UNAVAILABLE");
  const content = publicAnswer || sources.map(s => `${s.title}\n\n${s.content.slice(0, 5000)}`).join("\n\n").slice(0, 20000);
  if (!content.trim()) throw new Error("DOCUMENT_UNAVAILABLE");
  // All newly created PDFs use the exact export template. An alternate prose-to-PDF
  // tool cannot guarantee appearance/toggle fidelity, so it must not substitute output.
  const bytes = await customJsPdf(content, sources, userId, options.report);
  const asset = await archiveDocumentFile({ file: new File([new Uint8Array(bytes)], "executive-assistant.pdf", { type: "application/pdf" }), title: options.report?.title || "TraceGrid Assistant document", source: "TraceGrid Assistant PDF" });
  return { name: "executive-assistant.pdf", mimeType: "application/pdf", url: "", base64: Buffer.from(bytes).toString("base64"), assetSaved: asset.success };
}
