import type { z } from 'zod';
import type { sourceSuggestionsSchema } from './prefill-contracts';
import { ambiguousActor } from './suggestion-grounding';

type Suggestions = Partial<z.infer<typeof sourceSuggestionsSchema>>;
type Cue = { value?: string; quote?: string; origin?: string } | null | undefined;
const clean = (value: string) => value.replace(/\s+/g, ' ').trim();

/** Only literal, grounded details can supply a fallback; no categories, dates or intent are inferred. */
export function completeCoreSuggestions(corpus: string, suggestions: Suggestions, cues: { who?: Cue; what?: Cue }, origin: 'source' | 'request') {
  const text = clean(corpus), lower = text.toLowerCase();
  function grounded(cue: Cue) {
    if (!cue || cue.origin !== origin || typeof cue.value !== 'string' || typeof cue.quote !== 'string') return;
    const value = clean(cue.value), quote = clean(cue.quote);
    if (value.length < 3 || value.length > 120 || !lower.includes(quote.toLowerCase()) || !quote.toLowerCase().includes(value.toLowerCase())) return;
    return value;
  }
  const what = grounded(cues.what);
  const namedWho = grounded(cues.who);
  const who = namedWho && !ambiguousActor(namedWho) ? namedWho : undefined;
  if (!what) return;
  const parts = [who, what].filter((value): value is string => Boolean(value));
  const unique = parts.filter((value, index) => !parts.some((other, otherIndex) => index !== otherIndex && other.toLowerCase().includes(value.toLowerCase()) && (other.length > value.length || otherIndex < index)));
  const quoteFor = (values: string[]) => {
    const ranges = values.map(value => ({ start: lower.indexOf(value.toLowerCase()), length: value.length }));
    const start = Math.min(...ranges.map(range => range.start)), end = Math.max(...ranges.map(range => range.start + range.length));
    return end - start <= 1200 ? text.slice(start, end) : '';
  };
  const values = quoteFor(unique) && unique.join(' — ').length <= 160 ? unique : [what];
  const quote = quoteFor(values), subject = values.join(' — ');
  if (!quote) return;
  if (!suggestions.name) suggestions.name = { value: subject, quote };
  if (!suggestions.description) suggestions.description = { value: `${origin === 'source' ? 'Assess the source-reported topic' : 'Assess the requested topic'}: ${subject.replace(/[.!?]+$/, '')}.`, quote };
  if (!suggestions.keywords) suggestions.keywords = { value: values.slice(0, 5), quote };
}
