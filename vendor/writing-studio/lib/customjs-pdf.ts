import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import "server-only";
import { documentExportHtml } from "@/vendor/writing-studio/lib/document-export";
import { publicResearchUrl } from "@/vendor/writing-studio/lib/assistant-public-url";
import type { GeneralChatScrapeSource } from "@/vendor/writing-studio/lib/general-chat-tools";
import type { GovernedReportInput } from "@/vendor/writing-studio/lib/writing-report";

function pdfSafeHtml(html: string): string {
  // The rendering service interprets template braces in body text. Keep them literal.
  return html.replace(/(<body[^>]*>)([\s\S]*?)(<\/body>)/, (_match, open: string, body: string, close: string) => `${open}${body.replaceAll("{", "&#123;").replaceAll("}", "&#125;")}${close}`);
}
export function assistantPdfHtml(content: string, sources: GeneralChatScrapeSource[]): string {
  const title = content.trim().match(/^#\s+([^\n]+)/)?.[1].replace(/\*\*/g, "").trim() || "TraceGrid Assistant document";
  const links = sources.filter(source => publicResearchUrl(source.url)).map(source => `[${source.title.replace(/[\[\]\n]/g, " ")}](${publicResearchUrl(source.url)})`);
  return pdfSafeHtml(documentExportHtml({ title, content: `${content}${links.length ? `\n\n## Sources\n\n${links.map(link => `- ${link}`).join("\n")}` : ""}`, eyebrow: "TraceGrid | Intelligence Information Report" }, { toolbar: false }));
}

export async function customJsPdf(content: string, sources: GeneralChatScrapeSource[], report?: GovernedReportInput): Promise<Uint8Array> {
  const key = process.env.CUSTOM_JS_API_KEY?.trim(); if (!key) throw new Error("PDF_CONNECTION_UNAVAILABLE");
  const html = report ? pdfSafeHtml(documentExportHtml(report, { toolbar: false })) : assistantPdfHtml(content, sources);
  const response = await fetch("https://e.customjs.io/html2pdf", { method: "POST", headers: { "x-api-key": key, "Content-Type": "application/json", Accept: "application/pdf" },
    body: JSON.stringify({ input: { html, config: { pdfWidthMm: 215.9, pdfHeightMm: 279.4 } } }),
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(45000) });
  if (!response.ok || !response.body) throw new Error("PDF_RENDER_UNAVAILABLE");
  const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 2_000_000) throw new Error("PDF_TOO_LARGE"); chunks.push(value); } } finally { await reader.cancel(); }
  const bytes = Buffer.concat(chunks); if (bytes.subarray(0, 5).toString() !== "%PDF-") throw new Error("PDF_RESPONSE_INVALID");
  return new Uint8Array(bytes);
}
