import { requireAuth } from "@/lib/tracegrid/writing-studio/auth";
import { archiveDocumentFile } from "@/lib/tracegrid/writing-studio/document-assets";
import { readAssistantDocument } from "@/vendor/writing-studio/lib/assistant-documents";

export const runtime = "nodejs";
export async function GET(request: Request): Promise<Response> {
  try {
    const user = await requireAuth();
    const { bytes, name } = await readAssistantDocument(new URL(request.url).searchParams.get("ref") || "", user.id);
    const asset = await archiveDocumentFile({ file: new File([new Uint8Array(bytes)], name, { type: "application/pdf" }), title: name.replace(/\.pdf$/i, ""), source: "TraceGrid Assistant PDF download" });
    return new Response(bytes as BodyInit, { headers: {
      "X-Document-Asset-Saved": String(asset.success),
      "Content-Type": "application/pdf", "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin",
    } });
  } catch { return new Response("This download is unavailable or has expired.", { status: 404, headers: { "Cache-Control": "private, no-store" } }); }
}
