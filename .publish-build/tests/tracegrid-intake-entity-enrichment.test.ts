import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PEOPLE_BUSINESS_BASE, enrichConfirmedEntity, enrichmentBrief, type EntityEnrichers } from '../lib/tracegrid/intake/entity-enrichment';

const person = { name: 'Jane Doe', headline: 'Port director', jobTitle: 'Director', company: 'Acme Logistics', location: 'Amman, Jordan', linkedinUrl: 'https://linkedin.com/in/jane-doe', emails: ['jane@acme.com'], phones: ['+962 ...'] };
const company = { name: 'Acme Logistics', domain: 'acme.com', industry: 'Logistics', employees: '200', location: 'Amman, Jordan' };
const calls: string[] = [];
const enrichers: EntityEnrichers = {
  enrichPerson: async (reference) => { calls.push(`person:${reference.linkedinUrl ?? ''}:${reference.personId ?? ''}`); return person; },
  enrichCompany: async (reference) => { calls.push(`company:${reference.domain ?? ''}:${reference.linkedinUrl ?? ''}`); return company; },
};

test('nothing confirmed at intake: no call, nothing covered, category handed back', async () => {
  calls.length = 0;
  for (const resolved of [null, undefined]) {
    const result = await enrichConfirmedEntity(resolved, enrichers);
    assert.deepEqual([result.applicable, result.attempted, result.coveredMediums, calls.length], [false, false, [], 0]);
    assert.match(result.notice, /handed back to the agents/);
    assert.match(enrichmentBrief(result), /Covered mediums: none/);
  }
});

test('a confirmed person is enriched once from its LinkedIn URL, contacts stripped unless opted in, links to verify carried', async () => {
  calls.length = 0;
  const resolved = { kind: 'person' as const, label: 'Jane Doe', reference: { linkedinUrl: 'https://linkedin.com/in/jane-doe' } };
  const result = await enrichConfirmedEntity(resolved, enrichers);
  assert.deepEqual(calls, ['person:https://linkedin.com/in/jane-doe:']);
  assert.deepEqual([result.applicable, result.attempted, result.kind, result.coveredMediums], [true, true, 'person', [PEOPLE_BUSINESS_BASE]]);
  assert.deepEqual(result.sourceLinks, ['https://linkedin.com/in/jane-doe']);
  assert.equal('emails' in (result.record ?? {}), false); assert.equal('phones' in (result.record ?? {}), false);
  assert.equal((result.record as { name: string }).name, 'Jane Doe');
  assert.match(result.notice, /billed, after you committed/); assert.match(result.notice, /unverified base context/); assert.match(result.notice, /every other medium/);
  const brief = enrichmentBrief(result);
  assert.match(brief, /unverified base context/); assert.match(brief, /Verify through: https:\/\/linkedin\.com\/in\/jane-doe/); assert.match(brief, /do not re-collect\): people-business-base/); assert.doesNotMatch(brief, /Emails:/);
  const withContacts = await enrichConfirmedEntity(resolved, enrichers, { includeContacts: true });
  assert.deepEqual((withContacts.record as { emails?: string[] }).emails, ['jane@acme.com']); assert.match(enrichmentBrief(withContacts), /Emails: jane@acme\.com/);
});

test('a confirmed company is enriched from its domain and both the given and returned links are carried', async () => {
  calls.length = 0;
  const result = await enrichConfirmedEntity({ kind: 'company', label: 'Acme Logistics', reference: { domain: 'acme.com' } }, enrichers);
  assert.deepEqual(calls, ['company:acme.com:']);
  assert.deepEqual([result.kind, result.coveredMediums, result.sourceLinks], ['company', [PEOPLE_BUSINESS_BASE], ['https://acme.com']]);
  assert.match(enrichmentBrief(result), /Industry: Logistics/);
});

test('a reference the enrich cannot use makes no call and hands the category back', async () => {
  calls.length = 0;
  const result = await enrichConfirmedEntity({ kind: 'company', label: 'Acme Holdings', reference: {} }, enrichers);
  assert.deepEqual([result.applicable, result.attempted, result.coveredMediums, calls.length], [true, false, [], 0]);
  assert.match(result.notice, /without an enrichable reference/); assert.match(result.notice, /handed back/);
  const personNoRef = await enrichConfirmedEntity({ kind: 'person', label: 'J. Doe', reference: { domain: 'acme.com' } }, enrichers);
  assert.equal(personNoRef.attempted, false); assert.equal(calls.length, 0);
});

test('a failed enrich covers nothing and hands the category back without throwing', async () => {
  const failing: EntityEnrichers = {
    enrichPerson: async () => { throw Object.assign(new Error('LeadOcean returned no usable person record.'), { code: 'provider_error', status: 502 }); },
    enrichCompany: async () => { throw new Error('secret-key leaked?'); },
  };
  const result = await enrichConfirmedEntity({ kind: 'person', label: 'Jane Doe', reference: { personId: 'p_1' } }, failing);
  assert.deepEqual([result.applicable, result.attempted, result.record, result.coveredMediums], [true, true, undefined, []]);
  assert.equal(result.failure?.code, 'provider_error'); assert.match(result.notice, /could not enrich Jane Doe/); assert.match(result.notice, /handed back/);
  assert.deepEqual(result.sourceLinks, []);
  const generic = await enrichConfirmedEntity({ kind: 'company', label: 'Acme', reference: { domain: 'acme.com' } }, failing);
  assert.equal(generic.failure?.code, 'provider_error'); assert.match(enrichmentBrief(generic), /Covered mediums: none/);
});
