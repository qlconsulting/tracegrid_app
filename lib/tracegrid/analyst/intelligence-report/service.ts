import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { z } from 'zod';
import { intelligenceClient, latestOpenAiGpt, withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { iirAssistantReplySchema, type IirAssistantReply, type IirChatRequest } from './contract';
import { IIR_CREDIBILITY, IIR_FIELDS, IIR_RELIABILITY } from './template';

const string = (maxLength: number) => ({ type: 'string', maxLength });
const updateProperties = Object.fromEntries(IIR_FIELDS.map(field => [field.key,
  field.kind === 'paragraphs' ? { type: 'array', maxItems: 30, items: string(4000), description: field.guidance }
  : field.kind === 'grade' ? { type: 'string', enum: [...(field.key === 'sourceReliability' ? IIR_RELIABILITY : IIR_CREDIBILITY), ''], description: field.guidance }
  : { ...string(field.kind === 'line' ? 300 : 6000), description: field.guidance }]));

const tool: Tool = {
  name: 'propose_iir_update',
  description: 'Reply to the analyst and propose values for Intelligence Information Report fields supported by what the analyst supplied.',
  input_schema: {
    type: 'object',
    properties: {
      reply: { ...string(4000), description: 'What you filled or changed, and what is still missing.' },
      updates: { type: 'object', properties: updateProperties, additionalProperties: false, description: 'Only fields the analyst supplied information for.' },
      questions: { type: 'array', maxItems: 5, items: string(300), description: 'Short questions for missing essentials.' },
    },
    required: ['reply', 'updates', 'questions'],
    additionalProperties: false,
  },
};

const SYSTEM = [
  'You help a TraceGrid analyst draft an Intelligence Information Report (IIR) in the TraceGrid report format: country, subject, date of information, place and date acquired, source, summary, numbered text and field comment, under the caveat that it is unevaluated information.',
  'Present the report workflow and assistance as TraceGrid. Do not attribute the application, template or underlying tools to external organizations. Preserve the actual names, citations and quotations of sources in the analyst’s evidence.',
  'TraceGrid handles unclassified, open-source information only. The classification line is fixed at UNCLASSIFIED; never add or suggest other markings.',
  'Use only information the analyst gave in this conversation, including source text they pasted. Never invent facts, sources, names, dates, places, figures or grades. Leave a field out of updates when the analyst has not supplied it.',
  'Report what the source says, attributed to the source, in neutral language. Keep the analyst\'s own context and caveats in Field comment. Text is a list of paragraphs without numbers.',
  'Set source reliability (A to F) and information credibility (1 to 6) only when the analyst states them.',
  'In reply, say briefly what you filled and ask for missing essentials: subject, country, date of information and a source description.',
].join(' ');

const modelList = z.object({
  defaults: z.object({ sm: z.string().optional(), md: z.string().optional(), lg: z.string().optional() }).optional(),
  models: z.array(z.object({ model: z.string(), isInstance: z.boolean().optional() })),
});
const unavailable = () => new RuntimeFailure('unavailable', 'The report assistant is unavailable right now. Your draft is kept; try again shortly.', 503);

/** The app's Teable-credit instance model; BYOK models are not used. */
async function instanceModel(baseURL: string, apiKey: string) {
  const response = await withApiCoordination('tracegrid-intelligence', 'list-models', () => fetch(`${baseURL}/models`, { headers: { Authorization: `Bearer ${apiKey}` }, cache: 'no-store', signal: AbortSignal.timeout(15000) })).catch(() => null);
  if (!response?.ok) throw unavailable();
  const parsed = modelList.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw unavailable();
  const instances = parsed.data.models.filter(model => model.isInstance);
  const defaults = parsed.data.defaults;
  const model = latestOpenAiGpt(instances, defaults) ?? [defaults?.md, defaults?.sm, defaults?.lg].map(key => instances.find(item => item.model === key)).find(Boolean) ?? instances[0];
  if (!model) throw unavailable();
  return model.model;
}

/** One forced tool call per chat turn. A failed reply is reported, never repeated. */
export async function draftIntelligenceReport(input: IirChatRequest): Promise<IirAssistantReply> {
  const baseURL = process.env.TEABLE_AI_API_BASE_URL?.trim().replace(/\/$/, ''), apiKey = process.env.TEABLE_AI_API_KEY?.trim();
  if (!baseURL || !apiKey) throw unavailable();
  const model = await instanceModel(baseURL, apiKey);
  const client = intelligenceClient(baseURL, apiKey, 50000);
  let message;
  try {
    message = await client.messages.create({
      model,
      max_tokens: 3000,
      system: `${SYSTEM}\nCURRENT DRAFT (analyst-edited fields are kept even if you propose changes): ${JSON.stringify(input.draft)}`,
      messages: input.messages.map(item => ({ role: item.role, content: item.content })),
      tools: [tool],
      tool_choice: { type: 'tool', name: tool.name },
    });
  } catch (error) {
    if (error instanceof Anthropic.APIConnectionTimeoutError) throw new RuntimeFailure('timeout', 'The report assistant did not answer in time. Your draft is kept; try again.', 504);
    if (error instanceof Anthropic.APIError) throw new RuntimeFailure('provider_error', `The report assistant request failed (HTTP ${error.status ?? 502}). Your draft is kept; try again.`, 502);
    throw unavailable();
  }
  if (message.stop_reason === 'max_tokens') throw new RuntimeFailure('provider_error', 'The report assistant reply was cut off. Ask for a shorter update.', 502);
  const call = message.content.find(item => item.type === 'tool_use' && item.name === tool.name);
  const parsed = call && call.type === 'tool_use' ? iirAssistantReplySchema.safeParse(call.input) : undefined;
  if (!parsed?.success) throw new RuntimeFailure('provider_error', 'The report assistant returned an incomplete reply. Your draft is kept; try again.', 502);
  return parsed.data;
}
