import { z } from 'zod';

export const sentimentRequestSchema = z.object({
  text: z.string().trim().min(1, 'Enter text to analyze.').max(20000, 'Keep the text under 20,000 characters.'),
  language: z.string().trim().regex(/^[a-z]{3}$/, 'Use a three-letter ISO 639-3 language code such as eng.').default('eng'),
}).strict();
export type SentimentRequest = z.infer<typeof sentimentRequestSchema>;

export type Polarity = { neg: number; neu: number; pos: number; compound: number };
export type SentimentSentence = { text: string; polarity: Polarity };
export const SENTIMENT_NOTICE = 'Sentiment is a measurement of wording. It is not evidence, intent or truth. VADER sentence scores are calibrated for English; GRIDICON adds cross-language framework measurement for the languages it covers.';
