import { createHash, randomUUID } from 'node:crypto';
import { expertScope, type ClaimStatus, type ConfidenceLevel, type InformationDomainRequest, type InformationDomainResult, type InformationSource, type VerificationStatus } from './contract';
import { isPost } from './social';

/*
 * STIX 2.1 for Information Domain Analysis learning (owner approval, 2026-10-15: "Agreed on the learning aspect. We can
 * have it on for all Information Domain Analysis run."). A completed run's findings become STIX 2.1 objects, and each
 * object one learning observation. This module only builds them: it reads nothing and writes nothing. The learning
 * boundary (lib/tracegrid/intelligence/stix-learning.ts) queues them, and the owner's development hold keeps it closed.
 *
 * Kept: outlets, public figures, state actors and other organizations, narratives, claims with their status, the
 * attributions the analysis made, the domains that carried narratives and claims, and techniques once runs tag them.
 * Never kept: who ran the analysis or why (the subject, purpose, decision, recipient, the names the analyst asked about,
 * the document ID), the accounts behind social posts (they are counted, never named), and links to posts, which name
 * their accounts. Expert context is kept only when the run's check corroborated or contradicted it.
 *
 * The same domain gets the same identifier in every run (the STIX namespace for cyber-observables). TraceGrid's own
 * objects get deterministic identifiers in TraceGrid's namespace, keyed by kind, name and country, so the same outlet,
 * actor or narrative seen in two runs about one country merges. Nothing here is promoted: every observation is staged,
 * and attributions and people wait for the owner.
 */

export const STIX_SPEC_VERSION = '2.1';
export const STIX_ENCODER = 'tracegrid-ida-stix/1';
/** The STIX 2.1 namespace for cyber-observable identifiers (section 2.9). The standard reserves it for SCOs. */
export const STIX_SCO_NAMESPACE = '00abedb4-aa42-466c-9c01-fed23315a9b7';
const DNS_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

/** RFC 4122 version 5: the SHA-1 of a namespace and a name. */
export function uuidv5(name: string, namespace: string): string {
  const hex = namespace.replace(/-/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) throw new Error('A UUID namespace is 32 hexadecimal digits.');
  const space = Uint8Array.from(hex.match(/../g)!.map(pair => parseInt(pair, 16)));
  const bytes = Uint8Array.from(createHash('sha1').update(space).update(name, 'utf8').digest().subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const out = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${out.slice(0, 8)}-${out.slice(8, 12)}-${out.slice(12, 16)}-${out.slice(16, 20)}-${out.slice(20)}`;
}

/** JSON with sorted keys and no whitespace: RFC 8785 for the strings and integers that identifiers are made from. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).filter(key => record[key] !== undefined).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** TraceGrid's namespace for its own identifiers: UUIDv5 of "stix.tracegrid.ai" in the DNS namespace. */
export const TRACEGRID_STIX_NAMESPACE = uuidv5('stix.tracegrid.ai', DNS_NAMESPACE);
/** A cyber-observable's identifier: its ID-contributing properties in the STIX namespace, the same in every run. */
export const scoId = (type: string, contributing: Record<string, unknown>) => `${type}--${uuidv5(canonicalJson(contributing), STIX_SCO_NAMESPACE)}`;
/** A TraceGrid object's identifier: its type and key in TraceGrid's namespace, never the SCO namespace. */
export const stixId = (type: string, ...key: string[]) => `${type}--${uuidv5([type, ...key].join('\u001f'), TRACEGRID_STIX_NAMESPACE)}`;
/** The comparison form of a name: case, punctuation and spacing ignored. */
export const nameKey = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim();
/** STIX 2.1 Appendix A, the High/Medium/Low scale: High 85, Medium 50, Low 15. */
export const STIX_CONFIDENCE: Record<ConfidenceLevel, number> = { high: 85, moderate: 50, low: 15 };

/** The definitional objects carry one fixed time, so every run writes the same version of them. */
const DEFINED = '2026-10-15T00:00:00.000Z';
export const TRACEGRID_IDENTITY_ID = stixId('identity', 'tracegrid');
export const ANALYTIC_DRAFT_STATEMENT = 'TraceGrid analytic draft · Not an official DoW or IC product';
export const ANALYTIC_DRAFT_MARKING_ID = stixId('marking-definition', 'analytic-draft');
export const NARRATIVE_TYPE = 'x-tracegrid-narrative';
export const CLAIM_TYPE = 'x-tracegrid-claim';
export const NARRATIVE_EXTENSION_ID = stixId('extension-definition', NARRATIVE_TYPE);
export const CLAIM_EXTENSION_ID = stixId('extension-definition', CLAIM_TYPE);
export const PROPERTIES_EXTENSION_ID = stixId('extension-definition', 'x-tracegrid-ida-properties');

export type StixObject = Record<string, unknown> & { type: string; id: string };
export type StixBundle = { type: 'bundle'; id: string; objects: StixObject[] };
export const OBSERVATION_KINDS = ['Outlet', 'Public figure', 'State actor', 'Organization', 'Narrative', 'Claim', 'Attribution', 'Domain', 'Technique'] as const;
export type ObservationKind = typeof OBSERVATION_KINDS[number];
/** A run only ever stages. Promotion, keeping a refuted claim and rejection are Teable's review, never a run's. */
export const OBSERVATION_REVIEWS = ['Pending Review', 'Owner Review'] as const;
export type ObservationReview = typeof OBSERVATION_REVIEWS[number];
/** One row of the observations table: one STIX object as one run saw it. */
export type StixObservation = {
  key: string; stixId: string; stixType: string; kind: ObservationKind; name: string;
  environment: string; countryCode: string; observedAt: string;
  claimStatus?: 'Speculative' | 'Confirmed' | 'Refuted'; confidence?: 'High' | 'Moderate' | 'Low'; stixConfidence?: number;
  support?: 'Reporting' | 'Expert context'; verification?: 'Corroborated' | 'Contradicted' | 'Unverified' | 'Not checked';
  /** Distinct publishers (web hosts) among the sources that are not social posts. A count of hosts, not proof of independence. */
  independentSources: number; sourceHosts: string[]; sourceUrls: string[]; socialMentions: number;
  mentions?: number; firstSeen?: string | null; lastSeen?: string | null; context?: string;
  review: ObservationReview; ownerReview: boolean; reason?: string;
  /** The object as JSON, with a claim's sighting, observed data and domains after it. */
  stix: string; runKey: string; encoder: string;
};
/** A technique a run tagged, from the DISARM or ATT&CK catalogs, with the catalog's STIX identifier when it has one. */
export type TechniqueTag = { subject: 'narrative' | 'actor' | 'claim'; name: string; framework: 'DISARM' | 'ATT&CK'; externalId: string; title: string; stixId?: string };
export type LearningOptions = {
  at?: string; runKey?: string;
  /** The run's country as a GENC 3-letter code, and its 2-letter code for the STIX location. */
  countryCode?: string; countryAlpha2?: string;
  /** CUI runs contribute nothing. */
  marking?: 'none' | 'cui';
  techniques?: readonly TechniqueTag[];
};
export type LearningSkip = 'no-report' | 'incomplete' | 'cui';
export type InformationDomainLearning = { bundle: StixBundle; observations: StixObservation[]; skipped?: LearningSkip };

const CONFIDENCE_LABEL = { high: 'High', moderate: 'Moderate', low: 'Low' } as const;
const VERIFICATION_LABEL: Record<VerificationStatus, NonNullable<StixObservation['verification']>> = { corroborated: 'Corroborated', contradicted: 'Contradicted', unverified: 'Unverified', 'not-checked': 'Not checked' };
const CLAIM_LABEL: Record<ClaimStatus, NonNullable<StixObservation['claimStatus']>> = { unconfirmed: 'Speculative', confirmed: 'Confirmed', contradicted: 'Refuted' };
/** A sponsor that names no one is no attribution. */
const UNNAMED = /^(?:unknown|unattributed|unclear|undetermined|various|multiple|several|many|mixed|n\/?a|none|anonymous|organic|grassroots|not (?:known|stated|identified|attributed|clear))$/i;
const MAX_URLS = 12;

const clip = (value: string, max: number) => value.replace(/\s+/g, ' ').trim().slice(0, max);
const stamp = (value: string | null | undefined) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const hostOf = (url: string) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const compact = (record: Record<string, unknown>) => Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && !value.length)));
const sdo = (type: string, id: string, at: string, properties: Record<string, unknown>): StixObject => ({ type, spec_version: STIX_SPEC_VERSION, id, created: at, modified: at, created_by_ref: TRACEGRID_IDENTITY_ID, object_marking_refs: [ANALYTIC_DRAFT_MARKING_ID], ...compact(properties) });
const properties = (values: Record<string, unknown>) => ({ [PROPERTIES_EXTENSION_ID]: { extension_type: 'property-extension', ...compact(values) } });

/** TraceGrid, the analytic-draft marking and the three TraceGrid extensions every bundle carries. */
export function stixDefinitions(): StixObject[] {
  const extension = (id: string, name: string, types: string[], schema: string): StixObject => ({ type: 'extension-definition', spec_version: STIX_SPEC_VERSION, id, created: DEFINED, modified: DEFINED, created_by_ref: TRACEGRID_IDENTITY_ID, name, schema, version: '1.0.0', extension_types: types });
  return [
    { type: 'identity', spec_version: STIX_SPEC_VERSION, id: TRACEGRID_IDENTITY_ID, created: DEFINED, modified: DEFINED, name: 'TraceGrid', identity_class: 'organization' },
    { type: 'marking-definition', spec_version: STIX_SPEC_VERSION, id: ANALYTIC_DRAFT_MARKING_ID, created: DEFINED, created_by_ref: TRACEGRID_IDENTITY_ID, name: 'TraceGrid analytic draft', definition_type: 'statement', definition: { statement: ANALYTIC_DRAFT_STATEMENT } },
    extension(NARRATIVE_EXTENSION_ID, 'TraceGrid narrative', ['new-sdo'], `${NARRATIVE_TYPE}: a narrative in an information environment. name (required): its title. description: the claim it makes. themes, vehicles and target_audiences: lists of strings. counter_narratives: string. support: reporting or expert-context. verification: corroborated, contradicted, unverified or not-checked. Common properties as for STIX 2.1 SDOs.`),
    extension(CLAIM_EXTENSION_ID, 'TraceGrid claim', ['new-sdo'], `${CLAIM_TYPE}: information that sources repeat. statement (required). status: unconfirmed (speculative), confirmed or contradicted (refuted); only a source read in full that is not a social post confirms or refutes a claim. attribution: who the claim is attributed to. rationale: why the analysis assessed it so. resolved_by: external references to the sources that confirmed or refuted it. Common properties as for STIX 2.1 SDOs.`),
    extension(PROPERTIES_EXTENSION_ID, 'TraceGrid Information Domain properties', ['property-extension'], 'On identity: actor_type (state, non-state, individual, media or other), authority, alignment, outlet_platform, owner, reach, audience, language, support and verification. On sighting: posts, articles, platforms (platform and mentions), accounts_named and accounts_unidentified (counts; accounts are never listed) and outlets (names).'),
  ];
}

type Evidence = { refs: { source_name: string; url: string }[]; hosts: string[]; urls: string[]; posts: number };
const NO_EVIDENCE: Evidence = { refs: [], hosts: [], urls: [], posts: 0 };
/** The cited sources that can be kept. A link to a post names its account, so posts are counted and never kept. */
function citedSources(urls: readonly string[], byUrl: ReadonlyMap<string, InformationSource>): Evidence {
  const refs: Evidence['refs'] = [], hosts = new Set<string>(), kept: string[] = [];
  let posts = 0;
  for (const url of [...new Set(urls)]) {
    const host = hostOf(url);
    if (!host) continue;
    const source = byUrl.get(url) ?? ({ id: '', url, title: '', publisher: '', publishedAt: null, conduit: 'browser-collector', provider: '' } as InformationSource);
    if (isPost(source)) { posts++; continue; }
    hosts.add(host);
    if (kept.length < MAX_URLS) { kept.push(url); refs.push({ source_name: clip(source.publisher || host, 200), url }); }
  }
  return { refs, hosts: [...hosts], urls: kept, posts };
}
/** Reporting keeps its cited sources. Expert context is learned only when the check settled it, on the check's sources. */
function evidenceOf(entry: { support?: string; sourceUrls?: string[]; verification?: { status?: VerificationStatus; sourceUrls?: string[] } }, byUrl: ReadonlyMap<string, InformationSource>): Evidence | null {
  if (entry.support !== 'expert-context') return citedSources(entry.sourceUrls ?? [], byUrl);
  const status = entry.verification?.status;
  return status === 'corroborated' || status === 'contradicted' ? citedSources(entry.verification?.sourceUrls ?? [], byUrl) : null;
}
const mergeEvidence = (left: Evidence, right: Evidence): Evidence => {
  const urls = [...new Set([...left.urls, ...right.urls])].slice(0, MAX_URLS);
  const refs = [...left.refs, ...right.refs].filter((ref, index, all) => all.findIndex(other => other.url === ref.url) === index && urls.includes(ref.url));
  return { refs, hosts: [...new Set([...left.hosts, ...right.hosts])], urls, posts: left.posts + right.posts };
};
const higher = (left: ConfidenceLevel, right: ConfidenceLevel) => STIX_CONFIDENCE[left] >= STIX_CONFIDENCE[right] ? left : right;

type Environment = { label: string; key: string; countryCode: string; location?: StixObject };
function environmentOf(request: InformationDomainRequest, options: LearningOptions): Environment {
  const scope = expertScope(request);
  const countryCode = /^[A-Z]{3}$/.test(options.countryCode ?? '') ? options.countryCode! : '';
  const alpha2 = /^[A-Z]{2}$/.test(options.countryAlpha2 ?? '') ? options.countryAlpha2! : '';
  const location = alpha2 ? sdo('location', stixId('location', countryCode || alpha2), DEFINED, { name: request.country ?? scope?.focus, country: alpha2 }) : undefined;
  return { label: scope ? clip([scope.focus, ...scope.within].join(', '), 300) : '', key: countryCode || nameKey(scope?.focus ?? '') || 'unplaced', countryCode, location };
}

type IdentityDraft = {
  id: string; name: string; individual: boolean; kind: ObservationKind; description?: string; sectors?: string[];
  extension: Record<string, unknown>; confidence: ConfidenceLevel; support?: string; verification?: VerificationStatus; evidence: Evidence; reason?: string;
  /** Named only as a narrative's sponsor: an organization or a person, not yet known which. */
  sponsorOnly?: boolean;
};

/**
 * What a completed run established, as STIX 2.1 objects and one staged observation per object. A run that issued no
 * report, a run whose later round failed and a CUI run contribute nothing.
 */
export function informationDomainLearning(result: InformationDomainResult, request: InformationDomainRequest, options: LearningOptions = {}): InformationDomainLearning {
  const at = stamp(options.at ?? result.collectedAt) ?? new Date().toISOString();
  const runKey = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(options.runKey ?? '') ? options.runKey! : randomUUID();
  const bundle: StixBundle = { type: 'bundle', id: `bundle--${uuidv5(runKey, TRACEGRID_STIX_NAMESPACE)}`, objects: [] };
  if (!result.report?.documentId) return { bundle, observations: [], skipped: 'no-report' };
  if (result.run?.stop?.reason === 'incomplete') return { bundle, observations: [], skipped: 'incomplete' };
  if (options.marking === 'cui') return { bundle, observations: [], skipped: 'cui' };

  const byUrl = new Map((result.sources ?? []).map(source => [source.url, source] as const));
  const environment = environmentOf(request, options);
  const objects = new Map<string, StixObject>();
  const add = (object: StixObject) => { if (!objects.has(object.id)) objects.set(object.id, object); return object; };
  for (const object of stixDefinitions()) add(object);
  if (environment.location) add(environment.location);
  const observations: StixObservation[] = [];
  const observe = (entry: { primary: StixObject; related?: StixObject[]; kind: ObservationKind; name: string; confidence?: ConfidenceLevel; support?: string; verification?: VerificationStatus; evidence: Evidence; claimStatus?: ClaimStatus; mentions?: number; firstSeen?: string | null; lastSeen?: string | null; context?: string; reason?: string }) => {
    observations.push({
      key: `${runKey}:${entry.primary.id}`, stixId: entry.primary.id, stixType: entry.primary.type, kind: entry.kind, name: clip(entry.name, 500),
      environment: environment.label, countryCode: environment.countryCode, observedAt: at,
      ...(entry.claimStatus ? { claimStatus: CLAIM_LABEL[entry.claimStatus] } : {}),
      ...(entry.confidence ? { confidence: CONFIDENCE_LABEL[entry.confidence], stixConfidence: STIX_CONFIDENCE[entry.confidence] } : {}),
      ...(entry.support ? { support: entry.support === 'expert-context' ? 'Expert context' : 'Reporting' } : {}),
      ...(entry.verification ? { verification: VERIFICATION_LABEL[entry.verification] } : {}),
      independentSources: entry.evidence.hosts.length, sourceHosts: entry.evidence.hosts.slice(0, 40), sourceUrls: entry.evidence.urls, socialMentions: entry.evidence.posts,
      ...(entry.mentions !== undefined ? { mentions: entry.mentions, firstSeen: entry.firstSeen ?? null, lastSeen: entry.lastSeen ?? null } : {}),
      ...(entry.context ? { context: clip(entry.context, 2000) } : {}),
      review: entry.reason ? 'Owner Review' : 'Pending Review', ownerReview: Boolean(entry.reason), ...(entry.reason ? { reason: clip(entry.reason, 500) } : {}),
      stix: JSON.stringify([entry.primary, ...(entry.related ?? [])]), runKey, encoder: STIX_ENCODER,
    });
  };

  // Actors and outlets: one identity per organization or person in the country. An outlet that is also an actor is one identity.
  const identities = new Map<string, IdentityDraft>();
  const identityKey = (name: string, individual: boolean) => stixId('identity', individual ? 'person' : 'organization', nameKey(name), environment.key);
  const draft = (next: IdentityDraft) => {
    const prior = identities.get(next.id);
    if (!prior) { identities.set(next.id, next); return; }
    identities.set(next.id, {
      ...prior, description: prior.description ?? next.description, sectors: prior.sectors ?? next.sectors,
      kind: prior.kind === 'Outlet' || next.kind === 'Outlet' ? 'Outlet' : prior.kind === 'State actor' || next.kind === 'State actor' ? 'State actor' : prior.kind,
      extension: { ...compact(next.extension), ...compact(prior.extension) }, confidence: higher(prior.confidence, next.confidence), evidence: mergeEvidence(prior.evidence, next.evidence),
      support: prior.support === 'reporting' || next.support === 'reporting' ? 'reporting' : prior.support, verification: prior.verification ?? next.verification, reason: prior.reason ?? next.reason,
    });
  };
  for (const actor of result.actors ?? []) {
    const evidence = evidenceOf(actor, byUrl);
    if (!evidence || !actor.name?.trim()) continue;
    const individual = actor.type === 'individual';
    draft({
      id: identityKey(actor.name, individual), name: clip(actor.name, 500), individual,
      kind: individual ? 'Public figure' : actor.type === 'state' ? 'State actor' : actor.type === 'media' ? 'Outlet' : 'Organization',
      description: actor.role ? clip(actor.role, 2000) : undefined, sectors: actor.type === 'state' ? ['government'] : actor.type === 'media' ? ['communications'] : undefined,
      extension: { actor_type: actor.type, authority: actor.authority, alignment: actor.alignment, support: actor.support, verification: actor.verification?.status },
      confidence: actor.confidence, support: actor.support, verification: actor.verification?.status, evidence,
      // TraceGrid cannot tell from a run alone that a person is a public figure, so every person waits for the owner.
      reason: individual ? 'A person: confirm a public figure before promotion' : undefined,
    });
  }
  for (const outlet of result.channels?.outlets ?? []) {
    const evidence = evidenceOf(outlet, byUrl);
    if (!evidence || !outlet.name?.trim()) continue;
    draft({
      id: identityKey(outlet.name, false), name: clip(outlet.name, 500), individual: false, kind: 'Outlet', sectors: ['communications'],
      extension: { outlet_platform: outlet.platform, owner: outlet.owner, alignment: outlet.alignment, reach: outlet.reach, audience: outlet.audience, language: outlet.language, support: outlet.support, verification: outlet.verification?.status },
      confidence: outlet.confidence, support: outlet.support, verification: outlet.verification?.status, evidence,
    });
  }
  const findIdentity = (name: string) => identities.get(identityKey(name, false)) ?? identities.get(identityKey(name, true));

  // Narratives, and the sponsor each names: an attribution, which waits for the owner.
  const narratives = new Map<string, { id: string; title: string }>();
  const attributions: { relationship: StixObject; narrative: string; sponsor: string; evidence: Evidence; confidence: ConfidenceLevel }[] = [];
  const carried = new Map<string, { urls: string[]; names: string[] }>();
  const carry = (evidence: Evidence, name: string) => {
    for (const url of evidence.urls) {
      const host = hostOf(url), entry = carried.get(host) ?? { urls: [], names: [] };
      if (!entry.urls.includes(url) && entry.urls.length < MAX_URLS) entry.urls.push(url);
      if (!entry.names.includes(name)) entry.names.push(name);
      carried.set(host, entry);
    }
  };
  for (const narrative of result.narratives ?? []) {
    const evidence = evidenceOf(narrative, byUrl);
    if (!evidence || !narrative.title?.trim()) continue;
    const id = stixId(NARRATIVE_TYPE, nameKey(narrative.title), environment.key), title = clip(narrative.title, 500);
    const object = sdo(NARRATIVE_TYPE, id, at, {
      name: title, description: narrative.claim, themes: narrative.themes, vehicles: narrative.vehicles, target_audiences: narrative.targetAudiences,
      counter_narratives: narrative.counterNarratives, support: narrative.support, verification: narrative.verification?.status,
      confidence: STIX_CONFIDENCE[narrative.confidence], external_references: evidence.refs,
      extensions: { [NARRATIVE_EXTENSION_ID]: { extension_type: 'new-sdo' } },
    });
    add(object);
    narratives.set(nameKey(narrative.title), { id, title });
    carry(evidence, title);
    observe({ primary: object, kind: 'Narrative', name: title, confidence: narrative.confidence, support: narrative.support, verification: narrative.verification?.status, evidence, context: narrative.themes?.length ? `Themes: ${narrative.themes.join('; ')}` : undefined });
    const sponsor = narrative.sponsor?.trim();
    if (!sponsor || UNNAMED.test(sponsor)) continue;
    let target = findIdentity(sponsor);
    if (!target) {
      target = { id: identityKey(sponsor, false), name: clip(sponsor, 500), individual: false, kind: 'Organization', extension: {}, confidence: 'low', evidence: NO_EVIDENCE, reason: 'Named only as a narrative sponsor', sponsorOnly: true };
      identities.set(target.id, target);
    }
    attributions.push({
      relationship: sdo('relationship', stixId('relationship', 'attributed-to', id, target.id), at, {
        relationship_type: 'attributed-to', source_ref: id, target_ref: target.id, description: 'The sponsor of the narrative, as the analysis assessed it.',
        confidence: STIX_CONFIDENCE[narrative.confidence], external_references: evidence.refs,
      }),
      narrative: title, sponsor: target.name, evidence, confidence: narrative.confidence,
    });
  }

  for (const identity of identities.values()) {
    const object = sdo('identity', identity.id, at, {
      name: identity.name, identity_class: identity.individual ? 'individual' : identity.sponsorOnly ? 'unknown' : 'organization',
      description: identity.description, sectors: identity.sectors, confidence: STIX_CONFIDENCE[identity.confidence], external_references: identity.evidence.refs,
      ...(Object.keys(compact(identity.extension)).length ? { extensions: properties(identity.extension) } : {}),
    });
    add(object);
    observe({ primary: object, kind: identity.kind, name: identity.name, confidence: identity.confidence, support: identity.support, verification: identity.verification, evidence: identity.evidence, reason: identity.reason });
  }
  for (const attribution of attributions) {
    add(attribution.relationship);
    observe({ primary: attribution.relationship, kind: 'Attribution', name: `${attribution.narrative} → ${attribution.sponsor}`, confidence: attribution.confidence, evidence: attribution.evidence, reason: 'Attribution: a narrative and its sponsor' });
  }

  // Claims with this run's sighting: counts, platforms and dates; the accounts behind posts are counted, never named.
  const claims = new Map<string, { id: string; statement: string }>();
  for (const claim of result.claims ?? []) {
    if (!claim.claim?.trim()) continue;
    const evidence = citedSources(claim.sourceUrls ?? [], byUrl), resolved = citedSources(claim.resolvedBy ?? [], byUrl);
    const id = stixId(CLAIM_TYPE, nameKey(claim.claim), environment.key), statement = clip(claim.claim, 2000);
    const object = add(sdo(CLAIM_TYPE, id, at, {
      statement, status: claim.status, attribution: claim.attribution, rationale: claim.rationale,
      confidence: STIX_CONFIDENCE[claim.confidence], external_references: evidence.refs, resolved_by: resolved.refs,
      extensions: { [CLAIM_EXTENSION_ID]: { extension_type: 'new-sdo' } },
    }));
    claims.set(nameKey(claim.claim), { id, statement });
    carry(evidence, statement.slice(0, 160));
    const seen = claim.sightings, first = stamp(seen?.firstSeen), last = stamp(seen?.lastSeen);
    const [firstSeen, lastSeen] = first && last && first > last ? [last, first] : [first, last];
    const domains = evidence.hosts.map(host => ({ type: 'domain-name', spec_version: STIX_SPEC_VERSION, id: scoId('domain-name', { value: host }), value: host } as StixObject));
    // The web sources the claim was cited from, as observed data on their domains; posts stay in the counts.
    const observed = domains.length ? sdo('observed-data', stixId('observed-data', id, runKey), at, {
      first_observed: firstSeen ?? at, last_observed: lastSeen ?? firstSeen ?? at, number_observed: Math.min(999_999_999, Math.max(1, seen?.articles || evidence.urls.length)), object_refs: domains.map(domain => domain.id),
    }) : undefined;
    const sighting = sdo('sighting', stixId('sighting', id, runKey), at, {
      sighting_of_ref: id, count: Math.min(999_999_999, Math.max(0, seen?.mentions ?? 0)), first_seen: firstSeen, last_seen: lastSeen,
      where_sighted_refs: [TRACEGRID_IDENTITY_ID], observed_data_refs: observed ? [observed.id] : undefined, summary: false,
      extensions: properties({ posts: seen?.posts ?? 0, articles: seen?.articles ?? 0, platforms: (seen?.platforms ?? []).slice(0, 20), accounts_named: seen?.accounts?.length ?? 0, accounts_unidentified: seen?.unidentified ?? 0, outlets: (seen?.outlets ?? []).slice(0, 20).map(name => clip(name, 200)) }),
    });
    for (const related of [sighting, ...(observed ? [observed] : []), ...domains]) add(related);
    observe({
      primary: object, related: [sighting, ...(observed ? [observed] : []), ...domains], kind: 'Claim', name: statement, confidence: claim.confidence, evidence, claimStatus: claim.status,
      mentions: seen?.mentions ?? 0, firstSeen, lastSeen, context: (seen?.platforms ?? []).map(entry => `${entry.platform} ${entry.mentions}`).join(' · ') || undefined,
      reason: claim.attribution?.trim() ? `Claim attributed to: ${claim.attribution}` : undefined,
    });
  }

  // The domains that carried narratives and claims in this run, each the same object in every run.
  for (const [host, entry] of carried) {
    const domain = add({ type: 'domain-name', spec_version: STIX_SPEC_VERSION, id: scoId('domain-name', { value: host }), value: host } as StixObject);
    observe({ primary: domain, kind: 'Domain', name: host, evidence: { refs: [], hosts: [host], urls: entry.urls, posts: 0 }, context: `Carried: ${entry.names.join(' | ')}` });
  }

  // Techniques a run tagged from the DISARM or ATT&CK catalogs: the technique, and who or what used it.
  for (const tag of options.techniques ?? []) {
    const subject = tag.subject === 'narrative' ? narratives.get(nameKey(tag.name))?.id : tag.subject === 'claim' ? claims.get(nameKey(tag.name))?.id : findIdentity(tag.name)?.id;
    const externalId = clip(tag.externalId, 40);
    if (!subject || !/^[A-Z]{1,3}\d{1,5}(?:\.\d{1,3})?$/.test(externalId)) continue;
    // A catalog technique keeps the catalog's own object, which TraceGrid refers to and never re-issues as its own.
    const catalog = Boolean(tag.stixId && /^attack-pattern--[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(tag.stixId));
    const id = catalog ? tag.stixId! : stixId('attack-pattern', tag.framework, externalId);
    const technique = catalog ? undefined : add(sdo('attack-pattern', id, DEFINED, { name: clip(tag.title, 300), external_references: [{ source_name: tag.framework === 'DISARM' ? 'DISARM' : 'mitre-attack', external_id: externalId }] }));
    const uses = add(sdo('relationship', stixId('relationship', 'uses', subject, id), at, { relationship_type: 'uses', source_ref: subject, target_ref: id, description: `${tag.framework} ${externalId}` }));
    observe({ primary: technique ?? uses, related: technique ? [uses] : [], kind: 'Technique', name: `${externalId} ${clip(tag.title, 300)}`, evidence: NO_EVIDENCE, context: `Used by: ${clip(tag.name, 300)}`, reason: tag.subject === 'actor' ? 'Attribution: an actor and a technique' : undefined });
  }

  bundle.objects = [...objects.values()];
  return { bundle, observations };
}

/** Observations in batches of at most twenty, one Teable write each. */
export function observationBatches(observations: readonly StixObservation[], size = 20): StixObservation[][] {
  const batches: StixObservation[][] = [];
  for (let index = 0; index < observations.length; index += size) batches.push(observations.slice(index, index + size));
  return batches;
}
