import { accountedResult } from './context-fixtures';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { forgetQolabaOutage, generateIntakeReview, generateSourceReview, type GenerationContext } from '../lib/tracegrid/ai';
import { emptyMission } from '../lib/tracegrid/intelligence-types';
import type { IntakeIntelligence } from '../lib/tracegrid/intake/contracts';
import { intelligenceUnavailable } from '../lib/tracegrid/intake/offline-intake';
import { QOLABA_CHAT_URL, QOLABA_INTAKE_MODEL } from '../lib/tracegrid/intake/qolaba';

const review = { agentId: 'a1', reviewedAt: new Date().toISOString(), successCount: 0, failureCount: 0, repositoryDigest: 'test', methodKey: 'test', reusedSuccessKey: null, matchedFailureKeys: [], relevantSuccesses: [], relevantFailures: [] };
const originalFetch = globalThis.fetch;
const saved = { QOLABA_API_KEY: process.env.QOLABA_API_KEY, TEABLE_AI_API_BASE_URL: process.env.TEABLE_AI_API_BASE_URL, TEABLE_AI_API_KEY: process.env.TEABLE_AI_API_KEY, GEMINI_API_KEY: process.env.GEMINI_API_KEY };
afterEach(() => {
  forgetQolabaOutage();
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(saved)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
});

const text = 'NASA launched Apollo 11 on July 16, 1969. Neil Armstrong commanded Apollo 11. The crew explored the Moon.';
const cue = (value: string) => ({ value, quote: value, origin: 'source' as const });
const reading = { summary: 'NASA describes the Apollo 11 mission.', descriptors: { who: cue('NASA'), what: cue('Apollo 11'), when: cue('July 16, 1969'), where: cue('Moon'), why: null }, suggestions: { name: null, description: null, startDate: null, endDate: null, focus: null, keywords: null, sourceScope: null, timeZone: null, features: null, expectedDeliverable: null, searchTargets: null, priority: null, confidence: null, outputLanguage: null }, ingestion: { domain: 'Apollo 11', domainQuote: 'NASA launched Apollo 11 on July 16, 1969.', findings: { who: cue('NASA'), what: cue('Apollo 11'), when: null, where: null, why: null } } };
const chat = { answer: 'The request is noted.', descriptors: { who: null, what: null, when: null, where: null, why: null }, objective: null, objectiveQuote: null, chatUpdates: { suggestions: {} } };
const mission = { ...emptyMission, supportingMaterial: text };
const teableBase = 'https://teable-ai.test';

function configure() {
  process.env.QOLABA_API_KEY = 'qolaba-test-key';
  process.env.TEABLE_AI_API_BASE_URL = teableBase;
  process.env.TEABLE_AI_API_KEY = 'teable-test-key';
}
function qolabaReply(body: Record<string, any>, value: unknown, toolName: string) {
  const user = body.messages.find((message: { role: string }) => message.role === 'user').content as string;
  return { id: 'chatcmpl-test', choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: toolName, arguments: JSON.stringify(accountedResult({ messages: [{ content: user }] }, value)) } }] } }] };
}
function teableReply(body: Record<string, any>, value: unknown, toolName: string) {
  return Response.json({ id: 'test-message', type: 'message', role: 'assistant', model: 'test-system-model', content: [{ type: 'tool_use', id: 'test-tool', name: toolName, input: accountedResult(body, value) }], stop_reason: 'tool_use', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
}
const catalog = () => Response.json({ models: [{ model: 'test-system-model', label: 'Teable system test model', isInstance: true }] });
const isGemini = (url: string) => url.includes('generativelanguage.googleapis.com') && url.includes(':generateContent');
function geminiReply(body: Record<string, any>, value: unknown, toolName: string) {
  const user = (body.contents ?? []).flatMap((c: { parts?: { text?: string }[] }) => c.parts ?? []).map((p: { text?: string }) => p.text).filter(Boolean).join('\n');
  return Response.json({ candidates: [{ content: { parts: [{ functionCall: { name: toolName, args: accountedResult({ messages: [{ content: user }] }, value) } }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 } });
}
const urlOf = (input: RequestInfo | URL) => input instanceof Request ? input.url : String(input);
function record() {
  const served: IntakeIntelligence[] = [];
  return { served, context: { review, configuration: {}, agents: [], evidence: [], served: (item: IntakeIntelligence) => served.push(item) } satisfies GenerationContext };
}

test('source review uses Gemini first, with Teable as the logged backup', async () => {
  configure();
  process.env.GEMINI_API_KEY = 'gemini-test-key';
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = urlOf(input);
    urls.push(url);
    assert.equal(url.includes('qolaba'), false);
    if (isGemini(url)) return geminiReply(JSON.parse(String(init?.body)), reading, 'review_intake_source');
    throw new Error('Teable must not be called while Gemini serves source review');
  };
  const { served, context } = record();
  const result = await generateSourceReview(mission, context);
  assert.equal(result.descriptors.what?.value, 'Apollo 11');
  assert.equal(served.length, 1);
  assert.equal(served[0].provider, 'google');
  assert.equal(typeof served[0].model, 'string');
  assert.equal(served[0].fallback, undefined);
  assert.equal(urls.some(url => isGemini(url)), true);
  assert.equal(urls.includes(`${teableBase}/v1/messages`), false);
  assert.equal(urls.includes(QOLABA_CHAT_URL), false);
});

test('source review falls back to Teable (never Qolaba) when Gemini is unconfigured', async () => {
  configure();
  delete process.env.GEMINI_API_KEY;
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = urlOf(input);
    urls.push(url);
    assert.equal(url.includes('qolaba'), false);
    assert.equal(isGemini(url), false);
    if (url.endsWith('/models')) return catalog();
    assert.equal(url, `${teableBase}/v1/messages`);
    return teableReply(JSON.parse(String(init?.body)), reading, 'review_intake_source');
  };
  const { served, context } = record();
  const result = await generateSourceReview(mission, context);
  assert.equal(result.descriptors.what?.value, 'Apollo 11');
  assert.deepEqual(served, [{ provider: 'teable', model: 'test-system-model', fallback: true }]);
  assert.equal(urls.includes(QOLABA_CHAT_URL), false);
  assert.equal(urls.includes(`${teableBase}/v1/messages`), true);
});

test('source review ignores Qolaba entirely and uses Teable when Gemini is unconfigured', async () => {
  configure();
  delete process.env.GEMINI_API_KEY;
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = urlOf(input);
    urls.push(url);
    if (url === QOLABA_CHAT_URL) return new Response('maintenance', { status: 503 });
    if (url.endsWith('/models')) return catalog();
    assert.equal(url, `${teableBase}/v1/messages`);
    const body = JSON.parse(String(init?.body));
    const tool = body.tools.some((item: { name: string }) => item.name === 'review_intake_source') ? 'review_intake_source' : 'review_mission_intake';
    return teableReply(body, tool === 'review_intake_source' ? reading : chat, tool);
  };
  await generateIntakeReview(mission, record().context);
  urls.length = 0;
  const { served, context } = record();
  await generateSourceReview(mission, context);
  assert.deepEqual(served, [{ provider: 'teable', model: 'test-system-model', fallback: true }]);
  assert.equal(urls.includes(QOLABA_CHAT_URL), false);
  assert.equal(urls.includes(`${teableBase}/v1/messages`), true);
});

test('request review still calls Qolaba and never calls Teable when Qolaba answers', async () => {
  configure();
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => { const url = urlOf(input); urls.push(url); assert.equal(url, QOLABA_CHAT_URL); return Response.json(qolabaReply(JSON.parse(String(init?.body)), chat, 'review_mission_intake')); };
  const { served, context } = record();
  await generateIntakeReview(mission, context);
  assert.deepEqual(served, [{ provider: 'qolaba', model: QOLABA_INTAKE_MODEL }]);
  assert.deepEqual(urls, [QOLABA_CHAT_URL]);
});

test('Qolaba 503 falls back to Teable for request review with the same prompt and records the serving model', async () => {
  configure();
  const urls: string[] = [];
  const prompts: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = urlOf(input);
    urls.push(url);
    if (url === QOLABA_CHAT_URL) { prompts.push(JSON.parse(String(init?.body)).messages.find((message: { role: string }) => message.role === 'user').content); return new Response('maintenance', { status: 503, headers: { 'Retry-After': '3600' } }); }
    if (url.endsWith('/models')) return catalog();
    assert.equal(url, `${teableBase}/v1/messages`);
    const body = JSON.parse(String(init?.body));
    prompts.push(body.messages[0].content);
    return teableReply(body, chat, 'review_mission_intake');
  };
  const { served, context } = record();
  const result = await generateIntakeReview(mission, context);
  assert.equal(result.answer, 'The request is noted.');
  assert.deepEqual(served, [{ provider: 'teable', model: 'test-system-model', fallback: true }]);
  assert.equal(urls.filter(url => url === QOLABA_CHAT_URL).length, 1);
  assert.equal(prompts.length, 2);
  assert.equal(prompts[1], prompts[0]);
  urls.length = 0;
  await generateIntakeReview(mission, record().context);
  assert.equal(urls.includes(QOLABA_CHAT_URL), false);
  assert.equal(urls.includes(`${teableBase}/v1/messages`), true);
});

for (const [name, teable] of [
  ['catalog 503', (url: string) => url.endsWith('/models') ? new Response('down', { status: 503 }) : new Response('unused', { status: 500 })],
  ['messages 500', (url: string) => url.endsWith('/models') ? catalog() : Response.json({ type: 'error', error: { type: 'api_error', message: 'down' } }, { status: 500 })],
  ['network error', (url: string) => { if (url.endsWith('/models')) return catalog(); throw new TypeError('fetch failed'); }],
] as const) {
  test(`request review with both providers failing (${name}) keeps the offline reading`, async () => {
    configure();
    globalThis.fetch = async input => { const url = urlOf(input); if (url === QOLABA_CHAT_URL) throw new TypeError('fetch failed'); return teable(url); };
    const { served, context } = record();
    const error = await generateIntakeReview(mission, context).then(() => null, (failure: unknown) => failure as { code?: string; message: string });
    assert.ok(error);
    assert.equal(error.code, 'not_configured');
    assert.equal(intelligenceUnavailable(error.message), true);
    assert.deepEqual(served, []);
  });
}

test('an invalid Qolaba request-review response is not resent to Teable', async () => {
  configure();
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = urlOf(input);
    urls.push(url);
    const reply = qolabaReply(JSON.parse(String(init?.body)), chat, 'review_mission_intake');
    reply.choices[0].message.tool_calls.push({ ...reply.choices[0].message.tool_calls[0], id: 'call-2' });
    return Response.json(reply);
  };
  const { served, context } = record();
  const error = await generateIntakeReview(mission, context).then(() => null, (failure: unknown) => failure as { code?: string; message: string });
  assert.ok(error);
  assert.notEqual(error.code, 'not_configured');
  assert.equal(intelligenceUnavailable(error.message), false);
  assert.deepEqual(urls, [QOLABA_CHAT_URL]);
  assert.deepEqual(served, []);
});

test('a Qolaba request-review schema failure is not resent to Teable', async () => {
  configure();
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => { urls.push(urlOf(input)); return Response.json(qolabaReply(JSON.parse(String(init?.body)), { summary: 5 }, 'review_mission_intake')); };
  const error = await generateIntakeReview(mission, record().context).then(() => null, (failure: unknown) => failure as { code?: string; message: string });
  assert.ok(error);
  assert.notEqual(error.code, 'not_configured');
  assert.deepEqual(urls, [QOLABA_CHAT_URL]);
});

test('a Qolaba request-review timeout is not resent to Teable', async () => {
  configure();
  const urls: string[] = [];
  const controller = new AbortController();
  globalThis.fetch = async (input, init) => {
    urls.push(urlOf(input));
    return new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')), { once: true });
      controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));
    });
  };
  await assert.rejects(() => generateIntakeReview(mission, { ...record().context, signal: controller.signal }));
  assert.deepEqual(urls, [QOLABA_CHAT_URL]);
});

test('an invalid Teable source review is not sent to Qolaba', async () => {
  configure();
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = urlOf(input);
    urls.push(url);
    if (url.endsWith('/models')) return catalog();
    const body = JSON.parse(String(init?.body));
    const inputValue = accountedResult(body, reading);
    return Response.json({ id: 'test-message', type: 'message', role: 'assistant', model: 'test-system-model', content: [{ type: 'tool_use', id: 'test-tool', name: 'review_intake_source', input: inputValue }, { type: 'tool_use', id: 'test-tool-2', name: 'review_intake_source', input: inputValue }], stop_reason: 'tool_use', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
  };
  const error = await generateSourceReview(mission, record().context).then(() => null, (failure: unknown) => failure as { code?: string; message: string });
  assert.ok(error);
  assert.notEqual(error.code, 'not_configured');
  assert.equal(urls.includes(QOLABA_CHAT_URL), false);
  assert.equal(urls.includes(`${teableBase}/v1/messages`), true);
});
