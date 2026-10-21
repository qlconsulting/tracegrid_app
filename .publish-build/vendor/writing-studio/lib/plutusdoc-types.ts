import type { EditableAssistantDocument } from "@/vendor/writing-studio/lib/assistant-document-draft";
export const PLUTUSDOC_TOOL_NAMES = [
  "document_list_documents",
  "document_get_document",
  "document_create_document",
  "document_list_message_placeholders",
  "document_get_analytics_summary",
  "document_send_document",
  "document_get_send_readiness",
  "document_get_reminder_settings",
  "document_send_reminder",
  "document_list_contacts",
  "workspace_list",
  "team_get_workspace",
  "calendar_get_settings",
  "calendar_sync_google_events",
  "calendar_create_internal_meeting",
  "calendar_cancel_booking",
  "calendar_send_reschedule_email",
  "calendar_add_booking_attendees",
  "calendar_create_google_event_for_booking",
] as const;

export type PlutusDocToolName = (typeof PLUTUSDOC_TOOL_NAMES)[number];

export type PlutusDocConnectionStatus = {
  connected: boolean;
  state: "connected" | "disconnected" | "unavailable";
  scopes: string[];
  managed: true;
  canManage: boolean;
};

export type PlutusDocVerification = {
  authorized: boolean;
  listSucceeded: boolean;
  returnedDocuments: number;
  verifiedAt: string;
};

export type ExecutiveAssistantAction = {
  profileContextToken?: string;
  provider: "document-workspace";
  creatingDocumentId?: string;
  token: string;
  tool: PlutusDocToolName;
  title: string;
  summary: string;
  details: string[];
  destructive: boolean;
  expiresAt: string;
};

export type ExecutiveAssistantActionResult =
  | { success: true; content: string; editableDocument?: EditableAssistantDocument }
  | { success: false; message: string; reconnect?: boolean };

export type PlutusDocConnectionResult =
  | { success: true; status: PlutusDocConnectionStatus }
  | { success: false; message: string };

export type PlutusDocBeginResult =
  | { success: true; authorizationPath: string }
  | { success: false; message: string };

export type PlutusDocCompleteResult =
  | { success: true; verification: PlutusDocVerification }
  | { success: false; message: string };
