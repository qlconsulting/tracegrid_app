import { z } from 'zod';
import { placeProblems } from '@/lib/tracegrid/intelligence/places';

/** The place check the form shows before Run and the request schema applies on the server (owner approval, 2026-10-15). */
export { placeProblems, type PlaceFix, type PlaceProblem } from '@/lib/tracegrid/intelligence/places';

/**
 * The core coverage of every run (owner direction, 2026-10-14), in the order of the owner's information environment
 * product. Each area appears where it is relevant to the purpose and the evidence supports it; none is filled to
 * complete it, and accuracy comes before depth. People and entities, country context and sub-environments sit beside them.
 */
export const CORE_AREAS = ['Cultural overview', 'Religion and worldview', 'Symbolism', 'Media ecosystem', 'Social media', 'Narratives', 'Target audience analysis', 'Audience lines', 'Cyber', 'Intelligence gaps'] as const;
/** Analyses the analyst adds at intake. */
export const OPTIONAL_FACETS = ['sentiment', 'information-integrity', 'recommendations'] as const;
export type OptionalFacet = typeof OPTIONAL_FACETS[number];
/** Facet names a request may carry. Narratives, actors, channels and audiences are core coverage now; naming them changes nothing. */
export const INFORMATION_FACETS = ['narratives', 'actors', 'channels', 'audiences', ...OPTIONAL_FACETS] as const;
export type InformationFacet = typeof INFORMATION_FACETS[number];
/** The aspects a cultural overview sets beside one another. */
export const CULTURE_ASPECTS = ['population', 'ethnic groups', 'languages', 'politics', 'infrastructure', 'economy', 'other'] as const;
/** The five cyberspace layers, from the people behind accounts to the ground the networks sit on. Audiences are reached at the persona layer. */
export const CYBER_LAYERS = ['identity', 'persona', 'logical', 'physical', 'geographic'] as const;
/** The appeal an audience line makes: to emotion (pathos), to reason (logos) or to credibility (ethos). */
export const APPEALS = ['pathos', 'logos', 'ethos'] as const;

export const DECISION_TYPES = {
  'situational-awareness': 'Situational awareness',
  'threat-assessment': 'Threat assessment',
  'engagement-planning': 'Engagement and partnership planning',
  'communication-planning': 'Communication and influence planning',
  'counter-disinformation': 'Countering disinformation',
  'policy-decision': 'Policy, investment or operational decision',
  other: 'Other (described in the purpose)',
} as const;
export const RECIPIENTS = { analyst: 'Analyst', commander: 'Commander or decision-maker', executive: 'Executive leadership', partner: 'Partner or external audience' } as const;
export const DEPTHS = { brief: 'Brief', standard: 'Standard', full: 'Full' } as const;
/**
 * Entries per section the analysis may return at each depth. The report itself has no page or length limit (owner
 * direction, 2026-10-14): these bound only how many entries one analysis call writes, so a run fits its time ceiling.
 */
export const DEPTH_LIMITS = { brief: 3, standard: 10, full: 18 } as const;
/** Reported but unconfirmed claims each depth may carry; circumstantial reporting is always accounted for. */
export const CLAIM_LIMITS = { brief: 6, standard: 20, full: 36 } as const;
/** Core areas with their own allowance: a cultural overview's aspects, the dated relations history and the cyberspace layers. */
export const AREA_LIMITS = { culture: { brief: 6, standard: 14, full: 24 }, relations: { brief: 4, standard: 14, full: 24 }, cyber: { brief: 5, standard: 5, full: 10 } } as const;

const keys = <T extends Record<string, string>>(record: T) => Object.keys(record) as [keyof T & string, ...(keyof T & string)[]];
const blankToUndefined = (value: unknown) => typeof value === 'string' && !value.trim() ? undefined : value;
const place = (max: number) => z.preprocess(blankToUndefined, z.string().trim().min(2).max(max).optional());
const names = z.array(z.string().trim().min(1).max(160)).max(12);
/** Named or excluded sources: outlet names, domains or full page links (owner request: several sources, long links). */
const sourceNames = z.array(z.string().trim().min(1).max(500)).max(12);
const interest = (label: string) => z.object({ mode: z.enum(['named', 'discover']), names }).strict()
  .refine(value => value.mode === 'discover' || value.names.length > 0, `Name at least one ${label}, or choose Discover.`);

/** How a run treats the intake's premise: verified by the Mission Commander, or run as an analysis of the claim. */
export const PREMISE_MODES = ['verify', 'claim'] as const;
export type PremiseMode = typeof PREMISE_MODES[number];

/**
 * An intake as a run takes it: every rule but the place check. The form and the route apply the place check before Run
 * (informationDomainRequestSchema), so a run queued under an earlier version of the check is not refused later.
 */
export const informationDomainRunSchema = z.object({
  subject: z.string().trim().min(2, 'Enter a subject, country, organization or event.').max(300),
  region: place(120),
  country: place(100),
  locality: place(160),
  purpose: z.string().trim().min(10, 'Describe the purpose and the output you need (at least 10 characters).').max(1500),
  decisionType: z.enum(keys(DECISION_TYPES)),
  recipient: z.enum(keys(RECIPIENTS)),
  depth: z.enum(keys(DEPTHS)),
  /** Optional. Without it, the analyst reads the languages used at the expertise threshold and the news index searches English. */
  languages: z.array(z.string().trim().min(2).max(60)).max(6).default([]),
  actors: interest('actor'),
  audiences: interest('audience'),
  sources: z.object({ mode: z.enum(['open', 'restricted']), include: sourceNames, exclude: sourceNames }).strict()
    .refine(value => value.mode === 'open' || value.include.length > 0, 'Name at least one source, or choose open coverage.'),
  /** Optional analyses to add; the core areas are always covered where relevant. */
  facets: z.array(z.enum(INFORMATION_FACETS)).max(INFORMATION_FACETS.length).default([]),
  timeframeDays: z.number().int().min(1).max(365).default(30),
  /** On by default (owner decision, 2026-10-14): expert-context entries are checked against public sources. */
  verifyExpertContext: z.boolean().default(true),
  /** Off by default (owner decision, 2026-10-14): images, including social media images of events, appear only when the analyst turns them on. */
  includeImages: z.boolean().default(false),
  /** Off by default (owner approval, 2026-10-15): when on, the finished run also issues a TraceGrid briefing deck to download. */
  briefingDeck: z.boolean().default(false),
  /**
   * How the Mission Commander treats the intake's premise (owner approval, 2026-10-15). verify (the default): a premise
   * public sources contradict stops the run before the analysis. claim: the analyst chose to run it as an analysis of the
   * claim, and the report treats the premise as an unconfirmed or refuted claim, never as fact, including in the title.
   */
  premise: z.enum(PREMISE_MODES).default('verify'),
}).strict().refine(value => value.region || value.country || value.locality, { message: 'Enter a region, a country or a locality. The analyst is an expert at the most specific level you give.', path: ['country'] })
  // A locality is placed in its country, so the expert, the searches and the Country PMESII table name the same place.
  .refine(value => !value.locality || value.country, { message: 'Enter the country the locality is in.', path: ['country'] });
/** A new intake: the run's rules and the place check (owner approval, 2026-10-15), shown on the form before Run and refused by the route. */
export const informationDomainRequestSchema = informationDomainRunSchema
  .superRefine((value, context) => { for (const problem of placeProblems(value)) context.addIssue({ code: z.ZodIssueCode.custom, message: problem.message, path: [problem.field] }); });
export type InformationDomainRequest = z.infer<typeof informationDomainRequestSchema>;

/**
 * Entries typed one per line. Within a line, commas and semicolons separate names; a line holding a link splits only at
 * a comma or semicolon followed by a space, since links can contain them.
 */
export function splitEntries(value: string): string[] {
  return value.split('\n').flatMap(line => line.includes('://') ? line.split(/[,;]\s+/) : line.split(/[,;]/)).map(item => item.trim()).filter(Boolean);
}

export type ExpertLevel = 'locality' | 'country' | 'region';
export type ExpertScope = { level: ExpertLevel; focus: string; label: string; within: string[] };
/** The expert is defined at the most specific geography the analyst gave; broader levels are context only. */
export function expertScope(input: Pick<InformationDomainRequest, 'region' | 'country' | 'locality'>): ExpertScope | null {
  const region = input.region?.trim(), country = input.country?.trim(), locality = input.locality?.trim();
  if (locality) return { level: 'locality', focus: locality, within: [country, region].filter(Boolean) as string[], label: `Locality expert: ${[locality, country].filter(Boolean).join(', ')}` };
  if (country) return { level: 'country', focus: country, within: region ? [region] : [], label: `Country expert: ${country}` };
  if (region) return { level: 'region', focus: region, within: [], label: `Regional expert: ${region}` };
  return null;
}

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
/** The sentence punctuation a link pattern swallows at its end ("see t.co/x, then"), given back to the sentence. */
const endOf = (match: string) => /[.,;:!?]+$/.exec(match)?.[0] ?? '';
/**
 * Text with every link reduced to its host, with or without a scheme ("https://t.co/x", "t.co/x", "www.example.com/a",
 * "example.com?id=1", "example.com:8443/a", "кремль.рф/x"): the analyst cites source ids and never receives a link.
 */
export const delink = (value: string) => value
  .replace(/https?:\/\/[^\s<>"'()\]]+/gi, match => {
    const end = endOf(match);
    try { return new URL(match.slice(0, match.length - end.length)).hostname.replace(/^www\./, '') + end; } catch { return end; }
  })
  .replace(SCHEMELESS_LINK, (match, host: string) => host.replace(/^www\./i, '') + endOf(match));
/** Prose carries no length limit (owner direction, 2026-10-14: "no page or character restrictions on these outputs"). */
const prose = () => z.string().trim().min(1);
/** Names and labels: long enough for any real name or title, never cut. */
const label = () => z.string().trim().min(1).max(500);
const words = z.array(label()).max(12);
/** A schema bound on list length only; the requested depth governs how many entries the analyst writes. */
const LIST = 40;
const confidence = z.enum(['low', 'moderate', 'high']);
export type ConfidenceLevel = z.infer<typeof confidence>;
/** reporting: drawn from collected sources, which must be cited. expert-context: the analyst's regional knowledge, shown as such. */
const support = z.enum(['reporting', 'expert-context']);

/** A check keeps the sources it rests on apart from the entry's own citations. */
const verification = z.object({ status: z.enum(['corroborated', 'contradicted', 'unverified', 'not-checked']), note: prose().optional(), sourceUrls: z.array(z.string()).max(6).optional() }).strict();
/** Why a judgment ends at its confidence: met (high), exhausted (below high, nothing more to read), ceiling (a run limit stopped reading), incomplete (a later round failed). */
/**
 * audited: the accuracy audit found the judgment's cited sources do not support all of it, so it no longer rests on
 * them. claim: it stated a claim under examination as fact and is given as the claim instead.
 */
export const JUDGMENT_BASES = ['met', 'exhausted', 'ceiling', 'incomplete', 'audited', 'claim'] as const;
export type JudgmentBasis = typeof JUDGMENT_BASES[number];
export type VerificationStatus = z.infer<typeof verification>['status'];
/**
 * Reported but not established (owner direction, 2026-10-14): unconfirmed until a source read in full that is not a
 * social post confirms it; contradicted when such a source refutes it. Unconfirmed claims are always presented as
 * speculative, with every sighting cited.
 */
export const CLAIM_STATUSES = ['unconfirmed', 'confirmed', 'contradicted'] as const;
export type ClaimStatus = typeof CLAIM_STATUSES[number];
/** The report section a figure the analyst proposes sits in. */
export const FIGURE_SECTIONS = ['situation', 'significance', 'culture', 'country', 'environments', 'worldview', 'symbols', 'media', 'social', 'narratives', 'actors', 'audiences', 'claims', 'integrity', 'cyber', 'lines', 'recommendations'] as const;
export type FigureSection = typeof FIGURE_SECTIONS[number];
export const FIGURE_TYPES = ['bar', 'line', 'metrics', 'timeline', 'table', 'image'] as const;

/** One schema shape, cited by URL in results and by source id (S1, S2 …) in the model's reply. */
// Each kind is its own type parameter, so the schema's output keeps the enum it was given (a confidence is
// 'low' | 'moderate' | 'high', never any).
type Kinds<L, A, P, S, Y> = { level: L; area: A; appeal: P; aspect: S; layer: Y };
function analysisSchema<K extends string, C extends z.ZodTypeAny, I extends z.ZodRawShape, J extends z.ZodRawShape, X extends z.ZodTypeAny, E extends z.ZodRawShape,
  L extends z.ZodTypeAny, A extends z.ZodTypeAny, P extends z.ZodTypeAny, S extends z.ZodTypeAny, Y extends z.ZodTypeAny>(key: K, citations: C, itemExtra: I, judgmentExtra: J, countryContext: X, extra: E, kinds: Kinds<L, A, P, S, Y>, unknownKeys: 'strict' | 'strip' = 'strict') {
  const { level, area: measureArea, appeal, aspect, layer } = kinds;
  const object = <T extends z.ZodRawShape>(shape: T) => unknownKeys === 'strict' ? z.object(shape).strict() : z.object(shape).strip();
  const item = <T extends z.ZodRawShape>(shape: T) => object({ ...shape, ...itemExtra, support, [key]: citations } as T & I & { support: typeof support } & Record<K, C>);
  // The model's reply drops a malformed entry instead of failing the round; results are built server-side and strict.
  const list = <T extends z.ZodTypeAny>(entry: T, max: number = LIST) => unknownKeys === 'strip' ? tolerant(entry, max) : z.array(entry).max(max);
  return object({
    subject: label(),
    bottomLine: list(item({ judgment: prose(), confidence: level, rationale: prose(), ...judgmentExtra }), 5),
    soWhat: prose(),
    /** Insights from the country's latest PMESII reference, in the analyst's words, each tied to the assessments it used. */
    countryContext,
    subEnvironments: list(item({ name: label(), description: prose(), confidence: level })),
    /** Cultural overview: population, ethnic groups, languages, politics, infrastructure and economy, each with what it means for information. */
    culture: list(item({ aspect, finding: prose(), implication: prose(), confidence: level })),
    /** A dated history of relations with the United States, oldest first. */
    relations: list(item({ date: label(), event: prose(), confidence: level })),
    /** Symbols that carry meaning for audiences, and how they can be used or misused. */
    symbols: list(item({ symbol: label(), meaning: prose(), use: prose().optional(), confidence: level })),
    narratives: list(item({ title: label(), sponsor: label(), claim: prose(), themes: words, vehicles: words, targetAudiences: words, counterNarratives: prose().optional(), confidence: level })),
    actors: list(item({ name: label(), type: z.enum(['state', 'non-state', 'individual', 'media', 'other']), role: prose(), authority: prose().optional(), alignment: prose().optional(), confidence: level })),
    channels: object({
      /** Religion and worldview: reception factors and how messages land. */
      reception: list(item({ factor: label(), effect: prose(), confidence: level })),
      /** Media ecosystem: who controls the environment and who has privileged access to it. */
      control: list(item({ mechanism: label(), description: prose(), confidence: level })),
      outlets: list(item({ name: label(), platform: label(), owner: prose().optional(), alignment: prose().optional(), reach: prose().optional(), audience: prose().optional(), language: label().optional(), confidence: level })),
      /** Dated figures, each with its source: media measures (press freedom, broadcast reach) and social measures (internet and social media reach, platform shares). */
      measures: list(item({ measure: label(), value: prose(), asOf: label().optional(), area: measureArea.optional(), confidence: level })),
    }),
    audiences: list(item({ name: label(), traits: prose(), access: prose(), attitudes: prose().optional(), vulnerabilities: prose().optional(), influencers: prose().optional(), confidence: level })),
    /** For each audience: the platforms, the line and its appeal, measures of performance and of effect. Lawful, attributable and truthful. */
    audienceLines: list(item({ audience: label(), messenger: label().optional(), platforms: words, content: prose(), appeal, rationale: prose(), measuresOfPerformance: words, measuresOfEffect: words, risks: prose().optional(), confidence: level })),
    /** The five cyberspace layers as they shape access to audiences; descriptive only. */
    cyber: list(item({ layer, description: prose(), confidence: level })),
    indicators: list(item({ label: label(), detail: prose(), confidence: level })),
    recommendations: list(item({ action: prose(), rationale: prose(), audience: prose().optional(), channel: prose().optional(), risks: prose(), performanceIndicators: words, effectIndicators: words, confidence: level })),
    gaps: list(object({ gap: prose(), impact: prose() })),
    limitations: z.array(prose()).max(100),
    ...extra,
  });
}
/**
 * The model cites sources by the ids it was given (S1, S2 …); the server reads the ids and maps them to the collected URLs.
 * Each round, a judgment below high names what would settle it (evidenceNeeded); an expert-context entry gives the
 * search that would check it (verifyQuery). These fields and sourceIds accept nulls, long ids and long lists, which are
 * trimmed here; the server bounds what it reads and searches.
 */
/**
 * Strings only, each cut to `length`, at most `max` of them. null reads as an empty list and a single string as a list
 * of one; a missing field stays missing, so a required list stays required in the tool schema.
 */
const lenientList = (max: number, length: number) => z.preprocess(value => value === null ? [] : typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, max).map(item => item.trim().slice(0, length)) : value, z.array(z.string().max(length)).max(max));
const lenientText = (length: number) => z.preprocess(value => typeof value === 'string' && value.trim() ? value.trim().slice(0, length) : undefined, z.string().max(length).optional());
/** Optional prose the model may leave out or null; never cut. */
const lenientProse = () => z.preprocess(value => typeof value === 'string' && value.trim() ? value.trim() : undefined, z.string().optional());
/** How many entries tolerant left out of each list the model wrote, by that list. */
const malformed = new WeakMap<object, number>();
/** A list whose malformed entries are dropped instead of failing the reply; the tool schema still shows the entry's shape. */
function tolerant<T extends z.ZodTypeAny>(entry: T, max: number) {
  return z.preprocess(value => {
    if (value == null) return [];
    if (!Array.isArray(value)) return value;
    const valid = value.filter(item => entry.safeParse(item).success);
    if (valid.length < value.length) malformed.set(value, value.length - valid.length);
    return valid.slice(0, max);
  }, z.array(entry).max(max));
}
/** The entries left out of a validated model reply because they were malformed, counted in the reply as the model wrote it. */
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
/** Numbers as the model writes them: 25, "25" or "1,250" read as numbers. */
const figureNumber = z.preprocess(value => typeof value === 'string' && value.trim() && Number.isFinite(Number(value.replace(/,/g, ''))) ? Number(value.replace(/,/g, '')) : value, z.number().finite());
/** A confidence in any case ("Moderate"), or "medium", reads as written; one the model leaves out or misspells reads as low. */
const lenientConfidence = z.preprocess(value => { const level = typeof value === 'string' ? value.trim().toLowerCase() : ''; return level === 'medium' ? 'moderate' : (['low', 'moderate', 'high'] as unknown[]).includes(level) ? level : 'low'; }, confidence);
const claimModel = z.object({
  claim: prose(), attribution: lenientProse(),
  status: z.preprocess(value => (CLAIM_STATUSES as readonly unknown[]).includes(value) ? value : 'unconfirmed', z.enum(CLAIM_STATUSES)),
  confidence: lenientConfidence, rationale: prose(), sourceIds: lenientList(40, 80), resolvedBy: lenientList(8, 80).optional(), imageIds: lenientList(4, 80).optional(), verifyQuery: lenientText(300),
}).strip();
const figureModel = z.object({
  section: z.preprocess(value => value === 'channels' ? 'media' : value === 'recommendation' ? 'recommendations' : (FIGURE_SECTIONS as readonly unknown[]).includes(value) ? value : 'situation', z.enum(FIGURE_SECTIONS)),
  type: z.enum(FIGURE_TYPES), title: lenientProse(), caption: lenientProse(), unit: lenientText(40),
  bars: z.array(z.object({ label: label(), value: figureNumber }).strip()).max(60).optional(),
  categories: z.array(label()).max(200).optional(),
  series: z.array(z.object({ name: label(), values: z.array(figureNumber).max(200) }).strip()).max(4).optional(),
  items: z.array(z.object({ label: lenientText(500), value: lenientText(500), date: lenientText(120), text: lenientProse() }).strip()).max(200).optional(),
  columns: z.array(label()).max(12).optional(), rows: z.array(z.array(z.string())).max(300).optional(),
  sourceIds: lenientList(40, 80), imageId: lenientText(80),
}).strip();
const lower = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase().replace(/[_-]+/g, ' ') : value;
const MODEL_KINDS = {
  level: lenientConfidence,
  // An area other than media or social is left out, and the report places the measure by what it measures.
  area: z.preprocess(value => { const name = lower(value); return typeof name !== 'string' ? undefined : /social|internet|online|mobile|platform/.test(name) ? 'social' : /media|press|broadcast|tele|radio|print|news/.test(name) ? 'media' : undefined; }, z.enum(['media', 'social']).optional()),
  appeal: z.preprocess(lower, z.enum(APPEALS)),
  aspect: z.preprocess(value => { const name = lower(value); return name === 'ethnicity' || name === 'ethnic group' ? 'ethnic groups' : name === 'language' ? 'languages' : (CULTURE_ASPECTS as readonly unknown[]).includes(name) ? name : 'other'; }, z.enum(CULTURE_ASPECTS)),
  layer: z.preprocess(value => { const name = typeof lower(value) === 'string' ? (lower(value) as string).replace(/\b(?:layer|network|cyber)\b/g, '').trim() : value; return name === 'geography' ? 'geographic' : name === 'people' ? 'identity' : name; }, z.enum(CYBER_LAYERS)),
};
export const informationDomainModelSchema = analysisSchema('sourceIds', lenientList(40, 80),
  { verifyQuery: lenientText(300) },
  { evidenceNeeded: z.preprocess(value => value && typeof value === 'object' && !Array.isArray(value) ? value : undefined, z.object({ read: lenientList(12, 80).optional(), search: lenientList(6, 300).optional() }).optional()) },
  tolerant(z.object({ variable: label(), insight: prose(), relevance: prose(), referenceIds: lenientList(6, 40) }).strip(), LIST),
  {
    /** What this report delivers for its reader, the subject in a few words, the reader's focus, and what the confidence rests on. */
    deliverableName: lenientProse(), title: lenientProse(), focus: lenientProse(), confidenceBasis: lenientProse(),
    claims: tolerant(claimModel, LIST),
    figures: tolerant(figureModel, 24),
  }, MODEL_KINDS, 'strip');
/** Every entry states its support; reporting entries cite collected sources. Unselected facets are emptied server-side. */
const url = z.string().url().refine(publicHttps);
const countryReference = z.object({ id: z.string(), variable: z.string(), factor: z.string(), asOf: z.string(), status: z.enum(['current', 'stale']), sourceUrl: z.string().optional() }).strict();
/** Where a claim was seen: counted from its cited sightings, never estimated. */
const sightings = z.object({
  mentions: z.number(), posts: z.number(), articles: z.number(), platforms: z.array(z.object({ platform: z.string(), mentions: z.number() }).strict()),
  accounts: z.array(z.string()), unidentified: z.number(), outlets: z.array(z.string()), firstSeen: z.string().nullable(), lastSeen: z.string().nullable(),
}).strict();
export const informationDomainAnalysisSchema = analysisSchema('sourceUrls', z.array(url).max(LIST),
  { verification: verification.optional() },
  { basis: z.enum(JUDGMENT_BASES).optional() },
  z.array(z.object({ variable: label(), insight: prose(), relevance: prose(), asOf: z.string(), stale: z.boolean(), references: z.array(countryReference).max(6) }).strict()).max(LIST),
  {
    deliverableName: label(), title: label(), focus: prose(), confidenceBasis: prose(),
    claims: z.array(z.object({
      claim: prose(), attribution: prose().optional(), status: z.enum(CLAIM_STATUSES), confidence, rationale: prose(),
      sourceUrls: z.array(url).min(1).max(LIST), resolvedBy: z.array(url).max(8), imageSourceUrls: z.array(url).max(4), sightings, verification: verification.optional(),
    }).strict()).max(LIST),
    /** Figures that passed the TraceGrid Report Standard's checks, as report visuals citing source ids. */
    figures: z.array(z.object({ section: z.enum(FIGURE_SECTIONS), visual: z.record(z.string(), z.unknown()) }).strict()).max(24),
  }, { level: confidence, area: z.enum(['media', 'social']), appeal: z.enum(APPEALS), aspect: z.enum(CULTURE_ASPECTS), layer: z.enum(CYBER_LAYERS) });
export type InformationDomainAnalysis = z.infer<typeof informationDomainAnalysisSchema>;
export type InformationClaim = InformationDomainAnalysis['claims'][number];

export const CONDUITS = { 'browser-collector': 'Browser Collector', 'signal-monitor': 'Signal Monitor', 'news-index': 'Public news index', 'reference-directory': 'Official country documents' } as const;
export type Conduit = keyof typeof CONDUITS;
/**
 * Why a source or call is in the run: first collection, a round's follow-up search or full-text read, an expert-context
 * check, or an official country document from the Doctrinal Reference Directory (TraceGrid's read-only reference layer).
 */
export type Purpose = 'collection' | 'follow-up' | 'reading' | 'verification' | 'reference';
/**
 * A collected item. publishedAt is null when the provider gave no date. read: 'full' when its full text was read in a
 * round (readBy names the provider), 'unreadable' when every reader failed or returned too little text, 'cut' when the
 * run's time ran out before every reader was tried (it is not tried again, and it is not exhausted).
 */
export type InformationSource = { id: string; url: string; title: string; publisher: string; publishedAt: string | null; conduit: Conduit; provider: string; snippet?: string; edition?: string; purpose?: Purpose; round?: number; read?: 'full' | 'unreadable' | 'cut'; readBy?: string; /** An image the source carries (a post's media or an article's lead image); shown only when the analyst turns images on. */ imageUrl?: string };
/**
 * One provider call per row, in the order the collector made them. returned: usable items inside the window;
 * kept: those that made the source list after de-duplication and the per-collector limit.
 * timed-out: no confirmed answer in time; the request may have been sent and is not repeated.
 */
export type ConduitCall = { conduit: Conduit; provider: string; operation: string; outcome: 'collected' | 'empty' | 'failed' | 'timed-out' | 'not-configured' | 'not-sent'; returned: number; kept: number; purpose?: Purpose; round?: number };
export type SourceCoverage = { editions: string[]; failedEditions: string[]; unsupportedLanguages: string[]; conduits: Conduit[]; calls: ConduitCall[]; notes: string[] };
export type CountryPmesiiCell = { country: string; variable: string; factor: string; guideline: string; assessment: string; sourceUrl?: string; asOf: string; reviewed: string; status: 'current' | 'stale' | 'unassessed' };
export type CountryPmesiiContext = { countries: string[]; cells: CountryPmesiiCell[]; notice: string; readAt: string };
export type ExpertAgent = { scope: ExpertScope; generator: 'axiom-forge' | 'tracegrid-local'; model: string; system: string; doctrine: string; spec: string; notice: string; generatedAt: string };

/** A run reads in rounds for up to this long, with the page open. Cloudflare's routine updates allow a running request 20 minutes, so this stays safely under that while giving a full-depth, exhaustive run room for a long analysis call plus reads, the check and the report. */
export const RUN_CEILING_MS = 18 * 60_000;
/**
 * One analysis round and the reading before it. analysed false: a reading batch that found nothing new, so no analysis
 * ran. rewritten: the analyst's first reply ran past its length limit, so it was written again with fewer entries.
 * malformed: entries of the reply left out because they did not have the shape an entry needs.
 */
export type RoundSummary = { round: number; analysed?: boolean; rewritten?: boolean; malformed?: number; high: number; moderate: number; low: number; readRequested: number; read: number; unreadable: number; searches: string[]; newSources: number; analysisMs: number };
export type RunStop = { reason: JudgmentBasis; detail: string };
export type VerificationSummary = { enabled: boolean; entries: number; corroborated: number; contradicted: number; unverified: number; notChecked: number };
/** Checks of circulating claims: confirmed or refuted only on a source read in full that is not a social post. */
export type ClaimCheckSummary = { entries: number; confirmed: number; contradicted: number; unconfirmed: number; notChecked: number };
/**
 * The Mission Commander's part in a run (owner direction, 2026-10-15: it "should review intakes after execution is selected
 * and audit outputs for accuracy"), timed so the page can show what each step cost: how long the intake review and the
 * accuracy audit ran, and how long the run itself waited for them (both run beside other work).
 */
export type CommanderSummary = { reviewMs: number; reviewWaitMs: number; auditMs: number; auditWaitMs: number; audited: number; withheld: number; lowered: number };
export type RunSummary = { rounds: RoundSummary[]; stop: RunStop | null; verification: VerificationSummary; claims?: ClaimCheckSummary; readInFull: number; durationMs: number; ceilingMs: number; commander?: CommanderSummary };

/** A premise the intake states or takes for granted, as the Mission Commander checked it against public sources. */
export const PREMISE_STATUSES = ['corroborated', 'contradicted', 'unverified', 'not-checked'] as const;
export type PremiseStatus = typeof PREMISE_STATUSES[number];
export type PremiseFinding = { statement: string; status: PremiseStatus; note: string; sources: { title: string; publisher: string; url: string }[] };
/**
 * The Mission Commander's review of the intake once the analyst presses Run (owner approval, 2026-10-15). held: every
 * premise checked was corroborated. contradicted: a public source contradicts one. unverified: none is contradicted and
 * at least one is not confirmed. clear: the intake takes no checkable premise for granted. not-checked: the review
 * could not run, and the run goes on as before.
 */
export type IntakeReview = { verdict: 'held' | 'contradicted' | 'unverified' | 'clear' | 'not-checked'; findings: PremiseFinding[]; note?: string };
/** The GRIDICON handoff block for one quotation (the shape attachGridiconToHandoff returns). A measurement, never evidence or intent. */
export type GridiconMeasurement = { language: string; polarity: { neg: number; neu: number; pos: number; compound: number }; framework_category: string; framework_scores: Record<string, number>; confidence: number; activated_tokens: readonly string[]; cross_cultural_group: { bucket: string; peer_languages: readonly string[] } | null; english_regression_certified: true; boundary_notice: string };
export type SentimentQuotation = { sourceId: string; sourceUrl: string; excerpt: string; gridicon: GridiconMeasurement };
/** Measured tone for one target. insufficient: too few scored items or publishers for a defensible assessment. */
/**
 * Measured tone of the sources cited for one target (or of all posts or articles read), not tone toward the target.
 * Counts and the mean are aggregates of GRIDICON measurements; framework categories appear only on each quotation's badge.
 */
export type SentimentTarget = { kind: 'overall' | 'narrative' | 'actor' | 'audience'; name: string; status: 'assessed' | 'insufficient'; items: number; posts: number; articles: number; publishers: number; negative: number; neutral: number; positive: number; meanCompound: number | null; quotations: SentimentQuotation[] };
export type SentimentAssessment = { method: string; floor: string; boundaryNotice: string; scored: number; notMeasured: number; languages: string[]; targets: SentimentTarget[] };
/** analysisModel is the Teable AI app-credit model that wrote the analysis. sentiment is present when the facet was selected. */
/** The issued report: a protected PDF (base64) with its identity, as TraceGrid issued and fingerprinted it. */
export type IssuedReportFile = { base64: string; filename: string; documentId: string; title: string; signed: boolean };
/** The run's full result, kept on the server: the analysis it wrote, what it read, and the report it issued. */
export type InformationDomainResult = InformationDomainAnalysis & { sources: InformationSource[]; coverage: SourceCoverage; pmesii: CountryPmesiiContext; agent: ExpertAgent; analysisModel: string | null; run: RunSummary; sentiment?: SentimentAssessment | null; collectedAt: string; report: IssuedReportFile; deck?: IssuedReportFile; review?: IntakeReview; notices?: string[] };
/**
 * What the page receives when a run finishes: the issued PDF and how the run went (TraceGrid Report Standard, owner
 * direction 2026-10-14). The report's content reaches the browser only inside the protected PDF, never as markup.
 */
/**
 * notices: what the analyst should know about how the run went (a country reference not found, a collector that did not
 * answer, the Mission Commander's review and audit). They appear on the page, never in the report (owner approval,
 * 2026-10-15: "Run notices on the page").
 */
export type InformationDomainOutcome = { report: IssuedReportFile; run: RunSummary; sources: number; readInFull: number; collectedAt: string; deck?: IssuedReportFile; notices?: string[] };
export function outcomeOf(result: InformationDomainResult): InformationDomainOutcome {
  // The run summary carries counts only: the searches the analyst wrote stay inside the report.
  const { rounds, stop, verification, claims, readInFull, durationMs, ceilingMs, commander } = result.run;
  return {
    report: result.report, sources: result.sources.length, readInFull, collectedAt: result.collectedAt, ...(result.deck ? { deck: result.deck } : {}),
    run: { rounds: rounds.map(round => ({ ...round, searches: [] })), stop, verification, ...(claims ? { claims } : {}), readInFull, durationMs, ceilingMs, ...(commander ? { commander } : {}) },
    notices: result.notices ?? [],
  };
}

export const PROGRESS_STAGES = ['review', 'collect', 'agent', 'analysis', 'read', 'search', 'verify', 'audit', 'sentiment', 'report', 'done'] as const;
export type ProgressStage = typeof PROGRESS_STAGES[number];
export type ProgressEvent = { type: 'progress'; stage: ProgressStage; message: string; round?: number; elapsedMs: number };
/** An error line; review is present when the Mission Commander stopped the run on the intake. */
export type RunError = { code: string; message: string; review?: IntakeReview };
/** One line of the streamed response: progress while the run works, then exactly one result or error. */
export type InformationDomainEvent = ProgressEvent | { type: 'result'; result: InformationDomainOutcome } | { type: 'error'; error: RunError };
/** Why the Mission Commander stopped a run; the page shows the findings with it. */
export const INTAKE_STOPPED = 'The Mission Commander stopped the run before the analysis: public sources contradict the intake. Edit the intake, or run it as an analysis of the claim.';
/**
 * How a claim analysis names the intake's premise (owner approval, 2026-10-15: "the report treats the premise as an
 * unconfirmed or refuted claim, never as fact, including in the title"): refuted when a public source contradicts it,
 * and unconfirmed otherwise, whatever else the run's check found.
 */
export type PremiseClaim = 'refuted' | 'unconfirmed';
const CLAIM_LABEL: Record<PremiseClaim, string> = { refuted: 'Refuted claim', unconfirmed: 'Unconfirmed claim' };
/** The title a claim analysis carries: its framing, then the title, never framed twice. */
export const claimTitle = (status: PremiseClaim, title: string) => `${CLAIM_LABEL[status]}: ${title.replace(/^\s*(?:(?:refuted|unconfirmed)\s+claim|claim\s+examined)\s*:\s*/i, '').trim()}`;

/** How a run works, shown once on the page as a single paragraph. Display text only: it is not sent to any model. */
export const INFORMATION_DOMAIN_SUMMARY = `The analyst is an expert in the most specific place you give (a locality, else a country, else a region) and covers the core areas your purpose and the sources support: ${CORE_AREAS.join(', ')}, with the people and entities involved, naming any area it cannot support as a gap. Accuracy comes before depth: every statement is cited to its public source, what sources say is kept separate from the analysis, and each judgment carries a confidence that is high only when a credible source was read in full (social posts and headlines are at most moderate, and expert context public sources do not confirm is low and checked unless you turn the check off). The run reads in rounds until each judgment is high, sources run out or 15 minutes pass, and says which. Unconfirmed claims are reported as speculative with every sighting cited, a named country's latest PMESII reference informs the analysis with each assessment's date, GRIDICON sentiment is assessed only when enough independent sources support it, recommendations answer your stated purpose lawfully and leave the decision with you, coverage gaps such as unsearched languages and platforms are stated, and images appear only when you turn them on. The report has no length limit and is issued as a protected, verifiable TraceGrid PDF that is not saved to your workspace.`;
