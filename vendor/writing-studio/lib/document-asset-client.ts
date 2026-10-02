"use client";
import { useEffect } from "react";
import { toast } from "sonner";
import { archiveDocumentAssetAction, archiveReportAssetAction } from "@/vendor/writing-studio/lib/document-asset-actions";
import type { GovernedReportInput } from "@/vendor/writing-studio/lib/writing-report";

export async function archiveBrowserDocument(blob: Blob, filename: string, title: string, source = "Document export"): Promise<boolean> {
  try {
    const form = new FormData();
    form.set("file", new File([blob], filename, { type: blob.type })); form.set("title", title.slice(0, 300)); form.set("source", source);
    const result = await archiveDocumentAssetAction(form);
    if (result.success === false) throw Error(result.message);
    if (result.status === "deleted") { toast.message("This version was previously removed from Assets; it has not been recreated."); return false; }
    return true;
  } catch {
    toast.error("The document could not be saved to Assets. Your download or working copy is still available.", { action: { label: "Retry save", onClick: () => { void archiveBrowserDocument(blob, filename, title, source); } } });
    return false;
  }
}

export async function archiveBrowserReport(report: GovernedReportInput, variant: "writing" | "research"): Promise<boolean> {
  if (!report.content.trim()) return true;
  try {
    const result = await archiveReportAssetAction({ report, variant });
    if (result.success === false) throw Error(result.message);
    if (result.status === "deleted") { toast.message("This version was previously removed from Assets; it has not been recreated."); return false; }
    return true;
  } catch {
    toast.error("Your document is available, but saving it to Assets failed.", { action: { label: "Retry save", onClick: () => { void archiveBrowserReport(report, variant); } } });
    return false;
  }
}

// Archive completed/opened source documents. Keystrokes stay in the working
// copy; Save, Close and Export archive the current edited version explicitly.
export function useArchiveReportOnOpen(open: boolean, report: GovernedReportInput, variant: "writing" | "research") {
  const snapshot = JSON.stringify(report);
  useEffect(() => {
    if (open) void archiveBrowserReport(JSON.parse(snapshot), variant);
  }, [open, snapshot, variant]);
}

export async function downloadDocumentWithArchive(blob: Blob, filename: string, title: string, source = "Document export"): Promise<boolean> {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a"); link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return archiveBrowserDocument(blob, filename, title, source);
}
