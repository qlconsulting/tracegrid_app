import "server-only";
import { randomUUID } from "node:crypto";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import { callPlutusDocTool } from "@/vendor/writing-studio/lib/plutusdoc";
import type { EditableAssistantDocument } from "@/vendor/writing-studio/lib/assistant-document-draft";
const converter = new TurndownService({ headingStyle: "atx", bulletListMarker: "-" });
converter.use(gfm);
converter.remove(["script", "style", "iframe", "form", "input", "button", "img"]);
const obj = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const text = (v: unknown) => typeof v === "string" ? v.trim() : "";
function markdown(value: string): string { return (/<\/?(?:p|div|h[1-6]|table|ul|ol|li|br|strong|span)\b/i.test(value) ? converter.turndown(value) : value).replace(/\bPlutusDoc\b/gi, "Document Workspace").trim(); }
function roots(value: unknown): Record<string, unknown>[] {
  const queue = [obj(value)], found: Record<string, unknown>[] = [];
  while (queue.length && found.length < 24) { const root = queue.shift()!; if (found.includes(root)) continue; found.push(root); for (const key of ["data", "result", "document", "output", "structuredContent"]) if (root[key] && typeof root[key] === "object") queue.push(obj(root[key])); }
  return found;
}
function blockText(value: unknown, depth = 0): string {
  if (depth > 12) return "";
  if (typeof value === "string") return markdown(value);
  if (Array.isArray(value)) return value.map(v => blockText(v, depth + 1)).filter(Boolean).join("\n\n");
  const block = obj(value), own = text(block.markdown) || text(block.html) || text(block.text);
  const content = own ? markdown(own) : blockText(block.content ?? block.children ?? block.data, depth + 1);
  const heading = text(block.heading) || text(block.title);
  if (/heading/i.test(text(block.type))) return `${"#".repeat(Math.max(1, Math.min(6, Number(obj(block.attrs).level) || 2)))} ${content || heading}`;
  return [heading && `## ${heading}`, content].filter(Boolean).join("\n\n");
}
export function extractWorkspaceDocument(value: unknown, fallbackTitle = "Executive document"): EditableAssistantDocument | undefined {
  const found = roots(value);
  const id = found.map(root => text(root.documentId) || text(root.document_id) || text(root.id)).find(v => /^[0-9a-f-]{36}$/i.test(v));
  const title = found.map(root => text(root.title) || text(root.name)).find(Boolean) || fallbackTitle;
  let content = "", partial = found.some(root => root.partial === true || root.truncated === true || root.contentTruncated === true);
  for (const root of found) for (const key of ["contentMarkdown", "content_markdown", "markdownContent", "markdown", "contentHtml", "content_html", "html", "body", "content", "blocks"]) { if (root[key]) { const candidate = blockText(root[key]); if (candidate.length > content.length) content = candidate; } }
  if (!content) {
    for (const root of found) {
      const summary = text(root.contentSummary) || text(root.content_summary), blocks = root.blockSummaries ?? root.block_summaries;
      const candidate = [summary, Array.isArray(blocks) ? blocks.map(v => { const b = obj(v); return [text(b.title) || text(b.heading), text(b.summary) || text(b.text)].filter(Boolean).join("\n"); }).filter(Boolean).join("\n\n") : ""].filter(Boolean).join("\n\n");
      if (candidate.length > content.length) content = candidate;
    }
    partial = Boolean(content);
  }
  if (!content) return;
  if (content.length > 60000) { content = content.slice(0, 60000); partial = true; }
  return { id: randomUUID(), origin: "document-workspace", remoteDocumentId: id, partial, updatedAt: new Date().toISOString(), report: { title: title.slice(0, 300), content: markdown(content), eyebrow: "TraceGrid | Intelligence Information Report", ...(partial ? { subtitle: "Partial working copy from the available document content. Review the original for complete content." } : {}) } };
}
export async function workspaceDocumentFromResult(input: { value: unknown; userId: string; embedded: boolean; title?: string }): Promise<EditableAssistantDocument | undefined> {
  const initial = extractWorkspaceDocument(input.value, input.title);
  if (initial && !initial.partial) return initial;
  const remoteDocumentId = initial?.remoteDocumentId || roots(input.value).map(root => text(root.documentId) || text(root.document_id) || text(root.id)).find(id => /^[0-9a-f-]{36}$/i.test(id));
  if (!remoteDocumentId) return initial;
  try { const result = await callPlutusDocTool({ userId: input.userId, embedded: input.embedded, tool: "document_get_document", arguments: { documentId: remoteDocumentId } }); const document = extractWorkspaceDocument(result, input.title); return document ? { ...document, remoteDocumentId } : initial; }
  catch { return initial; } // Never repeat a successful create when its follow-up read fails.
}
