import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MISSION_RESOLVE_LIMIT, confirmedTargets, resolveMissionTargets, targetEntityFields, targetResolvable, type ResolvableTarget } from '../lib/tracegrid/intake/mission-entity-resolution';
import type { EntityResolvers } from '../lib/tracegrid/intake/entity-resolution';

test('only person and organization targets, and LinkedIn profile or company links, resolve through the base', () => {
  assert.deepEqual(targetEntityFields({ kind: 'organization', value: 'Acme Logistics' }), { entityType: 'organization', subject: 'Acme Logistics' });
  assert.deepEqual(targetEntityFields({ kind: 'person', value: 'Jane Doe' }), { entityType: 'person', subject: 'Jane Doe' });
  assert.deepEqual(targetEntityFields({ kind: 'social-url', value: 'https://www.linkedin.com/in/jane-doe' }), { entityType: 'person', subject: 'https://www.linkedin.com/in/jane-doe' });
  assert.deepEqual(targetEntityFields({ kind: 'url', value: 'linkedin.com/company/acme' }), { entityType: 'organization', subject: 'linkedin.com/company/acme' });
  // An article, a site, a social post on another platform, a place, a thing: not the base's to resolve.
  for (const target of [{ kind: 'url', value: 'https://news.example.org/story' }, { kind: 'social-url', value: 'https://x.com/someone/status/1' }, { kind: 'place', value: 'Aqaba' }, { kind: 'thing', value: 'Port cranes' }, { kind: 'other', value: 'TICKER:ACME' }, { kind: 'person', value: '   ' }] as const) {
    assert.equal(targetEntityFields(target), null, `${target.kind}:${target.value}`);
  }
  // A bare person name maps to fields but is not resolvable (no name filter on people search), so no confirm control for it.
  assert.equal(targetResolvable({ kind: 'person', value: 'Jane Doe' }), false);
  assert.equal(targetResolvable({ kind: 'organization', value: 'Acme Logistics' }), true);
  assert.equal(targetResolvable({ kind: 'social-url', value: 'https://linkedin.com/in/jane-doe' }), true);
});

test('resolveMissionTargets resolves unconfirmed resolvable targets in order, up to the limit, and skips confirmed ones', async () => {
  const searched: string[] = [];
  const resolvers: EntityResolvers = {
    resolveCompany: async (query) => { searched.push(query.name ?? query.domain ?? '?'); return { candidates: [{ name: query.name ?? query.domain ?? '', domain: 'acme.example' }], total: 1, source: 'leadocean', notice: 'one' }; },
  };
  const targets: ResolvableTarget[] = [
    { kind: 'place', value: 'Aqaba' },
    { kind: 'organization', value: 'Acme Logistics' },
    { kind: 'person', value: 'Jane Doe' },
    { kind: 'organization', value: 'Beta Shipping', confirmed: { kind: 'company', label: 'Beta Shipping', reference: { domain: 'beta.example' } } },
    { kind: 'social-url', value: 'https://linkedin.com/in/jane-doe' },
    ...Array.from({ length: 6 }, (_, index) => ({ kind: 'organization' as const, value: `Org ${index}` })),
  ];
  const results = await resolveMissionTargets(targets, resolvers);
  assert.equal(results.length, MISSION_RESOLVE_LIMIT);
  assert.deepEqual(results.map(result => result.index), [1, 4, 5, 6, 7], 'place and bare person skipped, confirmed target skipped, limit respected in order');
  assert.deepEqual(searched, ['Acme Logistics', 'Org 0', 'Org 1', 'Org 2'], 'the LinkedIn reference made no search call');
  assert.equal(results[1].resolution.searched, false); assert.equal(results[1].resolution.candidates[0].reference.linkedinUrl, 'https://linkedin.com/in/jane-doe');
  assert.equal(results[0].resolution.candidates[0].reference.domain, 'acme.example');
  assert.deepEqual(confirmedTargets(targets), [{ kind: 'company', label: 'Beta Shipping', reference: { domain: 'beta.example' } }]);
  assert.deepEqual(await resolveMissionTargets([{ kind: 'place', value: 'Aqaba' }], resolvers), []);
});
