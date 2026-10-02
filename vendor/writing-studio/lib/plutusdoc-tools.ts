import "server-only";

import { z } from "zod";
import { PLUTUSDOC_TOOL_NAMES, type PlutusDocToolName } from "@/vendor/writing-studio/lib/plutusdoc-types";

const uuid = z.string().uuid();
const shortText = z.string().trim().min(1).max(500);
const longText = z.string().trim().min(1).max(8_000);
const email = z.string().trim().email().max(320);
const workspaceId = uuid.optional();
const page = z.number().int().min(1).max(10_000).optional();
const primitive = z.union([z.string().max(4_000), z.number().finite(), z.boolean(), z.null()]);
const boundedObject = z.record(z.string().max(80), primitive);

const schemas: Record<PlutusDocToolName, z.ZodType<Record<string, unknown>>> = {
  document_list_documents: z.object({
    workspaceId,
    page,
    pageSize: z.number().int().min(1).max(100).optional(),
    status: z.enum(["draft", "sent", "viewed", "signed", "expired", "declined", "voided"]).optional(),
    statusMode: z.enum(["exact", "activity"]).optional(),
    search: z.string().trim().min(1).max(500).optional(),
  }).strict(),
  document_get_document: z.object({ documentId: uuid, includePrivateFields: z.boolean().optional() }).strict(),
  document_create_document: z.object({
    creationRequestId: uuid.optional(),
    title: shortText,
    workspaceId,
    documentFormat: z.enum(["agreement", "proposal", "checklist"]).optional(),
    contentLength: z.enum(["single_paragraph", "standard"]).optional(),
    maxPages: z.number().int().min(1).max(100).optional(),
    draftType: z.string().trim().max(160).optional(),
    clientName: z.string().trim().max(240).optional(),
    clientEmail: email.optional(),
    recipientConfirmed: z.boolean().optional(),
    recipients: z.array(boundedObject).max(20).optional(),
    clientCompany: z.string().trim().max(240).optional(),
    clientTitle: z.string().trim().max(240).optional(),
    scopeSummary: longText,
    deliverables: z.array(shortText).min(1).max(50),
    pricing: boundedObject.optional(),
    signerFields: z.array(z.enum(["signature", "name", "email", "title", "date"])).max(5).optional(),
    timeline: z.string().trim().max(2_000).optional(),
    terms: z.string().trim().max(8_000).optional(),
    expiryDate: z.string().trim().max(100).optional(),
    requireSignature: z.boolean().optional(),
    signerRoleName: z.string().trim().max(160).optional(),
    followUpEnabled: z.boolean().optional(),
    followUpDelayHours: z.number().int().min(1).max(8_760).optional(),
    followUpFrequencyHours: z.number().int().min(1).max(8_760).optional(),
    maxAutoReminders: z.number().int().min(0).max(100).optional(),
  }).strict(),
  document_list_message_placeholders: z.object({ documentId: uuid.optional() }).strict(),
  document_get_analytics_summary: z.object({
    from: z.string().trim().max(100).optional(),
    to: z.string().trim().max(100).optional(),
    documentId: uuid.optional(),
    workspaceId,
    topDocumentsLimit: z.number().int().min(1).max(100).optional(),
  }).strict().refine(value => !(value.documentId && value.workspaceId), { message: "documentId and workspaceId are mutually exclusive" }),
  document_send_document: z.object({ documentId: uuid, subject: z.string().trim().max(300).optional(), bodyText: z.string().trim().max(8_000).optional() }).strict(),
  document_get_send_readiness: z.object({ documentId: uuid }).strict(),
  document_get_reminder_settings: z.object({ documentId: uuid }).strict(),
  document_send_reminder: z.object({
    documentId: uuid,
    documentRecipientId: uuid.optional(),
    recipientEmail: email.optional(),
    templateId: uuid.optional(),
    subject: z.string().trim().max(300).optional(),
    bodyHtml: z.string().trim().max(20_000).optional(),
  }).strict(),
  document_list_contacts: z.object({ workspaceId, page, pageSize: z.number().int().min(1).max(12).optional(), search: z.string().trim().min(1).max(500).optional() }).strict(),
  workspace_list: z.object({}).strict(),
  team_get_workspace: z.object({
    teamId: uuid.optional(),
    reviewStatus: z.enum(["open", "assigned_to_me", "requested_by_me", "resolved"]).optional(),
    reviewPageSize: z.number().int().min(1).max(100).optional(),
  }).strict(),
  calendar_get_settings: z.object({ start: z.string().trim().max(100).optional(), end: z.string().trim().max(100).optional() }).strict(),
  calendar_sync_google_events: z.object({}).strict(),
  calendar_create_internal_meeting: z.object({
    startsAt: z.string().trim().min(1).max(100),
    signerName: shortText,
    signerEmail: email,
    meetingTitle: shortText,
    notes: z.string().trim().max(4_000).optional(),
  }).strict(),
  calendar_cancel_booking: z.object({ bookingId: uuid, reason: z.string().trim().max(2_000).optional() }).strict(),
  calendar_send_reschedule_email: z.object({ bookingId: uuid, reason: z.string().trim().max(2_000).optional() }).strict(),
  calendar_add_booking_attendees: z.object({ bookingId: uuid, attendeeEmails: z.array(email).min(1).max(50) }).strict(),
  calendar_create_google_event_for_booking: z.object({ bookingId: uuid, reason: z.string().trim().max(2_000).optional() }).strict(),
};

const actionTools = new Set<PlutusDocToolName>([
  "document_create_document",
  "document_send_document",
  "document_send_reminder",
  "calendar_sync_google_events",
  "calendar_create_internal_meeting",
  "calendar_cancel_booking",
  "calendar_send_reschedule_email",
  "calendar_add_booking_attendees",
  "calendar_create_google_event_for_booking",
]);

const destructiveTools = new Set<PlutusDocToolName>(["calendar_cancel_booking"]);

const toolLabels: Record<PlutusDocToolName, string> = {
  document_list_documents: "List documents",
  document_get_document: "Open document details",
  document_create_document: "Create document draft",
  document_list_message_placeholders: "List message placeholders",
  document_get_analytics_summary: "Review document analytics",
  document_send_document: "Send document",
  document_get_send_readiness: "Check send readiness",
  document_get_reminder_settings: "Review reminder settings",
  document_send_reminder: "Send document reminder",
  document_list_contacts: "List document contacts",
  workspace_list: "List document workspaces",
  team_get_workspace: "Review team workspace",
  calendar_get_settings: "Review calendar settings",
  calendar_sync_google_events: "Sync calendar availability",
  calendar_create_internal_meeting: "Create internal meeting",
  calendar_cancel_booking: "Cancel booking",
  calendar_send_reschedule_email: "Send reschedule email",
  calendar_add_booking_attendees: "Add meeting attendees",
  calendar_create_google_event_for_booking: "Create calendar event",
};

export function isPlutusDocTool(value: unknown): value is PlutusDocToolName {
  return typeof value === "string" && (PLUTUSDOC_TOOL_NAMES as readonly string[]).includes(value);
}

export function parsePlutusDocArguments(tool: PlutusDocToolName, value: unknown): Record<string, unknown> {
  const parsed = schemas[tool].safeParse(value ?? {});
  if (!parsed.success) throw new Error("INVALID_DOCUMENT_WORKSPACE_ACTION");
  return parsed.data;
}

export function plutusDocToolRequiresConfirmation(tool: PlutusDocToolName): boolean {
  return actionTools.has(tool);
}

export function plutusDocToolIsDestructive(tool: PlutusDocToolName): boolean {
  return destructiveTools.has(tool);
}

export function plutusDocToolLabel(tool: PlutusDocToolName): string {
  return toolLabels[tool];
}

export const PLUTUSDOC_ASSISTANT_CATALOG = `
Read tools:
- document_list_documents {workspaceId?, page?, pageSize?, status?: draft|sent|viewed|signed|expired|declined|voided, statusMode?: exact|activity, search?}
- document_get_document {documentId, includePrivateFields?}
- document_list_message_placeholders {documentId?}
- document_get_analytics_summary {from?, to?, documentId?, workspaceId?, topDocumentsLimit?}; documentId and workspaceId are mutually exclusive
- document_get_send_readiness {documentId}
- document_get_reminder_settings {documentId}
- document_list_contacts {workspaceId?, page?, pageSize?, search?}
- workspace_list {}
- team_get_workspace {teamId?, reviewStatus?: open|assigned_to_me|requested_by_me|resolved, reviewPageSize?}
- calendar_get_settings {start?, end?}
Actions that always require visible client confirmation:
- document_create_document {title, workspaceId?, documentFormat?: agreement|proposal|checklist, contentLength?: single_paragraph|standard, maxPages?, draftType?, clientName?, clientEmail?, recipientConfirmed?, recipients?, clientCompany?, clientTitle?, scopeSummary, deliverables, pricing?, signerFields?, timeline?, terms?, expiryDate?, requireSignature?, signerRoleName?, followUpEnabled?, followUpDelayHours?, followUpFrequencyHours?, maxAutoReminders?}
- document_send_document {documentId, subject?, bodyText?}
- document_send_reminder {documentId, documentRecipientId?, recipientEmail?, templateId?, subject?, bodyHtml?}
- calendar_sync_google_events {}
- calendar_create_internal_meeting {startsAt, signerName, signerEmail, meetingTitle, notes?}
- calendar_cancel_booking {bookingId, reason?}
- calendar_send_reschedule_email {bookingId, reason?}
- calendar_add_booking_attendees {bookingId, attendeeEmails}
- calendar_create_google_event_for_booking {bookingId, reason?}
`;
