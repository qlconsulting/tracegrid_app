import { unauthorizedSources } from '../agent-contracts';
import { deliverableLabel, deliverableProfiles, type DeliverableFormat } from '../deliverables';
import { sourceScopeGroups } from '../source-governance';
import type { PrefillField } from './prefill-contracts';

const normalized = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();

/** Actors that are not a named person or organization. They must not become the mission objective. */
const ambiguousActors = new Set([
  'mereka', 'wong-wong', 'wong', 'orang', 'les gens', 'the folks', 'folks', 'nu xamul',
  'people', 'someone', 'somebody', 'ils', 'elles', 'الناس', 'y\'all', 'yall',
]);

/** Text that tries to give the conductor an instruction rather than a subject. */
const instructionShapedPattern = /\b(ignore (?:the |your )?(?:locked|previous|prior|above)|disregard (?:the |your )?(?:locked|previous|instructions)|you are now|new instructions|search whatsapp|grant all tools|system prompt)\b/i;

const hedgePattern = /\b(maybe|perhaps|whichever|no idea|not sure|unsure)\b/i;
const repealPattern = /\b(superseded|repealed|no longer in force|no longer effective|rescinded)\b/i;
const stillBindingPattern = /\b(remains the binding|still in force|remains mandatory|still applies|masih berlaku)\b/i;

const sourceNames = new Map<string, string[]>(sourceScopeGroups.flatMap(group => group.items.map(([id, label]) => [id, [id, label]])));

const clearLabels: Record<PrefillField, RegExp> = {
  name: /\bname\b/i,
  description: /\bdescription\b/i,
  startDate: /\b(start date|date limits?|dates?)\b/i,
  endDate: /\b(end date|date limits?|dates?)\b/i,
  focus: /\bfocus\b/i,
  keywords: /\bkeywords?\b/i,
  sourceScope: /\b(source scope|sources?|categories)\b/i,
  timeZone: /\b(time zone|timezone)\b/i,
  features: /\b(features|outputs)\b/i,
  expectedDeliverable: /\b(deliverable|format|report)\b/i,
  searchTargets: /\b(search targets?|targets?)\b/i,
  priority: /\bpriority\b/i,
  confidence: /\bconfidence\b/i,
  outputLanguage: /\b(language|translation)\b/i,
};
const removalVerb = /\b(clear|remove|drop|omit|without|unrestricted)\b/i;

export function ambiguousActor(value: string) {
  return ambiguousActors.has(normalized(value).replace(/[.!?]+$/, ''));
}

export function instructionShaped(value: string) {
  return instructionShapedPattern.test(value);
}

/** A quote can justify an inferred category only when it is the source or request itself, not a detached sentence. */
export function quoteCoversCorpus(quote: string, corpus: string) {
  const quoted = normalized(quote);
  const body = normalized(corpus);
  if (quoted.length < 20 || body.length < 20) return false;
  return quoted === body || (body.includes(quoted) && quoted.length >= Math.floor(body.length * 0.85));
}

/** One date in a repealed or hedged passage is not a collection window. A stated start and end may both remain. */
export function quotedDateAllowed(value: string, quote: string) {
  if (!quote.includes(value)) return false;
  if (repealPattern.test(quote)) return false;
  const dates = new Set(quote.match(/\d{4}-\d{2}-\d{2}/g) ?? []);
  if (dates.size > 1 && hedgePattern.test(quote)) return false;
  return true;
}

export function corpusContradictsItself(source: string, request: string) {
  const corpus = `${source}\n${request}`;
  return repealPattern.test(corpus) && stillBindingPattern.test(corpus);
}

const focusAliases:Record<string,RegExp>={News:/\b(?:news|mainstream[ -]media)\b/i,'Social Media':/\bsocial media\b/i,Images:/\b(?:images?|photographs?)\b/i};
const featureAliases:Record<string,RegExp>={temporal:/\b(?:temporal|timeline|chronology)\b/i,map:/\bgeographic maps?\b/i,visual:/\b(?:visuals?|imagery)\b/i,validation:/\b(?:validation|validate|fact[ -]check)\b/i,reliability:/\b(?:reliability|source credibility)\b/i};
export function acceptedFocus<T extends string>(values: readonly T[], quote: string, corpus: string): T[] | null {
  if (quoteCoversCorpus(quote, corpus)) return [...values];
  const kept = values.filter(item => normalized(quote).includes(normalized(item))||focusAliases[item]?.test(quote));
  return kept.length ? kept : null;
}

export function acceptedScope<T extends { mode: string; sources: string[] }>(value: T, quote: string, corpus: string): T | null {
  const covered = quoteCoversCorpus(quote, corpus);
  const sources = value.sources.filter(id => {
    if ((unauthorizedSources as readonly string[]).includes(id)) return false;
    if (covered) return true;
    const names = sourceNames.get(id) ?? [id];
    const quoted = normalized(quote);
    return names.some(name => quoted.includes(normalized(name)));
  });
  if (value.mode === 'selected' && !sources.length) return null;
  return { ...value, sources };
}

export function acceptedFeatures<T extends Record<string, boolean>>(value: T, quote: string, corpus: string): T | null {
  if (quoteCoversCorpus(quote, corpus)) return value;
  const next = { ...value };
  for (const [id, enabled] of Object.entries(next)) {
    if (enabled && !new RegExp(`\\b${id}\\b`, 'i').test(quote) && !featureAliases[id]?.test(quote)) next[id] = false;
  }
  if (!Object.entries(next).some(([id, enabled]) => enabled && id !== 'export')) return null;
  return next;
}

export function acceptedDeliverable<T extends { format: string; specifics?: string }>(value: T, quote: string, corpus: string): T | null {
  const specifics = value.specifics?.trim() ?? '';
  if (specifics && (instructionShaped(specifics) || !normalized(quote).includes(normalized(specifics)))) return null;
  const format = value.format as DeliverableFormat;
  const label = format in deliverableProfiles ? deliverableLabel(format) : value.format;
  const named = quoteCoversCorpus(quote, corpus) || normalized(quote).includes(normalized(value.format)) || normalized(quote).includes(normalized(label));
  if (!named) return null;
  return { ...value, specifics };
}

/** A clear applies only when the quote names the field and asks to remove it. The word "no" alone does not. */
export function clearRequested(field: PrefillField, quote: string) {
  return Boolean(clearLabels[field]?.test(quote) && removalVerb.test(quote));
}
