import assert from 'node:assert/strict';
import { test } from 'node:test';
import { specialize as idaSpecialize } from '../lib/tracegrid/analyst/information-domain/specialization';
import { specialize as esSpecialize } from '../lib/tracegrid/analyst/entity-search/specialization';

/*
 * The system assigns every Axiom Forge scope trait deterministically (owner, 2026-10-15): tight where a known input
 * decides it, broadest safe superset where it does not, and additive capabilities for granularity.
 */

const IDA_RECIPIENTS = ['analyst', 'commander', 'executive', 'partner'] as const;

test('IDA: scope traits are known-or-broadest, never a narrow guess', () => {
  for (const recipient of IDA_RECIPIENTS) {
    const s = idaSpecialize({ recipient, decisionType: 'other', facets: [] } as never);
    assert.equal(s.supportedEchelon, 'National Strategic', 'echelon not reliably inferable → largest');
    assert.equal(s.departmentParent, 'Interagency', 'no department input → Interagency covers all');
    assert.equal(s.domainOfOperation, 'Information');
    assert.equal(s.missionFunction, 'Intelligence');
    assert.ok(s.targetAudience.length > 0);
    assert.ok(s.core.includes('Information-Environment Analysis'));
    assert.equal(new Set(s.core).size, s.core.length, 'no duplicate capabilities');
  }
});

test('IDA: capabilities default all-on regardless of facet selection; presentation differs by recipient', () => {
  // Facets govern report sections, not the agent's competence: every analytic capability is on by default.
  const noFacets = idaSpecialize({ recipient: 'analyst', decisionType: 'other', facets: [] } as never);
  assert.ok(noFacets.core.includes('Influence Operations and Coordinated-Activity Analysis'));
  assert.ok(noFacets.core.includes('Audience Sentiment Assessment'));
  const analyst = noFacets;
  const commander = idaSpecialize({ recipient: 'commander', decisionType: 'other', facets: [] } as never);
  assert.notEqual(analyst.presentation.directive, commander.presentation.directive);
  assert.equal(analyst.presentation.rhythm, 'Thorough');
  assert.equal(commander.presentation.rhythm, 'Concise');
});

test('Entity Search: entity type drives the specialist capability; scope traits broadest-safe', () => {
  const expected: Record<string, string> = {
    person: 'Biographic and OSINT Profiling', organization: 'Corporate and Financial Intelligence', place: 'Geospatial and Regional Analysis',
    thing: 'Technical and Market Analysis', 'online-account': 'Social-Media and Account Forensics', website: 'Infrastructure, DNS and Passive-DNS Analysis',
  };
  for (const [entityType, cap] of Object.entries(expected)) {
    const s = esSpecialize({ recipient: 'analyst', entityType, facets: [] } as never);
    assert.ok(s.core.includes(cap), `${entityType} → ${cap}`);
    assert.equal(s.supportedEchelon, 'National Strategic');
    assert.equal(s.departmentParent, 'Interagency');
    assert.equal(s.domainOfOperation, 'Information');
  }
  // Facet capabilities are on by default even when the facet is not selected.
  const person = esSpecialize({ recipient: 'analyst', entityType: 'person', facets: [] } as never);
  assert.ok(person.core.includes('Network and Link Analysis'));
  assert.ok(person.core.includes('Behavioral and Decision Analysis'));
});
