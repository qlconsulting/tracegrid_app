export const CREATIVE_FORMATS = [
  "Social post",
  "Email campaign",
  "Website copy",
  "Video script",
  "Campaign concept",
] as const;

export type CreativeFormat = (typeof CREATIVE_FORMATS)[number];

export type CreativeContentInput = {
  mode: "create" | "revise";
  format: CreativeFormat;
  brief: string;
  audience: string;
  voice: string;
  sourceType: "none" | "note" | "research";
  sourceId?: string;
  draft?: string;
  revision?: string;
};

export type CreativeContentResult =
  | { success: true; content: string; saved: boolean }
  | { success: false; message: string };

export const IMAGE_ASPECT_RATIOS = ["1:1", "4:3", "3:4", "16:9", "9:16"] as const;
export type ImageAspectRatio = (typeof IMAGE_ASPECT_RATIOS)[number];

export type CreativeImageResult =
  | { success: true; ref: string; saved: boolean }
  | { success: false; message: string };

export type CreativeInfographicResult = CreativeImageResult;
