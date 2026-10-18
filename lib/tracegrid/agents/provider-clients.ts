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

async function xaiClient(signal?: AbortSignal): Promise<{ client: Anthropic; model: string }> {
  const key = requireKey('XAI_API_KEY', 'xai');
  const model = configuredModel('XAI_MODEL', 'grok-4', MODEL_NAME);
  return {
    model,
    client: translatedClient(async params => {
      const body = bodyFrom({ ...params, model });
      const payload = toOpenAIChatRequest(body, model);
      const json = await postJson('xai', 'agent-reasoning', XAI_CHAT_URL, { Authorization: `Bearer ${key}` }, payload, signal);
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
export async function providerReasoningClient(brain: AgentBrain, signal?: AbortSignal, teableModel?: string): Promise<{ client: Anthropic; model: string }> {
  if (brain === 'google') return googleClient(signal);
  if (brain === 'xai') return xaiClient(signal);
  if (brain === 'anthropic') return anthropicClient();
  return teableProxyClient(teableModel);
}

/** The agent's encoded brain. A missing key sends nothing and does not fall back to another provider. */
export async function agentReasoningClient(agentId: string, signal?: AbortSignal, teableModel?: string): Promise<{ client: Anthropic; model: string }> {
  return providerReasoningClient(agentBrain(agentId), signal, teableModel);
}
