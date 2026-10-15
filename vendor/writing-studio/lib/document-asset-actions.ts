"use server";
import { archiveDocumentFile, archiveReportDocument, type DocumentAssetResult } from "@/lib/tracegrid/writing-studio/document-assets";
import { requireAuth } from "@/lib/tracegrid/writing-studio/auth";
import { readAssistantDocument, type AssistantDocument } from "@/vendor/writing-studio/lib/assistant-documents";
import { storedEditableDocument } from "@/vendor/writing-studio/lib/assistant-document-draft";
import type { GovernedReportInput } from "@/vendor/writing-studio/lib/writing-report";

/** Keeps a PDF TraceGrid issued in Assets; any other file is refused (archiveDocumentFile). */
export async function archiveDocumentAssetAction(form: FormData): Promise<DocumentAssetResult> {
  const file = form.get("file");
  if (!(file instanceof File)) return { success: false, message: "The document file is missing." };
  return archiveDocumentFile({ file, title: String(form.get("title") || file.name), source: String(form.get("source") || "Document export") });
}

/** Keeps a document's content in the saved documents list; no rendering of it is stored. */
export async function archiveReportAssetAction(input: { report: GovernedReportInput }): Promise<DocumentAssetResult> {
  const valid = storedEditableDocument({ id: "asset-validation", origin: "assistant", updatedAt: new Date().toISOString(), report: input?.report });
  if (!valid) return { success: false, message: "The document could not be saved to Assets. Check its title and content." };
  return archiveReportDocument(input.report);
}

export async function archiveAssistantPdfAction(document: AssistantDocument): Promise<DocumentAssetResult> {
  try {
    const user = await requireAuth();
    let bytes: Uint8Array<ArrayBuffer>;
    if (document.base64) {
      if (document.base64.length > 14_000_000) throw Error("Document too large");
      bytes = new Uint8Array(Buffer.from(document.base64, "base64"));
      if (Buffer.from(bytes.subarray(0, 5)).toString() !== "%PDF-") throw Error("Invalid PDF");
    } else {
      const url = new URL(document.url, "https://workspace.invalid");
      if (url.origin !== "https://workspace.invalid" || url.pathname !== "/api/assistant-document") throw Error("Invalid document reference");
      bytes = new Uint8Array((await readAssistantDocument(url.searchParams.get("ref") || "", user.id)).bytes);
    }
    return archiveDocumentFile({ file: new File([bytes], document.name, { type: "application/pdf" }), title: document.name.replace(/\.pdf$/i, ""), source: "TraceGrid Assistant PDF" });
  } catch { return { success: false, message: "The PDF could not be saved to Assets. Download it to keep a local copy, then retry." }; }
}
