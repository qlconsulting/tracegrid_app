import { z } from 'zod';

export const INFORMATION_FACETS = ['narratives', 'actors', 'channels', 'audiences', 'sentiment', 'information-integrity'] as const;

/** Planned service: its own collection and analysis for one subject. Like every analyst tool, it does not import another tool's code. */
export const informationDomainRequestSchema = z.object({
  subject: z.string().trim().min(2, 'Enter a subject, country, organization or event.').max(300),
  facets: z.array(z.enum(INFORMATION_FACETS)).min(1, 'Choose at least one facet.'),
  timeframeDays: z.number().int().min(1).max(365).default(30),
}).strict();
export type InformationDomainRequest = z.infer<typeof informationDomainRequestSchema>;

export type InformationDomainResult = {
  subject: string;
  summary: string;
  narratives: { title: string; description: string; sourceUrls: string[] }[];
  actors: { name: string; role: string; sourceUrls: string[] }[];
  channels: { name: string; platform: string; reach?: string }[];
  audiences: { name: string; description: string }[];
  indicators: { label: string; detail: string }[];
  limitations: string[];
};

export const INFORMATION_DOMAIN_RULES = [
  'Every narrative and actor cites the public sources it came from.',
  'Separate what sources say from the analysis of it.',
  'State coverage gaps, such as platforms that could not be searched.',
] as const;
