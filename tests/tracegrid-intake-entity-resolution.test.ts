import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entityResolvePlan } from '../lib/tracegrid/intake/entity-resolution-map';
import { resolveIntakeEntity, type EntityResolvers } from '../lib/tracegrid/intake/entity-resolution';

test('entityResolvePlan resolves a person only from a LinkedIn profile URL', () => {
  assert.deepEqual(
    entityResolvePlan({ entityType: 'person', subject: 'Jane Doe', knownIdentifiers: 'https://linkedin.com/in/jane-doe' }),
    { mode: 'reference', kind: 'person', label: 'Jane Doe', reference: { linkedinUrl: 'https://linkedin.com/in/jane-doe' } },
  );
  assert.deepEqual(
    entityResolvePlan({ entityType: 'person', subject: 'https://www.linkedin.com/in/jane-doe' }),
    { mode: 'reference', kind: 'person', label: 'https://www.linkedin.com/in/jane-doe', reference: { linkedinUrl: 'https://www.linkedin.com/in/jane-doe' } },
  );
  // A bare name (or a company LinkedIn URL mistakenly given for a person) is not resolvable by LeadOcean people search.
  assert.equal(entityResolvePlan({ entityType: 'person', subject: 'Jane Doe', locationContext: 'Jordan', disambiguators: 'works at a port authority' }).mode, 'none');
  assert.equal(entityResolvePlan({ entityType: 'person', subject: 'Jane Doe', knownIdentifiers: 'https://linkedin.com/company/acme' }).mode, 'none');
});

test('entityResolvePlan resolves an organization by domain, then LinkedIn URL, then name', () => {
  assert.deepEqual(entityResolvePlan({ entityType: 'organization', subject: 'Acme Logistics' }), { mode: 'company-search', query: { name: 'Acme Logistics' } });
  assert.deepEqual(entityResolvePlan({ entityType: 'organization', subject: 'acme.com' }), { mode: 'company-search', query: { domain: 'acme.com' } });
  // A real domain anywhere in the fields beats the typed name, and LinkedIn is never treated as the company's own domain.
  assert.deepEqual(entityResolvePlan({ entityType: 'organization', subject: 'Acme Logistics', knownIdentifiers: 'acme.com, @acmelogistics' }), { mode: 'company-search', query: { domain: 'acme.com' } });
  // Entity Search sends knownIdentifiers as a list; each entry is tokenized the same way.
  assert.deepEqual(entityResolvePlan({ entityType: 'organization', subject: 'Acme Logistics', knownIdentifiers: ['@acmelogistics', 'acme.com'] }), { mode: 'company-search', query: { domain: 'acme.com' } });
  assert.deepEqual(entityResolvePlan({ entityType: 'organization', subject: 'https://www.linkedin.com/company/acme' }), { mode: 'reference', kind: 'company', label: 'https://www.linkedin.com/company/acme', reference: { linkedinUrl: 'https://www.linkedin.com/company/acme' } });
});

test('entityResolvePlan hands every other entity type to the agents', () => {
  for (const entityType of ['place', 'thing', 'online-account', 'website', '']) {
    assert.equal(entityResolvePlan({ entityType, subject: 'Suez Canal' }).mode, 'none', entityType);
  }
});

const companyResolution = (candidates: Array<{ name: string; domain?: string; industry?: string; location?: string; employees?: string }>) =>
  ({ candidates, total: candidates.length, source: 'leadocean' as const, notice: `${candidates.length} LeadOcean candidate${candidates.length === 1 ? '' : 's'} for Acme Logistics. Intake resolution is search-only.` });

test('resolveIntakeEntity never calls LeadOcean for a non-applicable entity or a reference', async () => {
  let calls = 0;
  const resolvers: EntityResolvers = { resolveCompany: async () => { calls++; return companyResolution([]); } };

  const none = await resolveIntakeEntity({ entityType: 'person', subject: 'Jane Doe' }, resolvers);
  assert.deepEqual([none.applicable, none.searched, none.candidates.length, calls], [false, false, 0, 0]);

  const ref = await resolveIntakeEntity({ entityType: 'person', subject: 'Jane Doe', knownIdentifiers: 'https://linkedin.com/in/jane-doe' }, resolvers);
  assert.deepEqual([ref.applicable, ref.searched, calls], [true, false, 0]);
  assert.deepEqual(ref.candidates, [{ kind: 'person', label: 'Jane Doe', reference: { linkedinUrl: 'https://linkedin.com/in/jane-doe' } }]);
  assert.match(ref.notice, /Confirm to enrich it at the start of execution/);
});

test('resolveIntakeEntity runs one cheap company search and maps records to confirmable candidates', async () => {
  const resolvers: EntityResolvers = {
    resolveCompany: async (query) => {
      assert.deepEqual(query, { name: 'Acme Logistics' });
      return companyResolution([
        { name: 'Acme Logistics', domain: 'acme.com', industry: 'Logistics', location: 'Amman, Jordan', employees: '200' },
        { name: 'Acme Holdings' },
      ]);
    },
  };
  const result = await resolveIntakeEntity({ entityType: 'organization', subject: 'Acme Logistics' }, resolvers);
  assert.deepEqual([result.applicable, result.searched, result.source], [true, true, 'leadocean']);
  assert.deepEqual(result.candidates, [
    { kind: 'company', label: 'Acme Logistics', detail: 'Logistics · Amman, Jordan · 200 employees', reference: { domain: 'acme.com' } },
    { kind: 'company', label: 'Acme Holdings', detail: undefined, reference: {} },
  ]);
  assert.match(result.notice, /2 LeadOcean candidates/);
});

test('resolveIntakeEntity hands the category back to the agents when the search fails', async () => {
  const resolvers: EntityResolvers = {
    resolveCompany: async () => { throw Object.assign(new Error('LeadOcean request failed.'), { code: 'provider_error', status: 502 }); },
  };
  const result = await resolveIntakeEntity({ entityType: 'organization', subject: 'Acme' }, resolvers);
  assert.deepEqual([result.applicable, result.searched, result.candidates.length], [true, true, 0]);
  assert.equal(result.failure?.code, 'provider_error');
  assert.match(result.notice, /handed back to the agents/);
});
