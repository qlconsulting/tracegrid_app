import { accountedResult } from './context-fixtures';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { forgetQolabaOutage, generatePlan, generateSourceReview, type GenerationContext } from '../lib/tracegrid/ai';
import { emptyMission } from '../lib/tracegrid/intelligence-types';
import { isolateIntakePage } from '../lib/tracegrid/intake/qolaba';

const context: GenerationContext = { review: { agentId: 'a1', reviewedAt: new Date().toISOString(), successCount: 0, failureCount: 0, repositoryDigest: 'test', methodKey: 'test', reusedSuccessKey: null, matchedFailureKeys: [], relevantSuccesses: [], relevantFailures: [] }, configuration: {}, agents: [], evidence: [] };
const originalFetch = globalThis.fetch;
const originalQolaba = process.env.QOLABA_API_KEY;
const originalBase = process.env.TEABLE_AI_API_BASE_URL;
const originalKey = process.env.TEABLE_AI_API_KEY;
afterEach(() => {
  forgetQolabaOutage();
  globalThis.fetch = originalFetch;
  if (originalQolaba === undefined) delete process.env.QOLABA_API_KEY; else process.env.QOLABA_API_KEY = originalQolaba;
  if (originalBase === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = originalBase;
  if (originalKey === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = originalKey;
});

const page = 'https://example.com/apollo-report';
const other = 'https://example.com/other-archive';
const text = `NASA launched Apollo 11 on July 16, 1969. Neil Armstrong commanded Apollo 11. The crew explored the Moon. Further notes are at ${other}.`;
const cue = (value: string) => ({ value, quote: value, origin: 'source' as const });
const review = { summary: 'NASA describes the Apollo 11 mission.', descriptors: { who: cue('NASA'), what: cue('Apollo 11'), when: cue('July 16, 1969'), where: cue('Moon'), why: null }, suggestions: { name: null, description: null, startDate: null, endDate: null, focus: null, keywords: null, sourceScope: null, timeZone: null, features: null, expectedDeliverable: null, searchTargets: null, priority: null, confidence: null, outputLanguage: null }, ingestion: { domain: 'Apollo 11', domainQuote: 'NASA launched Apollo 11 on July 16, 1969.', findings: { who: cue('NASA'), what: cue('Apollo 11'), when: null, where: null, why: null } } };

test('a missing intake credential sends nothing and an unconfigured Teable stays offline', async () => {
  delete process.env.QOLABA_API_KEY;
  delete process.env.TEABLE_AI_API_BASE_URL;
  delete process.env.TEABLE_AI_API_KEY;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('no request'); };
  await assert.rejects(() => generateSourceReview({ ...emptyMission, supportingMaterial: text }, context), /intelligence is starting up/);
  assert.equal(calls, 0);
});

test('source review does not call Qolaba when Teable is unconfigured', async () => {
  process.env.QOLABA_API_KEY = 'controlled-key';
  delete process.env.TEABLE_AI_API_BASE_URL;
  delete process.env.TEABLE_AI_API_KEY;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('Qolaba must not be called'); };
  await assert.rejects(() => generateSourceReview({ ...emptyMission, supportingMaterial: text }, context), /intelligence is starting up/);
  await assert.rejects(() => generateSourceReview({ ...emptyMission, supportingMaterial: text }, context), /intelligence is starting up/);
  assert.equal(calls, 0);
});

test('URL and pasted source review use Teable and still quote the extracted text', async () => {
  process.env.TEABLE_AI_API_BASE_URL = 'https://teable-ai.test';
  process.env.TEABLE_AI_API_KEY = 'teable-source-key';
  process.env.QOLABA_API_KEY = 'controlled-key';
  const urls: string[] = [];
  const prompts: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    urls.push(url);
    assert.equal(url.includes('qolaba'), false);
    if (url.endsWith('/models')) return Response.json({ models: [{ model: 'test-system-model', label: 'Teable system test model', isInstance: true }] });
    assert.equal(url, 'https://teable-ai.test/v1/messages');
    const body = JSON.parse(String(init?.body));
    prompts.push(body.messages[0].content);
    assert.equal(body.tools.every((tool: { name: string }) => tool.name === 'review_intake_source'), true);
    return Response.json({ id: 'test-message', type: 'message', role: 'assistant', model: 'test-system-model', content: [{ type: 'tool_use', id: 'test-tool', name: 'review_intake_source', input: accountedResult(body, review) }], stop_reason: 'tool_use', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
  };
  const linked = { ...emptyMission, supportingMaterial: text, contentSource: { name: 'Apollo report', text, kind: 'url' as const, url: page, extractionMethod: 'public-page' as const, inputPurpose: 'source-material' as const } };
  const fromUrl = await generateSourceReview(linked, context);
  const fromText = await generateSourceReview({ ...emptyMission, supportingMaterial: text }, context);
  assert.equal(fromUrl.descriptors.what?.value, 'Apollo 11');
  assert.equal(fromText.descriptors.what?.value, 'Apollo 11');
  assert.equal(urls.some(url => url.includes('qolaba')), false);
  assert.equal(urls.filter(url => url === 'https://teable-ai.test/v1/messages').length, 2);
  assert.match(prompts[0], /Apollo 11/);
  assert.doesNotMatch(prompts[0], /Read only this public page/);
  assert.doesNotMatch(JSON.stringify(fromUrl), /teable-source-key|controlled-key/);
});

test('page isolation keeps the supplied address and removes every other address', () => {
  const prompt = `See ${page} and also ${other} plus https://news.example.com/a.`;
  const isolated = isolateIntakePage(prompt, page);
  assert.match(isolated, new RegExp(page.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.doesNotMatch(isolated, /other-archive/);
  assert.doesNotMatch(isolated, /news\.example\.com/);
  assert.match(isolated, /\[link omitted\]/);
});

test('uploaded file ingestion uses Teable intelligence and does not call Qolaba', async () => {
  process.env.TEABLE_AI_API_BASE_URL = 'https://teable-ai.test';
  process.env.TEABLE_AI_API_KEY = 'teable-file-key';
  process.env.QOLABA_API_KEY = 'controlled-key';
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    urls.push(url);
    if (url.endsWith('/models')) return Response.json({ models: [{ model: 'test-system-model', label: 'Teable system test model', isInstance: true }] });
    assert.equal(url, 'https://teable-ai.test/v1/messages');
    const body = JSON.parse(String(init?.body));
    return Response.json({ id: 'test-message', type: 'message', role: 'assistant', model: 'test-system-model', content: [{ type: 'tool_use', id: 'test-tool', name: 'review_intake_source', input: accountedResult(body, review) }], stop_reason: 'tool_use', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
  };
  const mission = { ...emptyMission, supportingMaterial: text, contentSource: { name: 'Apollo.pdf', text, kind: 'file' as const, mimeType: 'application/pdf', extractionMethod: 'document-text' as const, inputPurpose: 'source-material' as const } };
  const result = await generateSourceReview(mission, context);
  assert.equal(result.descriptors.what?.value, 'Apollo 11');
  assert.equal(urls.some(url => url.includes('qolaba')), false);
  assert.equal(urls.some(url => url === 'https://teable-ai.test/v1/messages'), true);
  assert.doesNotMatch(JSON.stringify(result), /teable-file-key/);
});

test('mission planning still uses the Teable credit model', async () => {
  process.env.TEABLE_AI_API_BASE_URL = 'https://teable-ai.test';
  process.env.TEABLE_AI_API_KEY = 'teable-test-key';
  process.env.QOLABA_API_KEY = 'controlled-key';
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    urls.push(url);
    if (url.endsWith('/models')) return Response.json({ models: [{ model: 'test-system-model', label: 'Teable system test model', isInstance: true }] });
    assert.equal(url, 'https://teable-ai.test/v1/messages');
    const body = JSON.parse(String(init?.body));
    return Response.json({ id: 'test-message', type: 'message', role: 'assistant', model: 'test-system-model', content: [{ type: 'tool_use', id: 'test-tool', name: 'submit_collection_plan', input: accountedResult(body, { overview: 'Review authorized public records.', requirements: [{ id: 'IR-01', objective: 'Identify ownership changes.', sourceTypes: ['Corporate'], suggestedAgent: 'Planning Agent', completionCriteria: 'Corroborate each change against public filings.' }], phases: ['Confirm scope'], gaps: ['No live source is connected.'] }) }], stop_reason: 'tool_use', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
  };
  const mission = { ...emptyMission, features: { evidence: true }, sourceScope: { mode: 'selected' as const, sources: ['web' as const], explicit: true }, name: 'Public filings review', description: 'Review public corporate filings for ownership changes.', focus: ['Corporate' as const] };
  await generatePlan(mission, { ...context, agents: [{ id: 'a1', name: 'Mission Conductor', role: 'Orchestration' }] });
  assert.equal(urls.some(url => url.includes('qolaba')), false);
  assert.equal(urls.some(url => url.includes('teable-ai.test')), true);
});
