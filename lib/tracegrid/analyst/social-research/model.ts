import 'server-only';
import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { intelligenceClient, latestOpenAiGpt, withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { withFeatureModel, type Feature } from '@/lib/tracegrid/feature-model';

/*
 * The model the Mission Conductor audits Social Research with: the Teable AI app-credit model the other Analyst
 * Workspace tools use, kept in this tool's own code (the Analyst Workspace silo). Every call is recorded in api_jobs
 * before it is sent.
 */

export type AppModel = { baseURL: string; apiKey: string; model: string; feature?: Feature };
const modelSchema = z.object({ models: z.array(z.object({ model: z.string(), isInstance: z.boolean().optional() })), defaults: z.object({ sm: z.string().optional(), md: z.string().optional(), lg: z.string().optional() }).optional() });

export function appModelCredentials(env: Record<string, string | undefined> = process.env) {
  const baseURL = env.TEABLE_AI_API_BASE_URL?.trim().replace(/\/$/, ''), apiKey = env.TEABLE_AI_API_KEY?.trim();
  return baseURL && apiKey ? { baseURL, apiKey } : null;
}

/** The latest GPT model the instance offers, else its defaults, else its first instance model. */
export async function loadAppModel(credentials: { baseURL: string; apiKey: string }, signal: AbortSignal): Promise<AppModel> {
  const response = await withApiCoordination('tracegrid-intelligence', 'list-models', () => fetch(`${credentials.baseURL}/models`, { headers: { Authorization: `Bearer ${credentials.apiKey}` }, cache: 'no-store', redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(6_000)]) }), { signal });
  if (response.status === 401 || response.status === 403) throw new RuntimeFailure('not_configured', 'TraceGrid intelligence rejected its credential, so the Mission Conductor could not audit the research.', 503);
  if (!response.ok) throw new RuntimeFailure('provider_error', `The Mission Conductor could not load an available app model (HTTP ${response.status}).`, 502);
  const parsed = modelSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new RuntimeFailure('provider_error', 'The Mission Conductor received an invalid model list.', 502);
  const instances = parsed.data.models.filter(model => model.isInstance === true), defaults = parsed.data.defaults;
  const model = latestOpenAiGpt(instances, defaults) ?? [defaults?.sm, defaults?.md, defaults?.lg].map(name => instances.find(item => item.model === name)).find(Boolean) ?? instances[0];
  if (!model) throw new RuntimeFailure('unavailable', 'No app-credit model is available for the Mission Conductor. Ask an administrator to check app intelligence.', 503);
  return { ...credentials, model: model.model, feature: 'social-research' };
}

function toolOf(name: string, description: string, schema: z.ZodTypeAny): Tool {
  const { $schema: _draft, ...json } = zodToJsonSchema(schema, { $refStrategy: 'none' }) as Record<string, unknown>;
  return { name, description, input_schema: { ...json, type: 'object' } as Tool['input_schema'] };
}

/** One forced tool call, validated against its schema; incomplete or invalid output is a provider error. */
async function runStructured<S extends z.ZodTypeAny>(client: AppModel | { client: import('@anthropic-ai/sdk').Anthropic; model: string }, call: { tool: string; description: string; schema: S; system: string; content: unknown; maxTokens: number; timeoutMs: number; signal: AbortSignal; label: string }): Promise<z.infer<S>> {
  const api = 'client' in client ? client.client : intelligenceClient(client.baseURL, client.apiKey, Math.floor(Math.max(1_000, call.timeoutMs)));
  const model = 'model' in client ? client.model : (client as AppModel).model;
  const message = await api.messages.stream({
    model, max_tokens: call.maxTokens, system: call.system,
    messages: [{ role: 'user', content: JSON.stringify(call.content) }],
    tools: [toolOf(call.tool, call.description, call.schema)], tool_choice: { type: 'tool', name: call.tool },
  }, { signal: call.signal }).finalMessage();
  const uses = message.content.filter(item => item.type === 'tool_use'), use = uses[0];
  if (message.stop_reason === 'max_tokens' || uses.length !== 1 || use?.type !== 'tool_use' || use.name !== call.tool) throw new RuntimeFailure('provider_error', `The Mission Conductor returned an incomplete ${call.label}.`, 502);
  const parsed = call.schema.safeParse(use.input);
  if (!parsed.success) throw new RuntimeFailure('provider_error', `The Mission Conductor returned an invalid ${call.label}.`, 502);
  return parsed.data;
}

/** One forced tool call. Routes to the feature's assigned provider (Social Research → Grok) with a logged Teable fallback. */
export async function structuredCall<S extends z.ZodTypeAny>(model: AppModel, call: { tool: string; description: string; schema: S; system: string; content: unknown; maxTokens: number; timeoutMs: number; signal: AbortSignal; label: string; feature?: Feature }): Promise<z.infer<S>> {
  const feature = call.feature ?? model.feature;
  if (feature) {
    return withFeatureModel(feature, chosen => runStructured(chosen, call), { signal: call.signal });
  }
  return runStructured(model, call);
}
