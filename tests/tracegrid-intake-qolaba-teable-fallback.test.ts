import { accountedResult } from './context-fixtures';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { forgetQolabaOutage, generateSourceReview, type GenerationContext } from '../lib/tracegrid/ai';
import { emptyMission } from '../lib/tracegrid/intelligence-types';
import type { IntakeIntelligence } from '../lib/tracegrid/intake/contracts';
import { intelligenceUnavailable } from '../lib/tracegrid/intake/offline-intake';
import { QOLABA_CHAT_URL, QOLABA_INTAKE_MODEL } from '../lib/tracegrid/intake/qolaba';

const review = { agentId: 'a1', reviewedAt: new Date().toISOString(), successCount: 0, failureCount: 0, repositoryDigest: 'test', methodKey: 'test', reusedSuccessKey: null, matchedFailureKeys: [], relevantSuccesses: [], relevantFailures: [] };
const originalFetch = globalThis.fetch;
const saved = { QOLABA_API_KEY: process.env.QOLABA_API_KEY, TEABLE_AI_API_BASE_URL: process.env.TEABLE_AI_API_BASE_URL, TEABLE_AI_API_KEY: process.env.TEABLE_AI_API_KEY };
afterEach(() => {
  forgetQolabaOutage();
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(saved)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
});

const text = 'NASA launched Apollo 11 on July 16, 1969. Neil Armstrong commanded Apollo 11. The crew explored the Moon.';
const cue = (value: string) => ({ value, quote: value, origin: 'source' as const });
const reading = { summary: 'NASA describes the Apollo 11 mission.', descriptors: { who: cue('NASA'), what: cue('Apollo 11'), when: cue('July 16, 1969'), where: cue('Moon'), why: null }, suggestions: { name: null, description: null, startDate: null, endDate: null, focus: null, keywords: null, sourceScope: null, timeZone: null, features: null, expectedDeliverable: null, searchTargets: null, priority: null, confidence: null, outputLanguage: null }, ingestion: { domain: 'Apollo 11', domainQuote: 'NASA launched Apollo 11 on July 16, 1969.', findings: { who: cue('NASA'), what: cue('Apollo 11'), when: null, where: null, why: null } } };
const mission = { ...emptyMission, supportingMaterial: text };
const teableBase = 'https://teable-ai.test';

function configure() {
  process.env.QOLABA_API_KEY = 'qolaba-test-key';
  process.env.TEABLE_AI_API_BASE_URL = teableBase;
  process.env.TEABLE_AI_API_KEY = 'teable-test-key';
}
function qolabaReply(body: Record<string, any>, value: unknown) {
  const user = body.messages.find((message: { role: string }) => message.role === 'user').content as string;
  return { id: 'chatcmpl-test', choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'review_intake_source', arguments: JSON.stringify(accountedResult({ messages: [{ content: user }] }, value)) } }] } }] };
}
function teableReply(body: Record<string, any>, value: unknown) {
  return Response.json({ id: 'test-message', type: 'message', role: 'assistant', model: 'test-system-model', content: [{ type: 'tool_use', id: 'test-tool', name: 'review_intake_source', input: accountedResult(body, value) }], stop_reason: 'tool_use', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
}
const catalog = () => Response.json({ models: [{ model: 'test-system-model', label: 'Teable system test model', isInstance: true }] });
const urlOf = (input: RequestInfo | URL) => input instanceof Request ? input.url : String(input);
function record() {
  const served: IntakeIntelligence[] = [];
  return { served, context: { review, configuration: {}, agents: [], evidence: [], served: (item: IntakeIntelligence) => served.push(item) } satisfies GenerationContext };
}

test('Qolaba 503 falls back to Teable with the same prompt and records the serving model', async () => {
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
    return teableReply(body, reading);
  };
  const { served, context } = record();
  const result = await generateSourceReview(mission, context);
  assert.equal(result.descriptors.what?.value, 'Apollo 11');
  assert.deepEqual(served, [{ provider: 'teable', model: 'test-system-model', fallback: true }]);
  assert.equal(urls.filter(url => url === QOLABA_CHAT_URL).length, 1);
  assert.equal(prompts.length, 2);
  assert.equal(prompts[1], prompts[0]);
  // The outage is remembered, so the next reading goes straight to Teable.
  urls.length = 0;
  await generateSourceReview(mission, record().context);
  assert.equal(urls.includes(QOLABA_CHAT_URL), false);
  assert.equal(urls.includes(`${teableBase}/v1/messages`), true);
});

test('a Qolaba reading records Qolaba and never calls Teable', async () => {
  configure();
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => { const url = urlOf(input); urls.push(url); assert.equal(url, QOLABA_CHAT_URL); return Response.json(qolabaReply(JSON.parse(String(init?.body)), reading)); };
  const { served, context } = record();
  await generateSourceReview(mission, context);
  assert.deepEqual(served, [{ provider: 'qolaba', model: QOLABA_INTAKE_MODEL }]);
  assert.deepEqual(urls, [QOLABA_CHAT_URL]);
});

for (const [name, teable] of [
  ['catalog 503', (url: string) => url.endsWith('/models') ? new Response('down', { status: 503 }) : new Response('unused', { status: 500 })],
  ['messages 500', (url: string) => url.endsWith('/models') ? catalog() : Response.json({ type: 'error', error: { type: 'api_error', message: 'down' } }, { status: 500 })],
  ['network error', (url: string) => { if (url.endsWith('/models')) return catalog(); throw new TypeError('fetch failed'); }],
] as const) {
  test(`both providers failing (${name}) keeps the offline reading`, async () => {
    configure();
    globalThis.fetch = async input => { const url = urlOf(input); if (url === QOLABA_CHAT_URL) throw new TypeError('fetch failed'); return teable(url); };
    const { served, context } = record();
    const error = await generateSourceReview(mission, context).then(() => null, (failure: unknown) => failure as { code?: string; message: string });
    assert.ok(error);
    assert.equal(error.code, 'not_configured');
    assert.equal(intelligenceUnavailable(error.message), true);
    assert.deepEqual(served, []);
  });
}

test('an invalid Qolaba response is not resent to Teable', async () => {
  configure();
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = urlOf(input);
    urls.push(url);
    const reply = qolabaReply(JSON.parse(String(init?.body)), reading);
    reply.choices[0].message.tool_calls.push({ ...reply.choices[0].message.tool_calls[0], id: 'call-2' });
    return Response.json(reply);
  };
  const { served, context } = record();
  const error = await generateSourceReview(mission, context).then(() => null, (failure: unknown) => failure as { code?: string; message: string });
  assert.ok(error);
  assert.notEqual(error.code, 'not_configured');
  assert.equal(intelligenceUnavailable(error.message), false);
  assert.deepEqual(urls, [QOLABA_CHAT_URL]);
  assert.deepEqual(served, []);
});

test('a Qolaba schema failure is not resent to Teable', async () => {
  configure();
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => { urls.push(urlOf(input)); return Response.json(qolabaReply(JSON.parse(String(init?.body)), { summary: 5 })); };
  const error = await generateSourceReview(mission, record().context).then(() => null, (failure: unknown) => failure as { code?: string; message: string });
  assert.ok(error);
  assert.notEqual(error.code, 'not_configured');
  assert.deepEqual(urls, [QOLABA_CHAT_URL]);
});

test('a Qolaba request that times out is not resent to Teable', async () => {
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
  await assert.rejects(() => generateSourceReview(mission, { ...record().context, signal: controller.signal }));
  assert.deepEqual(urls, [QOLABA_CHAT_URL]);
});
