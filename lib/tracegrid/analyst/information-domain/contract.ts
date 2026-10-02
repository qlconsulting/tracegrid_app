import { z } from 'zod';

export const INFORMATION_FACETS = ['narratives', 'actors', 'channels', 'audiences', 'sentiment', 'information-integrity'] as const;

export const informationDomainRequestSchema = z.object({
  subject: z.string().trim().min(2, 'Enter a subject, country, organization or event.').max(300),
  country: z.string().trim().max(100).optional(),
  facets: z.array(z.enum(INFORMATION_FACETS)).min(1, 'Choose at least one facet.').max(6),
  timeframeDays: z.number().int().min(1).max(365).default(30),
}).strict();
export type InformationDomainRequest = z.infer<typeof informationDomainRequestSchema>;

export function publicHttps(value: string) {
  try {
    const url = new URL(value), host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && host.includes('.') && !/^\d[\d.]+$/.test(host) && !host.includes(':') && !/\.(localhost|local|internal|test|invalid)$/.test(host) && ![...url.searchParams.keys()].some(key => /token|secret|password|api.?key/i.test(key));
  } catch { return false; }
}
const line = (max = 1600) => z.string().trim().min(1).max(max);
const citations = z.array(z.string().url().refine(publicHttps)).min(1).max(6);
/** All substantive entries cite supplied sources; unselected facets are emptied server-side. */
export const informationDomainAnalysisSchema = z.object({
  subject: line(300), summary: line(3000),
  narratives: z.array(z.object({ title: line(200), description: line(), sourceUrls: citations }).strict()).max(6),
  actors: z.array(z.object({ name: line(200), role: line(), sourceUrls: citations }).strict()).max(8),
  channels: z.array(z.object({ name: line(200), platform: line(150), reach: line(300).optional(), sourceUrls: citations }).strict()).max(8),
  audiences: z.array(z.object({ name: line(200), description: line(), sourceUrls: citations }).strict()).max(6),
  indicators: z.array(z.object({ label: line(200), detail: line(), sourceUrls: citations }).strict()).max(6),
  limitations: z.array(line(700)).max(15),
}).strict();
export type InformationSource = { url: string; title: string; publisher: string; publishedAt: string };
export type CountryPmesiiCell = { country: string; variable: string; factor: string; guideline: string; assessment: string; sourceUrl?: string; asOf: string; reviewed: string; status: 'current' | 'stale' | 'unassessed' };
export type CountryPmesiiContext = { countries: string[]; cells: CountryPmesiiCell[]; notice: string; readAt: string };
export type InformationDomainResult = z.infer<typeof informationDomainAnalysisSchema> & { sources: InformationSource[]; pmesii: CountryPmesiiContext; collectedAt: string };

export const INFORMATION_DOMAIN_RULES = [
  'Every narrative and actor cites the public sources it came from.',
  'Separate what sources say from the analysis of it.',
  'State coverage gaps, such as platforms that could not be searched.',
  'Country PMESII is a running reference. A review date does not make an assessment current or verified.',
] as const;
