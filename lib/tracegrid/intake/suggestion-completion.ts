import type { z } from 'zod';
import { unauthorizedSources } from '../agent-contracts';
import { deliverableFormats, deliverableLabel, type DeliverableFormat } from '../deliverables';
import { sourceIds, sourceScopeGroups, type SourceId } from '../source-governance';
import { coherentCue } from './coherence';
import { quotedQuestionCues, isCountryName } from './question-cues';
import type { sourceSuggestionsSchema } from './prefill-contracts';
import { ambiguousActor, quotedDateAllowed } from './suggestion-grounding';

type Suggestions = Partial<z.infer<typeof sourceSuggestionsSchema>>;
type Cue = { value?: string; quote?: string; origin?: string } | null | undefined;
type DescriptorSet = { who?: Cue; what?: Cue; where?: Cue; when?: Cue };
const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
const reportedSubject = /([A-Z][\p{L}0-9'’-]+(?:\s+[A-Z][\p{L}0-9'’-]+){0,4})\s+(?:reports|announces|published)\s+(?:(?:a|an|the)\s+)?([^.]{3,90}?)\s+in\s+([A-Z][\p{L}'’-]+(?:\s+[A-Z][\p{L}'’-]+){0,3})\b/u;
const taskSubject = /\b(?:compare|assess|determine|identify|find|review|summarize|investigate|examine|produce|prepare|write|draft)\s+(?:(?:a|an|the)\s+)?([^.]{3,80}?)(?:\s+for\s+(?:the\s+)?([A-Za-z][\p{L}0-9'’-]+(?:\s+[A-Za-z][\p{L}0-9'’-]+){0,4}))?(?:\s+in\s+([A-Z][\p{L}'’-]+(?:\s+[A-Z][\p{L}'’-]+){0,3}))?(?=\s+from\s+\d{4}|\s+and\b|\s+so\b|[.!?]|$)/iu;

const sourcePhrases: { id: SourceId; pattern: RegExp }[] = [
  { id: 'us-government', pattern: /\bu\.?s\.?\s+government(?:\s+releases)?\b/i },
  { id: 'foreign-government', pattern: /\bforeign\s+government(?:\s+releases)?\b/i },
  { id: 'academic', pattern: /\bacademic\s+journals?\b/i },
  { id: 'think-tanks', pattern: /\bthink\s+tanks?\b/i },
  { id: 'intelligence', pattern: /\bintelligence\s+reports?\b/i },
  { id: 'us-media', pattern: /\bu\.?s\.?\s+national\s+media\b/i },
  { id: 'foreign-media', pattern: /\bforeign\s+national\s+media\b/i },
  { id: 'us-local', pattern: /\bu\.?s\.?\s+local\s+media\b/i },
  { id: 'foreign-local', pattern: /\bforeign\s+local\s+media\b/i },
  { id: 'media-journals', pattern: /\b(?:media and industry journals|industry journals)\b/i },
  { id: 'facebook', pattern: /\bfacebook\b/i },
  { id: 'instagram', pattern: /\binstagram\b/i },
  { id: 'tiktok', pattern: /\btiktok\b/i },
  { id: 'youtube', pattern: /\byoutube\b/i },
  { id: 'linkedin', pattern: /\blinkedin\b/i },
  { id: 'reddit', pattern: /\breddit\b/i },
  { id: 'threads', pattern: /\bthreads\s+posts?\b/i },
  { id: 'bluesky', pattern: /\bbluesky\b/i },
  { id: 'mastodon', pattern: /\bmastodon\b/i },
  { id: 'pinterest', pattern: /\bpinterest\b/i },
  { id: 'twitch', pattern: /\btwitch\b/i },
  { id: 'snapchat', pattern: /\bsnapchat\b/i },
  { id: 'weibo', pattern: /\bweibo\b/i },
];

const publicSocialIds = sourceScopeGroups.flatMap(group => group.id === 'social' ? group.items.map(([id]) => id) : []).filter(id => !(unauthorizedSources as readonly string[]).includes(id));
const traditionalNewsIds = ['us-media', 'foreign-media', 'us-local', 'foreign-local', 'media-journals'] as const satisfies readonly SourceId[];
const genericSocial = /\bsocial(?:[\s-]*media|\s+(?:and|or)\s+traditional(?:\s+\w+){0,6}\s+media)\b/i;
const traditionalNews = /\b(?:traditional(?:\s+\w+){0,8}\s+(?:news|media|reporting|sources?)|mainstream[ -]media|news\s+(?:reports?|articles?|coverage|media|reporting))\b/i;
const focusCues: [RegExp, 'News' | 'Social Media' | 'Government' | 'Corporate' | 'Academic' | 'Documents' | 'Images'][] = [
  [genericSocial, 'Social Media'],
  [/\bgovernment\b/i, 'Government'],
  [/\b(?:corporate|company)\s+(?:records?|filings?|reports?)\b/i, 'Corporate'],
  [/\bacademic\b/i, 'Academic'],
  [traditionalNews, 'News'],
  [/\bdocuments?\s+(?:and\s+filings|filings?|records?|collection)\b/i, 'Documents'],
  [/\bimages?\b|\bphotographs?\b/i, 'Images'],
];

const featureCues: [RegExp, 'evidence' | 'discovery' | 'reliability' | 'validation' | 'attribution' | 'bias' | 'polarization' | 'temporal' | 'map' | 'regional' | 'signals' | 'visual' | 'risk' | 'recommendations'][] = [
  [/\bevidence\b/i, 'evidence'],
  [/\bdiscovery\b/i, 'discovery'],
  [/\breliability\b/i, 'reliability'],
  [/\bvalidation\b/i, 'validation'],
  [/\battribution\b/i, 'attribution'],
  [/\bbias\b/i, 'bias'],
  [/\bpolarization\b/i, 'polarization'],
  [/\btemporal\b|\btimeline\b|\bchronology\b/i, 'temporal'],
  [/\bgeographic\s+maps?\b/i, 'map'],
  [/\bregional\b/i, 'regional'],
  [/\bsignals\b/i, 'signals'],
  [/\bvisuals?\b|\bimagery\b/i, 'visual'],
  [/\brisk\b/i, 'risk'],
  [/\brecommendations?\b/i, 'recommendations'],
];

const languages = { english: 'en', spanish: 'es', french: 'fr', arabic: 'ar' } as const;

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

function usableCue(cue: Cue, origin: 'source' | 'request', corpus: string) {
  if (!cue || cue.origin !== origin || typeof cue.value !== 'string' || typeof cue.quote !== 'string') return;
  const value = clean(cue.value), quote = clean(cue.quote);
  const lower = clean(corpus).toLowerCase();
  const theater = value.toLowerCase() === `${quote.toLowerCase()} / global`;
  if (value.length < 3 || value.length > 120 || ambiguousActor(value) || !lower.includes(quote.toLowerCase()) || (!quote.toLowerCase().includes(value.toLowerCase()) && !theater) || !coherentCue(value)) return;
  return value;
}

function quotedCue(value: string, corpus: string) {
  const text = clean(value);
  if (text.length < 3 || text.length > 120 || ambiguousActor(text) || !coherentCue(text) || !corpus.toLowerCase().includes(text.toLowerCase())) return;
  return text;
}

/** A reported subject, or a quoted compare/assess request, can fill missing cues. Words must appear in the text. */
export function absorbReportedSubject(corpus: string, descriptors: DescriptorSet, origin: 'source' | 'request') {
  const text = clean(corpus);
  if(origin==='request'){
    const question=quotedQuestionCues(corpus);
    for(const key of ['who','what','where','when'] as const){
      const current=descriptors[key];
      if(!usableCue(current,origin,text)&&question[key])descriptors[key]=question[key];
      else if(key==='where'&&current?.value&&question.where?.value===`${current.value} / Global`)descriptors.where=question.where;
    }
  }
  const reported = text.match(reportedSubject);
  const task = reported ? null : text.match(taskSubject);
  const found = reported
    ? { who: clean(reported[1] ?? ''), what: clean(reported[2] ?? ''), where: clean(reported[3] ?? '') }
    : task
      ? { who: clean(task[2] ?? ''), what: clean(task[1] ?? ''), where: clean(task[3] ?? '') }
      : null;
  if (!found) return;
  for (const key of ['who', 'what', 'where'] as const) {
    if (usableCue(descriptors[key], origin, text)) continue;
    const value = quotedCue(found[key], text);
    if (!value) continue;
    descriptors[key] = { value, quote: value, origin };
  }
}

function realDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function boundedQuote(corpus: string) {
  const text = clean(corpus);
  return text.length >= 3 && text.length <= 1200 ? text : '';
}

/** Fill only still-empty suggestions from explicit wording. A lone publication date, a private channel, and source-asserted priority or confidence stay unset. */
export function completeSupportedIntake(corpus: string, suggestions: Suggestions, cues: DescriptorSet, origin: 'source' | 'request') {
  const text = clean(corpus);
  const quote = boundedQuote(text);
  if (!quote) return;
  const range = text.match(/(?:from|between)\s+(\d{4}-\d{2}-\d{2})\s+(?:to|and|through|until)\s+(\d{4}-\d{2}-\d{2})/i);
  if (range && !suggestions.startDate && !suggestions.endDate) {
    const start = range[1] ?? '', end = range[2] ?? '';
    const span = clean(range[0]);
    if (realDate(start) && realDate(end) && start <= end && quotedDateAllowed(start, text) && quotedDateAllowed(end, text)) {
      suggestions.startDate = { value: start, quote: span };
      suggestions.endDate = { value: end, quote: span };
      const value = `${start} to ${end}`;
      if (!cues.when && coherentCue(value)) cues.when = { value, quote: span, origin };
    }
  }
  if (!suggestions.timeZone) {
    const zones = [...text.matchAll(/\b(?:UTC|[A-Za-z]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?)\b/g)].map(item => item[0]).filter(zone => {
      try { new Intl.DateTimeFormat('en', { timeZone: zone }); return quote.includes(zone); } catch { return false; }
    });
    if (zones.length === 1) suggestions.timeZone = { value: zones[0]!, quote };
  }
  if (!suggestions.focus) {
    const focus = focusCues.filter(([pattern]) => pattern.test(text)).map(([, value]) => value);
    if (focus.length) suggestions.focus = { value: focus, quote };
  }
  if (!suggestions.sourceScope) {
    const named = sourcePhrases.filter(item => item.pattern.test(text) && !(unauthorizedSources as readonly string[]).includes(item.id)).map(item => item.id);
    const namedSocial = named.filter(id => (publicSocialIds as readonly string[]).includes(id));
    const sources = [...named];
    if (genericSocial.test(text) && !namedSocial.length) sources.push(...publicSocialIds);
    if (traditionalNews.test(text)) sources.push(...traditionalNewsIds);
    const unique = sourceIds.filter(id => sources.includes(id) && !(unauthorizedSources as readonly string[]).includes(id));
    if (unique.length) suggestions.sourceScope = { value: { mode: 'selected', sources: unique, explicit: false }, quote };
  }
  if (!suggestions.features) {
    const enabled = featureCues.filter(([pattern]) => pattern.test(text)).map(([, id]) => id);
    if (enabled.length) suggestions.features = { value: { export: true, ...Object.fromEntries(enabled.map(id => [id, true])) }, quote };
  }
  if (!suggestions.expectedDeliverable) {
    const named = [...deliverableFormats].filter(format => format !== 'General').sort((left, right) => deliverableLabel(right).length - deliverableLabel(left).length);
    const format = named.find(item => {
      const needles = [item, deliverableLabel(item).split('/')[0]?.trim() ?? item].filter(needle => needle.length >= 8);
      return needles.some(needle => text.toLowerCase().includes(needle.toLowerCase()));
    });
    if (format) suggestions.expectedDeliverable = { value: { format: format as DeliverableFormat, specifics: '' }, quote };
  }
  if (!suggestions.searchTargets) {
    const targets = ([['who', 'organization'], ['what', 'thing'], ['where', 'place']] as const).flatMap(([key, kind]) => {
      const spill = key === 'where' ? cues.where?.value?.match(/^(.+) \/ Global$/) : null;
      const value = spill ? quotedCue(spill[1] ?? '', text) : usableCue(cues[key], origin, text);
      // A country may be the political subject without being an organization.
      if(key==='who'&&value&&isCountryName(value))return [];
      return value ? [{ kind, value }] : [];
    });
    const unique = targets.filter((target, index) => targets.findIndex(other => other.kind === target.kind && other.value.toLowerCase() === target.value.toLowerCase()) === index);
    if (unique.length) suggestions.searchTargets = { value: unique, quote };
  }
  if (origin !== 'request') return;
  if (!suggestions.priority) {
    const priority = text.match(/\b(low|medium|high|critical)\s+priority\b/i);
    if (priority) {
      const value = `${priority[1]![0]!.toUpperCase()}${priority[1]!.slice(1).toLowerCase()}` as 'Low' | 'Medium' | 'High' | 'Critical';
      suggestions.priority = { value, quote: clean(priority[0]) };
    }
  }
  if (!suggestions.confidence) {
    const confidence = text.match(/\bconfidence(?:\s+threshold)?(?:\s+of)?\s+(\d{2,3})\s*%/i);
    const value = Number(confidence?.[1]);
    if (confidence && value >= 50 && value <= 100) suggestions.confidence = { value, quote: clean(confidence[0]) };
  }
  if (!suggestions.outputLanguage) {
    const language = text.match(/\btranslat(?:e|ion|ed|ing)\b[\s\S]{0,80}\b(english|spanish|french|arabic)\b/i);
    const code = language ? languages[language[1]!.toLowerCase() as keyof typeof languages] : undefined;
    if (language && code) suggestions.outputLanguage = { value: { mode: 'translated', language: code }, quote: clean(language[0]) };
  }
}
