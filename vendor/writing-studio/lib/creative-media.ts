import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import "server-only";

import type { ImageAspectRatio } from "@/vendor/writing-studio/lib/creative-studio-types";

const IMAGE_ENDPOINT = "https://api.platform.qolaba.ai/api/v1/images/generate";
const MAX_JSON_BYTES = 64 * 1024;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const IMAGE_REF_AGE_MS = 24 * 60 * 60 * 1000;
const MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

type MediaRef = { version: 1; userId: string; url: string; expiresAt: number };

function approvedImageUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 1500) throw new Error("INVALID_IMAGE_URL");
  const parsed = new URL(value);
  if (parsed.protocol !== "https:" || parsed.hostname !== "cdn.qolaba.ai" || parsed.username || parsed.password || parsed.port) throw new Error("INVALID_IMAGE_URL");
  return parsed.toString();
}

async function refKey(): Promise<CryptoKey> {
  const secret = process.env.TEABLE_APP_TOKEN?.trim();
  if (!secret) throw new Error("MEDIA_REFERENCE_UNAVAILABLE");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`creative-media:${secret}`));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function sealImageRef(url: string, userId: string): Promise<string> {
  const payload: MediaRef = { version: 1, userId, url: approvedImageUrl(url), expiresAt: Date.now() + IMAGE_REF_AGE_MS };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await refKey(), new TextEncoder().encode(JSON.stringify(payload)));
  return `cmref_${Buffer.from(iv).toString("base64url")}.${Buffer.from(encrypted).toString("base64url")}`;
}

export async function openImageRef(ref: string, userId: string): Promise<string> {
  if (typeof ref !== "string" || ref.length > 2400 || !/^cmref_[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{24,}$/.test(ref)) throw new Error("INVALID_MEDIA_REFERENCE");
  try {
    const [iv, ciphertext] = ref.slice(6).split(".");
    const ivBytes = Buffer.from(iv, "base64url");
    const cipherBytes = Buffer.from(ciphertext, "base64url");
    if (ivBytes.length !== 12 || ivBytes.toString("base64url") !== iv || cipherBytes.toString("base64url") !== ciphertext) throw new Error("INVALID_MEDIA_REFERENCE");
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(ivBytes) },
      await refKey(),
      new Uint8Array(cipherBytes),
    );
    const payload = JSON.parse(new TextDecoder().decode(decrypted)) as MediaRef;
    if (payload.version !== 1 || payload.userId !== userId || !Number.isFinite(payload.expiresAt) || payload.expiresAt < Date.now()) throw new Error("INVALID_MEDIA_REFERENCE");
    return approvedImageUrl(payload.url);
  } catch {
    throw new Error("INVALID_MEDIA_REFERENCE");
  }
}

async function readLimited(response: Response, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > limit) throw new Error("MEDIA_TOO_LARGE");
  if (!response.body) throw new Error("EMPTY_MEDIA_RESPONSE");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error("MEDIA_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

export function creativeImageConfigured(): boolean {
  return process.env.TEABLE_APP_ID === "appbZgHbvZ5bQ0pmIeb" && Boolean(process.env.QOLABA_API_KEY?.trim());
}

export async function generateImage(prompt: string, aspectRatio: ImageAspectRatio): Promise<string> {
  const key = process.env.QOLABA_API_KEY?.trim();
  if (!creativeImageConfigured() || !key) throw new Error("MEDIA_UNAVAILABLE");
  const response = await fetch(IMAGE_ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "vertex/nano-banana-flash", prompt, aspect_ratio: aspectRatio, quality: "1K", num_images: 1, mode: "sync" }),
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok || response.status >= 300) throw new Error("MEDIA_GENERATION_FAILED");
  const bytes = await readLimited(response, MAX_JSON_BYTES);
  const payload = JSON.parse(new TextDecoder().decode(bytes)) as { images?: { url?: unknown; content_type?: unknown }[] };
  if (!Array.isArray(payload.images) || payload.images.length !== 1 || !MIME_TYPES.has(String(payload.images[0].content_type))) throw new Error("MEDIA_GENERATION_FAILED");
  return approvedImageUrl(payload.images[0].url);
}

export async function readGeneratedImage(ref: string, userId: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }> {
  const url = await openImageRef(ref, userId);
  const response = await fetch(url, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(20_000) });
  if (!response.ok || response.status >= 300) throw new Error("MEDIA_UNAVAILABLE");
  const type = response.headers.get("content-type")?.split(";")[0].toLowerCase() || "";
  if (!MIME_TYPES.has(type)) throw new Error("MEDIA_UNAVAILABLE");
  const bytes = await readLimited(response, MAX_IMAGE_BYTES);
  if (!bytes.length) throw new Error("MEDIA_UNAVAILABLE");
  return { bytes, type };
}
