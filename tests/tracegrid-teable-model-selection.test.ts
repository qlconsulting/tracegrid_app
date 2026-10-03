import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { latestOpenAiGpt, parseOpenAiGpt } from '../lib/tracegrid/runtime/teable-model';
import { getCreditModel } from '../lib/tracegrid/ai';
import { selectTeableCreditModel } from '../axiom-forge/app/api/ai/model-selection';

const gpt = (name: string, isInstance = true) => ({ model: `aiGateway@openai/${name}@teable`, label: name, isInstance });
const teableDefaults = { sm: 'aiGateway@openai/gpt-6-luna@teable', md: 'aiGateway@openai/gpt-5.6-terra@teable', lg: 'aiGateway@openai/gpt-6.1-sol@teable' };
// The project's catalog on 2026-10-03, in Teable's order.
const catalog = [gpt('gpt-5.6-terra'), gpt('gpt-5.6-sol'), gpt('gpt-6-astra'), gpt('gpt-5.6-luna'), { model: 'aiGateway@deepseek/deepseek-v4.1-flash@teable', label: 'DeepSeek V4.1 Flash', isInstance: true }, gpt('gpt-6-sol'), gpt('gpt-6-luna'), gpt('gpt-6.1-sol')];

const originalFetch = globalThis.fetch, originalBase = process.env.TEABLE_AI_API_BASE_URL, originalKey = process.env.TEABLE_AI_API_KEY;
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBase === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = originalBase;
  if (originalKey === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = originalKey;
});
function serve(models: unknown[], defaults: Record<string, string>) {
  process.env.TEABLE_AI_API_BASE_URL = 'https://teable-ai.test';
  process.env.TEABLE_AI_API_KEY = 'test-only-key';
  globalThis.fetch = async input => {
    assert.equal(String(input), 'https://teable-ai.test/models');
    return Response.json({ models, defaults });
  };
}

test('version outranks tier: 6.1 beats 6, 6 beats 5.6, and 6.10 beats 6.9', () => {
  assert.equal(latestOpenAiGpt(catalog, teableDefaults)?.model, 'aiGateway@openai/gpt-6.1-sol@teable');
  assert.equal(latestOpenAiGpt([gpt('gpt-5.6-sol'), gpt('gpt-6-luna')], teableDefaults)?.model, 'aiGateway@openai/gpt-6-luna@teable');
  assert.equal(latestOpenAiGpt([gpt('gpt-6.9-sol'), gpt('gpt-6.10-luna')], teableDefaults)?.model, 'aiGateway@openai/gpt-6.10-luna@teable');
});

test('within a version, tiers rank by the largest default size Teable assigns them, unassigned tiers last', () => {
  const six = [gpt('gpt-6-astra'), gpt('gpt-6-luna'), gpt('gpt-6-terra'), gpt('gpt-6-sol')];
  assert.equal(latestOpenAiGpt(six, teableDefaults)?.model, 'aiGateway@openai/gpt-6-sol@teable');
  assert.equal(latestOpenAiGpt(six.slice(0, 3), teableDefaults)?.model, 'aiGateway@openai/gpt-6-terra@teable');
  assert.equal(latestOpenAiGpt(six.slice(0, 2), teableDefaults)?.model, 'aiGateway@openai/gpt-6-luna@teable');
  assert.equal(latestOpenAiGpt([gpt('gpt-6-astra'), gpt('gpt-6-nova')], teableDefaults)?.model, 'aiGateway@openai/gpt-6-astra@teable');
  assert.equal(latestOpenAiGpt(six, { lg: 'aiGateway@openai/gpt-5.6-astra@teable' })?.model, 'aiGateway@openai/gpt-6-astra@teable');
});

test('only Teable system OpenAI GPT models are eligible', () => {
  const ineligible = [
    gpt('gpt-9-sol', false),
    { model: 'openai/gpt-9-sol', isInstance: true },
    { model: 'aiGateway@openai/gpt-9-sol@byok', isInstance: true },
    { model: 'aiGateway@deepseek/deepseek-v9@teable', isInstance: true },
    { model: 'aiGateway@openai/gpt-oss-120b@teable', isInstance: true },
    { model: 42, isInstance: true },
  ];
  assert.equal(latestOpenAiGpt(ineligible, teableDefaults), undefined);
  assert.equal(latestOpenAiGpt([...ineligible, gpt('gpt-5.6-luna')], teableDefaults)?.model, 'aiGateway@openai/gpt-5.6-luna@teable');
  assert.deepEqual(parseOpenAiGpt('aiGateway@openai/gpt-6.1-sol@teable'), { version: [6, 1], tier: 'sol' });
});

test('every getCreditModel call uses the newest GPT whatever size it requests', async () => {
  serve(catalog, teableDefaults);
  for (const size of [undefined, 'sm', 'md', 'lg'] as const) assert.deepEqual(await getCreditModel(size), gpt('gpt-6.1-sol'));
});

test('without a system GPT model getCreditModel keeps the existing default order', async () => {
  serve([{ model: 'small-credit', label: 'Small', isInstance: true }, { model: 'medium-credit', label: 'Medium', isInstance: true }, gpt('gpt-9-sol', false)], { sm: 'small-credit', md: 'medium-credit' });
  assert.equal((await getCreditModel()).model, 'medium-credit');
  assert.equal((await getCreditModel('sm')).model, 'small-credit');
});

test('Axiom Forge applies the same rule and keeps its large-first fallback', () => {
  assert.equal(selectTeableCreditModel({ models: catalog, defaults: teableDefaults }), 'aiGateway@openai/gpt-6.1-sol@teable');
  assert.equal(selectTeableCreditModel({ models: [{ model: 'a', isInstance: true }, { model: 'b', isInstance: true }], defaults: { lg: 'b', md: 'a' } }), 'b');
});
