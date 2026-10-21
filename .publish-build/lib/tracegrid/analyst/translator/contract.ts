import { z } from 'zod';

const languageTag = z.string().trim().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, 'Use a language tag such as en, ar or zh-CN.');

/** Google Cloud Translation; source text is retained exactly as submitted. */
export const translateRequestSchema = z.object({
  text: z.string().min(1, 'Enter text to translate.').max(20000, 'Keep the text under 20,000 characters.').refine(text => text.trim().length > 0, 'Enter text to translate.'),
  sourceLanguage: z.union([z.literal('auto'), languageTag]).default('auto'),
  targetLanguage: languageTag,
}).strict();
export type TranslateRequest = z.infer<typeof translateRequestSchema>;

export type TranslateResult = { original: string; translatedText: string; sourceLanguage: string; detectedSourceLanguage?: string; targetLanguage: string; provider: 'google-translate' };

export const TRANSLATOR_RULES = [
  'Always return the original text with the translation, so quotations can be checked against the source.',
  'Report the detected source language when the analyst chose automatic detection.',
  'A translation is a reading aid. It is not a verified quotation.',
] as const;
