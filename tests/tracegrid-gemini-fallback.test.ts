import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import {
  anthropicMessageViaGemini, fromGeminiResponse, geminiFallbackModel, GEMINI_FOREIGN_CALL_SIGNATURE, intelligenceBlockers, isGeminiFallbackModel,
  markTeableUnavailable, resetTeableAvailability, teableProbeUnavailable, teableWithGeminiFallback, toGeminiRequest, useGeminiFallback,
  withIntelligenceAttribution, type AnthropicMessagesBody, type IntelligenceAttribution,
} from '../lib/tracegrid/runtime/gemini-fallback';

const KEY = 'controlled-gemini-key';
const names = ['GEMINI_API_KEY', 'GEMINI_FALLBACK_FAST_MODEL', 'GEMINI_FALLBACK_PLANNING_MODEL', 'TEABLE_AI_API_BASE_URL', 'TEABLE_AI_API_KEY'] as const;
const saved = Object.fromEntries(names.map(name => [name, process.env[name]]));
const originalFetch = globalThis.fetch;
beforeEach(() => {
  for (const name of names) delete process.env[name];
  process.env.GEMINI_API_KEY = KEY;
  process.env.TEABLE_AI_API_BASE_URL = 'https://teable-ai.test';
  process.env.TEABLE_AI_API_KEY = 'controlled-teable-key';
  resetTeableAvailability();
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const name of names) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
  resetTeableAvailability();
});

const outputTool = { name: 'record_stage', description: 'Record this stage.', input_schema: { $schema: 'http://json-schema.org/draft-07/schema#', type: 'object', properties: { passed: { type: 'boolean' } }, required: ['passed'], additionalProperties: false } };
const forcedBody: AnthropicMessagesBody = { model: 'teable-model', max_tokens: 4000, system: 'Controlled system', messages: [{ role: 'user', content: 'Controlled prompt' }], tools: [outputTool], tool_choice: { type: 'tool', name: 'record_stage' } };
const geminiReply = (parts: unknown[], finishReason = 'STOP') => ({ candidates: [{ content: { role: 'model', parts }, finishReason }], usageMetadata: { promptTokenCount: 11, candidatesTokenCount: 5, thoughtsTokenCount: 7 } });

test('fallback models are configurable by name, pinned by default and validated before reaching a URL path', () => {
  assert.equal(geminiFallbackModel().model, 'gemini-interim:gemini-3.8-flash');
  assert.equal(geminiFallbackModel('lg').model, 'gemini-interim:gemini-3.8-flash');
  process.env.GEMINI_FALLBACK_FAST_MODEL = 'gemini-3.5-flash';
  process.env.GEMINI_FALLBACK_PLANNING_MODEL = 'gemini-3.1-pro-preview';
  assert.equal(geminiFallbackModel('sm').model, 'gemini-interim:gemini-3.5-flash');
  assert.equal(geminiFallbackModel('lg').model, 'gemini-interim:gemini-3.1-pro-preview');
  assert.match(geminiFallbackModel('lg').label, /interim Gemini fallback/);
  process.env.GEMINI_FALLBACK_FAST_MODEL = '../../v1/files?x=1';
  assert.equal(geminiFallbackModel().model, 'gemini-interim:gemini-3.8-flash');
  assert.equal(isGeminiFallbackModel('gemini-interim:gemini-3.8-flash'), true);
  assert.equal(isGeminiFallbackModel('gemini-interim:../x'), false);
  assert.equal(isGeminiFallbackModel('claude-sonnet'), false);
});

test('blockers clear when either Teable or the Gemini fallback is configured', () => {
  assert.deepEqual(intelligenceBlockers(), []);
  delete process.env.TEABLE_AI_API_KEY;
  assert.deepEqual(intelligenceBlockers(), []);
  delete process.env.GEMINI_API_KEY;
  assert.deepEqual(intelligenceBlockers(), ['TraceGrid intelligence is not configured.']);
});

test('Teable stays first and is tried again after a 30-second unavailability window', () => {
  assert.equal(useGeminiFallback(), false);
  markTeableUnavailable(1_000);
  assert.equal(useGeminiFallback(1_000 + 29_999), true);
  assert.equal(useGeminiFallback(1_000 + 30_000), false);
  delete process.env.TEABLE_AI_API_KEY;
  assert.equal(useGeminiFallback(), true);
  delete process.env.GEMINI_API_KEY;
  assert.equal(useGeminiFallback(), false);
});

test('availability classification covers revoked tokens, outages and probe timeouts but not other request errors', () => {
  const failure = (status: number) => Object.assign(new Error('x'), { status });
  for (const status of [401, 403, 429, 500, 502, 503, 504]) assert.equal(teableProbeUnavailable(failure(status)), true, String(status));
  for (const status of [400, 404, 422]) assert.equal(teableProbeUnavailable(failure(status)), false, String(status));
  assert.equal(teableProbeUnavailable(new DOMException('slow', 'TimeoutError')), true);
  assert.equal(teableProbeUnavailable(new TypeError('fetch failed')), true);
  assert.equal(teableProbeUnavailable(new Error('TraceGrid intelligence rejected its credential. No generation was started.')), true);
  assert.equal(teableProbeUnavailable(new DOMException('cancelled', 'AbortError')), false);
  assert.equal(teableProbeUnavailable(new Error('No Teable-credit model is available')), false);
});

test('Anthropic requests translate to generateContent with forced output, JSON schemas and thinking headroom', () => {
  const request = toGeminiRequest(forcedBody, 'gemini-3.8-flash') as any;
  assert.deepEqual(request.systemInstruction, { parts: [{ text: 'Controlled system' }] });
  assert.deepEqual(request.contents, [{ role: 'user', parts: [{ text: 'Controlled prompt' }] }]);
  const declaration = request.tools[0].functionDeclarations[0];
  assert.equal(declaration.name, 'record_stage');
  assert.equal(declaration.parametersJsonSchema.$schema, undefined);
  assert.equal(declaration.parametersJsonSchema.additionalProperties, false);
  assert.deepEqual(request.toolConfig, { functionCallingConfig: { mode: 'ANY', allowedFunctionNames: ['record_stage'] } });
  assert.equal(request.generationConfig.maxOutputTokens, 4000 + 8192);
  assert.deepEqual(request.generationConfig.thinkingConfig, { thinkingLevel: 'low' });
  assert.equal((toGeminiRequest({ ...forcedBody, tool_choice: { type: 'auto' } }, 'gemini-3.8-flash') as any).toolConfig.functionCallingConfig.mode, 'AUTO');
  assert.equal((toGeminiRequest({ ...forcedBody, tools: undefined, tool_choice: undefined }, 'gemini-3.8-flash') as any).toolConfig, undefined);
  process.env.GEMINI_FALLBACK_PLANNING_MODEL = 'gemini-3.1-pro-preview';
  assert.deepEqual((toGeminiRequest(forcedBody, 'gemini-3.1-pro-preview') as any).generationConfig.thinkingConfig, { thinkingLevel: 'high' });
});

test('thought signatures survive the context-tool round trip and Teable-originated calls get the documented placeholder', () => {
  const reply = fromGeminiResponse(geminiReply([{ text: 'private reasoning', thought: true }, { functionCall: { name: 'read_intake', args: { field: 'name' } }, thoughtSignature: 'c2lnbmF0dXJl+/=' }]), 'gemini-interim:gemini-3.8-flash');
  const call = reply.content.find(block => block.type === 'tool_use') as { id: string; name: string; input: unknown };
  assert.equal(reply.content.some(block => block.type === 'text'), false);
  assert.match(call.id, /^[A-Za-z0-9_-]+$/);
  const conversation: AnthropicMessagesBody = { ...forcedBody, messages: [
    { role: 'user', content: 'Question' },
    { role: 'assistant', content: reply.content as never },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: call.id, content: '{"value":"Coastal"}' }] },
    { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_01TeableOriginated', name: 'read_intake', input: {} }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_01TeableOriginated', content: [{ type: 'text', text: 'done' }] }] },
  ] };
  const contents = (toGeminiRequest(conversation, 'gemini-3.8-flash') as any).contents;
  assert.deepEqual(contents[1], { role: 'model', parts: [{ functionCall: { name: 'read_intake', args: { field: 'name' } }, thoughtSignature: 'c2lnbmF0dXJl+/=' }] });
  assert.deepEqual(contents[2], { role: 'user', parts: [{ functionResponse: { name: 'read_intake', response: { content: '{"value":"Coastal"}' } } }] });
  assert.equal(contents[3].parts[0].thoughtSignature, GEMINI_FOREIGN_CALL_SIGNATURE);
  assert.deepEqual(contents[4].parts[0].functionResponse, { name: 'read_intake', response: { content: 'done' } });
  assert.throws(() => toGeminiRequest({ ...forcedBody, messages: [{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'unknown', content: 'x' }] }] }, 'gemini-3.8-flash'));
});

test('responses drop thought and non-text parts, map MAX_TOKENS and report usage', () => {
  const text = fromGeminiResponse(geminiReply([{ text: 'plan', thought: true }, { inlineData: { mimeType: 'image/png', data: 'AA==' } }, { text: '{"system":"s"' }, { text: ',"doctrine":"d"}' }]), 'gemini-interim:gemini-3.8-flash');
  assert.deepEqual(text.content, [{ type: 'text', text: '{"system":"s","doctrine":"d"}' }]);
  assert.equal(text.stop_reason, 'end_turn');
  assert.deepEqual(text.usage, { input_tokens: 11, output_tokens: 12 });
  assert.equal(text.model, 'gemini-interim:gemini-3.8-flash');
  assert.equal(fromGeminiResponse(geminiReply([{ text: 'partial' }], 'MAX_TOKENS'), 'm').stop_reason, 'max_tokens');
  assert.equal(fromGeminiResponse(geminiReply([{ functionCall: { name: 'record_stage', args: { passed: true } } }]), 'm').stop_reason, 'tool_use');
  assert.throws(() => fromGeminiResponse({ promptFeedback: { blockReason: 'SAFETY' } }, 'm'), /declined/);
});

test('the Gemini call sends the key only in x-goog-api-key, uses manual redirects and hides provider bodies', async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const ok = async (url: string | URL | Request, init?: RequestInit) => { seen.push({ url: String(url), init: init! }); return Response.json(geminiReply([{ functionCall: { name: 'record_stage', args: { passed: true } } }])); };
  const response = await anthropicMessageViaGemini({ ...forcedBody, model: 'gemini-interim:gemini-3.5-flash' }, undefined, 'teable-http-401', ok as typeof fetch);
  assert.equal(response.status, 200);
  assert.equal(seen[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent');
  assert.equal(seen[0].url.includes(KEY), false);
  assert.equal((seen[0].init.headers as Record<string, string>)['x-goog-api-key'], KEY);
  assert.equal((seen[0].init.headers as Record<string, string>).Authorization, undefined);
  assert.equal(seen[0].init.redirect, 'manual');
  assert.equal(String(seen[0].init.body).includes(KEY), false);
  const denied = await anthropicMessageViaGemini(forcedBody, undefined, undefined, (async () => new Response(`{"error":{"message":"denied ${KEY}"}}`, { status: 403 })) as typeof fetch);
  assert.equal(denied.status, 403);
  const deniedText = await denied.text();
  assert.equal(deniedText.includes(KEY), false);
  assert.match(deniedText, /permission_error/);
  assert.equal((await anthropicMessageViaGemini(forcedBody, undefined, undefined, (async () => new Response(null, { status: 302, headers: { location: 'https://elsewhere.test/' } })) as typeof fetch)).status, 502);
  delete process.env.GEMINI_API_KEY;
  assert.equal((await anthropicMessageViaGemini(forcedBody, undefined, undefined, ok as typeof fetch)).status, 401);
  assert.equal(seen.length, 1);
});

test('a revoked Teable token sends the same request to Gemini once and records both attempts', async () => {
  const hosts: string[] = [];
  globalThis.fetch = (async (url: string | URL | Request) => { hosts.push(new URL(String(url)).host); return Response.json(geminiReply([{ functionCall: { name: 'record_stage', args: { passed: true } } }])); }) as typeof fetch;
  const teable = (async (url: string | URL | Request) => { hosts.push(new URL(String(url)).host); return Response.json({ error: { message: 'AI proxy token not found or revoked' } }, { status: 401 }); }) as typeof fetch;
  const client = new Anthropic({ baseURL: 'https://teable-ai.test', apiKey: 'controlled-teable-key', maxRetries: 0, timeout: 60_000, fetch: teableWithGeminiFallback(teable) });
  const calls: IntelligenceAttribution[] = [];
  const message = await withIntelligenceAttribution(calls, () => client.messages.create({ model: 'teable-model', max_tokens: 4000, system: 'S', messages: [{ role: 'user', content: 'P' }], tools: [outputTool as never], tool_choice: { type: 'tool', name: 'record_stage', disable_parallel_tool_use: true } }));
  assert.deepEqual(hosts, ['teable-ai.test', 'generativelanguage.googleapis.com']);
  assert.equal(message.stop_reason, 'tool_use');
  const block = message.content[0];
  assert.equal(block.type, 'tool_use');
  assert.deepEqual(block.type === 'tool_use' ? block.input : null, { passed: true });
  assert.equal(calls.length, 1);
  assert.deepEqual({ provider: calls[0].provider, model: calls[0].model, fallbackReason: calls[0].fallbackReason }, { provider: 'gemini', model: 'gemini-interim:gemini-3.8-flash', fallbackReason: 'teable-http-401' });
  assert.equal(useGeminiFallback(), true);
});

test('a healthy Teable response is recorded and never touches Gemini; an in-flight Teable failure is not resent', async () => {
  let gemini = 0;
  globalThis.fetch = (async () => { gemini++; return Response.json(geminiReply([{ text: 'x' }])); }) as typeof fetch;
  const healthy = (async () => Response.json({ id: 'm', type: 'message', role: 'assistant', model: 'teable-model', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } })) as typeof fetch;
  const calls: IntelligenceAttribution[] = [];
  const client = new Anthropic({ baseURL: 'https://teable-ai.test', apiKey: 'k', maxRetries: 0, timeout: 60_000, fetch: teableWithGeminiFallback(healthy) });
  await withIntelligenceAttribution(calls, () => client.messages.create({ model: 'teable-model', max_tokens: 10, messages: [{ role: 'user', content: 'P' }] }));
  assert.deepEqual(calls.map(call => [call.provider, call.model]), [['teable', 'teable-model']]);
  const dropped = (async () => { throw new TypeError('connection reset after send'); }) as typeof fetch;
  const failing = new Anthropic({ baseURL: 'https://teable-ai.test', apiKey: 'k', maxRetries: 0, timeout: 60_000, fetch: teableWithGeminiFallback(dropped) });
  await assert.rejects(failing.messages.create({ model: 'teable-model', max_tokens: 10, messages: [{ role: 'user', content: 'P' }] }));
  const badRequest = (async () => Response.json({ type: 'error', error: { type: 'invalid_request_error', message: 'input_schema rejected' } }, { status: 400 })) as typeof fetch;
  const rejected = new Anthropic({ baseURL: 'https://teable-ai.test', apiKey: 'k', maxRetries: 0, timeout: 60_000, fetch: teableWithGeminiFallback(badRequest) });
  await assert.rejects(rejected.messages.create({ model: 'teable-model', max_tokens: 10, messages: [{ role: 'user', content: 'P' }] }), (error: unknown) => error instanceof Anthropic.APIError && error.status === 400);
  assert.equal(gemini, 0);
});

test('a request already resolved to a fallback model goes straight to Gemini without calling Teable', async () => {
  let teableCalls = 0;
  globalThis.fetch = (async () => Response.json(geminiReply([{ text: '{"ok":true}' }]))) as typeof fetch;
  const client = new Anthropic({ baseURL: 'https://teable-ai.test', apiKey: 'k', maxRetries: 0, timeout: 60_000, fetch: teableWithGeminiFallback((async () => { teableCalls++; return new Response(null, { status: 500 }); }) as typeof fetch) });
  const calls: IntelligenceAttribution[] = [];
  const message = await withIntelligenceAttribution(calls, () => client.messages.create({ model: geminiFallbackModel().model, max_tokens: 10, messages: [{ role: 'user', content: 'P' }] }));
  assert.equal(teableCalls, 0);
  assert.equal(message.model, 'gemini-interim:gemini-3.8-flash');
  assert.equal(calls[0].fallbackReason, 'teable-recently-unavailable');
});
