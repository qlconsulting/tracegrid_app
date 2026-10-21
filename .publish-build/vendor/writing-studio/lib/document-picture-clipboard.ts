import { MAX_PICTURE_DATA_URL, type DocumentPicture } from "@/vendor/writing-studio/lib/document-pictures";
export async function pastedDocumentPicture(file: File): Promise<DocumentPicture> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10_000_000) throw new Error("Paste a PNG, JPG or WebP picture smaller than 10 MB.");
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1400 / image.width, 1000 / image.height);
    const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d"); if (!context) throw new Error("The picture could not be opened.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.65, 0.45]) {
      const dataUrl = canvas.toDataURL("image/webp", quality);
      if (dataUrl.length <= MAX_PICTURE_DATA_URL) return { id: crypto.randomUUID(), dataUrl, caption: "Client-supplied picture", origin: "manual" };
    }
    throw new Error("This picture is too detailed to embed. Paste a smaller copy.");
  } finally { image.close(); }
}
