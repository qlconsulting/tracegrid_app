import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  enforceAgentManifest,
  mandatedConnectionIds,
  connectionsSatisfyMandate,
} from '../lib/tracegrid/gridlock/manifest-enforcement';
import { applyGridlockManifest, resolveGridlockDispatch } from '../lib/tracegrid/gridlock/table-router';
import { AGENT_TOOL_CEILING, TEABLE_BASE_API_SLOT } from '../lib/tracegrid/agents/governance';
import { featureBrain, withFeatureModel, type Feature } from '../lib/tracegrid/feature-model';

const BASE = TEABLE_BASE_API_SLOT.providerId as string; // 'teable-base-api'

// ---------------------------------------------------------------------------
// manifest-enforcement.ts — the router-side realization of the "agent table rule".
// These are pure functions, so the determinism guarantees are fully pinned here.
// ---------------------------------------------------------------------------

test('enforceAgentManifest: Base API leads, primary is second, only allow-listed variable tools survive', () => {
  const result = enforceAgentManifest(
    { agentId: 'a3', primaryToolId: 'rtrvr-mcp', allowedToolIds: ['grid-1', 'grid-2'] },
    [BASE, 'rtrvr-mcp', 'grid-1', 'grid-9', 'grid-2'],
  );
  assert.deepEqual(result.toolIds, [BASE, 'rtrvr-mcp', 'grid-1', 'grid-2']);
  assert.deepEqual(result.denied, ['grid-9']); // not on the allow list
  assert.equal(result.valid, true);
  assert.equal(result.toolIds[0], BASE, 'the Teable Base API must always lead');
});

test('enforceAgentManifest: a missing allow list fails CLOSED — only the two mandated connections survive', () => {
  // allowedToolIds undefined means "no manifest loaded". Nothing variable may pass.
  const result = enforceAgentManifest(
    { agentId: 'a4', primaryToolId: 'some-primary' },
    [BASE, 'some-primary', 'grid-1', 'grid-2'],
  );
  assert.deepEqual(result.toolIds, [BASE, 'some-primary'], 'no variable tools without a manifest');
  assert.deepEqual([...result.denied].sort(), ['grid-1', 'grid-2']);
  assert.equal(result.valid, true, 'still valid: the Base API leads and the set is within the ceiling');
});

test('enforceAgentManifest: the final set never exceeds the collection ceiling, overflow is reported denied', () => {
  const allow = Array.from({ length: 12 }, (_, i) => `v${i}`);
  const result = enforceAgentManifest(
    { agentId: 'a3', primaryToolId: 'p', allowedToolIds: allow },
    [BASE, 'p', ...allow],
  );
  assert.equal(result.toolIds.length, AGENT_TOOL_CEILING, 'capped at the ceiling of 10');
  assert.equal(result.toolIds[0], BASE);
  assert.equal(result.toolIds[1], 'p');
  // 2 mandated + 8 variable = 10; v8..v11 overflow into denied.
  assert.deepEqual(result.toolIds.slice(2), ['v0', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7']);
  assert.ok(['v8', 'v9', 'v10', 'v11'].every(id => result.denied.includes(id)));
  assert.ok(!result.denied.includes(BASE), 'the Base API is never denied');
});

test('enforceAgentManifest: a primary that is itself the Base API is not double-counted', () => {
  const result = enforceAgentManifest(
    { agentId: 'a1', primaryToolId: BASE, allowedToolIds: ['grid-1'] },
    [BASE, 'grid-1'],
  );
  assert.deepEqual(result.toolIds, [BASE, 'grid-1'], 'Base API appears exactly once');
  assert.equal(result.valid, true);
});

test('enforceAgentManifest: duplicate proposed tools are de-duplicated in the final set', () => {
  const result = enforceAgentManifest(
    { agentId: 'a3', primaryToolId: 'p', allowedToolIds: ['grid-1'] },
    [BASE, 'p', 'grid-1', 'grid-1'],
  );
  assert.deepEqual(result.toolIds, [BASE, 'p', 'grid-1']);
});

test('mandatedConnectionIds: Base API plus primary when set; Base API alone when the primary is empty', () => {
  assert.deepEqual(mandatedConnectionIds('a3'), [BASE, 'rtrvr-mcp']); // a3 has an encoded primary
  assert.deepEqual(mandatedConnectionIds('a4'), [BASE, 'scrapecreators-mcp']); // a4's social-collection primary
  assert.deepEqual(mandatedConnectionIds('not-an-agent'), [BASE]);    // unknown id still mandates the Base API
});

test('resolveGridlockDispatch selects eligible agents and fails closed without an allow list', () => {
  const snapshot = {
    capabilities: [{ intake: 'Social Media', capability: 'Social platform monitoring', agents: 'a4 Signal Monitor; a12 Sentiment', note: 'SocialCrawl' }],
    tools: [
      { key: 'provider_scrapecreators-mcp:tiktok', providerId: 'scrapecreators-mcp', agentIds: ['a4'], capability: 'social' },
      { key: 'provider_tavily-mcp:search', providerId: 'tavily-mcp', agentIds: ['a12'], capability: 'news' },
      { key: 'provider_rtrvr-mcp:scrape', providerId: 'rtrvr-mcp', agentIds: ['a3'], capability: 'pages' },
    ],
  };
  const intake = { raw_text_prompt: 'Watch the topic', ui_feature_scopes: [], ui_collection_focus: ['Social Media'] };
  const dispatch = resolveGridlockDispatch(intake, snapshot);
  const a4 = dispatch.find(item => item.agentId === 'a4');
  assert.ok(a4);
  assert.equal(a4?.toolIds[0], BASE);
  assert.equal(a4?.toolIds[1], 'scrapecreators-mcp');
  assert.equal(dispatch.some(item => item.agentId === 'a3'), false);
  const closed = resolveGridlockDispatch(intake, { capabilities: snapshot.capabilities, tools: [] });
  assert.deepEqual(closed.find(item => item.agentId === 'a4')?.toolIds, [BASE, 'scrapecreators-mcp']);
  const routing = applyGridlockManifest({ rows: [{ toolId: 'provider_rtrvr-mcp:scrape', agentIds: ['a3', 'a4'], capability: '', category: 'OPEN_WEB_INTEL', rank: 0 }], gridlock: { status: 'PASS', source: 'test', categories: [], excluded: [], notes: [] } }, intake, snapshot);
  assert.equal(routing.rows.length, 0);
});

test('connectionsSatisfyMandate: true only when the Base API leads the dispatched set', () => {
  assert.equal(connectionsSatisfyMandate([BASE, 'rtrvr-mcp']), true);
  assert.equal(connectionsSatisfyMandate(['rtrvr-mcp', BASE]), false, 'Base API not leading fails the mandate');
  assert.equal(connectionsSatisfyMandate([]), false);
});

// ---------------------------------------------------------------------------
// feature-model.ts — owner non-agent model policy (2026-10-18).
// featureBrain is pinned exactly; withFeatureModel's decision logic is exercised
// via env control without any network call (the run callback never uses the client).
// The successful live fallback round-trip to the Teable proxy is left to integration.
// ---------------------------------------------------------------------------

test('featureBrain: each feature routes to its owner-assigned provider, unknowns default to Teable', () => {
  const expected: Record<Feature, string> = {
    'information-domain': 'anthropic',
    'entity-search': 'xai',
    'social-research': 'xai',
    'writing-studio': 'anthropic',
    'grid-news': 'xai',
    'grid-media': 'google',
    'intake': 'teable',
    'system': 'teable',
  };
  for (const [feature, brain] of Object.entries(expected)) {
    assert.equal(featureBrain(feature as Feature), brain, `${feature} must route to ${brain}`);
  }
  assert.equal(featureBrain('nonexistent-feature' as Feature), 'teable', 'unknown features fall back to Teable');
});

test('withFeatureModel: the primary provider serves the call and the result reports no fallback', async () => {
  const prevKey = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = prevKey ?? 'test-anthropic-key';
  const served: Array<{ provider: string; fallback: boolean }> = [];
  try {
    // writing-studio -> anthropic. The run callback returns without touching the client, so no network occurs.
    const result = await withFeatureModel(
      'writing-studio',
      async chosen => {
        assert.equal(chosen.provider, 'anthropic');
        assert.equal(chosen.fallback, false);
        return 'primary-served';
      },
      { served: info => served.push({ provider: info.provider, fallback: info.fallback }) },
    );
    assert.equal(result, 'primary-served');
    assert.deepEqual(served, [{ provider: 'anthropic', fallback: false }]);
  } finally {
    if (prevKey === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = prevKey;
  }
});

test('withFeatureModel: a non-Teable primary with no key and no Teable backup fails loud (nothing sent)', async () => {
  const prevXai = process.env.XAI_API_KEY;
  const prevBase = process.env.TEABLE_AI_API_BASE_URL;
  delete process.env.XAI_API_KEY;          // grid-news primary (xai) cannot be built
  delete process.env.TEABLE_AI_API_BASE_URL; // and no Teable proxy to back it up
  let ran = false;
  try {
    await assert.rejects(
      withFeatureModel('grid-news', async () => { ran = true; return 'should-not-run'; }),
      /not configured|Nothing was sent/,
    );
    assert.equal(ran, false, 'the run callback must never execute when nothing is configured');
  } finally {
    if (prevXai === undefined) delete process.env.XAI_API_KEY; else process.env.XAI_API_KEY = prevXai;
    if (prevBase === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = prevBase;
  }
});

test('withFeatureModel: a Teable-primary feature does not loop into a second Teable backup', async () => {
  const prevBase = process.env.TEABLE_AI_API_BASE_URL;
  delete process.env.TEABLE_AI_API_BASE_URL; // 'system' primary is teable; unconfigured must rethrow, not re-attempt
  let ran = false;
  try {
    await assert.rejects(
      withFeatureModel('system', async () => { ran = true; return 'x'; }),
      /not configured|Nothing was sent/,
    );
    assert.equal(ran, false);
  } finally {
    if (prevBase === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = prevBase;
  }
});
