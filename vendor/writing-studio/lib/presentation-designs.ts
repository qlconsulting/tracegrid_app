// Destination-approved, brand-only templates. Client text never goes to the public renderer.
// The source account's template IDs remain in the original archive; they are not destination grants.
export const PRESENTATION_DESIGNS = {
  cover: process.env.TRACEGRID_IIR_SLIDE_COVER_ID?.trim() || "",
  columns: process.env.TRACEGRID_IIR_SLIDE_COLUMNS_ID?.trim() || "",
  steps: process.env.TRACEGRID_IIR_SLIDE_STEPS_ID?.trim() || "",
} as const;
export type PresentationDesign = keyof typeof PRESENTATION_DESIGNS;
export const POWERPOINT_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation" as const;
