"use client";
import { useEffect, useState } from "react";
import type { AssistantDocument } from "@/vendor/writing-studio/lib/assistant-documents";
import { archiveAssistantPdfAction, archiveDocumentAssetAction } from "@/vendor/writing-studio/lib/document-asset-actions";
import { POWERPOINT_MIME } from "@/vendor/writing-studio/lib/presentation-designs";
import { downloadDocumentWithArchive } from "@/vendor/writing-studio/lib/document-asset-client";
import { toast } from "sonner";

export function ChatDocumentDownload({ document }: { document: AssistantDocument }) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(document.assetSaved);
  useEffect(() => {
    let active = true;
    setSaved(document.assetSaved);
    if (document.assetSaved !== true) {
      const archive = async () => {
        if (document.mimeType !== POWERPOINT_MIME) return archiveAssistantPdfAction(document);
        if (!document.base64) throw new Error("Missing presentation");
        const form = new FormData();
        form.set("file", new File([Uint8Array.from(atob(document.base64), character => character.charCodeAt(0))], document.name, { type: POWERPOINT_MIME }));
        form.set("title", document.name.replace(/\.pptx$/i, "")); form.set("source", "TraceGrid Assistant presentation");
        return archiveDocumentAssetAction(form);
      };
      void archive().then(result => { if (active) setSaved(result.success && ["saved", "existing"].includes(result.status)); }).catch(() => { if (active) setSaved(false); });
    }
    return () => { active = false; };
  }, [document]);
  async function download() {
    setBusy(true);
    try {
      let blob: Blob;
      if (document.base64) blob = new Blob([Uint8Array.from(atob(document.base64), character => character.charCodeAt(0))], { type: document.mimeType });
      else {
        const response = await fetch(document.url, { cache: "no-store" });
        if (!response.ok) throw Error("Unavailable");
        blob = await response.blob();
      }
      setSaved(await downloadDocumentWithArchive(blob, document.name, document.name.replace(/\.(?:pdf|pptx)$/i, ""), document.mimeType === POWERPOINT_MIME ? "TraceGrid Assistant presentation" : "TraceGrid Assistant PDF"));
    } catch { toast.error("This file could not be downloaded. Reopen the document to try again."); }
    finally { setBusy(false); }
  }
  return <div><button type="button" disabled={busy} className="mt-3 inline-flex min-h-10 items-center rounded-lg border border-[#332b45] px-3 text-xs font-medium text-[#a78bfa] hover:border-[#a78bfa] disabled:opacity-50" onClick={() => void download()}>{busy ? "Preparing download…" : document.mimeType === POWERPOINT_MIME ? "Download PowerPoint" : "Download PDF"}</button>{saved === false && <p role="status" className="mt-2 text-xs text-[#FFD7DE]">Not saved to Assets yet. Downloading will retry the save.</p>}</div>;
}
