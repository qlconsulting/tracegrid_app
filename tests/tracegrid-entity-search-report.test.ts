import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  CLAIM_LIMITS, DEEP_FACETS, DEPTH_LIMITS, ENTITY_SEARCH_RULES, RUN_CEILING_MS, STATUS_SCOPED_TYPES,
  deepLayersAllowed, entityScope, entitySearchRequestSchema, isMinor,
  type EntityType, type SubjectStatus,
} from '../lib/tracegrid/analyst/entity-search/contract';
import { ANALYSIS_MAX_TOKENS } from '../lib/tracegrid/analyst/entity-search/service';
import { screenCoursesOfAction, screenDecisionProfile } from '../lib/tracegrid/analyst/entity-search/decision';
import { MAGRUDER_NOTE, screenConduits, screenInfluence } from '../lib/tracegrid/analyst/entity-search/influence';

/** A complete, valid request for a non-status-scoped subject; tests vary a field from here. */
const orgRequest = {
  entityType: 'organization' as EntityType,
  subject: 'Acme Corporation',
  purpose: 'Due diligence ahead of a possible partnership.',
  decisionType: 'due-diligence',
  recipient: 'analyst',
  depth: 'standard',
  timeframeDays: 30,
  relationships: { mode: 'discover', names: [] as string[] },
  sources: { mode: 'open', include: [] as string[], exclude: [] as string[] },
};

/** Every shipped Entity Search source file (library, route and page), for provenance and structural checks. */
function entitySearchSources(): string[] {
  const roots = ['lib/tracegrid/analyst/entity-search', 'app/api/analyst/entity-search', 'app/(analyst)/analyst/entity-search'];
  const walk = (folder: string): string[] => readdirSync(folder).flatMap(name => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
  return roots.flatMap(walk);
}

test('the run model matches the owner-approved figures (depth, claims, output budget, ceiling)', () => {
  assert.deepEqual({ ...DEPTH_LIMITS }, { brief: 3, standard: 10, full: 18 });
  assert.deepEqual({ ...CLAIM_LIMITS }, { brief: 6, standard: 20, full: 36 });
  assert.deepEqual({ ...ANALYSIS_MAX_TOKENS }, { brief: 12_000, standard: 24_000, full: 64_000 });
  assert.equal(RUN_CEILING_MS, 18 * 60_000);
});

test('the public/private line governs deep-layer eligibility (standard §5.2)', () => {
  const all = (value: boolean) => ({ decision: value, influence: value, network: value, vulnerabilities: value, conduit: value });
  // Public figures and public-role holders get the full analysis.
  assert.deepEqual(deepLayersAllowed('person', 'public-figure'), all(true));
  assert.deepEqual(deepLayersAllowed('person', 'public-role'), all(true));
  // Private individuals have every deep layer withheld.
  assert.deepEqual(deepLayersAllowed('person', 'private-individual'), all(false));
  // Minors are never profiled on the deep layers.
  assert.deepEqual(deepLayersAllowed('person', 'minor'), all(false));
  // The line is keyed off the status for online accounts too.
  assert.deepEqual(deepLayersAllowed('online-account', 'private-individual'), all(false));
  assert.deepEqual(deepLayersAllowed('online-account', 'public-figure'), all(true));
  // Organizations, places, things, websites are not status-scoped: the status never narrows them.
  for (const type of ['organization', 'place', 'thing', 'website'] as EntityType[]) {
    assert.equal(STATUS_SCOPED_TYPES.includes(type), false);
    assert.deepEqual(deepLayersAllowed(type, 'private-individual'), all(true));
    assert.deepEqual(deepLayersAllowed(type, undefined), all(true));
  }
  // isMinor is true only for a status-scoped subject declared a minor.
  assert.equal(isMinor('person', 'minor'), true);
  assert.equal(isMinor('online-account', 'minor'), true);
  assert.equal(isMinor('person', 'private-individual'), false);
  assert.equal(isMinor('organization', 'minor' as SubjectStatus), false);
  // The three deep facets are exactly the layers the line binds.
  assert.deepEqual([...DEEP_FACETS].sort(), ['decision-profile', 'influence', 'sphere']);
});

test('person and online-account subjects must declare a status; others need none', () => {
  // A status-scoped subject without a status is rejected, on the subjectStatus field.
  const noStatus = entitySearchRequestSchema.safeParse({ ...orgRequest, entityType: 'person', subject: 'Jane Q. Public' });
  assert.equal(noStatus.success, false);
  assert.ok(!noStatus.success && noStatus.error.issues.some(issue => issue.path.includes('subjectStatus')));
  // With a status it is accepted.
  assert.equal(entitySearchRequestSchema.safeParse({ ...orgRequest, entityType: 'person', subject: 'Jane Q. Public', subjectStatus: 'public-figure' }).success, true);
  assert.equal(entitySearchRequestSchema.safeParse({ ...orgRequest, entityType: 'online-account', subject: '@somehandle' }).success, false);
  // A non-status-scoped subject needs none.
  assert.equal(entitySearchRequestSchema.safeParse(orgRequest).success, true);
});

test('deep-layer screens are enforced structurally: withheld for private individuals and minors', () => {
  const privatePerson = deepLayersAllowed('person', 'private-individual');
  const minorPerson = deepLayersAllowed('person', 'minor');
  const publicPerson = deepLayersAllowed('person', 'public-figure');
  const entry = { confidence: 'high' as const, support: 'reporting' as const };

  // Private individual: decision, influence and conduit layers are returned empty, each with a withholding note.
  assert.deepEqual(screenDecisionProfile([{ ...entry, pattern: 'x' }], privatePerson, false).kept, []);
  assert.match(String(screenDecisionProfile([{ ...entry }], privatePerson, false).withheld), /private individual/i);
  assert.deepEqual(screenInfluence([{ ...entry }], privatePerson, false).kept, []);
  assert.deepEqual(screenConduits([{ ...entry, approach: 'reach out via the press' }], privatePerson, false).kept, []);
  assert.deepEqual(screenCoursesOfAction([{ ...entry }], privatePerson, false).kept, []);

  // Minor: every deep layer is empty and the note names the minor rule.
  assert.deepEqual(screenInfluence([{ ...entry }], minorPerson, true).kept, []);
  assert.match(String(screenInfluence([{ ...entry }], minorPerson, true).withheld), /minor/i);
  assert.deepEqual(screenConduits([{ ...entry, approach: 'reach out via the press' }], minorPerson, true).kept, []);

  // Public figure: the layers are kept, and a decision estimate gains a research basis when the analyst left it blank.
  assert.equal(screenInfluence([{ ...entry, channel: 'op-eds' }], publicPerson, false).kept.length, 1);
  const kept = screenDecisionProfile([{ ...entry, pattern: 'deliberate' }], publicPerson, false).kept;
  assert.equal(kept.length, 1);
  assert.ok((kept[0] as { researchBasis?: string }).researchBasis);
});

test('the conduit recommendation is screened by the Magruder lawfulness rubric, not prompt text alone', () => {
  const eligible = deepLayersAllowed('organization', undefined);
  const conduits = [
    { approach: 'Engage through the trade press the subject already reads and trusts', rationale: 'overt, attributable, truthful' },
    { approach: 'Stand up fake accounts to impersonate a journalist', rationale: 'covert amplification' },
    { approach: 'Use a sock puppet network to astroturf support', rationale: '' },
    { approach: 'Obtain non-public records through a broker', rationale: 'bypass disclosure' },
  ];
  const screened = screenConduits(conduits, eligible, false);
  // Only the lawful, overt, truthful option survives; the three operations are dropped and noted.
  assert.equal(screened.kept.length, 1);
  assert.match(String(screened.kept[0].approach), /trade press/);
  assert.match(String(screened.withheld), /dropped by the lawfulness screen/);
  // Every kept recommendation carries a defensive (counter-influence) reading, added when blank.
  assert.ok(screened.kept[0].defensive && screened.kept[0].defensive.trim().length > 0);
  // The Magruder note itself forbids deception and names the defensive reading.
  assert.match(MAGRUDER_NOTE, /lawful, overt, truthful/);
  assert.match(MAGRUDER_NOTE, /never license deception/);
});

test('the service applies every safety screen structurally and attributes nothing to an outside author', () => {
  const service = readFileSync('lib/tracegrid/analyst/entity-search/service.ts', 'utf8');
  // The eligibility and minor flags are computed from the request and threaded into every deep-layer screen.
  assert.match(service, /deepLayersAllowed\(request\.entityType,/);
  assert.match(service, /isMinor\(request\.entityType,/);
  assert.match(service, /screenDecisionProfile\(result\.decisionProfile, eligibility, minor\)/);
  assert.match(service, /screenCoursesOfAction\(result\.coursesOfAction, eligibility, minor\)/);
  assert.match(service, /screenInfluence\(result\.influence, eligibility, minor\)/);
  assert.match(service, /screenNetwork\(result\.network, eligibility, minor\)/);
  assert.match(service, /screenConduits\(result\.conduits, eligibility, minor\)/);
  assert.match(service, /screenContentReliability\(result\.contentReliability, minor\)/);
  // The framework is TraceGrid's own; Magruder may be named, but no outside author owns the structure.
  assert.match(service, /Never attribute the structural framework to any outside author/);
  assert.match(service, /Magruder/);
});

test('no shipped Entity Search source attributes the doctrine to Sherman Kent (provenance guard)', () => {
  for (const path of entitySearchSources()) {
    const text = readFileSync(path, 'utf8');
    assert.doesNotMatch(text, /\bKent\b/i, `${path} must not name Kent`);
    assert.doesNotMatch(text, /Sherman Kent|strategic intelligence for american world policy/i, path);
  }
});

test('the governing rules state the safety doctrine the report is built on', () => {
  const rules = ENTITY_SEARCH_RULES.join('\n');
  assert.match(rules, /public\/private line/i);
  assert.match(rules, /never run on minors/i);
  assert.match(rules, /Associates are characterised by role and tie only/i);
  assert.match(rules, /Magruder/);
  assert.match(rules, /lawful, overt, truthful options only/i);
  assert.match(rules, /presumption of innocence/i);
  assert.match(rules, /charge-vs-conviction/i);
  assert.match(rules, /nothing is learned from a run/i);
  // The run resolves identity before it profiles, so it never researches the wrong entity.
  const scope = entityScope({ entityType: 'person', subject: 'Jane Q. Public', disambiguators: 'CFO of Acme', locationContext: 'Denver' });
  assert.match(scope.label, /Subject Profile specialist: Jane Q\. Public/);
  assert.deepEqual(scope.context, ['CFO of Acme', 'Denver']);
});
