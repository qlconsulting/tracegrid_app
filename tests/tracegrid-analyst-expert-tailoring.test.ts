import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ENTITY_TYPES, entityScope, entitySearchRequestSchema } from '../lib/tracegrid/analyst/entity-search/contract';
import { expertAgentState as entityState, localExpertArtifacts as entityLocal, prepareExpertAgent as prepareEntity } from '../lib/tracegrid/analyst/entity-search/expert';
import { analyzeEntitySearch } from '../lib/tracegrid/analyst/entity-search/service';
import { expertScope, informationDomainRequestSchema } from '../lib/tracegrid/analyst/information-domain/contract';
import { expertAgentState as domainState, localExpertArtifacts as domainLocal, prepareExpertAgent as prepareDomain } from '../lib/tracegrid/analyst/information-domain/expert';
import { analyzeInformationDomain } from '../lib/tracegrid/analyst/information-domain/service';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';

const requiredEntity = {
  entityType: 'organization', subject: 'Harbor Research', purpose: 'Assess the organization for a potential partnership and provide a source-backed profile.',
  decisionType: 'engagement', recipient: 'executive', depth: 'full', timeframeDays: 90,
};
const entity = () => entitySearchRequestSchema.parse({
  ...requiredEntity, entityType: 'online-account', subject: '@harborresearch', subjectStatus: 'public-role',
  disambiguators: 'on X; public research laboratory', locationContext: 'Vancouver', knownIdentifiers: ['LAB-902', '@harborlab (Instagram)'],
  relationships: { mode: 'named', names: ['Harbor Foundation'] }, languages: ['French', 'English'],
  sources: { mode: 'restricted', include: ['research.example.org'], exclude: ['rumor.example.org'] },
  facets: ['sentiment', 'sphere', 'recommendations'], includeImages: true, verifyExpertContext: false,
});
const domain = () => informationDomainRequestSchema.parse({
  subject: 'Port information environment', region: 'Southeast Asia', country: 'Laos', locality: 'Luang Prabang',
  purpose: 'Assess the information environment and produce a briefing for partner engagement.', decisionType: 'engagement-planning', recipient: 'partner', depth: 'full',
  actors: { mode: 'named', names: ['Port authority'] }, audiences: { mode: 'named', names: ['Local businesses'] }, languages: ['Lao', 'Thai'],
  sources: { mode: 'restricted', include: ['publicnews.example.org'], exclude: ['rumor.example.org'] }, facets: ['sentiment', 'information-integrity', 'recommendations'],
  timeframeDays: 90, includeImages: true, verifyExpertContext: false,
});
const contains = (value: unknown, markers: string[]) => {
  const text = JSON.stringify(value);
  for (const marker of markers) assert(text.includes(marker), `Missing curated input: ${marker}`);
};

test('Entity Search requires its core fields and time window, while optional controls can be omitted', () => {
  for (const field of ['entityType', 'subject', 'purpose', 'decisionType', 'recipient', 'depth', 'timeframeDays']) {
    for (const invalid of [undefined, null, '']) {
      const parsed = entitySearchRequestSchema.safeParse({ ...requiredEntity, [field]: invalid });
      assert.equal(parsed.success, false, field);
      assert(parsed.error.issues.some(issue => issue.path.includes(field)), field);
    }
  }
  for (const entityType of Object.keys(ENTITY_TYPES)) {
    const status = ['person', 'online-account'].includes(entityType) ? { subjectStatus: 'public-figure' } : {};
    const parsed = entitySearchRequestSchema.parse({ ...requiredEntity, entityType, ...status, disambiguators: '   ', locationContext: '' });
    assert.equal(parsed.disambiguators, undefined);
    assert.equal(parsed.locationContext, undefined);
    assert.deepEqual(parsed.relationships, { mode: 'discover', names: [] });
    assert.deepEqual(parsed.sources, { mode: 'open', include: [], exclude: [] });
    assert.deepEqual(parsed.knownIdentifiers, []);
    assert.deepEqual(parsed.languages, []);
    assert.deepEqual(parsed.facets, []);
  }
  for (const entityType of ['person', 'online-account']) assert.equal(entitySearchRequestSchema.safeParse({ ...requiredEntity, entityType }).success, false);
  for (const timeframeDays of [0, 366, 1.5]) assert.equal(entitySearchRequestSchema.safeParse({ ...requiredEntity, timeframeDays }).success, false);
  assert.equal(entitySearchRequestSchema.safeParse({ ...requiredEntity, relationships: { mode: 'named', names: [] } }).success, false);
  assert.equal(entitySearchRequestSchema.safeParse({ ...requiredEntity, sources: { mode: 'restricted', include: [], exclude: [] } }).success, false);
});

test('Entity Search carries all curated analytic inputs into its expert architecture and fallback', () => {
  const request = entity(), scope = entityScope(request), state = entityState(request, scope);
  const markers = ['Social Handle', '@harborresearch', 'on X; public research laboratory', 'Vancouver', 'LAB-902', '@harborlab (Instagram)', request.purpose,
    'Engagement or partnership', 'Executive', 'Full', '90', 'Public-role holder', 'Harbor Foundation', 'French', 'English',
    'Only these sources: research.example.org', 'excluded: rumor.example.org', 'Sentiment:', 'Sphere of influence', 'Recommendations and a conduit', 'Include images only from cited sources', 'Expert-context checking is off'];
  contains(state, markers);
  contains(entityLocal(request, scope), markers);
  assert.equal(state.identity.seniority, 'World-Class Expert');
  assert.equal(state.reasoning.depth, 'Exhaustive (Maximum rigor)');
  assert.doesNotMatch(state.mission.deliverableSpecifics, /Decision-making profile:|Influence exposure & susceptibility:/);
  assert.match(state.capabilities.exclusions, /no deception/);
});

test('Information Domain requires all upper fields except locality and defaults omitted lower controls', () => {
  const required = {
    subject: 'Port information environment', region: 'Southeast Asia', country: 'Laos',
    purpose: 'Assess the information environment for partner engagement.', decisionType: 'engagement-planning',
    recipient: 'partner', depth: 'standard', timeframeDays: 30,
  };
  for (const field of Object.keys(required)) {
    for (const invalid of [undefined, null, '', '   ']) {
      const parsed = informationDomainRequestSchema.safeParse({ ...required, [field]: invalid });
      assert.equal(parsed.success, false, field);
      assert(parsed.error.issues.some(issue => issue.path.includes(field)), field);
    }
  }
  for (const field of ['subject', 'region', 'country']) {
    for (const invalid of ['x', ' x ']) assert.equal(informationDomainRequestSchema.safeParse({ ...required, [field]: invalid }).success, false, field);
  }
  assert.equal(informationDomainRequestSchema.safeParse({ ...required, purpose: 'too short' }).success, false);
  for (const timeframeDays of [0, 366, 1.5]) assert.equal(informationDomainRequestSchema.safeParse({ ...required, timeframeDays }).success, false);
  for (const locality of [undefined, '', '   ']) {
    const parsed = informationDomainRequestSchema.parse({ ...required, locality });
    assert.equal(parsed.locality, undefined);
    assert.deepEqual(parsed.languages, []);
    assert.deepEqual(parsed.actors, { mode: 'discover', names: [] });
    assert.deepEqual(parsed.audiences, { mode: 'discover', names: [] });
    assert.deepEqual(parsed.sources, { mode: 'open', include: [], exclude: [] });
    assert.deepEqual(parsed.facets, []);
    assert.equal(parsed.includeImages, false);
    assert.equal(parsed.verifyExpertContext, true);
    const scope = expertScope(parsed)!, state = domainState(parsed, scope);
    assert.equal(scope.level, 'country');
    assert.equal(scope.focus, 'Laos');
    assert.equal(state.identity.seniority, 'World-Class Expert');
    contains(state, ['Southeast Asia', 'Laos', required.purpose, 'Open coverage']);
  }
  for (const field of ['actors', 'audiences']) assert.equal(informationDomainRequestSchema.safeParse({ ...required, [field]: { mode: 'named', names: [] } }).success, false);
  assert.equal(informationDomainRequestSchema.safeParse({ ...required, sources: { mode: 'restricted', include: [], exclude: [] } }).success, false);
  assert.equal(informationDomainRequestSchema.safeParse({ ...required, locality: 'x' }).success, false);
  const local = informationDomainRequestSchema.parse({ ...required, locality: ' Luang Prabang ', verifyExpertContext: false, includeImages: true });
  assert.equal(expertScope(local)!.level, 'locality');
  assert.equal(expertScope(local)!.focus, 'Luang Prabang');
  assert.equal(local.verifyExpertContext, false);
  assert.equal(local.includeImages, true);
});

test('Information Domain carries every curated analytical input into its most-specific expert and fallback', () => {
  const request = domain(), scope = expertScope(request)!, state = domainState(request, scope);
  assert.equal(scope.level, 'locality');
  assert.equal(scope.focus, 'Luang Prabang');
  const markers = ['Port information environment', 'Southeast Asia', 'Laos', 'Luang Prabang', request.purpose, 'Engagement and partnership planning',
    'Partner or external audience', 'Full', '90', 'Port authority', 'Local businesses', 'Lao', 'Thai', 'Only these sources: publicnews.example.org', 'excluded: rumor.example.org',
    'Sentiment:', 'Information integrity:', 'Recommendations:', 'Include images only from cited sources', 'Expert-context checking is off'];
  contains(state, markers);
  contains(domainLocal(request, scope), markers);
  assert.equal(state.identity.seniority, 'World-Class Expert');
  assert.equal(state.reasoning.depth, 'Exhaustive (Maximum rigor)');
  assert.match(state.identity.additionalContext, /Broader national and regional knowledge is context only/);
  assert.match(state.capabilities.exclusions, /no deception/);
  assert.equal(expertScope({ region: 'Southeast Asia', country: 'Laos' })!.level, 'country');
  assert.equal(expertScope({ region: 'Southeast Asia' })!.level, 'region');
});

test('both tools retain the highest Axiom Forge expertise tier at every requested report depth', () => {
  const options = readFileSync('axiom-forge/app/axiom/store/agentState.js', 'utf8').match(/export const seniorityLevels = \[([\s\S]*?)\];/)![1];
  const highest = [...options.matchAll(/value: '([^']*)'/g)].at(-1)![1];
  for (const [depth, reasoning] of [['brief', 'Standard'], ['standard', 'Deep (Thorough analysis)'], ['full', 'Exhaustive (Maximum rigor)']] as const) {
    const e = { ...entity(), depth, includeImages: false, verifyExpertContext: true, facets: [] };
    const d = { ...domain(), depth, includeImages: false, verifyExpertContext: true, facets: [] };
    for (const state of [entityState(e, entityScope(e)), domainState(d, expertScope(d)!)]) {
      assert.equal(state.identity.seniority, highest);
      assert.equal(state.reasoning.depth, reasoning);
      assert.match(state.mission.deliverableSpecifics, /Do not include images/);
      assert.match(state.reasoning.additionalContext, /Check expert context against public sources/);
      assert.doesNotMatch(state.mission.deliverableSpecifics, /Sentiment:|Recommendations(?: and |:)/);
    }
  }
});

test('both Axiom Forge generator calls receive their complete architecture; local fallback retains it on failure', async () => {
  for (const kind of ['entity', 'domain'] as const) {
    const e = entity(), d = domain();
    const expected = kind === 'entity' ? entityState(e, entityScope(e)) : domainState(d, expertScope(d)!);
    const calls: unknown[][] = [];
    const generate = async (...args: unknown[]) => {
      calls.push(args);
      return { data: { system: '[AGENT SYSTEM ARCHITECTURE] Curated expert for this inquiry.', doctrine: '[AGENT BEHAVIORAL DOCTRINE] Use supported evidence and preserve the curated constraints.', spec: '[AGENT SPECIFICATION SUMMARY] Curated scope.' }, model: 'offline-test' };
    };
    const signal = new AbortController().signal;
    const result = kind === 'entity' ? await prepareEntity(e, signal, generate) : await prepareDomain(d, signal, generate);
    assert.equal(result.generator, 'axiom-forge');
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].slice(0, 2), ['final', 'agent']);
    assert.deepEqual(calls[0][2], expected);
    const fail = async () => { throw new Error('Agent preparation failed.'); };
    const fallback = kind === 'entity' ? await prepareEntity(e, signal, fail) : await prepareDomain(d, signal, fail);
    assert.equal(fallback.generator, 'tracegrid-local');
    assert.match(fallback.notice, /did not complete/);
    const local = kind === 'entity' ? entityLocal(e, entityScope(e)) : domainLocal(d, expertScope(d)!);
    assert.deepEqual([fallback.system, fallback.doctrine, fallback.spec], [local.system, local.doctrine, local.spec]);
  }
});

test('both services keep the subject account or page identity and all other curated inputs at the expert handoff', async () => {
  const originalFetch = globalThis.fetch;
  const env = { base: process.env.TEABLE_AI_API_BASE_URL, key: process.env.TEABLE_AI_API_KEY };
  process.env.TEABLE_AI_API_BASE_URL = 'https://analysis.example.test';
  process.env.TEABLE_AI_API_KEY = 'offline-test-key';
  globalThis.fetch = async () => { throw new Error('Unexpected outbound call in expert handoff test'); };
  const stop = new RuntimeFailure('unavailable', 'Controlled stop at expert handoff', 503);
  const common = {
    collect: async () => ({ sources: [{ url: 'https://news.example.org/story', title: 'Public report', publisher: 'Public News', publishedAt: null, conduit: 'browser-collector' as const, provider: 'offline-test' }], calls: [], notes: [], conduits: ['browser-collector' as const] }),
    collectIndex: async () => ({ sources: [], coverage: { editions: ['English'], failedEditions: [], unsupportedLanguages: [] } }),
    readFrameworks: async () => ({ status: 'unavailable' as const, notice: 'Offline test', notices: [], references: [] }),
    readPmesii: async () => ({ countries: [], cells: [], readAt: new Date().toISOString(), notice: '' }),
    readReferences: async () => ({ references: [], notice: '' }),
  };
  try {
    for (const kind of ['entity', 'domain'] as const) {
      for (const [subject, expectedSubject] of [['https://instagram.com/harborresearch', '@harborresearch on Instagram'], ['public.example.org/reports/harbor', 'public.example.org (page /reports/harbor)']]) {
        let captured: unknown;
        const e = { ...entity(), subject }, d = { ...domain(), subject };
        const prepareAgent = async (request: unknown) => { captured = request; throw stop; };
        if (kind === 'entity') await assert.rejects(analyzeEntitySearch(e, { ...common, prepareAgent }), error => error === stop);
        else await assert.rejects(analyzeInformationDomain(d, { ...common, prepareAgent }), error => error === stop);
        assert.deepEqual(captured, { ...(kind === 'entity' ? e : d), subject: expectedSubject });
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (env.base === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = env.base;
    if (env.key === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = env.key;
  }
});
