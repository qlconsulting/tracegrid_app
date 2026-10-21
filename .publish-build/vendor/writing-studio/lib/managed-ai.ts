import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import "server-only";
import { latestOpenAiGpt } from "@/lib/tracegrid/runtime/teable-model";

export type ManagedTask = "reasoning" | "writing" | "conversation";
export type ManagedSelection = { creditsOnly: true; task: ManagedTask; tier: "sm" | "md" | "lg" };

type Model = { model: string; label?: string; isInstance?: boolean; tags?: string[] };
type ModelResponse = {
  defaults?: { sm?: string; md?: string; lg?: string };
  models?: Model[];
};
type MessageResponse = { content?: Array<{ type?: string; text?: string }> };

const CATALOG_TTL = 5 * 60_000;
let catalogCache: { expiresAt: number; promise: Promise<ModelResponse> } | null = null;

function getConnection() {
  const baseUrl = process.env.TEABLE_AI_API_BASE_URL?.replace(/\/$/, "");
  const apiKey = process.env.TEABLE_AI_API_KEY;
  if (!baseUrl || !apiKey) throw new Error("Managed intelligence is temporarily unavailable.");
  return { baseUrl, apiKey };
}

async function loadCatalog(): Promise<ModelResponse> {
  const { baseUrl, apiKey } = getConnection();
  const response = await fetch(`${baseUrl}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Managed intelligence is temporarily unavailable.");
  return await response.json() as ModelResponse;
}

async function getCatalog(): Promise<ModelResponse> {
  if (!catalogCache || catalogCache.expiresAt <= Date.now()) {
    const entry = { expiresAt: Date.now() + CATALOG_TTL, promise: loadCatalog() };
    catalogCache = entry;
    entry.promise.catch(() => { if (catalogCache === entry) catalogCache = null; });
  }
  return catalogCache.promise;
}

function selectModels(catalog: ModelResponse, selection?: ManagedSelection): string[] {
  selection ??= { creditsOnly: true, task: "writing", tier: "lg" };
  // Only system models consume Teable credits. Never fall through to space BYOK.
  const models = (catalog.models || []).filter((model) => model.isInstance === true && typeof model.model === "string" && model.model);
  const tiers = selection.tier === "lg" ? ["lg", "md", "sm"] as const
    : selection.tier === "sm" ? ["sm", "md", "lg"] as const : ["md", "lg", "sm"] as const;
  const score = (model: Model) => {
    const tierIndex = tiers.findIndex((tier) => catalog.defaults?.[tier] === model.model);
    const capability = selection.task === "reasoning" && model.tags?.includes("reasoning") ? 100 : 0;
    return capability + (tierIndex >= 0 ? 30 - tierIndex * 10 : 0);
  };
  const latest = latestOpenAiGpt(models, catalog.defaults)?.model;
  const selected = models.sort((a, b) => score(b) - score(a)).map((model) => model.model);
  if (!selected.length) throw new Error("Managed intelligence is temporarily unavailable.");
  return [...new Set([...(latest ? [latest] : []), ...selected])].slice(0, 2);
}

export async function requestManagedIntelligence(input: {
  system: string;
  prompt: string;
  history?: Array<{ role: "assistant" | "user"; content: string }>;
  maxTokens?: number;
  selection?: ManagedSelection;
  images?: Array<{ mediaType: "image/png" | "image/jpeg" | "image/webp"; data: string }>;
}): Promise<string> {
  if (input.images && (input.images.length > 2 || input.images.some(image => !["image/png", "image/jpeg", "image/webp"].includes(image.mediaType) || !/^[A-Za-z0-9+/]+=*$/.test(image.data) || image.data.length > 180_000))) throw new Error("Invalid review image.");
  const personalized = await import("@/vendor/writing-studio/lib/client-profile-context").then(module => module.applyClientProfile(input.system)).catch(() => input.system);
  const system = await import("@/vendor/writing-studio/lib/ai-governance").then(module => module.applyAiGovernance(personalized)).catch(() => personalized);
  if (typeof system !== "string" || !system.trim()) throw new Error("Invalid governing instruction size.");
  const history = (input.history || []).slice(-8).map((message) => ({
    role: message.role === "assistant" ? "assistant" as const : "user" as const,
    content: message.content.slice(0, 2_000),
  })).filter((message) => message.content.trim());

  // Axiom Forge tailors the writing agent for this request (owner direction 2026-10-18); the tailored specification frames
  // the governing instruction. The model routing (Claude first, Teable fallback) below is unchanged.
  const writingSystem = await import("@/vendor/writing-studio/lib/expert").then(async (module) => {
    const tailored = await module.prepareWritingAgent({ system, prompt: input.prompt, task: input.selection?.task });
    return module.tailoredWritingSystem(tailored, system);
  }).catch(() => system);

  // Owner model policy (2026-10-18): Writing Studio reasons on Claude, with a logged Teable fallback. Try the feature's
  // primary provider (anthropic) first; on any failure fall through to the existing Teable managed-model loop below.
  try {
    const { providerReasoningClient } = await import("@/lib/tracegrid/agents/provider-clients");
    const { client, model } = await providerReasoningClient("anthropic");
    const msg = await client.messages.create({
      model, max_tokens: input.maxTokens ?? 1800, system: writingSystem,
      messages: [...history, { role: "user", content: input.images?.length ? [{ type: "text", text: input.prompt }, ...input.images.map(image => ({ type: "image" as const, source: { type: "base64" as const, media_type: image.mediaType, data: image.data } }))] : input.prompt }],
    });
    const text = (msg.content || []).map(b => (b.type === "text" && typeof (b as { text?: unknown }).text === "string" ? (b as { text: string }).text : "")).join("\n").trim();
    if (text) {
      await import("@/vendor/writing-studio/lib/client-profile-context").then(module => module.observeProfileOutput(input.system, text)).catch(() => undefined);
      return text;
    }
  } catch { /* fall through to the Teable managed-model fallback */ }

  const { baseUrl, apiKey } = getConnection();
  const models = selectModels(await getCatalog(), input.selection);
  for (let index = 0; index < models.length; index++) {
    try {
      const response = await fetch(`${baseUrl}/v1/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: models[index],
          max_tokens: input.maxTokens ?? 1800,
          system: writingSystem,
          messages: [...history, { role: "user", content: input.images?.length ? [{ type: "text", text: input.prompt }, ...input.images.map(image => ({ type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } }))] : input.prompt }],
        }),
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) {
        // A second eligible model can cover model-specific outages or limits.
        if (index + 1 < models.length && [404, 408, 429, 500, 502, 503, 504].includes(response.status)) {
          await response.body?.cancel();
          continue;
        }
        throw new Error("Managed intelligence is temporarily unavailable.");
      }
      const data = await response.json() as MessageResponse;
      const content = Array.isArray(data.content)
        ? data.content.filter((block) => block.type === "text" && typeof block.text === "string").map((block) => block.text).join("\n").trim()
        : "";
      if (!content) {
        if (index + 1 < models.length) continue;
        throw new Error("Managed intelligence is temporarily unavailable.");
      }
      await import("@/vendor/writing-studio/lib/client-profile-context").then(module => module.observeProfileOutput(input.system, content)).catch(() => undefined);
      return content;
    } catch (error) {
      if (index + 1 < models.length && error instanceof Error && ["TimeoutError", "AbortError", "TypeError", "SyntaxError"].includes(error.name)) continue;
      throw new Error("Managed intelligence is temporarily unavailable.");
    }
  }
  throw new Error("Managed intelligence is temporarily unavailable.");
}
