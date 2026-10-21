import 'server-only';
import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { intelligenceClient, latestOpenAiGpt, withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { withFeatureModel, type Feature } from '@/lib/tracegrid/feature-model';

/** The Teable AI app-credit model, the same credentials Axiom Forge uses. `feature` routes to the owner-assigned provider. */
export type AppModel = { baseURL: string; apiKey: string; model: string; feature?: Feature };
const modelSchema = z.object({ models: z.array(z.object({ model: z.string(), isInstance: z.boolean().optional() })), defaults: z.object({ sm: z.string().optional(), md: z.string().optional(), lg: z.string().optional() }).optional() });

export function appModelCredentials() {
  const baseURL = process.env.TEABLE_AI_API_BASE_URL?.trim().replace(/\/$/, ''), apiKey = process.env.TEABLE_AI_API_KEY?.trim();
  return baseURL && apiKey ? { baseURL, apiKey } : null;
}

/** The latest GPT model the instance offers, else its defaults, else its first instance model. */
export async function loadAppModel(credentials: { baseURL: string; apiKey: string }, signal: AbortSignal): Promise<AppModel> {
  const response = await withApiCoordination('tracegrid-intelligence', 'list-models', () => fetch(`${credentials.baseURL}/models`, { headers: { Authorization: `Bearer ${credentials.apiKey}` }, cache: 'no-store', redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(6_000)]) }), { signal });
  if (response.status === 401 || response.status === 403) throw new RuntimeFailure('not_configured', 'TraceGrid intelligence rejected its credential. No analysis was run.', 503);
  if (!response.ok) throw new RuntimeFailure('provider_error', `The analysis assistant could not load an available app model (HTTP ${response.status}).`, 502);
  const parsed = modelSchema.safeParse(await response.json());
  if (!parsed.success) throw new RuntimeFailure('provider_error', 'The analysis assistant received an invalid model list.', 502);
  const instances = parsed.data.models.filter(model => model.isInstance === true), defaults = parsed.data.defaults;
  const model = latestOpenAiGpt(instances, defaults) ?? [defaults?.sm, defaults?.md, defaults?.lg].map(name => instances.find(item => item.model === name)).find(Boolean) ?? instances[0];
  if (!model) throw new RuntimeFailure('unavailable', 'No app-credit analysis model is available. Ask an administrator to check app intelligence.', 503);
  return { ...credentials, model: model.model, feature: 'information-domain' };
}

/** The tool-schema shape the app's other credit-model calls use: no $schema key, an object at the root. */
function toolOf(name: string, description: string, schema: z.ZodTypeAny): Tool {
  const { $schema: _draft, ...json } = zodToJsonSchema(schema, { $refStrategy: 'none' }) as Record<string, unknown>;
  return { name, description, input_schema: { ...json, type: 'object' } as Tool['input_schema'] };
}

/** A reply cut off at its length limit (max_tokens): asking again for less may fit. */
export class ReplyCutOff extends RuntimeFailure {}

/**
 * One forced tool call, validated against its schema. Incomplete or invalid output is a provider error that names the
 * fields that failed (ReplyCutOff when the reply ran past its length limit); provider and connection errors are left
 * to the caller, which knows the stage. `inspect` sees the reply as the model wrote it, before it is validated.
 */
/** Run one forced-tool stream against a given client/model and validate it. Shared by the Teable and feature paths. */
async function runStructured<S extends z.ZodTypeAny>(client: AppModel | { client: import('@anthropic-ai/sdk').Anthropic; model: string }, call: { tool: string; description: string; schema: S; system: string; content: unknown; maxTokens: number; timeoutMs: number; signal: AbortSignal; label: string; inspect?: (input: unknown) => void }): Promise<z.infer<S>> {
  const api = 'client' in client ? client.client : intelligenceClient(client.baseURL, client.apiKey, Math.floor(Math.max(1_000, call.timeoutMs)));
  const model = 'model' in client ? client.model : (client as AppModel).model;
  // Stream the forced tool call so a long, exhaustive reply keeps the connection alive. A buffered (non-streaming)
  // completion is what the app-credit gateway times out (HTTP 504) when the analysis is large; finalMessage()
  // reassembles exactly the Message the validation below expects.
  const message = await api.messages.stream({
    model, max_tokens: call.maxTokens, system: call.system,
    messages: [{ role: 'user', content: JSON.stringify(call.content) }],
    tools: [toolOf(call.tool, call.description, call.schema)], tool_choice: { type: 'tool', name: call.tool },
  }, { signal: call.signal }).finalMessage();
  const uses = message.content.filter(item => item.type === 'tool_use'), use = uses[0];
  if (message.stop_reason === 'max_tokens') throw new ReplyCutOff('provider_error', `The analysis assistant returned an incomplete ${call.label}. Try again.`, 502);
  if (uses.length !== 1 || use?.type !== 'tool_use' || use.name !== call.tool) throw new RuntimeFailure('provider_error', `The analysis assistant returned an incomplete ${call.label}. Try again.`, 502);
  call.inspect?.(use.input);
  const parsed = call.schema.safeParse(use.input);
  if (!parsed.success) throw new RuntimeFailure('provider_error', `The analysis assistant returned an invalid ${call.label} (${[...new Set(parsed.error.issues.slice(0, 6).map(issue => issue.path.filter(part => typeof part === 'string').join('.') || 'root'))].join(', ')}). Try again.`, 502);
  return parsed.data;
}

/**
 * One forced tool call. When `call.feature` is set, routes to that feature's assigned provider (e.g. Information Domain
 * Analysis → Claude) with a logged Teable fallback on failure; otherwise uses the Teable `model` directly as before.
 */
export async function structuredCall<S extends z.ZodTypeAny>(model: AppModel, call: { tool: string; description: string; schema: S; system: string; content: unknown; maxTokens: number; timeoutMs: number; signal: AbortSignal; label: string; inspect?: (input: unknown) => void; feature?: Feature }): Promise<z.infer<S>> {
  const feature = call.feature ?? model.feature;
  if (feature) {
    return withFeatureModel(feature, chosen => runStructured(chosen, call), { signal: call.signal });
  }
  return runStructured(model, call);
}
