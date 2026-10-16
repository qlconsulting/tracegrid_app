import { z } from 'zod';
import { locationProblems } from '@/lib/tracegrid/intelligence/places';

/** The place check the form shows before Run and the request schema applies on the server (owner approval, 2026-10-15). */
export { locationProblems, type PlaceFix, type PlaceProblem } from '@/lib/tracegrid/intelligence/places';

/*
 * Entity Search profiles a single subject of inquiry — a person, an organization or business, a place, a thing, an
 * online account or a website/domain — and returns a governed TraceGrid entity analysis report. It is built on the same
 * bones as Information Domain Analysis: a siloed streamed run, entity agents and collectors feeding a tailored analyst,
 * an Axiom Forge expert built per inquiry, the TraceGrid Report Standard as output, and accuracy before depth.
 *
 * The analytic framework is presented throughout as TraceGrid's own doctrine. The decision-, influence- and
 * network-science researchers, and Magruder's principle, are cited openly as the named bases of the report's judgments.
 * This module is client-safe (no server-only import): the page imports its enums, labels and the request schema.
 */

/** The six entity types (analytic standard §3). The type chosen drives the intake fields and the report dimensions. */
export const ENTITY_TYPES = {
  person: 'Person',
  organization: 'Organization / business',
  place: 'Place',
  thing: 'Thing (object, asset, product, technology)',
  'online-account': 'Social Handle',
  website: 'Website / domain',
} as const;
export type EntityType = keyof typeof ENTITY_TYPES;
/** Entity types whose safety posture turns on the Subject status field (public/private line, §5.2). */
export const STATUS_SCOPED_TYPES: readonly EntityType[] = ['person', 'online-account'];
/** Subject status sets the public/private safety posture (analytic standard §5.2). */
export const SUBJECT_STATUSES = {
  'public-figure': 'Public figure',
  'public-role': 'Public-role holder',
  'private-individual': 'Private individual',
  minor: 'Minor',
} as const;
export type SubjectStatus = keyof typeof SUBJECT_STATUSES;

/**
 * The descriptive dimensions (analytic standard §1.3), digitized. Which appear is driven by entity type and the
 * evidence; the list is the investigator's collection and reasoning guide, never a fixed checklist.
 */
export const PROFILE_DIMENSIONS = ['biographic', 'geographic', 'political', 'legal', 'economic', 'security', 'social', 'moral', 'scientific', 'learning', 'online-footprint'] as const;
export type ProfileDimension = typeof PROFILE_DIMENSIONS[number];
/** A course of action the subject may initiate of its own accord, or take up in response to an outside stimulus. */
export const COA_KINDS = ['initiate', 'respond'] as const;
/** What a conduit recommendation is for: reaching the subject, observing it, or engaging its sphere of influence. */
export const CONDUIT_KINDS = ['reach', 'observe', 'engage'] as const;

/** Optional analyses the analyst adds at intake. The deep layers are on by default for eligible subjects (§5.2). */
export const OPTIONAL_FACETS = ['sentiment', 'decision-profile', 'influence', 'sphere', 'recommendations'] as const;
export type OptionalFacet = typeof OPTIONAL_FACETS[number];
/** The deep analytic layers bound by the public/private line; each is withheld for private individuals and minors. */
export const DEEP_FACETS: readonly OptionalFacet[] = ['decision-profile', 'influence', 'sphere'];

export const DECISION_TYPES = {
  'due-diligence': 'Due diligence / vetting',
  'risk-assessment': 'Risk assessment',
  'situational-awareness': 'Situational awareness',
  engagement: 'Engagement or partnership',
  investigation: 'Investigation & link analysis',
  verification: 'Verification / attribution',
  other: 'Other (described in the purpose)',
} as const;
export const RECIPIENTS = { analyst: 'Analyst', commander: 'Commander', executive: 'Executive', partner: 'Partner' } as const;
export const DEPTHS = { brief: 'Brief', standard: 'Standard', full: 'Full' } as const;
/**
 * Entries per section the analysis may return at each depth. The report itself has no page or length limit: these bound
 * only how many entries one analysis call writes, so a run fits its time ceiling (same scale as Information Domain).
 */
export const DEPTH_LIMITS = { brief: 3, standard: 10, full: 18 } as const;
/** Circulating, unconfirmed claims each depth may carry. */
export const CLAIM_LIMITS = { brief: 6, standard: 20, full: 36 } as const;

const keys = <T extends Record<string, string>>(record: T) => Object.keys(record) as [keyof T & string, ...(keyof T & string)[]];
const blankToUndefined = (value: unknown) => typeof value === 'string' && !value.trim() ? undefined : value;
const text = (min: number, max: number) => z.preprocess(blankToUndefined, z.string().trim().min(min).max(max).optional());
const names = z.array(z.string().trim().min(1).max(200)).max(16);
const sourceNames = z.array(z.string().trim().min(1).max(500)).max(12);
const interest = (label: string) => z.object({ mode: z.enum(['named', 'discover']), names }).strict()
  .refine(value => value.mode === 'discover' || value.names.length > 0, `Name at least one ${label}, or choose Discover.`);

/** How a run treats the intake's premise: verified by the Mission Conductor, or run as an analysis of the claim. */
export const PREMISE_MODES = ['verify', 'claim'] as const;
export type PremiseMode = typeof PREMISE_MODES[number];

/**
 * An intake as a run takes it: every rule but the place check. The form and the route apply the place check before Run
 * (entitySearchRequestSchema), so a run queued under an earlier version of the check is not refused later.
 */
export const entitySearchRunSchema = z.object({
  entityType: z.enum(keys(ENTITY_TYPES)),
  /** The primary name or URL of the subject (the entity identifier). */
  subject: z.string().trim().min(2, 'Enter the entity name or URL.').max(300),
  /** Context that resolves the right entity: affiliation, jurisdiction, location, maker/model, operator, etc. */
  disambiguators: text(2, 600),
  /** Optional seeds the user already holds: handles, domains, aliases, registration numbers, tickers, coordinates. */
  knownIdentifiers: z.array(z.string().trim().min(1).max(300)).max(16).default([]),
  /** Country/locality or coordinates for a place, or the location context of a person or organization. */
  locationContext: text(2, 200),
  purpose: z.string().trim().min(10, 'Describe the purpose and the output you need (at least 10 characters).').max(1500),
  decisionType: z.enum(keys(DECISION_TYPES)),
  recipient: z.enum(keys(RECIPIENTS)),
  depth: z.enum(keys(DEPTHS)),
  /** Required for Person and Online-account types; it sets the public/private safety posture (§5.2). */
  subjectStatus: z.enum(keys(SUBJECT_STATUSES)).optional(),
  /** Named connected entities to pursue, or explicitly left to discovery. */
  relationships: interest('relationship'),
  languages: z.array(z.string().trim().min(2).max(60)).max(6).default([]),
  sources: z.object({ mode: z.enum(['open', 'restricted']), include: sourceNames, exclude: sourceNames }).strict()
    .refine(value => value.mode === 'open' || value.include.length > 0, 'Name at least one source, or choose open coverage.'),
  facets: z.array(z.enum(OPTIONAL_FACETS)).max(OPTIONAL_FACETS.length).default([]),
  /** Scopes the current-reporting layer only; the descriptive profile is not time-bound. */
  timeframeDays: z.number().int().min(1).max(365).default(30),
  verifyExpertContext: z.boolean().default(true),
  includeImages: z.boolean().default(false),
  /**
   * How the Mission Conductor treats the intake's premise (owner approval, 2026-10-15). verify (the default): a premise
   * public sources contradict stops the run before the analysis. claim: the analyst chose to run it as an analysis of the
   * claim, and the report treats the premise as an unconfirmed or refuted claim, never as fact, including in the title.
   */
  premise: z.enum(PREMISE_MODES).default('verify'),
  /**
   * The entity the analyst confirmed at intake through the encoded people/business base (confirm-entity
   * resolution, owner approval 2026-10-16). It carries only the base's reference, so the billed enrich
   * runs at the start of execution, never at intake; the agents still enrich from every other medium.
   * Absent when nothing was confirmed, which leaves the whole people/company category to the agents.
   */
  resolvedEntity: z.object({
    kind: z.enum(['person', 'company']),
    label: z.string().trim().min(1).max(300),
    reference: z.object({
      linkedinUrl: z.string().trim().url().max(500).optional(),
      domain: z.string().trim().min(1).max(253).optional(),
      personId: z.string().trim().min(1).max(200).optional(),
    }).strict(),
  }).strict().optional(),
}).strict()
  // Person and online-account subjects must declare a status, so the public/private posture is never guessed (§5.2).
  .refine(value => !STATUS_SCOPED_TYPES.includes(value.entityType) || !!value.subjectStatus, { message: 'Choose the subject status (public figure, public-role holder, private individual).', path: ['subjectStatus'] });
/** A new intake: the run's rules and the place check on the location line (owner approval, 2026-10-15), shown on the form before Run and refused by the route. */
export const entitySearchRequestSchema = entitySearchRunSchema
  .superRefine((value, context) => { for (const problem of locationProblems(value.locationContext)) context.addIssue({ code: z.ZodIssueCode.custom, message: problem.message, path: ['locationContext'] }); });
export type EntitySearchRequest = z.infer<typeof entitySearchRequestSchema>;

/**
 * Entries typed one per line. Within a line, commas and semicolons separate names; a line holding a link splits only at
 * a comma or semicolon followed by a space, since links can contain them.
 */
export function splitEntries(value: string): string[] {
  return value.split('\n').flatMap(line => line.includes('://') ? line.split(/[,;]\s+/) : line.split(/[,;]/)).map(item => item.trim()).filter(Boolean);
}

/**
 * The expert threshold (analytic standard §3): the investigator is scoped to the entity type plus its domain, sector or
 * region. The scope label names the tailored analyst for the run; broader context is context only.
 */
export type EntityScope = { type: EntityType; subject: string; context: string[]; label: string };
/** The deliverable name keyed to entity type (analytic standard §4): what the report delivers for its reader. */
export const DELIVERABLE_NAMES: Record<EntityType, string> = {
  person: 'Subject Profile',
  organization: 'Organization Profile',
  place: 'Place Assessment',
  thing: 'Asset / Technology Profile',
  'online-account': 'Account Profile',
  website: 'Infrastructure Profile',
};
export function entityScope(input: Pick<EntitySearchRequest, 'entityType' | 'subject' | 'disambiguators' | 'locationContext'>): EntityScope {
  const context = [input.disambiguators, input.locationContext].map(value => value?.trim()).filter((value): value is string => Boolean(value));
  return { type: input.entityType, subject: input.subject.trim(), context, label: `${DELIVERABLE_NAMES[input.entityType]} specialist: ${input.subject.trim()}` };
}

/**
 * Which deep layers a subject is eligible for under the public/private line (analytic standard §5.2). Public figures,
 * public-role holders, organizations, places, things, sites and domains get the full analysis; private individuals have
 * the specific-vulnerabilities synthesis, the decision-making profile, the influence-exposure assessment, the
 * sphere-of-influence read and the conduit recommendation withheld; minors are never profiled on those layers.
 */
export type DeepLayerEligibility = { decision: boolean; influence: boolean; network: boolean; vulnerabilities: boolean; conduit: boolean };
export function deepLayersAllowed(entityType: EntityType, status?: SubjectStatus): DeepLayerEligibility {
  const privateSubject = STATUS_SCOPED_TYPES.includes(entityType) && (status === 'private-individual' || status === 'minor');
  const allow = !privateSubject;
  return { decision: allow, influence: allow, network: allow, vulnerabilities: allow, conduit: allow };
}
/** Whether the subject is a minor, who is never profiled beyond what a named lawful purpose strictly requires (§5.2). */
export const isMinor = (entityType: EntityType, status?: SubjectStatus) => STATUS_SCOPED_TYPES.includes(entityType) && status === 'minor';

export function publicHttps(value: string) {
  try {
    const url = new URL(value), host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && host.includes('.') && !/^\d[\d.]+$/.test(host) && !host.includes(':') && !/\.(localhost|local|internal|test|invalid)$/.test(host) && ![...url.searchParams.keys()].some(key => /token|secret|password|api.?key/i.test(key));
  } catch { return false; }
}
/** A host written without a scheme, followed by a port, a path, a query or a fragment: a link, in any script. */
const SCHEMELESS_LINK = /(?<![\p{L}\p{N}@._-])(?:www\.)?((?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+(?:xn--[a-z0-9-]{1,59}|\p{L}{2,63}))(?::\d{1,5})?[/?#][^\s<>"'()\]]*/giu;
/** Whether text holds a link, with or without a scheme. */
export const hasLink = (value: string) => /https?:\/\//i.test(value) || new RegExp(SCHEMELESS_LINK.source, 'iu').test(value);
/** The sentence punctuation a link pattern swallows at its end, given back to the sentence. */
const endOf = (match: string) => /[.,;:!?]+$/.exec(match)?.[0] ?? '';
/** Text with every link reduced to its host: the analyst cites source ids and never receives a link. */
export const delink = (value: string) => value
  .replace(/https?:\/\/[^\s<>"'()\]]+/gi, match => {
    const end = endOf(match);
    try { return new URL(match.slice(0, match.length - end.length)).hostname.replace(/^www\./, '') + end; } catch { return end; }
  })
  .replace(SCHEMELESS_LINK, (match, host: string) => host.replace(/^www\./i, '') + endOf(match));

const prose = () => z.string().trim().min(1);
const label = () => z.string().trim().min(1).max(500);
const words = z.array(label()).max(16);
const LIST = 40;
const confidence = z.enum(['low', 'moderate', 'high']);
export type ConfidenceLevel = z.infer<typeof confidence>;
/** reporting: drawn from collected sources, which must be cited. expert-context: the analyst's domain knowledge, shown as such. */
const support = z.enum(['reporting', 'expert-context']);
const verification = z.object({ status: z.enum(['corroborated', 'contradicted', 'unverified', 'not-checked']), note: prose().optional(), sourceUrls: z.array(z.string()).max(6).optional() }).strict();
export type VerificationStatus = z.infer<typeof verification>['status'];
/** Why a judgment ends at its confidence (same meaning as Information Domain). */
/**
 * audited: the accuracy audit found the judgment's cited sources do not support all of it, so it no longer rests on
 * them. claim: it stated a claim under examination as fact and is given as the claim instead.
 */
export const JUDGMENT_BASES = ['met', 'exhausted', 'ceiling', 'incomplete', 'audited', 'claim'] as const;
export type JudgmentBasis = typeof JUDGMENT_BASES[number];
/** Reported but not established: unconfirmed until a non-social source read in full confirms or refutes it. */
export const CLAIM_STATUSES = ['unconfirmed', 'confirmed', 'contradicted'] as const;
export type ClaimStatus = typeof CLAIM_STATUSES[number];
export const FIGURE_SECTIONS = ['summary', 'resolution', 'profile', 'reporting', 'claims', 'synthesis', 'influence', 'network', 'authenticity', 'sentiment', 'recommendations', 'gaps', 'method'] as const;
export type FigureSection = typeof FIGURE_SECTIONS[number];
export const FIGURE_TYPES = ['bar', 'line', 'metrics', 'timeline', 'table', 'image'] as const;

/* ---------- model-reply leniency (the analyst's raw reply is tolerant; results are built server-side and strict) ---------- */

const lenientList = (max: number, length: number) => z.preprocess(value => value === null ? [] : typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, max).map(item => item.trim().slice(0, length)) : value, z.array(z.string().max(length)).max(max));
const lenientText = (length: number) => z.preprocess(value => typeof value === 'string' && value.trim() ? value.trim().slice(0, length) : undefined, z.string().max(length).optional());
const lenientProse = () => z.preprocess(value => typeof value === 'string' && value.trim() ? value.trim() : undefined, z.string().optional());
const lenientConfidence = z.preprocess(value => { const level = typeof value === 'string' ? value.trim().toLowerCase() : ''; return level === 'medium' ? 'moderate' : (['low', 'moderate', 'high'] as unknown[]).includes(level) ? level : 'low'; }, confidence);
const lenientEnum = <T extends readonly [string, ...string[]]>(values: T, fallback: T[number]) => z.preprocess(value => { const name = typeof value === 'string' ? value.trim().toLowerCase().replace(/[_\s]+/g, '-') : value; return (values as readonly unknown[]).includes(name) ? name : fallback; }, z.enum(values));
const figureNumber = z.preprocess(value => typeof value === 'string' && value.trim() && Number.isFinite(Number(value.replace(/,/g, ''))) ? Number(value.replace(/,/g, '')) : value, z.number().finite());

/** How many entries tolerant left out of each list the model wrote, by that list. */
const malformed = new WeakMap<object, number>();
function tolerant<T extends z.ZodTypeAny>(entry: T, max: number) {
  return z.preprocess(value => {
    if (value == null) return [];
    if (!Array.isArray(value)) return value;
    const valid = value.filter(item => entry.safeParse(item).success);
    if (valid.length < value.length) malformed.set(value, value.length - valid.length);
    return valid.slice(0, max);
  }, z.array(entry).max(max));
}
/** The entries left out of a validated model reply because they were malformed. */
export function malformedEntries(reply: unknown): number {
  let total = 0;
  const walk = (value: unknown, depth: number) => {
    if (!value || typeof value !== 'object' || depth > 4) return;
    total += malformed.get(value) ?? 0;
    for (const item of Array.isArray(value) ? value : Object.values(value)) walk(item, depth + 1);
  };
  walk(reply, 0);
  return total;
}

/** A model entry: the analyst cites sources by the ids it was given (S1, S2 …); the server maps them to URLs. */
const modelItem = <T extends z.ZodRawShape>(shape: T) => z.object({ ...shape, support, sourceIds: lenientList(40, 80), verifyQuery: lenientText(300) }).strip();
const modelList = <T extends z.ZodRawShape>(shape: T, max = LIST) => tolerant(modelItem(shape), max);

const claimModel = z.object({
  claim: prose(), attribution: lenientProse(),
  status: z.preprocess(value => (CLAIM_STATUSES as readonly unknown[]).includes(value) ? value : 'unconfirmed', z.enum(CLAIM_STATUSES)),
  confidence: lenientConfidence, rationale: prose(), sourceIds: lenientList(40, 80), resolvedBy: lenientList(8, 80).optional(), imageIds: lenientList(4, 80).optional(), verifyQuery: lenientText(300),
}).strip();
const figureModel = z.object({
  section: z.preprocess(value => (FIGURE_SECTIONS as readonly unknown[]).includes(value) ? value : 'summary', z.enum(FIGURE_SECTIONS)),
  type: z.enum(FIGURE_TYPES), title: lenientProse(), caption: lenientProse(), unit: lenientText(40),
  bars: z.array(z.object({ label: label(), value: figureNumber }).strip()).max(60).optional(),
  categories: z.array(label()).max(200).optional(),
  series: z.array(z.object({ name: label(), values: z.array(figureNumber).max(200) }).strip()).max(4).optional(),
  items: z.array(z.object({ label: lenientText(500), value: lenientText(500), date: lenientText(120), text: lenientProse() }).strip()).max(200).optional(),
  columns: z.array(label()).max(12).optional(), rows: z.array(z.array(z.string())).max(300).optional(),
  sourceIds: lenientList(40, 80), imageId: lenientText(80),
}).strip();

const dimension = lenientEnum(PROFILE_DIMENSIONS, 'biographic');
const coaKind = lenientEnum(COA_KINDS, 'initiate');
const conduitKind = lenientEnum(CONDUIT_KINDS, 'reach');

/** What the analyst returns: a sourced entity analysis for the selected layers. Lenient and stripped. */
export const entitySearchModelSchema = z.object({
  deliverableName: lenientProse(), title: lenientProse(), focus: lenientProse(), confidenceBasis: lenientProse(),
  bottomLine: tolerant(z.object({ judgment: prose(), confidence: lenientConfidence, rationale: prose(), support, sourceIds: lenientList(40, 80), verifyQuery: lenientText(300), evidenceNeeded: z.preprocess(value => value && typeof value === 'object' && !Array.isArray(value) ? value : undefined, z.object({ read: lenientList(12, 80).optional(), search: lenientList(6, 300).optional() }).optional()) }).strip(), LIST),
  soWhat: lenientProse(),
  /** Identity resolution runs first: who/what the entity is, canonical identifiers and a confidence in the resolution itself. */
  resolution: z.object({
    canonicalName: lenientProse(), summary: lenientProse(), identifiers: z.array(z.object({ kind: label(), value: label() }).strip()).max(30).optional(), aliases: lenientList(20, 160), disambiguation: lenientProse(), confidence: lenientConfidence, support, sourceIds: lenientList(40, 80),
    /** The public office, position or role the sources show the subject holds or held, for the status check (owner approval, 2026-10-15). */
    publicRole: z.preprocess(value => value && typeof value === 'object' && !Array.isArray(value) ? value : undefined, z.object({ role: lenientProse(), sourceIds: lenientList(12, 80) }).strip().optional()),
  }).strip().optional(),
  profile: modelList({ dimension, finding: prose(), implication: prose(), confidence: lenientConfidence }),
  currentReporting: modelList({ headline: prose(), date: lenientText(120), direction: lenientProse(), confidence: lenientConfidence }),
  claims: tolerant(claimModel, LIST),
  stature: modelList({ finding: prose(), detail: lenientProse(), confidence: lenientConfidence }),
  vulnerabilities: modelList({ exposure: prose(), detail: lenientProse(), confidence: lenientConfidence }),
  decisionProfile: modelList({ pattern: prose(), researchBasis: lenientProse(), detail: lenientProse(), confidence: lenientConfidence }),
  coursesOfAction: modelList({ action: prose(), kind: coaKind, rationale: lenientProse(), confidence: lenientConfidence }),
  influence: modelList({ channel: prose(), susceptibility: lenientProse(), detail: lenientProse(), confidence: lenientConfidence }),
  conduits: modelList({ approach: prose(), kind: conduitKind, rationale: lenientProse(), defensive: lenientProse(), confidence: lenientConfidence }),
  network: modelList({ name: label(), role: lenientProse(), tie: lenientProse(), direction: lenientProse(), confidence: lenientConfidence }),
  contentReliability: modelList({ signal: prose(), assessment: lenientProse(), confidence: lenientConfidence }),
  recommendations: modelList({ action: prose(), rationale: lenientProse(), risks: lenientProse(), confidence: lenientConfidence }),
  gaps: tolerant(z.object({ gap: prose(), impact: prose() }).strip(), LIST),
  limitations: lenientList(100, 600),
  figures: tolerant(figureModel, 24),
}).strip();

/* ---------- the validated, server-built analysis: strict, with URL citations ---------- */

const url = z.string().url().refine(publicHttps);
const analysisItem = <T extends z.ZodRawShape>(shape: T) => z.object({ ...shape, support, confidence, sourceUrls: z.array(url).max(LIST), verification: verification.optional() }).strict();
const analysisList = <T extends z.ZodRawShape>(shape: T) => z.array(analysisItem(shape)).max(LIST);

/** Where a claim was seen: counted from its cited sightings, never estimated. */
const sightings = z.object({
  mentions: z.number(), posts: z.number(), articles: z.number(), platforms: z.array(z.object({ platform: z.string(), mentions: z.number() }).strict()),
  accounts: z.array(z.string()), unidentified: z.number(), outlets: z.array(z.string()), firstSeen: z.string().nullable(), lastSeen: z.string().nullable(),
}).strict();

export const entitySearchAnalysisSchema = z.object({
  subject: label(),
  deliverableName: label(), title: label(), focus: prose(), confidenceBasis: prose(),
  bottomLine: z.array(analysisItem({ judgment: prose(), rationale: prose(), basis: z.enum(JUDGMENT_BASES).optional() })).max(LIST),
  soWhat: prose(),
  resolution: z.object({ canonicalName: label(), summary: prose(), identifiers: z.array(z.object({ kind: label(), value: label() }).strict()).max(30), aliases: z.array(label()).max(20), disambiguation: prose(), confidence, support, sourceUrls: z.array(url).max(LIST), verification: verification.optional(), publicRole: z.object({ role: prose(), sourceUrls: z.array(url).max(12) }).strict().optional() }).strict(),
  profile: analysisList({ dimension: z.enum(PROFILE_DIMENSIONS), finding: prose(), implication: prose() }),
  currentReporting: analysisList({ headline: prose(), date: label().optional(), direction: prose().optional() }),
  claims: z.array(z.object({
    claim: prose(), attribution: prose().optional(), status: z.enum(CLAIM_STATUSES), confidence, rationale: prose(),
    sourceUrls: z.array(url).min(1).max(LIST), resolvedBy: z.array(url).max(8), imageSourceUrls: z.array(url).max(4), sightings, verification: verification.optional(),
  }).strict()).max(LIST),
  stature: analysisList({ finding: prose(), detail: prose().optional() }),
  vulnerabilities: analysisList({ exposure: prose(), detail: prose().optional() }),
  decisionProfile: analysisList({ pattern: prose(), researchBasis: prose().optional(), detail: prose().optional() }),
  coursesOfAction: analysisList({ action: prose(), kind: z.enum(COA_KINDS), rationale: prose().optional() }),
  influence: analysisList({ channel: prose(), susceptibility: prose().optional(), detail: prose().optional() }),
  conduits: analysisList({ approach: prose(), kind: z.enum(CONDUIT_KINDS), rationale: prose().optional(), defensive: prose().optional() }),
  network: analysisList({ name: label(), role: prose().optional(), tie: prose().optional(), direction: prose().optional() }),
  contentReliability: analysisList({ signal: prose(), assessment: prose().optional() }),
  recommendations: analysisList({ action: prose(), rationale: prose().optional(), risks: prose().optional() }),
  gaps: z.array(z.object({ gap: prose(), impact: prose() }).strict()).max(LIST),
  limitations: z.array(prose()).max(100),
  figures: z.array(z.object({ section: z.enum(FIGURE_SECTIONS), visual: z.record(z.string(), z.unknown()) }).strict()).max(24),
}).strict();
export type EntitySearchAnalysis = z.infer<typeof entitySearchAnalysisSchema>;
export type EntityClaim = EntitySearchAnalysis['claims'][number];
export type EntityResolution = EntitySearchAnalysis['resolution'];

export const CONDUITS = { 'browser-collector': 'Browser Collector', 'signal-monitor': 'Signal Monitor', 'news-index': 'Public news index' } as const;
export type Conduit = keyof typeof CONDUITS;
/** Why a source or call is in the run. */
export type Purpose = 'collection' | 'resolution' | 'follow-up' | 'reading' | 'verification';
/**
 * A collected item. publishedAt is null when the provider gave no date. read: 'full' when its full text was read,
 * 'unreadable' when every reader failed, 'cut' when the run's time ran out before every reader was tried.
 */
export type EntitySource = { id: string; url: string; title: string; publisher: string; publishedAt: string | null; conduit: Conduit; provider: string; snippet?: string; edition?: string; purpose?: Purpose; round?: number; read?: 'full' | 'unreadable' | 'cut'; readBy?: string; imageUrl?: string };
export type ConduitCall = { conduit: Conduit; provider: string; operation: string; outcome: 'collected' | 'empty' | 'failed' | 'timed-out' | 'not-configured' | 'not-sent'; returned: number; kept: number; purpose?: Purpose; round?: number };
export type SourceCoverage = { editions: string[]; failedEditions: string[]; unsupportedLanguages: string[]; conduits: Conduit[]; calls: ConduitCall[]; notes: string[] };
export type ExpertAgent = { scope: EntityScope; generator: 'axiom-forge' | 'tracegrid-local'; model: string; system: string; doctrine: string; spec: string; notice: string; generatedAt: string };

/** A run reads in rounds for up to this long, with the page open (same ceiling as Information Domain). */
export const RUN_CEILING_MS = 18 * 60_000;
export type RoundSummary = { round: number; analysed?: boolean; rewritten?: boolean; malformed?: number; high: number; moderate: number; low: number; readRequested: number; read: number; unreadable: number; searches: string[]; newSources: number; analysisMs: number };
export type RunStop = { reason: JudgmentBasis; detail: string };
export type VerificationSummary = { enabled: boolean; entries: number; corroborated: number; contradicted: number; unverified: number; notChecked: number };
export type ClaimCheckSummary = { entries: number; confirmed: number; contradicted: number; unconfirmed: number; notChecked: number };
/** The Mission Conductor's part in a run, timed: the intake review and the accuracy audit, and how long the run waited for each. */
export type ConductorSummary = { reviewMs: number; reviewWaitMs: number; auditMs: number; auditWaitMs: number; audited: number; withheld: number; lowered: number };
export type RunSummary = { rounds: RoundSummary[]; stop: RunStop | null; verification: VerificationSummary; claims?: ClaimCheckSummary; readInFull: number; durationMs: number; ceilingMs: number; conductor?: ConductorSummary };

/** A premise the intake states or takes for granted, as the Mission Conductor checked it against public sources. */
export const PREMISE_STATUSES = ['corroborated', 'contradicted', 'unverified', 'not-checked'] as const;
export type PremiseStatus = typeof PREMISE_STATUSES[number];
export type PremiseFinding = { statement: string; status: PremiseStatus; note: string; sources: { title: string; publisher: string; url: string }[] };
/** The Mission Conductor's review of the intake once Run is pressed (same meanings as Information Domain Analysis). */
export type IntakeReview = { verdict: 'held' | 'contradicted' | 'unverified' | 'clear' | 'not-checked'; findings: PremiseFinding[]; note?: string };
/** The GRIDICON handoff block for one quotation. A measurement, never evidence or intent. */
export type GridiconMeasurement = { language: string; polarity: { neg: number; neu: number; pos: number; compound: number }; framework_category: string; framework_scores: Record<string, number>; confidence: number; activated_tokens: readonly string[]; cross_cultural_group: { bucket: string; peer_languages: readonly string[] } | null; english_regression_certified: true; boundary_notice: string };
export type SentimentQuotation = { sourceId: string; sourceUrl: string; excerpt: string; gridicon: GridiconMeasurement };
export type SentimentTarget = { kind: 'overall' | 'subject' | 'associate'; name: string; status: 'assessed' | 'insufficient'; items: number; posts: number; articles: number; publishers: number; negative: number; neutral: number; positive: number; meanCompound: number | null; quotations: SentimentQuotation[] };
export type SentimentAssessment = { method: string; floor: string; boundaryNotice: string; scored: number; notMeasured: number; languages: string[]; targets: SentimentTarget[] };
/** The issued report: a protected PDF (base64) with its identity, as TraceGrid issued and fingerprinted it. */
export type IssuedReportFile = { base64: string; filename: string; documentId: string; title: string; signed: boolean };

/**
 * The resolution/eligibility note the run records once the posture is settled; rendered in Method & coverage.
 * statusCheck: why the deep layers followed the private-individual rules for a subject declared public (owner approval,
 * 2026-10-15: "If resolution finds no public role for a subject declared public, the deep layers fall back to the
 * private-individual rules and the report says why").
 */
export type SafetyPosture = { entityType: EntityType; status?: SubjectStatus; eligibility: DeepLayerEligibility; minor: boolean; withheld: string[]; statusCheck?: string };

export type EntitySearchResult = EntitySearchAnalysis & { sources: EntitySource[]; coverage: SourceCoverage; agent: ExpertAgent; analysisModel: string | null; run: RunSummary; sentiment?: SentimentAssessment | null; posture: SafetyPosture; collectedAt: string; report: IssuedReportFile; review?: IntakeReview; notices?: string[] };
/** notices: how the run went, for the page only, never the report (owner approval, 2026-10-15: "Run notices on the page"). */
export type EntitySearchOutcome = { report: IssuedReportFile; run: RunSummary; sources: number; readInFull: number; collectedAt: string; notices?: string[] };
export function outcomeOf(result: EntitySearchResult): EntitySearchOutcome {
  const { rounds, stop, verification, claims, readInFull, durationMs, ceilingMs, conductor } = result.run;
  return {
    report: result.report, sources: result.sources.length, readInFull, collectedAt: result.collectedAt,
    run: { rounds: rounds.map(round => ({ ...round, searches: [] })), stop, verification, ...(claims ? { claims } : {}), readInFull, durationMs, ceilingMs, ...(conductor ? { conductor } : {}) },
    notices: result.notices ?? [],
  };
}

export const PROGRESS_STAGES = ['review', 'collect', 'resolve', 'agent', 'analysis', 'read', 'search', 'verify', 'audit', 'sentiment', 'report', 'done'] as const;
export type ProgressStage = typeof PROGRESS_STAGES[number];
export type ProgressEvent = { type: 'progress'; stage: ProgressStage; message: string; round?: number; elapsedMs: number };
/** An error line; review is present when the Mission Conductor stopped the run on the intake. */
export type RunError = { code: string; message: string; review?: IntakeReview };
export type EntitySearchEvent = ProgressEvent | { type: 'result'; result: EntitySearchOutcome } | { type: 'error'; error: RunError };
/** Why the Mission Conductor stopped a run; the page shows the findings with it. */
export const INTAKE_STOPPED = 'The Mission Conductor stopped the run before the analysis: public sources contradict the intake. Edit the intake, or run it as an analysis of the claim.';
/**
 * How a claim analysis names the intake's premise (owner approval, 2026-10-15: "the report treats the premise as an
 * unconfirmed or refuted claim, never as fact, including in the title"): refuted when a public source contradicts it,
 * and unconfirmed otherwise, whatever else the run's check found.
 */
export type PremiseClaim = 'refuted' | 'unconfirmed';
const CLAIM_LABEL: Record<PremiseClaim, string> = { refuted: 'Refuted claim', unconfirmed: 'Unconfirmed claim' };
/** The title a claim analysis carries: its framing, then the title, never framed twice. */
export const claimTitle = (status: PremiseClaim, title: string) => `${CLAIM_LABEL[status]}: ${title.replace(/^\s*(?:(?:refuted|unconfirmed)\s+claim|claim\s+examined)\s*:\s*/i, '').trim()}`;

export const ENTITY_SEARCH_RULES = [
  'Entity Search resolves and disambiguates the subject first, then profiles it: identity resolution runs before any deeper analysis so the run does not research the wrong entity.',
  'The investigator is tailored to the entity type and its domain, sector or region, and is literate in the decision-, influence- and network-science frameworks fit to the subject when those layers are on.',
  'Accuracy comes before depth. Every entry carries a confidence: high only on a credible source read in full; social posts and headlines alone are at most moderate; expert context no public source confirms is low.',
  'Reporting cites the public sources it came from. Expert context is labelled as such and checked against public sources unless you turn the check off.',
  'The decision-making, influence and sphere-of-influence layers are non-conclusive, empirically-backed estimates: each names its basis in the subject\'s record and the research it draws on, and keeps capabilities distinct from intentions.',
  'The public/private line is enforced: public figures, public-role holders, organizations, places, things, sites and domains get the full analysis; the deep layers are withheld for private individuals and never run on minors. Associates are characterised by role and tie only.',
  'Recommendations include a conduit & approach read grounded in Magruder\'s principle, selecting lawful, overt, truthful options only, with the defensive (counter-influence) reading shown alongside. The decision stays with you.',
  'Legal and criminal findings keep the charge-vs-conviction distinction and the presumption of innocence; content-reliability and bias findings are framed as assessed or suspected, never asserted.',
  'Claims that circulate without confirmation are reported as speculative until a non-social source read in full confirms or refutes them, with every sighting cited.',
  'Sentiment is measured with GRIDICON on what the run read, including the audience\'s sentiment toward the subject where in scope: reach is not favorability.',
  'Every statement in the report is cited so it can be checked at its source. The report has no page or length limit.',
  'The report is issued as a protected TraceGrid PDF: shown here, downloadable, and verifiable. It is not saved to your workspace, and nothing is learned from a run.',
] as const;
