import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { informationDomainRequestSchema, type InformationDomainResult } from '../lib/tracegrid/analyst/information-domain/contract';
import {
  ANALYTIC_DRAFT_MARKING_ID, ANALYTIC_DRAFT_STATEMENT, CLAIM_EXTENSION_ID, NARRATIVE_EXTENSION_ID, PROPERTIES_EXTENSION_ID, STIX_CONFIDENCE, TRACEGRID_IDENTITY_ID, TRACEGRID_STIX_NAMESPACE,
  canonicalJson, informationDomainLearning, observationBatches, scoId, uuidv5, type StixObject, type StixObservation,
} from '../lib/tracegrid/analyst/information-domain/stix';
import { STIX_KNOWLEDGE_TABLE, STIX_OBSERVATION_FIELDS, STIX_OBSERVATIONS_TABLE, STIX_REQUIRED_FIELDS, acceptedObservation, queueInformationDomainLearning, stixObservationFields, writeStixObservations } from '../lib/tracegrid/intelligence/stix-learning';

const RUN = '11111111-2222-4333-8444-555555555555', SECOND = '99999999-8888-4777-8666-555555555555';
const request = informationDomainRequestSchema.parse({
  subject: 'Port closure rumours along the Mekong', country: 'Laos', purpose: 'Brief the commander before the partner engagement next week.',
  decisionType: 'situational-awareness', recipient: 'commander', depth: 'standard',
  actors: { mode: 'named', names: ['Interest Holding Company'] }, audiences: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] },
});
const NEWS = 'https://news.example.org/port-closed', POST = 'https://x.com/handle_one/status/123', STATEMENT = 'https://www.gov.example.la/statement', WIRE = 'https://wire.example.com/a';
const result = {
  subject: 'Port closure rumours along the Mekong', bottomLine: [], soWhat: 'x', countryContext: [], subEnvironments: [], culture: [], relations: [], symbols: [],
  actors: [
    { name: 'Ministry of Information', type: 'state', role: 'Issues official statements', confidence: 'high', support: 'reporting', sourceUrls: [STATEMENT] },
    { name: 'Lao News Agency', type: 'media', role: 'State news agency', confidence: 'moderate', support: 'reporting', sourceUrls: [NEWS] },
    { name: 'Jane Doe', type: 'individual', role: 'Spokesperson', authority: 'Ministry spokesperson', confidence: 'moderate', support: 'reporting', sourceUrls: [NEWS, POST] },
    { name: 'Unchecked Group', type: 'non-state', role: 'Unchecked', confidence: 'low', support: 'expert-context', sourceUrls: [], verification: { status: 'unverified' } },
    { name: 'Checked Group', type: 'non-state', role: 'Checked', confidence: 'moderate', support: 'expert-context', sourceUrls: [], verification: { status: 'corroborated', sourceUrls: [WIRE] } },
  ],
  channels: { reception: [], control: [], measures: [], outlets: [{ name: 'Lao News Agency', platform: 'Web', owner: 'The state', reach: 'National', confidence: 'high', support: 'reporting', sourceUrls: [NEWS] }] },
  audiences: [{ name: 'Urban youth', traits: 't', access: 'a', confidence: 'low', support: 'reporting', sourceUrls: [NEWS] }],
  audienceLines: [], cyber: [], indicators: [], recommendations: [], gaps: [], limitations: [],
  narratives: [
    { title: 'The port closure is a foreign plot', sponsor: 'Ministry of Information', claim: 'Foreign actors closed the port', themes: ['sovereignty'], vehicles: ['state media'], targetAudiences: ['urban youth'], confidence: 'moderate', support: 'reporting', sourceUrls: [NEWS, WIRE] },
    { title: 'Organic worry', sponsor: 'unknown', claim: 'People are worried', themes: [], vehicles: [], targetAudiences: [], confidence: 'low', support: 'reporting', sourceUrls: [POST] },
  ],
  claims: [
    { claim: 'The port was closed by order on 9 October', attribution: 'State media', status: 'confirmed', confidence: 'high', rationale: 'The ministry statement, read in full, confirms it.', sourceUrls: [POST, NEWS], resolvedBy: [STATEMENT], imageSourceUrls: [],
      sightings: { mentions: 2, posts: 1, articles: 1, platforms: [{ platform: 'X', mentions: 1 }, { platform: 'News', mentions: 1 }], accounts: ['@handle_one'], unidentified: 0, outlets: ['Example News'], firstSeen: '2026-10-10T08:00:00Z', lastSeen: '2026-10-09T08:00:00Z' } },
    { claim: 'Troops are massing at the port', status: 'contradicted', confidence: 'moderate', rationale: 'A wire report read in full refutes it.', sourceUrls: [POST], resolvedBy: [WIRE], imageSourceUrls: [],
      sightings: { mentions: 1, posts: 1, articles: 0, platforms: [{ platform: 'X', mentions: 1 }], accounts: ['@handle_one'], unidentified: 0, outlets: [], firstSeen: '2026-10-09T08:00:00Z', lastSeen: '2026-10-09T08:00:00Z' } },
  ],
  figures: [], deliverableName: 'd', title: 't', focus: 'f', confidenceBasis: 'c',
  sources: [
    { id: 'S1', url: NEWS, title: 'Port closed', publisher: 'Example News', publishedAt: '2026-10-10T08:00:00Z', conduit: 'news-index', provider: 'google-news', read: 'full' },
    { id: 'S2', url: POST, title: 'Port closed! #port', publisher: '@handle_one (x)', publishedAt: '2026-10-09T08:00:00Z', conduit: 'signal-monitor', provider: 'scrapecreators · x' },
    { id: 'S3', url: STATEMENT, title: 'Ministry statement', publisher: 'Ministry of Information', publishedAt: '2026-10-11T08:00:00Z', conduit: 'browser-collector', provider: 'rtrvr', read: 'full' },
    { id: 'S4', url: WIRE, title: 'Wire', publisher: 'Wire Service', publishedAt: null, conduit: 'news-index', provider: 'google-news' },
  ],
  run: { rounds: [], stop: { reason: 'met', detail: 'Every judgment is high.' }, verification: { enabled: true, entries: 0, corroborated: 0, contradicted: 0, unverified: 0, notChecked: 0 }, readInFull: 2, durationMs: 1, ceilingMs: 1 },
  collectedAt: '2026-10-15T20:00:00.000Z',
  report: { base64: '', filename: 'report.pdf', documentId: 'TG-DOC-PRIVATE-0001', title: 'Report', signed: true },
} as unknown as InformationDomainResult;
const learn = (overrides: Partial<InformationDomainResult> = {}, runKey = RUN, extra: Parameters<typeof informationDomainLearning>[2] = {}) =>
  informationDomainLearning({ ...result, ...overrides } as InformationDomainResult, request, { runKey, countryCode: 'LAO', countryAlpha2: 'LA', ...extra });

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const SCO_TYPES = new Set(['domain-name']);

test('identifiers follow RFC 4122 version 5 and the STIX 2.1 rules', () => {
  assert.equal(uuidv5('python.org', '6ba7b810-9dad-11d1-80b4-00c04fd430c8'), '886313e1-3b8a-5372-9b90-0c9aee199e5d', 'the RFC 4122 / Python reference value');
  assert.equal(TRACEGRID_STIX_NAMESPACE, '31e4e35c-060e-5c28-a844-c04770d123da');
  assert.equal(scoId('domain-name', { value: 'example.com' }), 'domain-name--bedb4899-d24b-5401-bc86-8f6b4cc18ec7', 'the STIX SCO namespace over canonical JSON');
  assert.equal(TRACEGRID_IDENTITY_ID, 'identity--0e13c179-1ff7-53d7-8eb7-871ae8936b81');
  assert.equal(canonicalJson({ b: 1, a: 'x', c: undefined, d: [{ z: 1, y: 2 }] }), '{"a":"x","b":1,"d":[{"y":2,"z":1}]}');
  assert.deepEqual(STIX_CONFIDENCE, { high: 85, moderate: 50, low: 15 });
});

test('a completed run becomes a well-formed STIX 2.1 bundle', () => {
  const { bundle, observations, skipped } = learn();
  assert.equal(skipped, undefined);
  assert.equal(bundle.type, 'bundle'); assert.match(bundle.id, new RegExp(`^bundle--${UUID.source}$`));
  const byId = new Map(bundle.objects.map(object => [object.id, object]));
  assert.equal(byId.size, bundle.objects.length, 'each object once');
  const definitional = new Set([TRACEGRID_IDENTITY_ID, ANALYTIC_DRAFT_MARKING_ID, NARRATIVE_EXTENSION_ID, CLAIM_EXTENSION_ID, PROPERTIES_EXTENSION_ID]);
  for (const object of bundle.objects) {
    assert.match(object.id, new RegExp(`^${object.type}--${UUID.source}$`), object.id);
    assert.equal(object.spec_version, '2.1', object.id);
    if (SCO_TYPES.has(object.type)) { assert.equal(object.id, scoId(object.type, { value: object.value })); continue; }
    assert.match(String(object.created), MS, object.id);
    if (object.type !== 'marking-definition') assert.match(String(object.modified), MS, object.id);
    if (object.id !== TRACEGRID_IDENTITY_ID) assert.equal(object.created_by_ref, TRACEGRID_IDENTITY_ID, object.id);
    if (!definitional.has(object.id) && object.type !== 'location') assert.deepEqual(object.object_marking_refs, [ANALYTIC_DRAFT_MARKING_ID], object.id);
    for (const extension of Object.keys((object.extensions ?? {}) as Record<string, unknown>)) assert(byId.has(extension), `${object.id} uses a defined extension`);
    if (object.type.startsWith('x-')) assert(['x-tracegrid-narrative', 'x-tracegrid-claim'].includes(object.type) && Object.values(object.extensions as Record<string, { extension_type: string }>).some(value => value.extension_type === 'new-sdo'));
    if (object.type === 'relationship') { assert(byId.has(String(object.source_ref))); assert(byId.has(String(object.target_ref))); }
    if (object.type === 'sighting') {
      assert(byId.has(String(object.sighting_of_ref)));
      for (const ref of [...(object.where_sighted_refs as string[]), ...((object.observed_data_refs as string[] | undefined) ?? [])]) assert(byId.has(ref));
    }
    if (object.type === 'observed-data') for (const ref of object.object_refs as string[]) assert(byId.has(ref));
  }
  const marking = byId.get(ANALYTIC_DRAFT_MARKING_ID)!;
  assert.deepEqual([marking.definition_type, (marking.definition as { statement: string }).statement], ['statement', ANALYTIC_DRAFT_STATEMENT]);
  assert.deepEqual((bundle.objects.find(object => object.type === 'location') as StixObject).country, 'LA');
  const sighting = bundle.objects.find(object => object.type === 'sighting' && object.count === 2)!;
  assert.deepEqual([sighting.first_seen, sighting.last_seen], ['2026-10-09T08:00:00.000Z', '2026-10-10T08:00:00.000Z'], 'dates in order whatever order the run gave');
  assert.equal(observations.length, 11);
});

test('what is learned: environment facts, staged, with people and attributions waiting for the owner', () => {
  const { observations } = learn();
  const by = (name: string) => observations.find(row => row.name === name)!;
  assert.deepEqual(observations.map(row => row.kind).sort(), ['Attribution', 'Claim', 'Claim', 'Domain', 'Domain', 'Narrative', 'Narrative', 'Organization', 'Outlet', 'Public figure', 'State actor']);
  assert.equal(by('Lao News Agency').kind, 'Outlet', 'an outlet that is also an actor is one identity');
  assert.equal(observations.filter(row => row.name === 'Lao News Agency').length, 1);
  assert.equal(by('Ministry of Information').kind, 'State actor');
  assert.deepEqual([by('Jane Doe').review, by('Jane Doe').ownerReview], ['Owner Review', true]);
  assert.deepEqual([by('Jane Doe').independentSources, by('Jane Doe').socialMentions], [1, 1]);
  assert.equal(by('Checked Group').verification, 'Corroborated');
  assert.equal(observations.some(row => row.name === 'Unchecked Group'), false, 'expert context nobody checked is not learned');
  assert.equal(by('The port closure is a foreign plot → Ministry of Information').review, 'Owner Review');
  assert.equal(observations.some(row => row.kind === 'Attribution' && row.name.includes('Organic worry')), false, 'an unnamed sponsor is no attribution');
  const confirmed = by('The port was closed by order on 9 October'), refuted = by('Troops are massing at the port');
  assert.deepEqual([confirmed.claimStatus, confirmed.review, confirmed.mentions, confirmed.socialMentions, confirmed.independentSources], ['Confirmed', 'Owner Review', 2, 1, 1]);
  assert.deepEqual([refuted.claimStatus, refuted.review, refuted.confidence, refuted.stixConfidence], ['Refuted', 'Pending Review', 'Moderate', 50]);
  assert.deepEqual(observations.filter(row => row.kind === 'Domain').map(row => row.name).sort(), ['news.example.org', 'wire.example.com']);
  for (const row of observations) {
    assert(['Pending Review', 'Owner Review'].includes(row.review), 'a run only stages');
    assert.equal(row.environment, 'Laos'); assert.equal(row.countryCode, 'LAO'); assert.equal(row.runKey, RUN);
    assert(acceptedObservation(row), row.name);
  }
});

test('never kept: who ran it or why, accounts and links to posts', () => {
  const learned = learn();
  const text = JSON.stringify(learned);
  for (const secret of ['TG-DOC-PRIVATE-0001', 'Brief the commander', 'Port closure rumours along the Mekong', 'Interest Holding Company', 'commander', '@handle_one', 'x.com', 'Unknown account']) assert(!text.includes(secret), secret);
  assert.equal(learned.observations.some(row => row.name === 'Urban youth'), false, 'audience segments are not learned');
  const sighting = learned.bundle.objects.find(object => object.type === 'sighting' && object.count === 2)!;
  const counts = (sighting.extensions as Record<string, Record<string, unknown>>)[PROPERTIES_EXTENSION_ID];
  assert.deepEqual([counts.accounts_named, counts.accounts_unidentified, counts.posts], [1, 0, 1], 'accounts are counted, never named');
});

test('the same things get the same identifiers in every run; each run has its own sighting', () => {
  const first = learn(), second = learn({}, SECOND);
  const ids = (rows: StixObservation[], kinds: string[]) => rows.filter(row => kinds.includes(row.kind)).map(row => row.stixId).sort();
  const lasting = ['Outlet', 'State actor', 'Public figure', 'Organization', 'Narrative', 'Claim', 'Attribution', 'Domain'];
  assert.deepEqual(ids(first.observations, lasting), ids(second.observations, lasting));
  const sightings = (learned: typeof first) => learned.bundle.objects.filter(object => object.type === 'sighting').map(object => object.id).sort();
  assert.notDeepEqual(sightings(first), sightings(second));
  assert.notEqual(first.observations[0].key, second.observations[0].key);
});

test('an unfinished run, a run whose later round failed and a CUI run contribute nothing', () => {
  assert.deepEqual([learn({ report: undefined } as Partial<InformationDomainResult>).skipped, learn({ report: undefined } as Partial<InformationDomainResult>).observations.length], ['no-report', 0]);
  const failed = learn({ run: { ...result.run, stop: { reason: 'incomplete', detail: 'A later round failed.' } } });
  assert.deepEqual([failed.skipped, failed.observations.length], ['incomplete', 0]);
  const cui = learn({}, RUN, { marking: 'cui' });
  assert.deepEqual([cui.skipped, cui.observations.length, cui.bundle.objects.length], ['cui', 0, 0]);
});

test('techniques from the catalogs: TraceGrid refers to a catalog object and never re-issues it', () => {
  const PHISHING = 'attack-pattern--a62a8db3-f23a-4d8f-afd6-9dbc77e7813b';
  const { bundle, observations } = learn({}, RUN, { techniques: [
    { subject: 'narrative', name: 'The port closure is a foreign plot', framework: 'DISARM', externalId: 'T0022', title: 'Leverage Conspiracy Theory Narratives' },
    { subject: 'actor', name: 'Ministry of Information', framework: 'ATT&CK', externalId: 'T1566', title: 'Phishing', stixId: PHISHING },
    { subject: 'actor', name: 'Nobody in this run', framework: 'DISARM', externalId: 'T0049', title: 'Flood Information Space' },
  ] });
  const techniques = observations.filter(row => row.kind === 'Technique');
  assert.deepEqual(techniques.map(row => [row.name, row.review, row.stixType]), [['T0022 Leverage Conspiracy Theory Narratives', 'Pending Review', 'attack-pattern'], ['T1566 Phishing', 'Owner Review', 'relationship']]);
  assert.equal(bundle.objects.some(object => object.id === PHISHING), false);
  assert(bundle.objects.some(object => object.type === 'relationship' && object.relationship_type === 'uses' && object.target_ref === PHISHING));
});

test('the boundary writes staged rows only, by the table\'s own field ids, in batches of twenty', async () => {
  const { observations } = learn();
  const row = observations.find(entry => entry.kind === 'Narrative')!;
  assert.equal(acceptedObservation({ ...row, review: 'Promoted' }), false, 'no row can arrive promoted');
  assert.equal(acceptedObservation({ ...row, kind: 'Customer' }), false);
  assert.equal(acceptedObservation({ ...row, key: `${RUN}:identity--0e13c179-1ff7-53d7-8eb7-871ae8936b81` }), false, 'the key names the row\'s own object');
  const fields = Object.fromEntries(['Observation Key', 'STIX ID', 'STIX Type', 'Kind', 'Review', 'STIX Object', 'Owner Review', 'Independent Sources'].map((name, index) => [name, `fld${index}`]));
  const written = stixObservationFields(fields, row);
  assert.deepEqual(Object.keys(written).sort(), ['fld0', 'fld1', 'fld2', 'fld3', 'fld4', 'fld5', 'fld7']);
  assert.equal(written.fld4, 'Pending Review'); assert.equal(written.fld7, 2);
  assert.deepEqual(STIX_REQUIRED_FIELDS, ['Observation Key', 'STIX ID', 'STIX Type', 'Kind', 'Review', 'STIX Object']);
  assert.deepEqual(observationBatches(Array.from({ length: 45 }, () => row)).map(batch => batch.length), [20, 20, 5]);
  // The hold is on: nothing is queued, and a batch that somehow reached the drain is dropped.
  assert.equal(queueInformationDomainLearning(result, request), undefined);
  assert.equal(await writeStixObservations({ table: STIX_OBSERVATIONS_TABLE, rows: observations }), undefined);
});

test('the owner\'s Teable prompt builds exactly the table and columns the boundary writes', () => {
  const prompt = readFileSync('docs/integrations/ida-stix-learning-teable-prompt.md', 'utf8');
  const tableA = prompt.slice(prompt.indexOf(`TABLE A — "${STIX_OBSERVATIONS_TABLE}"`), prompt.indexOf('TABLE B —'));
  assert(tableA.length > 100, 'Table A is in the prompt');
  assert(prompt.includes(`TABLE B — "${STIX_KNOWLEDGE_TABLE}"`));
  assert(tableA.includes('Primary: Observation Key'));
  for (const name of STIX_OBSERVATION_FIELDS.filter(name => name !== 'Observation Key')) assert.match(tableA, new RegExp(`^- ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s{2,}`, 'm'), name);
  for (const name of STIX_REQUIRED_FIELDS) assert((STIX_OBSERVATION_FIELDS as readonly string[]).includes(name), name);
  const all = Object.fromEntries(STIX_OBSERVATION_FIELDS.map(name => [name, `fld_${name}`]));
  for (const row of learn().observations) for (const id of Object.keys(stixObservationFields(all, row))) assert(id.startsWith('fld_'), id);
  for (const review of ['Pending Review', 'Owner Review']) assert(tableA.includes(review));
});

test('the learned tables are their own: never a catalog, baseline or contradiction table', () => {
  const reference = ['Reference Framework Versions', 'DISARM Phases', 'DISARM Tactics', 'DISARM Techniques (Red)', 'DISARM Countermeasures (Blue)', 'ATT&CK Tactics', 'ATT&CK Techniques', 'ATT&CK Mitigations', 'TraceGrid Technique Mapping', 'Country PMESII-PT', 'Doctrinal Reference Directory', 'Operational Contradictions', 'Tool Mapping Matrix', 'Agent Contracts'];
  for (const name of [STIX_OBSERVATIONS_TABLE, STIX_KNOWLEDGE_TABLE]) assert(!reference.includes(name), name);
  const boundary = readFileSync('lib/tracegrid/intelligence/stix-learning.ts', 'utf8');
  assert.doesNotMatch(boundary, /method: 'POST'|createLearningRecord|writeStagedContradiction|updateRecords?\(|deleteRecord/, 'appends rows only, and never creates a table');
  assert.equal([...boundary.matchAll(/createRecords\(/g)].length, 1);
});
