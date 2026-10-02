import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import "server-only";

import { randomUUID } from "node:crypto";
import {
  prepareAssistantPresentation,
  PresentationError,
  type PresentationInput,
  type PresentationSlide,
} from "@/vendor/writing-studio/lib/assistant-presentations";

const WEBHOOK_HOST = "app.autoscaled.com";
const MAX_PAYLOAD_BYTES = 180_000;
const MAX_RESPONSE_BYTES = 16_000;

type JsonRecord = Record<string, unknown>;

export type AlternatePresentationSubmission = {
  title: string;
  slideCount: number;
  requestId: string;
  providerReference: string;
};

export function alternatePresentationConfigured(): boolean {
  return Boolean(process.env.AUTOSCALED_WEBHOOK_URL?.trim() && process.env.AUTOSCALED_WEBHOOK_TOKEN?.trim());
}

export function requestsAlternatePresentation(question: string): boolean {
  return /\bautoscaled\b/i.test(question)
    || /\b(?:alternate|secondary|backup)\s+(?:presentation|slide|deck)\s+(?:tool|provider|renderer|workflow)\b/i.test(question)
    || /\buse\s+(?:the\s+)?(?:alternate|secondary|backup)\b[\s\S]{0,80}\b(?:presentation|slides?|deck|powerpoint|pptx)\b/i.test(question)
    || /\bwebhook(?:-based)?\s+(?:presentation|slide|deck)\s+(?:tool|workflow|renderer)\b/i.test(question);
}

function webhookUrl(): string {
  const raw = process.env.AUTOSCALED_WEBHOOK_URL?.trim();
  if (!raw) throw new PresentationError("configuration");
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== WEBHOOK_HOST || url.username || url.password || url.port || url.search || url.hash || !/^\/webhooks\/inbound\/\d+$/.test(url.pathname)) throw new Error();
    return url.href;
  } catch {
    throw new PresentationError("configuration");
  }
}

function webhookToken(): string {
  const token = process.env.AUTOSCALED_WEBHOOK_TOKEN?.trim();
  if (!token || token.length > 512 || /[\r\n]/.test(token)) throw new PresentationError("configuration");
  return token;
}

function slideContent(slide: PresentationSlide): string {
  return slide.blocks.map((block) => `${block.heading}\n${block.text}`).join("\n\n");
}

function presentationPayload(
  plan: Awaited<ReturnType<typeof prepareAssistantPresentation>>["plan"],
  sources: Array<{ title: string; url: string }>,
  requestId: string,
): JsonRecord {
  const payload: JsonRecord = {
    event_type: "presentation.create",
    request_id: requestId,
    source_app: "TraceGrid",
    presentation_title: plan.title,
    slide_count: plan.slides.length,
    requested_at: new Date().toISOString(),
  };

  plan.slides.forEach((slide, index) => {
    const prefix = `slide_${String(index + 1).padStart(2, "0")}`;
    payload[`${prefix}_layout`] = slide.layout;
    payload[`${prefix}_title`] = slide.title;
    payload[`${prefix}_subtitle`] = slide.subtitle;
    payload[`${prefix}_content`] = slideContent(slide);
    payload[`${prefix}_speaker_notes`] = slide.notes;
    payload[`${prefix}_source_indexes`] = slide.sourceIndexes.join(", ");
  });

  sources.forEach((source, index) => {
    const prefix = `source_${String(index + 1).padStart(2, "0")}`;
    payload[`${prefix}_title`] = source.title;
    payload[`${prefix}_url`] = source.url;
  });

  return payload;
}

async function boundedResponse(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let output = "";
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw new PresentationError("render");
      output += decoder.decode(value, { stream: true });
    }
    return output + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

function responseReference(body: string): string {
  if (!body.trim()) return "";
  try {
    const data = JSON.parse(body) as JsonRecord;
    const candidate = data.job_id ?? data.presentation_id ?? data.id ?? data.request_id;
    return typeof candidate === "string" && /^[a-zA-Z0-9_-]{1,160}$/.test(candidate) ? candidate : "";
  } catch {
    return "";
  }
}

export async function submitAlternatePresentation(input: PresentationInput): Promise<AlternatePresentationSubmission> {
  if (!alternatePresentationConfigured()) throw new PresentationError("configuration");
  const { plan, sources } = await prepareAssistantPresentation(input);
  const requestId = randomUUID();
  const body = JSON.stringify(presentationPayload(plan, sources, requestId));
  if (Buffer.byteLength(body, "utf8") > MAX_PAYLOAD_BYTES) throw new PresentationError("draft");

  const token = webhookToken();
  const response = await fetch(webhookUrl(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "X-Webhook-Token": token,
    },
    body,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  }).catch(() => { throw new PresentationError("render"); });
  const responseBody = await boundedResponse(response);
  if (!response.ok) throw new PresentationError("render");

  return {
    title: plan.title,
    slideCount: plan.slides.length,
    requestId,
    providerReference: responseReference(responseBody),
  };
}
