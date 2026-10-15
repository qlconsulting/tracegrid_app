"use client";
import { useEffect, useState } from "react";
import type { AssistantDocument } from "@/vendor/writing-studio/lib/assistant-documents";
import { archiveAssistantPdfAction } from "@/vendor/writing-studio/lib/document-asset-actions";
import { downloadDocumentWithArchive } from "@/vendor/writing-studio/lib/document-asset-client";
import { EmailReport } from "@/components/tracegrid/EmailReport";
import type { ReportPdf } from "@/lib/tracegrid/report-file";
import { toast } from "sonner";

export function ChatDocumentDownload({ document }: { document: AssistantDocument }) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(document.assetSaved);
  useEffect(() => {
    let active = true;
    setSaved(document.assetSaved);
    // Every document, a deck included, is a protected PDF TraceGrid issued; Assets keep it exactly as issued.
    if (document.assetSaved !== true) void archiveAssistantPdfAction(document).then(result => { if (active) setSaved(result.success && ["saved", "existing"].includes(result.status)); }).catch(() => { if (active) setSaved(false); });
    return () => { active = false; };
  }, [document]);
  /** The PDF exactly as TraceGrid issued it to this chat. */
  async function issued(): Promise<Blob> {
    if (document.base64) return new Blob([Uint8Array.from(atob(document.base64), character => character.charCodeAt(0))], { type: document.mimeType });
    const response = await fetch(document.url, { cache: "no-store" });
    if (!response.ok) throw Error("Unavailable");
    return response.blob();
  }
  async function download() {
    setBusy(true);
    try {
      const blob = await issued();
      setSaved(await downloadDocumentWithArchive(blob, document.name, document.name.replace(/\.pdf$/i, ""), document.slideCount ? "TraceGrid Assistant presentation" : "TraceGrid Assistant PDF"));
    } catch { toast.error("This file could not be downloaded. Reopen the document to try again."); }
    finally { setBusy(false); }
  }
  // Email a copy (owner request, 2026-10-15): the server checks the file is the one TraceGrid issued, then emails it.
  const emailed = async (): Promise<ReportPdf> => {
    try { return { blob: await issued(), filename: document.name, documentId: "", title: document.name.replace(/\.pdf$/i, ""), signed: false }; }
    catch { throw new Error("This file is no longer available. Reopen the document to try again."); }
  };
  return <div><div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" disabled={busy} className="inline-flex min-h-10 items-center rounded-lg border border-[#332b45] px-3 text-xs font-medium text-[#a78bfa] hover:border-[#a78bfa] disabled:opacity-50" onClick={() => void download()}>{busy ? "Preparing download…" : "Download PDF"}</button><EmailReport prepare={emailed} buttonClassName="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#332b45] px-3 text-xs font-medium text-[#a78bfa] hover:border-[#a78bfa] disabled:opacity-50" /></div>{saved === false && <p role="status" className="mt-2 text-xs text-[#FFD7DE]">Not saved to Assets yet. Downloading will retry the save.</p>}</div>;
}
