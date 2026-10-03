import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { withApiCoordination } from './api-call';

/**
 * Owner-approved interim fallback: Teable AI stays first. Only when Teable AI is unavailable does
 * the same Anthropic Messages request go to the Google Gemini API, translated to generateContent
 * and translated back, so callers keep their output schemas, validation and deadlines.
 */
export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_FALLBACK_PREFIX = 'gemini-interim:';
export const GEMINI_DEFAULT_FAST_MODEL = 'gemini-3.8-flash';
export const GEMINI_DEFAULT_PLANNING_MODEL = 'gemini-3.8-flash';
/** Google's documented placeholder for a function call the model did not originate, such as one Teable produced earlier in the conversation. */
export const GEMINI_FOREIGN_CALL_SIGNATURE = 'skip_thought_signature_validator';
const TEABLE_RETRY_AFTER_MS = 30_000;
const THINKING_HEADROOM_TOKENS = 8_192;
const MAX_OUTPUT_TOKENS = 65_536;
const MODEL_ID = /^gemini-[a-z0-9.-]{1,60}$/;
const SIGNED_ID = /^toolu_gs_([A-Za-z0-9_-]+)_([A-Za-z0-9]{8,32})$/;
const TEABLE_UNAVAILABLE_STATUS = new Set([401, 403, 408, 429, 500, 502, 503, 504, 529]);

export type IntelligenceProvider = 'teable' | 'gemini';
export type IntelligenceAttribution = { provider: IntelligenceProvider; model: string; at: string; fallbackReason?: string };
export type FallbackModel = { model: string; label: string; isInstance: true };

const attribution = new AsyncLocalStorage<IntelligenceAttribution[]>();
let teableUnavailableUntil = 0;

/** Collects which provider and model served every intelligence call made inside `run`. */
export function withIntelligenceAttribution<T>(calls: IntelligenceAttribution[], run: () => Promise<T>): Promise<T> {
  return attribution.run(calls, run);
}
export function recordIntelligenceCall(call: Omit<IntelligenceAttribution, 'at'>) {
  attribution.getStore()?.push({ ...call, at: new Date().toISOString() });
}

export function geminiFallbackConfigured() { return Boolean(process.env.GEMINI_API_KEY?.trim()); }
export function teableIntelligenceConfigured() { return Boolean(process.env.TEABLE_AI_API_BASE_URL?.trim() && process.env.TEABLE_AI_API_KEY?.trim()); }
export function intelligenceConfigured() { return teableIntelligenceConfigured() || geminiFallbackConfigured(); }
export function intelligenceBlockers() { return intelligenceConfigured() ? [] : ['TraceGrid intelligence is not configured.']; }

export function markTeableUnavailable(now = Date.now()) { teableUnavailableUntil = now + TEABLE_RETRY_AFTER_MS; }
export function resetTeableAvailability() { teableUnavailableUntil = 0; }
/** True when Teable is missing or failed within the last 30 seconds and the fallback is configured. After that window Teable is tried first again. */
export function useGeminiFallback(now = Date.now()) {
  return geminiFallbackConfigured() && (!teableIntelligenceConfigured() || now < teableUnavailableUntil);
}

/** A rejected credential, missing proxy, capacity or gateway status means Teable did not perform the request. */
export function teableUnavailableStatus(status: number) { return TEABLE_UNAVAILABLE_STATUS.has(status); }
/** The model-catalog probe precedes generation, so its timeout or network failure is also an availability signal. */
export function teableProbeUnavailable(error: unknown) {
  if (!(error instanceof Error)) return false;
  const status = (error as { status?: unknown }).status;
  if (typeof status === 'number') return teableUnavailableStatus(status);
  return error.name === 'TimeoutError' || error instanceof TypeError || /intelligence rejected its credential|Unable to load Teable AI models \((401|403|408|429|5\d\d)\)/.test(error.message);
}

function configuredModel(name: 'GEMINI_FALLBACK_FAST_MODEL' | 'GEMINI_FALLBACK_PLANNING_MODEL', fallback: string) {
  const value = process.env[name]?.trim();
  return value && MODEL_ID.test(value) ? value : fallback;
}
/** `lg` (agent definitions and prompt generation) uses the planning model; every other size uses the fast model. */
export function geminiFallbackModel(size?: 'sm' | 'md' | 'lg'): FallbackModel {
  const id = size === 'lg' ? configuredModel('GEMINI_FALLBACK_PLANNING_MODEL', GEMINI_DEFAULT_PLANNING_MODEL) : configuredModel('GEMINI_FALLBACK_FAST_MODEL', GEMINI_DEFAULT_FAST_MODEL);
  return { model: `${GEMINI_FALLBACK_PREFIX}${id}`, label: `${id} (interim Gemini fallback)`, isInstance: true };
}
export function isGeminiFallbackModel(model: unknown): model is string {
  return typeof model === 'string' && model.startsWith(GEMINI_FALLBACK_PREFIX) && MODEL_ID.test(model.slice(GEMINI_FALLBACK_PREFIX.length));
}
function planningModel(id: string) { return id === configuredModel('GEMINI_FALLBACK_PLANNING_MODEL', GEMINI_DEFAULT_PLANNING_MODEL) && id !== configuredModel('GEMINI_FALLBACK_FAST_MODEL', GEMINI_DEFAULT_FAST_MODEL); }

type TextBlock = { type: 'text'; text: string };
type ToolUseBlock = { type: 'tool_use'; id: string; name: string; input: unknown };
type ToolResultBlock = { type: 'tool_result'; tool_use_id: string; content?: string | { type: string; text?: string }[]; is_error?: boolean };
type Block = TextBlock | ToolUseBlock | ToolResultBlock | { type: string; [key: string]: unknown };
export type AnthropicMessagesBody = {
  model: string; max_tokens: number; system?: string | TextBlock[]; temperature?: number;
  messages: { role: 'user' | 'assistant'; content: string | Block[] }[];
  tools?: { name: string; description?: string; input_schema: Record<string, unknown> }[];
  tool_choice?: { type: 'auto' | 'any' | 'tool' | 'none'; name?: string };
};
type GeminiPart = { text?: string; thought?: boolean; thoughtSignature?: string; functionCall?: { name: string; args?: Record<string, unknown> }; functionResponse?: { name: string; response: Record<string, unknown> } };
type GeminiResponse = { candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }; promptFeedback?: { blockReason?: string } };

class TranslationError extends Error {}

function signedToolId(signature?: string) {
  const nonce = randomUUID().replaceAll('-', '').slice(0, 16);
  return signature && /^[A-Za-z0-9+/=_-]+$/.test(signature) ? `toolu_gs_${Buffer.from(signature).toString('base64url')}_${nonce}` : `toolu_gm_${nonce}`;
}
function signatureFromId(id: string) {
  const match = SIGNED_ID.exec(id);
  return match ? Buffer.from(match[1], 'base64url').toString() : undefined;
}
function textOf(content: ToolResultBlock['content']) {
  if (typeof content === 'string') return content;
  return (content ?? []).map(item => item.type === 'text' ? item.text ?? '' : '').join('\n');
}
function withoutSchemaKeyword(schema: Record<string, unknown>) {
  const { $schema: _ignored, ...rest } = schema;
  return rest;
}

/** Anthropic Messages request to Gemini generateContent. Thought signatures ride in tool_use ids so callers replay them unchanged. */
export function toGeminiRequest(body: AnthropicMessagesBody, modelId: string) {
  const names = new Map<string, string>();
  const contents = body.messages.map(message => {
    const blocks: Block[] = typeof message.content === 'string' ? [{ type: 'text', text: message.content }] : message.content;
    let firstCall = true;
    const parts: GeminiPart[] = blocks.flatMap((block): GeminiPart[] => {
      if (block.type === 'text') return (block as TextBlock).text ? [{ text: (block as TextBlock).text }] : [];
      if (block.type === 'tool_use') {
        const call = block as ToolUseBlock;
        names.set(call.id, call.name);
        const signature = signatureFromId(call.id) ?? (firstCall && !call.id.startsWith('toolu_gm_') ? GEMINI_FOREIGN_CALL_SIGNATURE : undefined);
        firstCall = false;
        return [{ functionCall: { name: call.name, args: (call.input && typeof call.input === 'object' ? call.input : {}) as Record<string, unknown> }, ...(signature ? { thoughtSignature: signature } : {}) }];
      }
      if (block.type === 'tool_result') {
        const result = block as ToolResultBlock;
        const name = names.get(result.tool_use_id);
        if (!name) throw new TranslationError('A tool result did not follow its tool call.');
        return [{ functionResponse: { name, response: { [result.is_error ? 'error' : 'content']: textOf(result.content) } } }];
      }
      throw new TranslationError(`Unsupported content block: ${String(block.type).slice(0, 40)}`);
    });
    return { role: message.role === 'assistant' ? 'model' : 'user', parts };
  });
  const system = typeof body.system === 'string' ? body.system : (body.system ?? []).map(block => block.text).join('\n');
  const choice = body.tool_choice;
  const mode = !body.tools?.length || choice?.type === 'none' ? undefined : choice?.type === 'tool' ? 'ANY' : choice?.type === 'any' ? 'ANY' : 'AUTO';
  const thinkingLevel = modelId.startsWith('gemini-2') ? undefined : planningModel(modelId) ? 'high' : 'low';
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
    ...(body.tools?.length ? { tools: [{ functionDeclarations: body.tools.map(tool => ({ name: tool.name, description: tool.description ?? '', parametersJsonSchema: withoutSchemaKeyword(tool.input_schema) })) }] } : {}),
    ...(mode ? { toolConfig: { functionCallingConfig: { mode, ...(choice?.type === 'tool' && choice.name ? { allowedFunctionNames: [choice.name] } : {}) } } } : {}),
    generationConfig: {
      maxOutputTokens: Math.min(MAX_OUTPUT_TOKENS, Math.max(1, body.max_tokens) + (thinkingLevel ? THINKING_HEADROOM_TOKENS : 0)),
      ...(typeof body.temperature === 'number' ? { temperature: body.temperature } : {}),
      ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
    },
  };
}

/** Gemini generateContent response to an Anthropic Messages response. Thought and non-text parts are dropped. */
export function fromGeminiResponse(response: GeminiResponse, model: string) {
  const candidate = response.candidates?.[0];
  if (!candidate) throw new TranslationError(response.promptFeedback?.blockReason ? 'The fallback model declined the prompt.' : 'The fallback model returned no candidate.');
  const content: (TextBlock | ToolUseBlock)[] = [];
  const text = (candidate.content?.parts ?? []).filter(part => typeof part.text === 'string' && !part.thought).map(part => part.text).join('');
  if (text.trim()) content.push({ type: 'text', text });
  for (const part of candidate.content?.parts ?? []) {
    if (part.functionCall?.name) content.push({ type: 'tool_use', id: signedToolId(part.thoughtSignature), name: part.functionCall.name, input: part.functionCall.args ?? {} });
  }
  const usage = response.usageMetadata ?? {};
  return {
    id: `msg_gemini_${randomUUID().replaceAll('-', '')}`, type: 'message', role: 'assistant', model, content,
    stop_reason: candidate.finishReason === 'MAX_TOKENS' ? 'max_tokens' : content.some(block => block.type === 'tool_use') ? 'tool_use' : 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: usage.promptTokenCount ?? 0, output_tokens: (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0) },
  };
}

function anthropicError(status: number, message: string) {
  const type = status === 401 ? 'authentication_error' : status === 403 ? 'permission_error' : status === 429 ? 'rate_limit_error' : status >= 500 ? 'api_error' : 'invalid_request_error';
  return Response.json({ type: 'error', error: { type, message } }, { status });
}

/** Sends one Anthropic Messages request to Gemini. The key travels only in the x-goog-api-key header; provider bodies never reach callers. */
export async function anthropicMessageViaGemini(body: AnthropicMessagesBody, signal?: AbortSignal | null, fallbackReason?: string, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return anthropicError(401, 'The interim Gemini fallback is not configured.');
  const model = isGeminiFallbackModel(body.model) ? body.model : geminiFallbackModel().model;
  const modelId = model.slice(GEMINI_FALLBACK_PREFIX.length);
  let request: ReturnType<typeof toGeminiRequest>;
  try { request = toGeminiRequest(body, modelId); } catch (error) { return anthropicError(400, error instanceof TranslationError ? error.message : 'The request could not be translated for the interim Gemini fallback.'); }
  return withApiCoordination('gemini-interim', `completion:${modelId}`, async () => {
    const response = await fetchImpl(`${GEMINI_API_BASE}/models/${modelId}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(request),
      cache: 'no-store',
      redirect: 'manual',
      signal: signal ?? undefined,
    });
    if (!response.ok) {
      await response.arrayBuffer().catch(() => undefined);
      const status = response.status >= 300 && response.status < 400 ? 502 : response.status;
      return anthropicError(status, `The interim Gemini fallback returned HTTP ${response.status}.`);
    }
    let translated: ReturnType<typeof fromGeminiResponse>;
    try { translated = fromGeminiResponse(await response.json() as GeminiResponse, model); }
    catch (error) { return anthropicError(502, error instanceof TranslationError ? error.message : 'The interim Gemini fallback returned an unreadable response.'); }
    recordIntelligenceCall({ provider: 'gemini', model, ...(fallbackReason ? { fallbackReason } : {}) });
    return Response.json(translated);
  }, { signal: signal ?? undefined });
}

function requestBody(init?: RequestInit): AnthropicMessagesBody | undefined {
  if (typeof init?.body !== 'string') return undefined;
  try { const parsed = JSON.parse(init.body) as AnthropicMessagesBody; return parsed && typeof parsed.model === 'string' && Array.isArray(parsed.messages) ? parsed : undefined; } catch { return undefined; }
}
function isMessagesRequest(input: RequestInfo | URL) {
  const url = input instanceof Request ? input.url : String(input);
  return /\/v1\/messages(?:\?|$)/.test(url);
}

/**
 * Wraps the Teable Messages transport. A request already resolved to a fallback model goes to Gemini.
 * A Teable rejection or gateway status sends the same request to Gemini once. A Teable request that
 * was sent and then timed out has an unknown outcome and is not resent.
 */
export function teableWithGeminiFallback(teableFetch: typeof fetch): typeof fetch {
  return async (input, init) => {
    const body = isMessagesRequest(input) ? requestBody(init) : undefined;
    if (body && isGeminiFallbackModel(body.model)) return anthropicMessageViaGemini(body, init?.signal, teableIntelligenceConfigured() ? 'teable-recently-unavailable' : 'teable-not-configured');
    const response = await teableFetch(input, init);
    if (!body) return response;
    if (geminiFallbackConfigured() && teableUnavailableStatus(response.status)) {
      await response.arrayBuffer().catch(() => undefined);
      markTeableUnavailable();
      return anthropicMessageViaGemini({ ...body, model: geminiFallbackModel().model }, init?.signal, `teable-http-${response.status}`);
    }
    if (response.ok) recordIntelligenceCall({ provider: 'teable', model: body.model });
    return response;
  };
}
