import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import {
  fromGeminiResponse, fromOpenAIChatResponse, GEMINI_FOREIGN_CALL_SIGNATURE, intelligenceBlockers, interimFallbackMessage, interimModel, isInterimModel,
  markProviderUnavailable, PROVIDER_RETRY_AFTER_MS, providerAvailable, resetProviderMemory, teableProbeUnavailable, teableWithFallback, toGeminiRequest,
  toOpenAIChatRequest, useInterimFallback, withIntelligenceAttribution, type AnthropicMessagesBody, type IntelligenceAttribution,
} from '../lib/tracegrid/runtime/intelligence-fallback';

const QOLABA_KEY = 'controlled-qolaba-key', GEMINI_KEY = 'controlled-gemini-key';
const names = ['QOLABA_API_KEY', 'GEMINI_API_KEY', 'GEMINI_FALLBACK_FAST_MODEL', 'GEMINI_FALLBACK_PLANNING_MODEL', 'QOLABA_FALLBACK_TIMEOUT_MS', 'GEMINI_FALLBACK_TIMEOUT_MS', 'TEABLE_AI_API_BASE_URL', 'TEABLE_AI_API_KEY'] as const;
const saved = Object.fromEntries(names.map(name => [name, process.env[name]]));
const originalFetch = globalThis.fetch;
beforeEach(() => {
  for (const name of names) delete process.env[name];
  Object.assign(process.env, { QOLABA_API_KEY: QOLABA_KEY, GEMINI_API_KEY: GEMINI_KEY, TEABLE_AI_API_BASE_URL: 'https://teable-ai.test', TEABLE_AI_API_KEY: 'controlled-teable-key' });
  resetProviderMemory();
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const name of names) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
  resetProviderMemory();
});

const outputTool = { name: 'record_stage', description: 'Record this stage.', input_schema: { $schema: 'http://json-schema.org/draft-07/schema#', type: 'object', properties: { passed: { type: 'boolean' } }, required: ['passed'], additionalProperties: false } };
const body: AnthropicMessagesBody = { model: interimModel().model, max_tokens: 4000, system: 'Controlled system', messages: [{ role: 'user', content: 'Controlled prompt' }], tools: [outputTool], tool_choice: { type: 'tool', name: 'record_stage' } };
const qolabaOk = () => Response.json({ choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: [{ id: 'call_qolaba1', function: { name: 'record_stage', arguments: '{"passed":true}' } }] } }], usage: { prompt_tokens: 9, completion_tokens: 3 } });
const geminiOk = () => Response.json({ candidates: [{ content: { parts: [{ text: 'private', thought: true }, { functionCall: { name: 'record_stage', args: { passed: false } } }] }, finishReason: 'STOP' }] });
type Route = (init: RequestInit) => Response | Promise<Response>;
function providers(routes: { teable?: Route; qolaba?: Route; gemini?: Route }) {
  const seen: { host: string; url: string; init: RequestInit }[] = [];
  const handle = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    const host = new URL(url).host;
    seen.push({ host, url, init });
    const route = host === 'teable-ai.test' ? routes.teable : host === 'api.platform.qolaba.ai' ? routes.qolaba : host === 'generativelanguage.googleapis.com' ? routes.gemini : undefined;
    if (!route) throw new Error(`unexpected host ${host}`);
    return route(init);
  };
  globalThis.fetch = handle as typeof fetch;
  return { seen, hosts: () => seen.map(item => item.host), teable: handle as typeof fetch };
}
const hang: Route = init => new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal!.reason), { once: true }));
const client = (teable: typeof fetch) => new Anthropic({ baseURL: 'https://teable-ai.test', apiKey: 'controlled-teable-key', maxRetries: 0, timeout: 60_000, fetch: teableWithFallback(teable) });
const create = (anthropic: Anthropic, model = 'teable-model') => anthropic.messages.create({ model, max_tokens: 4000, system: 'S', messages: [{ role: 'user', content: 'P' }], tools: [outputTool as never], tool_choice: { type: 'tool', name: 'record_stage', disable_parallel_tool_use: true } });

test('interim models are fixed names; Gemini models are configurable by env name and validated', () => {
  assert.equal(interimModel().model, 'tracegrid-interim:fast');
  assert.equal(interimModel('lg').model, 'tracegrid-interim:planning');
  assert.equal(isInterimModel('tracegrid-interim:fast'), true);
  assert.equal(isInterimModel('tracegrid-interim:../x'), false);
  const request = (model: string) => (toGeminiRequest(body, model) as any).generationConfig.thinkingConfig;
  assert.deepEqual(request('gemini-3.8-flash'), { thinkingLevel: 'low' });
  assert.deepEqual(request('gemini-3.1-pro-preview'), { thinkingLevel: 'high' });
  assert.equal(request('gemini-2.5-flash'), undefined);
});

test('blockers clear when Teable, Qolaba or Gemini is configured', () => {
  assert.deepEqual(intelligenceBlockers(), []);
  delete process.env.TEABLE_AI_API_KEY; delete process.env.GEMINI_API_KEY;
  assert.deepEqual(intelligenceBlockers(), []);
  delete process.env.QOLABA_API_KEY;
  assert.deepEqual(intelligenceBlockers(), ['TraceGrid intelligence is not configured.']);
});

test('Teable stays first and is tried again after the 30-second memory window', () => {
  assert.equal(useInterimFallback(), false);
  markProviderUnavailable('teable', 1_000);
  assert.equal(useInterimFallback(1_000 + PROVIDER_RETRY_AFTER_MS - 1), true);
  assert.equal(useInterimFallback(1_000 + PROVIDER_RETRY_AFTER_MS), false);
  delete process.env.TEABLE_AI_API_KEY;
  assert.equal(useInterimFallback(), true);
  delete process.env.QOLABA_API_KEY; delete process.env.GEMINI_API_KEY;
  assert.equal(useInterimFallback(), false);
});

test('the Teable catalog probe treats access, payment, model, capacity, server, timeout and network failures as unavailable', () => {
  const failure = (status: number) => Object.assign(new Error('x'), { status });
  for (const status of [401, 402, 403, 404, 408, 429, 500, 503]) assert.equal(teableProbeUnavailable(failure(status)), true, String(status));
  for (const status of [400, 422]) assert.equal(teableProbeUnavailable(failure(status)), false, String(status));
  assert.equal(teableProbeUnavailable(new DOMException('slow', 'TimeoutError')), true);
  assert.equal(teableProbeUnavailable(new TypeError('fetch failed')), true);
  assert.equal(teableProbeUnavailable(new Error('Unable to load Teable AI models (402)')), true);
  assert.equal(teableProbeUnavailable(new DOMException('cancelled', 'AbortError')), false);
  assert.equal(teableProbeUnavailable(new Error('No Teable-credit model is available')), false);
});

test('Qolaba requests use OpenAI chat format with forced output and provider web tools off', () => {
  const conversation: AnthropicMessagesBody = { ...body, messages: [
    { role: 'user', content: 'Question' },
    { role: 'assistant', content: [{ type: 'text', text: 'Reading.' }, { type: 'tool_use', id: 'toolu_1', name: 'read_intake', input: { field: 'name' } }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: [{ type: 'text', text: 'Coastal' }] }] },
  ] };
  const request = toOpenAIChatRequest(conversation, 'google/gemini-2.5-flash') as any;
  assert.equal(request.model, 'google/gemini-2.5-flash');
  assert.equal(request.built_in_tools, 'none');
  assert.equal(request.stream, false);
  assert.deepEqual(request.tool_choice, { type: 'function', function: { name: 'record_stage' } });
  assert.deepEqual(request.messages, [
    { role: 'system', content: 'Controlled system' },
    { role: 'user', content: 'Question' },
    { role: 'assistant', content: 'Reading.', tool_calls: [{ id: 'toolu_1', type: 'function', function: { name: 'read_intake', arguments: '{"field":"name"}' } }] },
    { role: 'tool', tool_call_id: 'toolu_1', content: 'Coastal' },
  ]);
  assert.equal(toOpenAIChatRequest({ ...body, tool_choice: { type: 'any' } }, 'm').tool_choice, 'required');
  assert.equal(toOpenAIChatRequest({ ...body, tools: undefined, tool_choice: undefined }, 'm').tool_choice, undefined);
});

test('OpenAI and Gemini responses translate to Anthropic messages; thought and non-text parts are dropped', () => {
  const qolaba = fromOpenAIChatResponse({ choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: [{ id: 'call_1', function: { name: 'record_stage', arguments: { passed: true } } }] } }] }, 'qolaba:google/gemini-2.5-flash');
  assert.deepEqual(qolaba.content, [{ type: 'tool_use', id: 'call_1', name: 'record_stage', input: { passed: true } }]);
  assert.equal(qolaba.stop_reason, 'tool_use');
  assert.equal(fromOpenAIChatResponse({ choices: [{ finish_reason: 'length', message: { content: 'partial' } }] }, 'm').stop_reason, 'max_tokens');
  assert.throws(() => fromOpenAIChatResponse({ choices: [{ message: { tool_calls: [{ id: 'c', function: { name: 'x', arguments: '{bad' } }] } }] }, 'm'), /unreadable tool arguments/);
  const gemini = fromGeminiResponse({ candidates: [{ content: { parts: [{ text: 'plan', thought: true }, { inlineData: { mimeType: 'image/png' } } as never, { text: '{"a":' }, { text: '1}' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2, thoughtsTokenCount: 4 } }, 'gemini:gemini-3.8-flash');
  assert.deepEqual(gemini.content, [{ type: 'text', text: '{"a":1}' }]);
  assert.deepEqual(gemini.usage, { input_tokens: 5, output_tokens: 6 });
  assert.equal(fromGeminiResponse({ candidates: [{ content: { parts: [{ text: 'x' }] }, finishReason: 'MAX_TOKENS' }] }, 'm').stop_reason, 'max_tokens');
});

test('Gemini thought signatures survive tool rounds and calls from other providers get the documented placeholder', () => {
  const reply = fromGeminiResponse({ candidates: [{ content: { parts: [{ functionCall: { name: 'read_intake', args: {} }, thoughtSignature: 'c2ln+/=' }] }, finishReason: 'STOP' }] }, 'm');
  const id = (reply.content[0] as { id: string }).id;
  assert.match(id, /^[A-Za-z0-9_-]+$/);
  const contents = (toGeminiRequest({ ...body, messages: [
    { role: 'user', content: 'Q' },
    { role: 'assistant', content: reply.content as never },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'done' }] },
    { role: 'assistant', content: [{ type: 'tool_use', id: 'call_qolaba1', name: 'read_intake', input: {} }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call_qolaba1', content: 'done' }] },
  ] }, 'gemini-3.8-flash') as any).contents;
  assert.equal(contents[1].parts[0].thoughtSignature, 'c2ln+/=');
  assert.deepEqual(contents[2].parts[0].functionResponse, { name: 'read_intake', response: { content: 'done' } });
  assert.equal(contents[3].parts[0].thoughtSignature, GEMINI_FOREIGN_CALL_SIGNATURE);
  const declaration = (toGeminiRequest(body, 'gemini-3.8-flash') as any).tools[0].functionDeclarations[0];
  assert.equal(declaration.parametersJsonSchema.$schema, undefined);
});

test('Teable 401, then Qolaba 503, then Gemini answers; every step is recorded and keys stay in headers', async () => {
  const wire = providers({ teable: () => Response.json({ message: 'AI proxy token not found or revoked' }, { status: 401 }), qolaba: () => new Response('', { status: 503 }), gemini: geminiOk });
  const calls: IntelligenceAttribution[] = [];
  const message = await withIntelligenceAttribution(calls, () => create(client(wire.teable)));
  assert.deepEqual(wire.hosts(), ['teable-ai.test', 'api.platform.qolaba.ai', 'generativelanguage.googleapis.com']);
  assert.equal(message.model, 'gemini:gemini-3.8-flash');
  assert.deepEqual(message.content[0].type === 'tool_use' ? message.content[0].input : null, { passed: false });
  assert.deepEqual(calls.map(call => [call.provider, call.model, call.fallbackReason]), [['gemini', 'gemini:gemini-3.8-flash', 'teable:http-401; qolaba:http-503']]);
  const [, qolaba, gemini] = wire.seen;
  assert.equal((qolaba.init.headers as Record<string, string>).Authorization, `Bearer ${QOLABA_KEY}`);
  assert.equal((gemini.init.headers as Record<string, string>)['x-goog-api-key'], GEMINI_KEY);
  assert.equal(gemini.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
  for (const item of [qolaba, gemini]) { assert.equal(item.init.redirect, 'manual'); assert.equal(item.url.includes(QOLABA_KEY) || item.url.includes(GEMINI_KEY), false); assert.equal(String(item.init.body).includes(GEMINI_KEY), false); }
  assert.equal(providerAvailable('teable'), false);
  assert.equal(providerAvailable('qolaba'), false);
  assert.equal(providerAvailable('gemini'), true);
});

test('Qolaba answers after a Teable outage and direct Gemini is not called', async () => {
  const wire = providers({ teable: () => new Response('', { status: 502 }), qolaba: qolabaOk, gemini: () => { throw new Error('Gemini must not be called'); } });
  const calls: IntelligenceAttribution[] = [];
  const message = await withIntelligenceAttribution(calls, () => create(client(wire.teable)));
  assert.deepEqual(wire.hosts(), ['teable-ai.test', 'api.platform.qolaba.ai']);
  assert.equal(message.model, 'qolaba:google/gemini-2.5-flash');
  assert.deepEqual(JSON.parse(String(wire.seen[1].init.body)).model, 'google/gemini-2.5-flash');
  assert.deepEqual(calls.map(call => [call.provider, call.fallbackReason]), [['qolaba', 'teable:http-502']]);
});

for (const [label, route, reason] of [
  ['payment required', () => new Response('', { status: 402 }), 'http-402'],
  ['model unavailable', () => new Response('', { status: 404 }), 'http-404'],
  ['rate limited', () => new Response('', { status: 429 }), 'http-429'],
  ['a network error', () => { throw new TypeError('fetch failed'); }, 'network'],
  ['a redirect', () => new Response(null, { status: 302, headers: { location: 'https://elsewhere.test/' } }), 'redirect-302'],
] as [string, Route, string][]) {
  test(`Qolaba ${label} moves on to direct Gemini`, async () => {
    const wire = providers({ qolaba: route, gemini: geminiOk });
    const calls: IntelligenceAttribution[] = [];
    const response = await withIntelligenceAttribution(calls, () => interimFallbackMessage(body, undefined, ['teable:http-401']));
    assert.equal(response.status, 200);
    assert.deepEqual(wire.hosts(), ['api.platform.qolaba.ai', 'generativelanguage.googleapis.com']);
    assert.equal(calls[0].fallbackReason, `teable:http-401; qolaba:${reason}`);
  });
}

test('a Qolaba attempt that exceeds its own timeout moves on inside the caller deadline', async () => {
  process.env.QOLABA_FALLBACK_TIMEOUT_MS = '30';
  const wire = providers({ qolaba: hang, gemini: geminiOk });
  const calls: IntelligenceAttribution[] = [];
  const response = await withIntelligenceAttribution(calls, () => interimFallbackMessage(body, AbortSignal.timeout(10_000), []));
  assert.equal(response.status, 200);
  assert.deepEqual(wire.hosts(), ['api.platform.qolaba.ai', 'generativelanguage.googleapis.com']);
  assert.equal(calls[0].fallbackReason, 'qolaba:timeout');
});

test('a missing Qolaba key skips straight to Gemini', async () => {
  delete process.env.QOLABA_API_KEY;
  const wire = providers({ gemini: geminiOk });
  const calls: IntelligenceAttribution[] = [];
  await withIntelligenceAttribution(calls, () => interimFallbackMessage(body, undefined, ['teable:not-configured']));
  assert.deepEqual(wire.hosts(), ['generativelanguage.googleapis.com']);
  assert.equal(calls[0].fallbackReason, 'teable:not-configured; qolaba:not-configured');
});

test('content and schema failures end the chain without trying the next provider', async () => {
  const rejected = providers({ qolaba: () => Response.json({ error: { message: 'input_schema rejected' } }, { status: 400 }), gemini: () => { throw new Error('Gemini must not be called'); } });
  const first = await interimFallbackMessage(body, undefined, []);
  assert.equal(first.status, 400);
  assert.deepEqual(rejected.hosts(), ['api.platform.qolaba.ai']);
  assert.equal(providerAvailable('qolaba'), true);
  const unreadable = providers({ qolaba: () => Response.json({ choices: [{ message: { tool_calls: [{ id: 'c', function: { name: 'record_stage', arguments: '{bad' } }] } }] }), gemini: () => { throw new Error('Gemini must not be called'); } });
  const second = await interimFallbackMessage(body, undefined, []);
  assert.equal(second.status, 502);
  assert.match(await second.text(), /unreadable tool arguments/);
  assert.deepEqual(unreadable.hosts(), ['api.platform.qolaba.ai']);
});

test('when every provider is unavailable the caller gets one 503 naming each step without provider bodies or keys', async () => {
  const wire = providers({ qolaba: () => new Response('', { status: 503 }), gemini: () => Response.json({ error: { message: `credits depleted ${GEMINI_KEY}` } }, { status: 402 }) });
  const response = await interimFallbackMessage(body, undefined, ['teable:http-401']);
  assert.equal(response.status, 503);
  const text = await response.text();
  assert.match(text, /teable:http-401; qolaba:http-503; gemini:http-402/);
  assert.equal(text.includes(GEMINI_KEY), false);
  assert.equal(text.includes('depleted'), false);
  assert.equal(wire.seen.length, 2);
});

test('a recently failed provider is skipped for 30 seconds, then tried again', async () => {
  const wire = providers({ qolaba: () => new Response('', { status: 503 }), gemini: geminiOk });
  await interimFallbackMessage(body, undefined, []);
  const calls: IntelligenceAttribution[] = [];
  await withIntelligenceAttribution(calls, () => interimFallbackMessage(body, undefined, []));
  assert.deepEqual(wire.hosts(), ['api.platform.qolaba.ai', 'generativelanguage.googleapis.com', 'generativelanguage.googleapis.com']);
  assert.equal(calls[0].fallbackReason, 'qolaba:recently-unavailable');
  markProviderUnavailable('qolaba', Date.now() - PROVIDER_RETRY_AFTER_MS - 1);
  await interimFallbackMessage(body, undefined, []);
  assert.equal(wire.hosts().at(-2), 'api.platform.qolaba.ai');
});

test('a request already resolved to an interim model skips Teable entirely', async () => {
  const wire = providers({ teable: () => { throw new Error('Teable must not be called'); }, qolaba: qolabaOk });
  const message = await create(client(wire.teable), interimModel('lg').model);
  assert.equal(message.model, 'qolaba:google/gemini-2.5-flash');
  assert.deepEqual(wire.hosts(), ['api.platform.qolaba.ai']);
});

test('a healthy Teable response is recorded and the chain is never touched', async () => {
  const wire = providers({ teable: () => Response.json({ id: 'm', type: 'message', role: 'assistant', model: 'teable-model', content: [{ type: 'tool_use', id: 'toolu_1', name: 'record_stage', input: { passed: true } }], stop_reason: 'tool_use', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }) });
  const calls: IntelligenceAttribution[] = [];
  await withIntelligenceAttribution(calls, () => create(client(wire.teable)));
  assert.deepEqual(wire.hosts(), ['teable-ai.test']);
  assert.deepEqual(calls.map(call => [call.provider, call.model]), [['teable', 'teable-model']]);
});

test('a Teable network failure moves down the chain; a Teable schema rejection does not', async () => {
  const network = providers({ teable: () => { throw new TypeError('fetch failed'); }, qolaba: qolabaOk });
  assert.equal((await create(client(network.teable))).model, 'qolaba:google/gemini-2.5-flash');
  resetProviderMemory();
  const schema = providers({ teable: () => Response.json({ type: 'error', error: { type: 'invalid_request_error', message: 'input_schema rejected' } }, { status: 400 }), qolaba: () => { throw new Error('Qolaba must not be called'); } });
  await assert.rejects(create(client(schema.teable)), (error: unknown) => error instanceof Anthropic.APIError && error.status === 400);
  assert.deepEqual(schema.hosts(), ['teable-ai.test']);
});

test('a caller cancellation stops the chain instead of moving on', async () => {
  const wire = providers({ qolaba: hang, gemini: () => { throw new Error('Gemini must not be called'); } });
  const controller = new AbortController();
  const pending = interimFallbackMessage(body, controller.signal, []);
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(pending);
  assert.deepEqual(wire.hosts(), ['api.platform.qolaba.ai']);
  assert.equal(providerAvailable('qolaba'), true);
});
