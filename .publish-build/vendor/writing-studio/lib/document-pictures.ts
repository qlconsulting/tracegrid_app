export type DocumentPicture = { id: string; dataUrl: string; caption: string; origin: "generated" | "manual" };
export const MAX_DOCUMENT_PICTURES = 6;
export const MAX_PICTURE_DATA_URL = 180_000;
export const PICTURE_MARKDOWN = /^!\[([^\]\n]*)\]\(document-picture:([a-zA-Z0-9_-]{1,80})\)$/;
export function documentPictures(value: unknown): DocumentPicture[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.slice(0, MAX_DOCUMENT_PICTURES).flatMap(v => {
    if (!v || typeof v !== "object" || typeof v.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(v.id) || seen.has(v.id) || typeof v.dataUrl !== "string" || v.dataUrl.length > MAX_PICTURE_DATA_URL || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(v.dataUrl) || typeof v.caption !== "string") return [];
    seen.add(v.id);
    return [{ id: v.id, dataUrl: v.dataUrl, caption: v.caption.replace(/[\r\n]/g, " ").slice(0, 240), origin: v.origin === "generated" ? "generated" as const : "manual" as const }];
  });
}
export function pictureMarkdown(picture: Pick<DocumentPicture, "id" | "caption">): string { return `![${picture.caption.replace(/[\[\]\n]/g, " ")}](document-picture:${picture.id})`; }
export function picturesAreLocked(report: { content: string; picturesLocked?: boolean }): boolean { return report.picturesLocked === true || (report.picturesLocked !== false && Boolean(report.content.trim())); }
export function pictureReference(picture: DocumentPicture) { return { id: picture.id, caption: picture.caption, origin: picture.origin }; }
export function preservePictureReferences(previous: { content: string; pictures?: DocumentPicture[] }, content: string): string {
  for (const picture of documentPictures(previous.pictures)) {
    const marker = previous.content.split("\n").map(line => line.trim()).find(line => line.match(PICTURE_MARKDOWN)?.[2] === picture.id) || pictureMarkdown(picture);
    if (!previous.content.includes(`document-picture:${picture.id})`) || content.includes(`document-picture:${picture.id})`)) continue;
    const before = previous.content.slice(0, previous.content.indexOf(`document-picture:${picture.id})`));
    const heading = [...before.matchAll(/^#{1,6}\s+.+$/gm)].at(-1)?.[0];
    const index = heading ? content.indexOf(heading) : -1;
    if (index >= 0) { const next = content.slice(index + heading!.length).search(/\n#{1,6}\s/); const at = next < 0 ? content.length : index + heading!.length + next; content = `${content.slice(0, at).trimEnd()}\n\n${marker}\n\n${content.slice(at).trimStart()}`; }
    else content = `${content.trimEnd()}\n\n${marker}`;
  }
  return content;
}
