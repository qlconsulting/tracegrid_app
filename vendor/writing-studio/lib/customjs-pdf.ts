import "server-only";
import { documentIdFor, issueReportPdf } from "@/lib/tracegrid/report-pdf";
import { writingStudioPrint } from "@/lib/tracegrid/report-compose";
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

/**
 * Assistant PDFs are issued like every TraceGrid document (TraceGrid Report Standard, owner approval 2026-10-14): the
 * export template is printed on the server, locked against editing, certified when the signing certificate is configured
 * and fingerprinted. The name is kept for its callers; the third-party HTML-to-PDF service is no longer used.
 */
export async function customJsPdf(content: string, sources: GeneralChatScrapeSource[], issuedBy: string, report?: GovernedReportInput): Promise<Uint8Array> {
  const html = report ? documentExportHtml(report, { toolbar: false }) : assistantPdfHtml(content, sources);
  const title = report?.title?.trim() || content.trim().match(/^#\s+([^\n]+)/)?.[1].replace(/\*\*/g, "").trim() || "TraceGrid Assistant document";
  const documentId = await documentIdFor({ content, sources: sources.map(source => source.url), report: report ?? null });
  return (await issueReportPdf({ document: writingStudioPrint(html), filename: "executive-assistant", documentId, title, issuedBy }, "writing-studio")).pdf;
}
