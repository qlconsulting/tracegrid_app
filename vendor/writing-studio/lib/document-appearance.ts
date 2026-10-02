export type DocumentAppearance = {
  logoDataUrl?: string;
  primaryColor: string;
  accentColor: string;
  textColor: string;
  paperColor: string;
  includeBullets: boolean;
  includeTables: boolean;
  includeGraphs: boolean;
  includePictures?: boolean;
};
export const DEFAULT_DOCUMENT_APPEARANCE: DocumentAppearance = { primaryColor: "#5b21b6", accentColor: "#8b5cf6", textColor: "#172033", paperColor: "#ffffff", includeBullets: true, includeTables: true, includeGraphs: true, includePictures: false };
export function documentAppearance(value?: unknown): DocumentAppearance {
  const v = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const color = (key: "primaryColor" | "accentColor" | "textColor" | "paperColor") => typeof v[key] === "string" && /^#[0-9a-f]{6}$/i.test(v[key] as string) ? (v[key] as string).toLowerCase() : DEFAULT_DOCUMENT_APPEARANCE[key];
  const logo = typeof v.logoDataUrl === "string" && v.logoDataUrl.length <= 180000 && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(v.logoDataUrl) ? v.logoDataUrl : undefined;
  return { logoDataUrl: logo, primaryColor: color("primaryColor"), accentColor: color("accentColor"), textColor: color("textColor"), paperColor: color("paperColor"), includeBullets: v.includeBullets !== false, includeTables: v.includeTables !== false, includeGraphs: v.includeGraphs !== false, includePictures: v.includePictures === true };
}
function darken(hex: string): string { return `#${[1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.55).toString(16).padStart(2, "0")).join("")}`; }
export function documentCssVariables(value?: unknown): Record<`--writing-${string}`, string> {
  const a = documentAppearance(value);
  const rgb = [1, 3, 5].map(i => parseInt(a.primaryColor.slice(i, i + 2), 16));
  const ink = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 170 ? "#102033" : "#ffffff";
  return { "--writing-primary": a.primaryColor, "--writing-header-dark": darken(a.primaryColor), "--writing-accent": a.accentColor, "--writing-text": a.textColor, "--writing-paper": a.paperColor, "--writing-header-ink": ink };
}
export function documentCssText(value?: unknown): string { return Object.entries(documentCssVariables(value)).map(([key, val]) => `${key}:${val}`).join(";"); }
export function documentAppearanceReference(value?: unknown) {
  const { logoDataUrl, ...appearance } = documentAppearance(value);
  return { ...appearance, hasLogo: Boolean(logoDataUrl) };
}
