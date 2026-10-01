import { z } from 'zod';

export const factCheckSearchSchema = z.object({
  query: z.string().trim().min(2, 'Enter a claim or topic of at least 2 characters.').max(500, 'Keep the claim under 500 characters.'),
  languageCode: z.string().trim().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, 'Use a language code such as en or es-419.').optional(),
  maxAgeDays: z.number().int().min(1).max(36500).optional(),
  reviewPublisher: z.string().trim().min(3).max(253).optional(),
}).strict();
export type FactCheckSearch = z.infer<typeof factCheckSearchSchema>;

export type FactCheckReview = { publisher: string; site?: string; url: string; title?: string; rating: string; reviewDate?: string; languageCode?: string };
export type FactCheckClaim = { text: string; claimant?: string; claimDate?: string; reviews: FactCheckReview[] };
export type FactCheckResult = { claims: FactCheckClaim[]; source: 'google-fact-check'; notice: string };

export const FACT_CHECK_NOTICE = 'Ratings come from the publishers listed. TraceGrid shows them as published and does not verify them.';
