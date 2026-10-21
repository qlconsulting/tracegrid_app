import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { withApiCoordination } from './api-call';
import { QOLABA_CHAT_URL, QOLABA_INTAKE_MODEL } from '../intake/qolaba';

/**
 * Owner-approved interim fallback chain. Teable AI is always first. Only when Teable AI is unavailable
 * does the same Anthropic Messages request go to Qolaba's Gemini, then to the Google Gemini API,
 * translated for each provider and back, so callers keep their output schemas, validation and deadlines.
 * A provider is skipped only when it is unavailable; a content or schema failure ends the chain.
 */
export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const INTERIM_MODEL_PREFIX = 'tracegrid-interim:';
export const GEMINI_DEFAULT_FAST_MODEL = 'gemini-3.8-flash';
export const GEMINI_DEFAULT_PLANNING_MODEL = 'gemini-3.8-flash';
export const QOLABA_DEFAULT_ATTEMPT_MS = 35_000;
/** Google's documented placeholder for a function call Gemini did not originate, such as one Teable or Qolaba produced earlier in the conversation. */
export const GEMINI_FOREIGN_CALL_SIGNATURE = 'skip_thought_signature_validator';
export const PROVIDER_RETRY_AFTER_MS = 30_000;
const THINKING_HEADROOM_TOKENS = 8_192;
const MAX_OUTPUT_TOKENS = 65_536;
const GEMINI_MODEL_ID = /^gemini-[a-z0-9.-]{1,60}$/;
const SIGNED_ID = /^toolu_gs_([A-Za-z0-9_-]+)_([A-Za-z0-9]{8,32})$/;

export type IntelligenceProvider = 'teable' | 'qolaba' | 'gemini';
export type IntelligenceAttribution = { provider: IntelligenceProvider; model: string; at: string; fallbackReason?: string };
export type InterimModel = { model: string; label: string; isInstance: true };
type FallbackProvider = Exclude<IntelligenceProvider, 'teable'>;

const attribution = new AsyncLocalStorage<IntelligenceAttribution[]>();
/** Per-isolate memory of recently unavailable providers. Only timestamps are kept; no promise or response is shared between requests. */
const unavailableUntil: Record<IntelligenceProvider, number> = { teable: 0, qolaba: 0, gemini: 0 };

/** Collects which provider and model served every intelligence call made inside `run`. */
export function withIntelligenceAttribution<T>(calls: IntelligenceAttribution[], run: () => Promise<T>): Promise<T> {
  return attribution.run(calls, run);
}
export function recordIntelligenceCall(call: Omit<IntelligenceAttribution, 'at'>) {
  attribution.getStore()?.push({ ...call, at: new Date().toISOString() });
}

export function providerConfigured(provider: IntelligenceProvider) {
  if (provider === 'teable') return Boolean(process.env.TEABLE_AI_API_BASE_URL?.trim() && process.env.TEABLE_AI_API_KEY?.trim());
  return Boolean((provider === 'qolaba' ? process.env.QOLABA_API_KEY : process.env.GEMINI_API_KEY)?.trim());
}
export function teableIntelligenceConfigured() { return providerConfigured('teable'); }
export function interimFallbackConfigured() { return providerConfigured('qolaba') || providerConfigured('gemini'); }
export function intelligenceConfigured() { return teableIntelligenceConfigured() || interimFallbackConfigured(); }
export function intelligenceBlockers() { return intelligenceConfigured() ? [] : ['TraceGrid intelligence is not configured.']; }

export function markProviderUnavailable(provider: IntelligenceProvider, now = Date.now()) { unavailableUntil[provider] = now + PROVIDER_RETRY_AFTER_MS; }
export function providerAvailable(provider: IntelligenceProvider, now = Date.now()) { return now >= unavailableUntil[provider]; }
export function resetProviderMemory() { for (const provider of Object.keys(unavailableUntil) as IntelligenceProvider[]) unavailableUntil[provider] = 0; }
/** True when Teable is missing or failed within the last 30 seconds and a fallback provider is configured. Teable is tried first again after that window. */
export function useInterimFallback(now = Date.now()) {
  return interimFallbackConfigured() && (!teableIntelligenceConfigured() || !providerAvailable('teable', now));
}

/** Missing access, payment, unavailable model, capacity and server statuses mean the provider did not perform the request. */
export function unavailableStatus(status: number) { return [401, 402, 403, 404, 408, 429].includes(status) || status >= 500; }
/** The Teable catalog probe precedes generation, so its timeout or network failure is also an availability signal. */
export function teableProbeUnavailable(error: unknown) {
  if (!(error instanceof Error)) return false;
  const status = (error as { status?: unknown }).status;
  if (typeof status === 'number') return unavailableStatus(status);
  return error.name === 'TimeoutError' || error instanceof TypeError || /intelligence rejected its credential|Unable to load Teable AI models \((40[1-4]|408|429|5\d\d)\)/.test(error.message);
}

function geminiModel(size: 'fast' | 'planning') {
  const name = size === 'planning' ? 'GEMINI_FALLBACK_PLANNING_MODEL' : 'GEMINI_FALLBACK_FAST_MODEL';
  const value = process.env[name]?.trim();
  return value && GEMINI_MODEL_ID.test(value) ? value : size === 'planning' ? GEMINI_DEFAULT_PLANNING_MODEL : GEMINI_DEFAULT_FAST_MODEL;
}
function attemptTimeout(name: 'QOLABA_FALLBACK_TIMEOUT_MS' | 'GEMINI_FALLBACK_TIMEOUT_MS', fallback: number | undefined) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.min(value, 170_000) : fallback;
}
/** `lg` (agent definitions and prompt generation) is a planning request; every other size is fast. */
export function interimModel(size?: 'sm' | 'md' | 'lg'): InterimModel {
  return { model: `${INTERIM_MODEL_PREFIX}${size === 'lg' ? 'planning' : 'fast'}`, label: 'TraceGrid interim intelligence (Qolaba Gemini, then direct Gemini)', isInstance: true };
}
export function isInterimModel(model: unknown): model is string {
  return model === `${INTERIM_MODEL_PREFIX}fast` || model === `${INTERIM_MODEL_PREFIX}planning`;
}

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
type AnthropicMessage = { id: string; type: 'message'; role: 'assistant'; model: string; content: (TextBlock | ToolUseBlock)[]; stop_reason: 'end_turn' | 'tool_use' | 'max_tokens'; stop_sequence: null; usage: { input_tokens: number; output_tokens: number } };

class TranslationError extends Error {}

function blocksOf(content: string | Block[]): Block[] { return typeof content === 'string' ? [{ type: 'text', text: content }] : content; }
function systemText(body: AnthropicMessagesBody) { return typeof body.system === 'string' ? body.system : (body.system ?? []).map(block => block.text).join('\n'); }
function resultText(content: ToolResultBlock['content']) {
  if (typeof content === 'string') return content;
  return (content ?? []).map(item => item.type === 'text' ? item.text ?? '' : '').join('\n');
}
function unsupported(block: Block): never { throw new TranslationError(`Unsupported content block: ${String(block.type).slice(0, 40)}`); }
function message(model: string, content: (TextBlock | ToolUseBlock)[], truncated: boolean, inputTokens = 0, outputTokens = 0): AnthropicMessage {
  return {
    id: `msg_interim_${randomUUID().replaceAll('-', '')}`, type: 'message', role: 'assistant', model, content,
    stop_reason: truncated ? 'max_tokens' : content.some(block => block.type === 'tool_use') ? 'tool_use' : 'end_turn',
    stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: outputTokens },
  };
}

/** Anthropic Messages request to Qolaba's OpenAI-compatible chat completions. Provider web tools stay off. */
export function toOpenAIChatRequest(body: AnthropicMessagesBody, model: string) {
  const messages: Record<string, unknown>[] = [];
  const system = systemText(body);
  if (system) messages.push({ role: 'system', content: system });
  for (const turn of body.messages) {
    const blocks = blocksOf(turn.content);
    if (turn.role === 'assistant') {
      const text = blocks.filter(block => block.type === 'text').map(block => (block as TextBlock).text).join('');
      const calls = blocks.filter(block => block.type === 'tool_use').map(block => { const call = block as ToolUseBlock; return { id: call.id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.input ?? {}) } }; });
      for (const block of blocks) if (block.type !== 'text' && block.type !== 'tool_use') unsupported(block);
      messages.push({ role: 'assistant', content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
      continue;
    }
    const text: string[] = [];
    for (const block of blocks) {
      if (block.type === 'text') text.push((block as TextBlock).text);
      else if (block.type === 'tool_result') { const result = block as ToolResultBlock; messages.push({ role: 'tool', tool_call_id: result.tool_use_id, content: resultText(result.content) }); }
      else unsupported(block);
    }
    if (text.length) messages.push({ role: 'user', content: text.join('\n') });
  }
  const choice = body.tool_choice;
  const toolChoice = !body.tools?.length ? undefined : choice?.type === 'tool' && choice.name ? { type: 'function', function: { name: choice.name } } : choice?.type === 'any' ? 'required' : choice?.type === 'none' ? 'none' : 'auto';
  return {
    model, messages, stream: false, max_tokens: Math.max(1, body.max_tokens),
    ...(typeof body.temperature === 'number' ? { temperature: body.temperature } : {}),
    ...(body.tools?.length ? { tools: body.tools.map(tool => ({ type: 'function', function: { name: tool.name, description: tool.description ?? '', parameters: tool.input_schema } })) } : {}),
    ...(toolChoice ? { tool_choice: toolChoice } : {}),
    built_in_tools: 'none',
  };
}

type OpenAIChatResponse = { choices?: { finish_reason?: string | null; message?: { content?: string | null | { type?: string; text?: string }[]; tool_calls?: { id?: string; function?: { name?: string; arguments?: string | Record<string, unknown> } }[] } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
/** OpenAI chat completion to an Anthropic Messages response. Malformed tool arguments are a content failure, not an outage. */
export function fromOpenAIChatResponse(response: OpenAIChatResponse, model: string): AnthropicMessage {
  const choice = response.choices?.[0];
  if (!choice?.message) throw new TranslationError('The fallback model returned no message.');
  const raw = choice.message.content;
  const text = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.filter(part => part.type === 'text' && typeof part.text === 'string').map(part => part.text).join('') : '';
  const content: (TextBlock | ToolUseBlock)[] = text.trim() ? [{ type: 'text', text }] : [];
  for (const call of choice.message.tool_calls ?? []) {
    if (!call.function?.name) throw new TranslationError('The fallback model returned an unnamed tool call.');
    let input: unknown;
    try { input = typeof call.function.arguments === 'string' ? JSON.parse(call.function.arguments || '{}') : call.function.arguments ?? {}; }
    catch { throw new TranslationError('The fallback model returned unreadable tool arguments.'); }
    content.push({ type: 'tool_use', id: call.id && /^[A-Za-z0-9_-]{1,128}$/.test(call.id) ? call.id : `toolu_qo_${randomUUID().replaceAll('-', '').slice(0, 16)}`, name: call.function.name, input });
  }
  return message(model, content, choice.finish_reason === 'length', response.usage?.prompt_tokens, response.usage?.completion_tokens);
}

type GeminiPart = { text?: string; thought?: boolean; thoughtSignature?: string; functionCall?: { name: string; args?: Record<string, unknown> }; functionResponse?: { name: string; response: Record<string, unknown> } };
type GeminiResponse = { candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }; promptFeedback?: { blockReason?: string } };
function signedToolId(signature?: string) {
  const nonce = randomUUID().replaceAll('-', '').slice(0, 16);
  return signature && /^[A-Za-z0-9+/=_-]+$/.test(signature) ? `toolu_gs_${Buffer.from(signature).toString('base64url')}_${nonce}` : `toolu_gm_${nonce}`;
}
function signatureFromId(id: string) {
  const match = SIGNED_ID.exec(id);
  return match ? Buffer.from(match[1], 'base64url').toString() : undefined;
}

/** Anthropic Messages request to Gemini generateContent. Thought signatures ride in tool_use ids so callers replay them unchanged. */
export function toGeminiRequest(body: AnthropicMessagesBody, modelId: string) {
  const names = new Map<string, string>();
  const contents = body.messages.map(turn => {
    let firstCall = true;
    const parts = blocksOf(turn.content).flatMap((block): GeminiPart[] => {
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
        return [{ functionResponse: { name, response: { [result.is_error ? 'error' : 'content']: resultText(result.content) } } }];
      }
      return unsupported(block);
    });
    return { role: turn.role === 'assistant' ? 'model' : 'user', parts };
  });
  const system = systemText(body);
  const choice = body.tool_choice;
  const mode = !body.tools?.length || choice?.type === 'none' ? undefined : choice?.type === 'tool' || choice?.type === 'any' ? 'ANY' : 'AUTO';
  const thinkingLevel = modelId.startsWith('gemini-2') ? undefined : /-pro/.test(modelId) ? 'high' : 'low';
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
    ...(body.tools?.length ? { tools: [{ functionDeclarations: body.tools.map(tool => { const { $schema: _ignored, ...schema } = tool.input_schema; return { name: tool.name, description: tool.description ?? '', parametersJsonSchema: schema }; }) }] } : {}),
    ...(mode ? { toolConfig: { functionCallingConfig: { mode, ...(choice?.type === 'tool' && choice.name ? { allowedFunctionNames: [choice.name] } : {}) } } } : {}),
    generationConfig: {
      maxOutputTokens: Math.min(MAX_OUTPUT_TOKENS, Math.max(1, body.max_tokens) + (thinkingLevel ? THINKING_HEADROOM_TOKENS : 0)),
      ...(typeof body.temperature === 'number' ? { temperature: body.temperature } : {}),
      ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
    },
  };
}

/** Gemini generateContent response to an Anthropic Messages response. Thought and non-text parts are dropped. */
export function fromGeminiResponse(response: GeminiResponse, model: string): AnthropicMessage {
  const candidate = response.candidates?.[0];
  if (!candidate) throw new TranslationError(response.promptFeedback?.blockReason ? 'The fallback model declined the prompt.' : 'The fallback model returned no candidate.');
  const parts = candidate.content?.parts ?? [];
  const text = parts.filter(part => typeof part.text === 'string' && !part.thought).map(part => part.text).join('');
  const content: (TextBlock | ToolUseBlock)[] = text.trim() ? [{ type: 'text', text }] : [];
  for (const part of parts) if (part.functionCall?.name) content.push({ type: 'tool_use', id: signedToolId(part.thoughtSignature), name: part.functionCall.name, input: part.functionCall.args ?? {} });
  const usage = response.usageMetadata ?? {};
  return message(model, content, candidate.finishReason === 'MAX_TOKENS', usage.promptTokenCount, (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0));
}

function anthropicError(status: number, text: string) {
  const type = status === 401 ? 'authentication_error' : status === 403 ? 'permission_error' : status === 429 ? 'rate_limit_error' : status >= 500 ? 'api_error' : 'invalid_request_error';
  return Response.json({ type: 'error', error: { type, message: text } }, { status });
}

type Outcome = { served: Response; model: string } | { unavailable: string } | { failed: Response };

/** One provider attempt with its own deadline inside the caller's. Provider bodies never reach callers. */
async function attempt(provider: FallbackProvider, model: string, url: string, headers: Record<string, string>, payload: unknown, timeoutMs: number | undefined, signal: AbortSignal | null | undefined, fetchImpl: typeof fetch, translate: (json: never) => AnthropicMessage): Promise<Outcome> {
  const attemptSignal = timeoutMs ? AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]) : signal ?? undefined;
  let response: Response;
  try {
    response = await withApiCoordination(`${provider}-interim`, `completion:${model}`, () => fetchImpl(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload), cache: 'no-store', redirect: 'manual', signal: attemptSignal }), { signal: attemptSignal });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) return { unavailable: 'timeout' };
    if (error instanceof TypeError) return { unavailable: 'network' };
    throw error;
  }
  if (!response.ok) {
    await response.arrayBuffer().catch(() => undefined);
    if (response.status >= 300 && response.status < 400) return { unavailable: `redirect-${response.status}` };
    if (unavailableStatus(response.status)) return { unavailable: `http-${response.status}` };
    return { failed: anthropicError(response.status, `The interim ${provider} provider rejected the request (HTTP ${response.status}).`) };
  }
  try {
    const translated = translate(await response.json() as never);
    return { served: Response.json(translated), model };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { failed: anthropicError(502, error instanceof TranslationError ? error.message : `The interim ${provider} provider returned an unreadable response.`) };
  }
}

function viaQolaba(body: AnthropicMessagesBody, signal: AbortSignal | null | undefined, fetchImpl: typeof fetch): Promise<Outcome> {
  const model = `qolaba:${QOLABA_INTAKE_MODEL}`;
  let payload: ReturnType<typeof toOpenAIChatRequest>;
  try { payload = toOpenAIChatRequest(body, QOLABA_INTAKE_MODEL); } catch (error) { return Promise.resolve({ failed: anthropicError(400, error instanceof TranslationError ? error.message : 'The request could not be translated.') }); }
  return attempt('qolaba', model, QOLABA_CHAT_URL, { Authorization: `Bearer ${process.env.QOLABA_API_KEY!.trim()}` }, payload, attemptTimeout('QOLABA_FALLBACK_TIMEOUT_MS', QOLABA_DEFAULT_ATTEMPT_MS), signal, fetchImpl, (json: OpenAIChatResponse) => fromOpenAIChatResponse(json, model));
}

function viaGemini(body: AnthropicMessagesBody, signal: AbortSignal | null | undefined, fetchImpl: typeof fetch): Promise<Outcome> {
  const id = geminiModel(body.model === `${INTERIM_MODEL_PREFIX}planning` ? 'planning' : 'fast');
  const model = `gemini:${id}`;
  let payload: ReturnType<typeof toGeminiRequest>;
  try { payload = toGeminiRequest(body, id); } catch (error) { return Promise.resolve({ failed: anthropicError(400, error instanceof TranslationError ? error.message : 'The request could not be translated.') }); }
  return attempt('gemini', model, `${GEMINI_API_BASE}/models/${id}:generateContent`, { 'x-goog-api-key': process.env.GEMINI_API_KEY!.trim() }, payload, attemptTimeout('GEMINI_FALLBACK_TIMEOUT_MS', undefined), signal, fetchImpl, (json: GeminiResponse) => fromGeminiResponse(json, model));
}

/**
 * Serves one Anthropic Messages request from the interim chain after Teable AI was found unavailable.
 * Qolaba's Gemini is tried before direct Gemini. A provider that failed within the last 30 seconds is skipped.
 */
export async function interimFallbackMessage(body: AnthropicMessagesBody, signal?: AbortSignal | null, reasons: string[] = [], fetchImpl: typeof fetch = fetch): Promise<Response> {
  for (const provider of ['qolaba', 'gemini'] as const) {
    if (!providerConfigured(provider)) { reasons.push(`${provider}:not-configured`); continue; }
    if (!providerAvailable(provider)) { reasons.push(`${provider}:recently-unavailable`); continue; }
    const outcome = await (provider === 'qolaba' ? viaQolaba : viaGemini)(body, signal, fetchImpl);
    if ('unavailable' in outcome) { markProviderUnavailable(provider); reasons.push(`${provider}:${outcome.unavailable}`); continue; }
    if ('failed' in outcome) return outcome.failed;
    recordIntelligenceCall({ provider, model: outcome.model, ...(reasons.length ? { fallbackReason: reasons.join('; ') } : {}) });
    return outcome.served;
  }
  return anthropicError(503, `TraceGrid intelligence providers are unavailable (${reasons.join('; ')}).`);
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
 * Wraps the Teable Messages transport. A request already resolved to an interim model goes to the chain.
 * An unavailable status or network failure from Teable sends the same request down the chain. A request
 * the caller cancelled or whose deadline passed is not resent.
 */
export function teableWithFallback(teableFetch: typeof fetch): typeof fetch {
  return async (input, init) => {
    const body = isMessagesRequest(input) ? requestBody(init) : undefined;
    if (!body) return teableFetch(input, init);
    if (isInterimModel(body.model)) return interimFallbackMessage(body, init?.signal, [teableIntelligenceConfigured() ? 'teable:recently-unavailable' : 'teable:not-configured']);
    if (!interimFallbackConfigured()) return teableFetch(input, init);
    let response: Response;
    try { response = await teableFetch(input, init); }
    catch (error) {
      if (init?.signal?.aborted || !(error instanceof TypeError)) throw error;
      markProviderUnavailable('teable');
      return interimFallbackMessage({ ...body, model: interimModel().model }, init?.signal, ['teable:network']);
    }
    if (unavailableStatus(response.status)) {
      await response.arrayBuffer().catch(() => undefined);
      markProviderUnavailable('teable');
      return interimFallbackMessage({ ...body, model: interimModel().model }, init?.signal, [`teable:http-${response.status}`]);
    }
    if (response.ok) recordIntelligenceCall({ provider: 'teable', model: body.model });
    return response;
  };
}
