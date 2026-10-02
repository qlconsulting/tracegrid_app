"use server";

import { createHash } from "node:crypto";
import { requireAuth } from "@/lib/tracegrid/writing-studio/auth";
import { workspaceDocumentFromResult } from "@/vendor/writing-studio/lib/plutusdoc-document";
import { completeDocumentPictures } from "@/vendor/writing-studio/lib/document-picture-generation";
import { archiveReportDocument } from "@/lib/tracegrid/writing-studio/document-assets";
import { governAssistantToolDocument } from "@/vendor/writing-studio/lib/assistant-document-governance";
import type { GeneralChatPersona } from "@/vendor/writing-studio/lib/general-chat-tools";
import { isManagedMcpAdministrator } from "@/lib/tracegrid/writing-studio/managed-mcp-connections";
import {
  callPlutusDocTool,
  completePlutusDocConnection,
  createPlutusDocAuthorizationLaunch,
  disconnectPlutusDoc,
  getPlutusDocConnectionStatus,
  openPlutusDocAction,
  plutusDocNeedsReconnect,
  verifyPlutusDocConnection,
} from "@/vendor/writing-studio/lib/plutusdoc";
import type {
  ExecutiveAssistantActionResult,
  PlutusDocBeginResult,
  PlutusDocCompleteResult,
  PlutusDocConnectionResult,
  PlutusDocToolName,
} from "@/vendor/writing-studio/lib/plutusdoc-types";

const actionAttempts = new Map<string, number>();

function pruneAttempts(now = Date.now()) {
  for (const [key, expiresAt] of actionAttempts) if (expiresAt <= now) actionAttempts.delete(key);
}

function text(value: unknown, maximum = 500): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, maximum) : "";
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function roots(value: unknown): Record<string, unknown>[] {
  const output: Record<string, unknown>[] = [];
  const add = (candidate: unknown) => { const item = record(candidate); if (Object.keys(item).length && !output.includes(item)) output.push(item); };
  add(value);
  for (const root of [...output]) for (const key of ["data", "result", "document", "booking", "meeting", "output"]) add(root[key]);
  return output.slice(0, 12);
}

function first(rootsValue: Record<string, unknown>[], keys: string[]): string {
  for (const root of rootsValue) for (const key of keys) { const value = text(root[key]); if (value) return value; }
  return "";
}

function actionResultContent(tool: PlutusDocToolName, value: unknown): string {
  const found = roots(value);
  const title = first(found, ["title", "name", "meetingTitle", "meeting_title"]);
  const status = first(found, ["status", "state"]);
  const message = first(found, ["message", "summary"]);
  const details = [title && `**${title}**`, status && `Status: ${status}`, message].filter(Boolean).join("\n\n");
  const defaults: Partial<Record<PlutusDocToolName, string>> = {
    document_create_document: "The document draft was created.",
    document_send_document: "The document was sent.",
    document_send_reminder: "The reminder was sent.",
    calendar_sync_google_events: "Calendar availability was synchronized.",
    calendar_create_internal_meeting: "The meeting was created.",
    calendar_cancel_booking: "The booking was cancelled.",
    calendar_send_reschedule_email: "The reschedule email was sent.",
    calendar_add_booking_attendees: "The attendees were added.",
    calendar_create_google_event_for_booking: "The calendar event was created.",
  };
  return [defaults[tool] || "The action completed.", details].filter(Boolean).join("\n\n").replace(/\bPlutusDoc\b/gi, "the document workspace");
}

export async function getDocumentWorkspaceConnectionAction(input: { embedded?: boolean } = {}): Promise<PlutusDocConnectionResult> {
  try {
    const user = await requireAuth();
    return { success: true, status: await getPlutusDocConnectionStatus(user.id, user.email) };
  } catch { return { success: false, message: "Document Workspace connection status is unavailable right now." }; }
}

export async function beginDocumentWorkspaceAuthorizationAction(input: { origin: string; embedded?: boolean }): Promise<PlutusDocBeginResult> {
  try {
    const user = await requireAuth();
    if (!(await isManagedMcpAdministrator(user.email))) throw new Error("ADMIN_REQUIRED");
    const launch = await createPlutusDocAuthorizationLaunch(user.id, input.origin, input.embedded === true);
    return { success: true, authorizationPath: `/auth/document-workspace/connect?launch=${encodeURIComponent(launch)}` };
  } catch { return { success: false, message: "Document Workspace authorization could not be started." }; }
}

export async function completeDocumentWorkspaceAuthorizationAction(input: { relay: string; embedded?: boolean }): Promise<PlutusDocCompleteResult> {
  try {
    const user = await requireAuth();
    const embedded = input.embedded === true;
    await completePlutusDocConnection(user.id, user.email, input.relay, embedded);
    const verification = await verifyPlutusDocConnection(user.id, embedded);
    return { success: true, verification };
  } catch { return { success: false, message: "Authorization completed, but read-only document access could not be verified." }; }
}

export async function disconnectDocumentWorkspaceAction(): Promise<{ success: boolean; message?: string }> {
  try { const user = await requireAuth(); await disconnectPlutusDoc(user.email); return { success: true }; }
  catch { return { success: false, message: "The managed Document Workspace connection could not be disconnected." }; }
}

type ConfirmDocumentInput = { token: string; confirmed: boolean; embedded?: boolean; persona?: GeneralChatPersona; writingStudio?: boolean; profileContextToken?: string };
export async function confirmExecutiveAssistantAction(input: ConfirmDocumentInput): Promise<ExecutiveAssistantActionResult> {
  const profile = await import("@/vendor/writing-studio/lib/client-profile-context").catch(() => null);
  if (!profile?.withProfileSession) return confirmDocumentWithProfile(input);
  return profile.withProfileSession({ token: input.profileContextToken, agent: input.persona === "academic" ? "academic" : input.persona === "social" ? "social" : "report", question: "Refine the confirmed document", existingThread: true }, () => confirmDocumentWithProfile(input));
}
async function confirmDocumentWithProfile(input: ConfirmDocumentInput): Promise<ExecutiveAssistantActionResult> {
  if (input.confirmed !== true || typeof input.token !== "string" || input.token.length > 64_000) return { success: false, message: "Review and confirm this action before it runs." };
  try {
    const user = await requireAuth();
    const action = await openPlutusDocAction(user.id, input.token);
    const key = createHash("sha256").update(input.token).digest("hex");
    pruneAttempts();
    if (actionAttempts.has(key)) return { success: false, message: "This action was already submitted. Check the document workspace before trying another action." };
    actionAttempts.set(key, action.expiresAt);
    try {
      const result = await callPlutusDocTool({ userId: user.id, embedded: input.embedded === true, tool: action.tool, arguments: action.arguments });
      if (action.tool === "document_create_document") {
        const returnedDocument = await workspaceDocumentFromResult({ value: result, userId: user.id, embedded: input.embedded === true, title: text(action.arguments.title, 300) });
        const persona = input.persona === "business" || input.persona === "social" || input.persona === "academic" ? input.persona : "general";
        let editableDocument;
        try { editableDocument = returnedDocument ? await governAssistantToolDocument({ ...returnedDocument, report: { ...returnedDocument.report, sources: [...new Set([...(returnedDocument.report.sources || []), ...(action.documentSources || [])])] } }, persona, input.writingStudio === true) : undefined; }
        catch { return { success: true, content: "The draft was created, but its required editorial review could not finish. Ask me to open it again; there is no need to recreate it." }; }
        if (editableDocument && action.documentPictureRequest) {
          editableDocument = await completeDocumentPictures({ ...editableDocument, id: action.documentPictureRequest.documentId, report: { ...editableDocument.report, appearance: action.documentPictureRequest.appearance } }, { enabled: action.documentPictureRequest.appearance.includePictures === true, userId: user.id, persona });
          editableDocument.assetSaved = (await archiveReportDocument(editableDocument.report)).success;
        }
        return { success: true, content: editableDocument ? editableDocument.partial ? "The draft was created. The available summary is ready in the editor; full content could not be retrieved." : "Your document is ready. Open the editor to review, edit, or continue with TraceGrid Assistant." : "The draft was created, but its editable content could not be retrieved. Ask me to open it again; there is no need to create it again.", editableDocument };
      }
      return { success: true, content: actionResultContent(action.tool, result) };
    } catch (error) {
      if (plutusDocNeedsReconnect(error)) actionAttempts.delete(key);
      throw error;
    }
  } catch (error) {
    return { success: false, message: plutusDocNeedsReconnect(error) ? "Document Workspace needs administrator reauthorization before this action can run." : "The action could not be confirmed. Check the destination before preparing another attempt." };
  }
}
