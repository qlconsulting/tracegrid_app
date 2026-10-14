import { z } from 'zod';

export const INFORMATION_FACETS = ['narratives', 'actors', 'channels', 'audiences', 'sentiment', 'information-integrity', 'recommendations'] as const;
export type InformationFacet = typeof INFORMATION_FACETS[number];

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
/** Entries per section the analysis may return at each depth. */
export const DEPTH_LIMITS = { brief: 3, standard: 5, full: 8 } as const;

const keys = <T extends Record<string, string>>(record: T) => Object.keys(record) as [keyof T & string, ...(keyof T & string)[]];
const blankToUndefined = (value: unknown) => typeof value === 'string' && !value.trim() ? undefined : value;
const place = (max: number) => z.preprocess(blankToUndefined, z.string().trim().min(2).max(max).optional());
const names = z.array(z.string().trim().min(1).max(160)).max(12);
const interest = (label: string) => z.object({ mode: z.enum(['named', 'discover']), names }).strict()
  .refine(value => value.mode === 'discover' || value.names.length > 0, `Name at least one ${label}, or choose Discover.`);

export const informationDomainRequestSchema = z.object({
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
  sources: z.object({ mode: z.enum(['open', 'restricted']), include: names, exclude: names }).strict()
    .refine(value => value.mode === 'open' || value.include.length > 0, 'Name at least one source, or choose open coverage.'),
  facets: z.array(z.enum(INFORMATION_FACETS)).min(1, 'Choose at least one facet.').max(INFORMATION_FACETS.length),
  timeframeDays: z.number().int().min(1).max(365).default(30),
}).strict().refine(value => value.region || value.country || value.locality, { message: 'Enter a region, a country or a locality. The analyst is an expert at the most specific level you give.', path: ['country'] })
  // A locality is placed in its country, so the expert, the searches and the Country PMESII table name the same place.
  .refine(value => !value.locality || value.country, { message: 'Enter the country the locality is in.', path: ['country'] });
export type InformationDomainRequest = z.infer<typeof informationDomainRequestSchema>;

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
const line = (max = 1600) => z.string().trim().min(1).max(max);
const optional = (max = 600) => line(max).optional();
const words = z.array(line(200)).max(6);
const confidence = z.enum(['low', 'moderate', 'high']);
/** reporting: drawn from collected sources, which must be cited. expert-context: the analyst's regional knowledge, shown as such. */
const support = z.enum(['reporting', 'expert-context']);

/** One schema shape, cited by URL in results and by source id (S1, S2 …) in the model's reply. */
function analysisSchema<K extends string, C extends z.ZodTypeAny>(key: K, citations: C) {
  const item = <T extends z.ZodRawShape>(shape: T) => z.object({ ...shape, support }).extend({ [key]: citations } as Record<K, C>).strict();
  return z.object({
    subject: line(300),
    bottomLine: z.array(item({ judgment: line(700), confidence, rationale: line(700) })).min(1).max(5),
    soWhat: line(1500),
    subEnvironments: z.array(item({ name: line(200), description: line(900) })).max(4),
    narratives: z.array(item({ title: line(200), sponsor: line(200), claim: line(), themes: words, vehicles: words, targetAudiences: words, counterNarratives: optional(900) })).max(8),
    actors: z.array(item({ name: line(200), type: z.enum(['state', 'non-state', 'individual', 'media', 'other']), role: line(), authority: optional(), alignment: optional(300) })).max(8),
    channels: z.object({
      reception: z.array(item({ factor: line(200), effect: line(900) })).max(8),
      control: z.array(item({ mechanism: line(200), description: line(900) })).max(8),
      outlets: z.array(item({ name: line(200), platform: line(150), owner: optional(300), alignment: optional(300), reach: optional(300), audience: optional(300), language: optional(120) })).max(8),
      measures: z.array(item({ measure: line(200), value: line(300), asOf: optional(100) })).max(8),
    }).strict(),
    audiences: z.array(item({ name: line(200), traits: line(900), access: line(600), attitudes: optional(), vulnerabilities: optional(), influencers: optional() })).max(8),
    indicators: z.array(item({ label: line(200), detail: line() })).max(6),
    recommendations: z.array(item({ action: line(700), rationale: line(900), audience: optional(300), channel: optional(300), risks: line(700), performanceIndicators: words, effectIndicators: words, confidence })).max(5),
    gaps: z.array(z.object({ gap: line(400), impact: line(600) }).strict()).max(10),
    limitations: z.array(line(700)).max(15),
  }).strict();
}
/** The model cites sources by the ids it was given (S1, S2 …); the server reads the ids and maps them to the collected URLs. */
export const informationDomainModelSchema = analysisSchema('sourceIds', z.array(z.string().trim().min(1).max(40)).max(6));
/** Every entry states its support; reporting entries cite collected sources. Unselected facets are emptied server-side. */
export const informationDomainAnalysisSchema = analysisSchema('sourceUrls', z.array(z.string().url().refine(publicHttps)).max(6));
export type InformationDomainAnalysis = z.infer<typeof informationDomainAnalysisSchema>;

export const CONDUITS = { 'browser-collector': 'Browser Collector', 'signal-monitor': 'Signal Monitor', 'news-index': 'Public news index' } as const;
export type Conduit = keyof typeof CONDUITS;
/** A collected item. publishedAt is null when the provider gave no date. */
export type InformationSource = { id: string; url: string; title: string; publisher: string; publishedAt: string | null; conduit: Conduit; provider: string; snippet?: string; edition?: string };
/**
 * One provider call per row, in the order the collector made them. returned: usable items inside the window;
 * kept: those that made the source list after de-duplication and the per-collector limit.
 * timed-out: no confirmed answer in time; the request may have been sent and is not repeated.
 */
export type ConduitCall = { conduit: Conduit; provider: string; operation: string; outcome: 'collected' | 'empty' | 'failed' | 'timed-out' | 'not-configured' | 'not-sent'; returned: number; kept: number };
export type SourceCoverage = { editions: string[]; failedEditions: string[]; unsupportedLanguages: string[]; conduits: Conduit[]; calls: ConduitCall[]; notes: string[] };
export type CountryPmesiiCell = { country: string; variable: string; factor: string; guideline: string; assessment: string; sourceUrl?: string; asOf: string; reviewed: string; status: 'current' | 'stale' | 'unassessed' };
export type CountryPmesiiContext = { countries: string[]; cells: CountryPmesiiCell[]; notice: string; readAt: string };
export type ExpertAgent = { scope: ExpertScope; generator: 'axiom-forge' | 'tracegrid-local'; model: string; system: string; doctrine: string; spec: string; notice: string; generatedAt: string };
/** analysisModel is the Teable AI app-credit model that wrote the analysis. */
export type InformationDomainResult = InformationDomainAnalysis & { sources: InformationSource[]; coverage: SourceCoverage; pmesii: CountryPmesiiContext; agent: ExpertAgent; analysisModel: string | null; collectedAt: string };

export const INFORMATION_DOMAIN_RULES = [
  'The analyst is an expert at the most specific place you give: a locality, else a country, else a region.',
  'Reporting cites the public sources it came from. Expert context without a collected source is labelled as such.',
  'Separate what sources say from the analysis of it, and give a confidence for each judgment.',
  'Recommendations answer your stated purpose. They are lawful, attributable and truthful, and the decision stays with you.',
  'State coverage gaps, such as languages and platforms that could not be searched.',
  'Country PMESII is a running reference. A review date does not make an assessment current or verified.',
] as const;
