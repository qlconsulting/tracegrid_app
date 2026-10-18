import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { getCreditModel } from '../ai';
import { intelligenceClient, withApiCoordination } from '../runtime/api-call';
import { GEMINI_API_BASE, GEMINI_DEFAULT_FAST_MODEL, fromGeminiResponse, fromOpenAIChatResponse, toGeminiRequest, toOpenAIChatRequest, type AnthropicMessagesBody } from '../runtime/intelligence-fallback';
import { RuntimeFailure } from '../runtime/contracts';
import { agentBrain, type AgentBrain } from './governance';
import { agentTeableKey } from './teable-credentials';

const XAI_CHAT_URL = 'https://api.x.ai/v1/chat/completions';
const MODEL_NAME = /^[A-Za-z0-9._:-]{1,80}$/;
const GEMINI_NAME = /^gemini-[a-z0-9.-]{1,60}$/;

function configuredModel(name: string, fallback: string, pattern: RegExp) {
  const value = process.env[name]?.trim();
  return value && pattern.test(value) ? value : fallback;
}

function requireKey(name: string, brain: AgentBrain) {
  const key = process.env[name]?.trim();
  if (!key) throw new RuntimeFailure('not_configured', `${brain} is not configured for this agent. Nothing was sent.`, 503);
  return key;
}

function bodyFrom(params: Anthropic.MessageCreateParams): AnthropicMessagesBody {
  const choice = params.tool_choice;
  return {
    model: params.model,
    max_tokens: params.max_tokens,
    system: typeof params.system === 'string' ? params.system : undefined,
    messages: params.messages as AnthropicMessagesBody['messages'],
    tools: params.tools?.map(tool => ({ name: tool.name, description: tool.description, input_schema: tool.input_schema as Record<string, unknown> })),
    tool_choice: choice && choice.type !== 'none' ? { type: choice.type === 'tool' ? 'tool' : choice.type, name: choice.type === 'tool' ? choice.name : undefined } : undefined,
  };
}

async function postJson(provider: string, operation: string, url: string, headers: Record<string, string>, payload: unknown, signal?: AbortSignal) {
  const response = await withApiCoordination(provider, operation, () => fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
    cache: 'no-store',
    redirect: 'manual',
    signal,
  }), { signal });
  if (!response.ok || (response.status >= 300 && response.status < 400)) {
    await response.body?.cancel();
    throw new RuntimeFailure('provider_error', `${provider} did not complete the agent request (HTTP ${response.status}). No retry was made.`, response.status === 401 || response.status === 403 ? 503 : 502);
  }
  return response.json();
}

function translatedClient(create: (params: Anthropic.MessageCreateParams, options?: { signal?: AbortSignal }) => Promise<Anthropic.Message>): Anthropic {
  // A translated provider has no native streaming. `stream` runs the same buffered call and exposes `finalMessage()`,
  // which is all callers (e.g. the analyst structured call) use; it keeps the one request and never splits it.
  const stream = (params: Anthropic.MessageCreateParams, options?: { signal?: AbortSignal }) => {
    const message = create(params, options);
    return { finalMessage: () => message } as unknown as ReturnType<Anthropic['messages']['stream']>;
  };
  return { messages: { create, stream } } as unknown as Anthropic;
}

async function googleClient(signal?: AbortSignal): Promise<{ client: Anthropic; model: string }> {
  const key = requireKey('GEMINI_API_KEY', 'google');
  const model = configuredModel('GEMINI_FALLBACK_FAST_MODEL', GEMINI_DEFAULT_FAST_MODEL, GEMINI_NAME);
  return {
    model,
    client: translatedClient(async params => {
      const body = bodyFrom({ ...params, model });
      const payload = toGeminiRequest(body, model);
      const json = await postJson('gemini', 'agent-reasoning', `${GEMINI_API_BASE}/models/${model}:generateContent`, { 'x-goog-api-key': key }, payload, signal);
      return fromGeminiResponse(json, model) as Anthropic.Message;
    }),
  };
}

export type XaiLiveSearchOptions = {
  /** Search mode. Defaults to env XAI_LIVE_SEARCH_MODE, else 'on' (live X is on by default for every Grok surface). */
  mode?: 'off' | 'auto' | 'on';
  /** Only consider posts from these X handles (no '@'); mutually exclusive with excludedHandles — included wins. Max 20. */
  includedHandles?: readonly string[];
  /** Ignore posts from these X handles (no '@'); applied only when includedHandles is empty. Max 20. */
  excludedHandles?: readonly string[];
  /** Restrict to posts on/after this date (YYYY-MM-DD). */
  fromDate?: string;
  /** Restrict to posts before this date (YYYY-MM-DD). */
  toDate?: string;
};

const X_HANDLE = /^[A-Za-z0-9_]{1,15}$/;
const X_DATE = /^\d{4}-\d{2}-\d{2}$/;
const LIVE_SEARCH_MODES = ['off', 'auto', 'on'] as const;

/**
 * xAI Live Search parameters that make a Grok chat-completions call pull live posts directly from X (owner policy
 * 2026-10-18). Encoded on every xAI reasoning call — the six Grok surfaces (agents a3/a4/a5; features entity-search,
 * social-research, grid-news) and any X intake input routed to Grok — so Grok answers from current X content, not
 * parametric memory. `sources` is X only. Live X is ON by default; set XAI_LIVE_SEARCH_MODE=off|auto to change the
 * global default without a code change. included/excluded handles are mutually exclusive (included wins); handles and
 * dates are validated and any malformed value is dropped so a bad input can never silently widen or break the request.
 */
export function xaiLiveSearchParameters(options: XaiLiveSearchOptions = {}): Record<string, unknown> {
  const envMode = process.env.XAI_LIVE_SEARCH_MODE?.trim() as (typeof LIVE_SEARCH_MODES)[number] | undefined;
  const mode = options.mode ?? (envMode && LIVE_SEARCH_MODES.includes(envMode) ? envMode : 'on');
  const x: Record<string, unknown> = { type: 'x' };
  const included = (options.includedHandles ?? []).filter(handle => X_HANDLE.test(handle)).slice(0, 20);
  const excluded = (options.excludedHandles ?? []).filter(handle => X_HANDLE.test(handle)).slice(0, 20);
  if (included.length) x.included_x_handles = included;
  else if (excluded.length) x.excluded_x_handles = excluded;
  const params: Record<string, unknown> = { mode, return_citations: true, sources: [x] };
  if (options.fromDate && X_DATE.test(options.fromDate)) params.from_date = options.fromDate;
  if (options.toDate && X_DATE.test(options.toDate)) params.to_date = options.toDate;
  const max = Number(process.env.XAI_LIVE_SEARCH_MAX);
  if (Number.isInteger(max) && max > 0 && max <= 50) params.max_search_results = max;
  return params;
}

async function xaiClient(signal?: AbortSignal, search?: XaiLiveSearchOptions): Promise<{ client: Anthropic; model: string }> {
  const key = requireKey('XAI_API_KEY', 'xai');
  const model = configuredModel('XAI_MODEL', 'grok-4', MODEL_NAME);
  const searchParameters = xaiLiveSearchParameters(search);
  return {
    model,
    client: translatedClient(async params => {
      const body = bodyFrom({ ...params, model });
      const payload = toOpenAIChatRequest(body, model);
      // Live Search is injected ONLY here on the xAI path — never in the shared translator, which keeps provider
      // tools off (built_in_tools: 'none') for the other OpenAI-compatible backends. This is how Grok pulls live X.
      const json = await postJson('xai', 'agent-reasoning', XAI_CHAT_URL, { Authorization: `Bearer ${key}` }, { ...payload, search_parameters: searchParameters }, signal);
      return fromOpenAIChatResponse(json, model) as Anthropic.Message;
    }),
  };
}

async function anthropicClient(): Promise<{ client: Anthropic; model: string }> {
  const key = requireKey('ANTHROPIC_API_KEY', 'anthropic');
  const model = configuredModel('ANTHROPIC_MODEL', 'claude-sonnet-4-5', MODEL_NAME);
  return { model, client: new Anthropic({ apiKey: key, maxRetries: 0, timeout: 100_000, fetch: (input, init) => withApiCoordination('anthropic', 'agent-reasoning', () => fetch(input, init), { signal: init?.signal ?? undefined }) }) };
}

/** The Teable AI proxy client, the system default and the shared backup. Uses the agents credential, never the base token. */
async function teableProxyClient(teableModel?: string): Promise<{ client: Anthropic; model: string }> {
  if (!process.env.TEABLE_AI_API_BASE_URL?.trim()) throw new RuntimeFailure('not_configured', 'teable is not configured. Nothing was sent.', 503);
  const agentsKey = agentTeableKey();
  const model = teableModel ?? (await getCreditModel()).model;
  return { model, client: intelligenceClient(process.env.TEABLE_AI_API_BASE_URL, agentsKey, 100000) };
}

/**
 * One provider's reasoning client, by brain. Shared by agent reasoning and by feature (non-agent) model routing so
 * every surface speaks the same Anthropic Messages shape. A missing key for the chosen provider sends nothing and
 * never silently switches provider here; feature-level Teable backup is an explicit, logged decision in feature-model.ts.
 */
export async function providerReasoningClient(brain: AgentBrain, signal?: AbortSignal, teableModel?: string, xaiSearch?: XaiLiveSearchOptions): Promise<{ client: Anthropic; model: string }> {
  if (brain === 'google') return googleClient(signal);
  if (brain === 'xai') return xaiClient(signal, xaiSearch);
  if (brain === 'anthropic') return anthropicClient();
  return teableProxyClient(teableModel);
}

/**
 * The agent's encoded brain. A missing key sends nothing and does not fall back to another provider. `xaiSearch` scopes
 * the Grok Live Search for this run (date window + X handles); it is ignored for non-xai brains.
 */
export async function agentReasoningClient(agentId: string, signal?: AbortSignal, teableModel?: string, xaiSearch?: XaiLiveSearchOptions): Promise<{ client: Anthropic; model: string }> {
  return providerReasoningClient(agentBrain(agentId), signal, teableModel, xaiSearch);
}
