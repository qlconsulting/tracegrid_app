import 'server-only';
import { z } from 'zod';
import { withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { translateRequestSchema, type TranslateRequest, type TranslateResult } from './contract';

const responseSchema = z.object({ data: z.object({ translations: z.array(z.object({
  translatedText: z.string().min(1), detectedSourceLanguage: z.string().min(2).optional(),
})).length(1) }) });

/** One plain-text request; no retries, key in a header only, original preserved verbatim. */
export async function translateText(input: TranslateRequest, key = process.env.GOOGLE_TRANSLATE_API_KEY): Promise<TranslateResult> {
  const request = translateRequestSchema.parse(input);
  if (!key?.trim()) throw new RuntimeFailure('not_configured', 'TraceGrid translation is not configured. Ask an administrator to enable it.', 503);
  const signal = AbortSignal.timeout(20_000);
  try {
    const response = await withApiCoordination('google-translate', 'translate', () => fetch('https://translation.googleapis.com/language/translate/v2', {
      method: 'POST', headers: { 'X-Goog-Api-Key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ q: request.text, target: request.targetLanguage, format: 'text', ...(request.sourceLanguage === 'auto' ? {} : { source: request.sourceLanguage }) }),
      cache: 'no-store', redirect: 'manual', signal,
    }));
    if (response.status === 429) throw new RuntimeFailure('task_busy', 'The translation service is busy. Try again shortly.', 429);
    if (response.status === 401 || response.status === 403) throw new RuntimeFailure('provider_error', 'The translation service rejected TraceGrid’s access. An administrator must check the translation key and billing.', 502);
    if (response.status === 400) throw new RuntimeFailure('invalid_arguments', 'The translation service could not use this language pair or text. Check your selection.', 400);
    if (!response.ok) throw new RuntimeFailure('provider_error', 'The translation service could not complete this request.', 502);
    const parsed = responseSchema.safeParse(await response.json());
    if (!parsed.success || (request.sourceLanguage === 'auto' && !parsed.data.data.translations[0].detectedSourceLanguage)) throw new RuntimeFailure('provider_error', 'The translation service returned an incomplete translation.', 502);
    const translated = parsed.data.data.translations[0];
    return { original: request.text, translatedText: translated.translatedText, sourceLanguage: request.sourceLanguage, targetLanguage: request.targetLanguage, ...(request.sourceLanguage === 'auto' ? { detectedSourceLanguage: translated.detectedSourceLanguage } : {}), provider: 'google-translate' };
  } catch (error) {
    if (error instanceof RuntimeFailure) throw error;
    if (signal.aborted) throw new RuntimeFailure('timeout', 'The translation service did not answer in time. Try again.', 504);
    throw new RuntimeFailure('provider_error', 'The translation service returned no usable response. Try again shortly.', 502);
  }
}
