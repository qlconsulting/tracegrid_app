import 'server-only';
import { renderWorkspaceBriefing, type RenderedReport, type ReportSource } from '@/lib/tracegrid/deliverable-export';
import { reportVisualSchema, validateFormattedReport, type ExpectedDeliverable, type FormattedReport, type ReportVisual } from '@/lib/tracegrid/deliverables';
import { APPEALS, CORE_AREAS, CULTURE_ASPECTS, CYBER_LAYERS, DECISION_TYPES, RECIPIENTS, delink, type FigureSection, type InformationDomainRequest, type InformationDomainResult, type InformationSource, type JudgmentBasis } from './contract';
import { sourceIdsIn } from './rounds';
import { UNKNOWN_ACCOUNT, accountOf, isPost, platformOf, socialTallies } from './social';

/*
 * The Information Domain Analysis in the TraceGrid Report Standard (owner direction and approval, 2026-10-14). The
 * analysis is laid out as a report tailored as General: What is happening, Why it matters, the analysis sections the
 * standard lets a report add, Recommendation and What happens next, then the method and every source. Every statement
 * carries its citation; nothing is cut for length. The locked renderer draws the frame on the server and the run issues
 * the result as a protected PDF; the browser never receives this markup. Every line, table row, figure and the summary
 * pass the standard's integrity checks before they are rendered: an amount the sources do not state in that form is
 * withheld in place and marked, anything else that fails is withheld, and the gaps say which.
 */

type Section = FormattedReport['sections'][number];
export type ReportDraft = Omit<InformationDomainResult, 'report'>;
/** Collection that would settle what is still open: a judgment's reads and searches, or a claim's confirming search, and what was already tried. */
export type OpenCollection = { subject: string; read: string[]; search: string[]; note?: string }[];

export const DELIVERABLE_NAME = 'Information Environment Assessment';
const GENERAL: ExpectedDeliverable = { format: 'General', specifics: '' };
const LEVEL = { low: 'Low', moderate: 'Moderate', high: 'High' } as const;
const RANK = { low: 0, moderate: 1, high: 2 } as const;
const BASIS: Record<JudgmentBasis, string> = {
  met: 'rests on sources read in full',
  exhausted: 'below high because every available and attainable source was read or searched',
  ceiling: 'below high because a run limit stopped further reading',
  incomplete: 'below high because a later reading round did not complete',
  audited: 'below high because the sources it cites do not support all of it',
  claim: 'below high because it is given as the claim under examination, not as fact',
};
const CHECKED = { corroborated: 'corroborated', contradicted: 'contradicted', unverified: 'unverified', 'not-checked': 'not checked' } as const;
const CLAIM_LABEL = { unconfirmed: 'Unconfirmed — speculative', confirmed: 'Confirmed', contradicted: 'Refuted' } as const;
/** Satisfies the standard's rule for quantities that one source states. */
const SOURCE_REPORTED = 'Quantities in this section are source-reported and not independently verified.';
/** Stands in for an amount the collected sources do not state in that form. */
export const WITHHELD_AMOUNT = '(amount withheld: not stated this way in the collected sources)';
/** Said of anything that rests only on social posts: circumstantial until something else confirms it. */
export const SOCIAL_ONLY = 'Seen only in social posts; unconfirmed.';
/** Stands in the Method and coverage section until the checks have run; see informationDomainReport. */
const CORE_AREAS_LINE = '**Core areas:** (set after the checks)';
/** The longest section text a chart may sit beside; beside longer text it would squeeze the text to half the page. */
const ASIDE_TEXT = 900;
/**
 * GRIDICON's handoff notice as a reader reads it: the internal agents it names (a12, a6) become the analytic judgment
 * they stand for. The notice itself is unchanged for the agents it travels with.
 */
export const readerNotice = (notice: string) => notice.replace(/\ba\d{1,2}\s+or\s+a\d{1,2}\s+judgment\b/gi, 'analytic judgment').replace(/\ba\d{1,2}\b/g, 'the analyst');
/** Said of reporting none of whose sources was read in full. */
export const HEADLINES_ONLY = 'From headlines and snippets only; none of its sources was read in full.';

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…' };
/** HTML character references a page left in its title or snippet (&#8211;, &#x2019;, &amp;), as the characters they stand for. */
export const decodeEntities = (value: string) => value.replace(/&(#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z]{2,8});/g, (match, code: string) => {
  if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? match;
  const point = /^#[xX]/.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
  return point > 0 && point <= 0x10ffff && (point < 0xd800 || point > 0xdfff) ? String.fromCodePoint(point) : match;
});
/** The Windows-1252 characters that stand for bytes 0x80–0x9F when UTF-8 is read as that code page (€ for 0x80, ™ for 0x99). */
const CP1252 = new Map([...'€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'].map((char, index) => [char, 0x80 + index]));
const CONTINUATION = '[\\u0080-\\u00bf€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]';
/** The common mis-decodings of UTF-8 in English pages: â€™ and its kin for punctuation, Ã© for accented letters, Â  for a space. */
const MOJIBAKE = new RegExp(`â${CONTINUATION}{2}|[ÂÃ]${CONTINUATION}`, 'g');
/** A page title read in the wrong character set ("Iranâ€™s") as it was written ("Iran’s"); anything that does not decode stays. */
export const repairMojibake = (value: string) => value.replace(MOJIBAKE, match => {
  const bytes = [...match].map(char => char.charCodeAt(0) < 0x100 ? char.charCodeAt(0) : CP1252.get(char) ?? -1);
  if (bytes.some(byte => byte < 0)) return match;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes)); } catch { return match; }
});
/** Model prose as one report line: no line breaks, no brackets the renderer would read as citations, no stray emphasis. */
export const line = (value?: string | null) => repairMojibake(decodeEntities(value ?? '')).replace(/\s*\n+\s*/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').replace(/\*{2,}/g, '').replace(/[ \t]{2,}/g, ' ').trim();
/**
 * A collected page's headline or snippet as plain words, for a table cell: no markdown, links, percent-encoded
 * addresses or tags, and cut at a word with an ellipsis rather than mid-word.
 */
export function plainExcerpt(value: string, max = 220) {
  const text = line(decodeEntities(value)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\bhttps?:\/\/\S+/gi, ' ')
    .replace(/\S*(?:%[0-9a-fA-F]{2}){2,}\S*/g, ' ')
    .replace(/<[^<>]{1,200}>/g, ' ')
    .replace(/(^|\s)#{1,6}(?=\s)/g, '$1')
    .replace(/[*_`~]{2,}|(?<=\s|^)[*_](?=\S)|(?<=\S)[*_](?=\s|$)/g, '')
    .replace(/\s+[—–-]{1,3}\s+(?=[—–-]|$)/g, ' '));
  if (text.length <= max) return text;
  const cut = text.slice(0, max), space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.—–(-]+$/, '')}…`;
}
/** A line with every link reduced to its host, for text built before links were removed. */
const plain = (value?: string | null) => line(delink(value ?? ''));
const paragraphs = (value?: string | null) => (value ?? '').split(/\n\s*\n/).map(line).filter(Boolean);
/**
 * Citations as adjacent brackets of at most 100 IDs, each well inside the 2,400 characters the renderer reads as one
 * citation. Adjacent brackets print as one list, which wraps between citations; the renderer also gives a word too long
 * for its table column places to break, so the analysis adds no marks of its own.
 */
const citeList = (ids: readonly string[]) => {
  const unique = [...new Set(ids)], groups: string[] = [];
  for (let at = 0; at < unique.length; at += 100) groups.push(`[${unique.slice(at, at + 100).join(', ')}]`);
  return groups.join('');
};
const cite = (ids: readonly string[]) => ids.length ? ` ${citeList(ids)}` : '';
const sentence = (value: string) => value && !/[.!?…:;)"”]$/.test(value) ? `${value}.` : value;
const join = (values: readonly (string | undefined)[]) => values.map(value => line(value)).filter(Boolean).join(', ');
const stamp = (value?: string | null) => { if (!value) return 'undated'; const date = new Date(value); return Number.isNaN(date.getTime()) ? line(value) : `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`; };
const day = (value?: string | null) => { if (!value) return 'undated'; const date = new Date(value); return Number.isNaN(date.getTime()) ? line(value) : date.toISOString().slice(0, 10); };
const normal = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "an X post", "an Instagram post", "a Telegram post". */
const an = (word: string) => `${/^(?:X\b|[AEIOU])/i.test(word) ? 'an' : 'a'} ${word}`;
/** Who an image comes from: the platform and account of a post, or the outlet. */
const imageOrigin = (source: InformationSource) => isPost(source) ? `${an(platformOf(source))} post by ${line(accountOf(source))}` : line(accountOf(source));
/** A short quotation of a line, for the gaps. */
const excerpt = (value: string) => { const text = value.replace(/^\s*-\s*/, '').replace(/\*{2,}/g, '').replace(/\s+/g, ' ').trim(); return text.length > 110 ? `${text.slice(0, 109)}…` : text; };

type Built = { report: FormattedReport; sources: ReportSource[]; gaps: string[]; withheld: number };

/**
 * What a reader needs about a source in the sources and reporting notes: whether its full text was read, and whether
 * the analyst named it. How a source was fetched, by which collector or provider, in which round, and whether a fetch
 * failed is run mechanics and never appears in a report (owner direction, 2026-10-15); the run keeps it for the Mission
 * Conductor.
 */
export function sourceStatus(source: InformationSource): string {
  const how = source.read === 'full' ? 'Read in full'
    : isPost(source) ? `${platformOf(source)} post`
    : source.conduit === 'reference-directory' ? 'Official country document' : 'Headline and snippet';
  return [how, source.provider === 'named by analyst' ? 'named by you' : source.conduit === 'reference-directory' ? 'TraceGrid country reference' : ''].filter(Boolean).join(' · ');
}

/* ---------- amounts, markings and figure numbers ---------- */

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
/** Whether a number is stated in the text, as a whole number (12 is not in 2012 or 1.25). */
function stated(value: string, corpus: string) {
  return [...new Set([value, value.replace(/,/g, '')])].some(form => new RegExp(`(?<![\\d.,])${escapeRegex(form)}(?![\\d]|[.,]\\d)`).test(corpus));
}
/**
 * Whether any number in these texts is not stated in the corpus. A date or time written exactly as a cited source's
 * publication time (2026-10-14, 06:00 or both) counts as stated; nothing else does, so a count never passes because it
 * equals a day, a month or a year.
 */
const unstated = (texts: readonly (string | undefined)[], corpus: string, stamps: readonly string[] = []) => texts.some(text => {
  let rest = text ?? '';
  for (const stamp of stamps) rest = rest.split(stamp).join(' ');
  return [...rest.matchAll(NUMBER)].some(match => !stated(match[0], corpus));
});
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/**
 * How a cited source's publication time can appear in a figure: its day and minute (UTC), together or apart, and its day
 * written out ("September 20", "20 September 2026", "Sep 20, 2026"), longest first. A date is a date, not a figure to withhold.
 */
function stampsOf(sources: readonly InformationSource[]) {
  const forms = new Set<string>();
  for (const source of sources) {
    const at = source.publishedAt ? new Date(source.publishedAt) : null;
    if (!at || Number.isNaN(at.getTime())) continue;
    const iso = at.toISOString(), date = iso.slice(0, 10), minute = iso.slice(11, 16);
    for (const form of [`${date} ${minute}`, `${date}T${minute}`, date, minute]) forms.add(form);
    const year = at.getUTCFullYear(), dayOf = at.getUTCDate(), month = MONTHS[at.getUTCMonth()];
    for (const name of [month, month.slice(0, 3)]) {
      for (const form of [`${name} ${dayOf}, ${year}`, `${name} ${dayOf} ${year}`, `${dayOf} ${name} ${year}`, `${name} ${dayOf}`, `${dayOf} ${name}`]) forms.add(form);
    }
  }
  return [...forms].sort((a, b) => b.length - a.length);
}
const AMOUNT = /[$€£¥]\s?\d[\d,]*(?:\.\d+)?(?:\s*(?:k|m|bn?|thousand|million|billion|trillion)\b)?|\b\d[\d,]*(?:\.\d+)?\s*(?:%|per\s?cent\b|percent\b|thousand\b|million\b|billion\b|trillion\b|patients\b|people\b|dead\b|killed\b|injured\b|wounded\b|casualties\b|deaths\b)/gi;
const MARKING = /\b(?:TOP\s+SECRET|TS\/SCI|NOFORN)\b/gi;
/** A line with each amount, marking and certainty claim the collected sources do not state in that form withheld in place. */
function redact(text: string, corpus: string) {
  const lower = corpus.toLowerCase(), known = (match: string) => lower.includes(match.toLowerCase());
  return text.replace(AMOUNT, match => known(match) ? match : WITHHELD_AMOUNT)
    .replace(MARKING, match => known(match) ? match : '(marking withheld)')
    .replace(/\b(?:authorized immediate|were cured)\b/gi, match => known(match) ? match : '(wording withheld)');
}
/**
 * A figure with the words around its numbers (title, caption, label, text, column names, bar, category, series and
 * item wording) redacted in place; the numbers it charts and a table's rows are left to their own checks.
 */
function redactWords(visual: ReportVisual, corpus: string): ReportVisual {
  const words = (value?: string) => value === undefined ? undefined : redact(value, corpus);
  const next: ReportVisual = { ...visual };
  for (const key of ['title', 'label', 'text', 'caption'] as const) if (visual[key] !== undefined) next[key] = words(visual[key]);
  if (visual.columns) next.columns = visual.columns.map(column => redact(column, corpus));
  if (visual.bars) next.bars = visual.bars.map(bar => ({ ...bar, label: redact(bar.label, corpus) }));
  if (visual.categories) next.categories = visual.categories.map(category => redact(category, corpus));
  if (visual.series) next.series = visual.series.map(series => ({ ...series, name: redact(series.name, corpus) }));
  if (visual.items) next.items = visual.items.map(item => ({ ...item, ...Object.fromEntries((['label', 'value', 'date', 'text'] as const).flatMap(key => item[key] === undefined ? [] : [[key, redact(item[key]!, corpus)]])) }));
  return next;
}

/** The analyst's proposed figures that pass the standard: a valid visual citing collected sources, every number stated in them. */
export function checkedFigures(figures: readonly ModelFigure[], sources: readonly InformationSource[], texts: ReadonlyMap<string, string>, includeImages: boolean) {
  const byId = new Map(sources.map(source => [source.id, source]));
  const kept: { section: FigureSection; visual: ReportVisual }[] = [];
  let dropped = 0;
  for (const figure of figures) {
    const ids = sourceIdsIn(figure.sourceIds ?? []).filter(id => byId.has(id));
    let visual: Record<string, unknown> | null = null, corpus = '';
    if (figure.type === 'image') {
      const id = sourceIdsIn([figure.imageId ?? '']).find(found => byId.has(found)) ?? ids[0];
      const source = id ? byId.get(id) : undefined;
      // The analyst cannot see the image: the caption says whose it is and that it is unverified, then what the source says.
      if (includeImages && source?.imageUrl && figure.caption) {
        corpus = sourceText(source, texts);
        visual = { type: 'image', evidenceId: id, caption: `Unverified image from ${imageOrigin(source)}${source.publishedAt ? `, ${day(source.publishedAt)}` : ''}. ${line(figure.caption)}`, ...(figure.title ? { title: line(figure.title) } : {}) };
      }
    } else if (ids.length) {
      const cited = ids.map(id => byId.get(id)!), stamps = stampsOf(cited);
      // Every number must be stated in the very sources the figure cites. A table cell or timeline entry may also give a
      // date or time exactly as a cited source was published; chart values never pass on a publication date.
      corpus = cited.map(source => sourceText(source, texts)).join('\n');
      const pick = <T>(value: T | undefined) => value === undefined || (Array.isArray(value) && !value.length) ? undefined : value;
      const rows = figure.rows?.map(row => row.map(cell => line(cell))).filter(row => !unstated(row, corpus, stamps));
      const items = figure.items?.map(item => Object.fromEntries(Object.entries({ label: item.label && line(item.label), value: item.value && line(item.value), date: item.date && line(item.date), text: item.text && line(item.text) }).filter(([, value]) => value)) as Record<string, string>)
        .filter(item => !unstated([item.label, item.value, item.date, item.text], corpus, figure.type === 'timeline' ? stamps : []));
      const caption = figure.caption ? line(figure.caption) : undefined;
      visual = Object.fromEntries(Object.entries({
        type: figure.type, title: figure.title ? line(figure.title) : undefined, unit: figure.unit,
        caption: cited.every(isPost) ? [SOCIAL_ONLY, caption].filter(Boolean).join(' ') : caption,
        bars: pick(figure.bars?.map(bar => ({ label: line(bar.label), value: bar.value }))), categories: pick(figure.categories?.map(line)),
        series: pick(figure.series?.map(series => ({ name: line(series.name), values: series.values }))),
        items: pick(items), columns: pick(figure.columns?.map(line)), rows: pick(rows), evidenceIds: ids,
      }).filter(([, value]) => value !== undefined));
    }
    const parsed = visual ? reportVisualSchema.safeParse(visual) : null;
    const evidenceIds = ids.length ? ids : [String(visual?.evidenceId)];
    const passes = (content: string) => parsed?.success && sectionPasses({ title: 'Figure', content, evidenceIds, visuals: [parsed.data] }, new Set(byId.keys()), corpus);
    if (parsed?.success && (passes('.') || passes(SOURCE_REPORTED))) kept.push({ section: figure.section ?? 'situation', visual: parsed.data });
    else dropped++;
  }
  return { kept, dropped };
}
export type ModelFigure = { section?: FigureSection; type?: 'bar' | 'line' | 'metrics' | 'timeline' | 'table' | 'image'; title?: string; caption?: string; unit?: string; bars?: { label?: string; value?: number }[]; categories?: string[]; series?: { name?: string; values?: number[] }[]; items?: { label?: string; value?: string; date?: string; text?: string }[]; columns?: string[]; rows?: string[][]; sourceIds?: string[]; imageId?: string };

const sourceText = (source: InformationSource, texts: ReadonlyMap<string, string>) => [source.title, source.publisher, source.snippet ?? '', texts.get(source.id) ?? ''].join('\n');

/* ---------- figures in entries: stated in the sources each entry cites ---------- */

/** Stands in for a figure an entry's own sources do not state. */
export const FIGURE_WITHHELD = '(figure withheld)';
/** A figure in text: a number with its currency, ordinal or magnitude. Not a number inside a word or a name (4G, G7, F-16's "F"). */
const FIGURE = /(?<![\p{L}\p{N}.,])(?:[$€£¥]\s?)?\d[\d,]*(?:\.\d+)?(?:st|nd|rd|th)?(?:\s?(?:%|per\s?cent\b|percent\b|thousand\b|million\b|billion\b|trillion\b|bn\b))?(?![\p{L}\p{N}])/giu;
type Evidence = { corpus: string; stamps: string[]; years: ReadonlySet<string> };
/** Whether every number in a figure is stated in the evidence, or is the year a cited source was published. */
const figureStated = (figure: string, evidence: Evidence) => [...figure.matchAll(NUMBER)].every(match => stated(match[0], evidence.corpus) || evidence.years.has(match[0]));
/** The text with each figure its evidence does not state withheld in place; a date or time as a cited source was published counts as stated. */
function withheldFigures(text: string, evidence: Evidence) {
  const inStamp: [number, number][] = [];
  for (const stamp of evidence.stamps) for (let at = text.indexOf(stamp); at >= 0; at = text.indexOf(stamp, at + 1)) inStamp.push([at, at + stamp.length]);
  return text.replace(FIGURE, (match: string, offset: number) => inStamp.some(([start, end]) => offset >= start && offset + match.length <= end) || figureStated(match, evidence) ? match : FIGURE_WITHHELD);
}
type FigureEntry = Record<string, unknown> & { support?: 'reporting' | 'expert-context'; sourceUrls?: string[]; confidence?: string; verification?: { status?: string; sourceUrls?: string[] } };
type FigureLists = Pick<ReportDraft, 'bottomLine' | 'subEnvironments' | 'culture' | 'relations' | 'symbols' | 'narratives' | 'actors' | 'channels' | 'audiences' | 'cyber' | 'indicators' | 'claims' | 'countryContext'>;
/**
 * Every figure an entry states must be stated in the sources that entry cites (owner direction, 2026-10-14: accuracy
 * comes before depth). A figure they do not state is withheld in place; a measure or a dated event whose own figure or
 * date is not stated is left out, since nothing of it would remain. Expert context is checked against the sources that
 * corroborated it, and is low confidence when they do not state its figures. Country context is checked against the
 * assessments it cites. Proposals (audience lines, recommendations) set targets rather than state facts, and are not
 * checked. Returns what was withheld or left out, for the report's gaps.
 */
export function checkStatedFigures(result: FigureLists, sources: readonly InformationSource[], texts: ReadonlyMap<string, string>, references: ReadonlyMap<string, string> = new Map()) {
  const byUrl = new Map(sources.map(source => [source.url, source]));
  const evidenceOf = (urls: readonly string[] = []): Evidence => {
    const cited = urls.flatMap(url => byUrl.get(url) ?? []);
    return { corpus: cited.map(source => sourceText(source, texts)).join('\n'), stamps: stampsOf(cited), years: new Set(cited.flatMap(source => source.publishedAt ? [new Date(source.publishedAt).toISOString().slice(0, 4)] : [])) };
  };
  const redacted: string[] = [], dropped: string[] = [];
  let lowered = 0;
  const fix = (value: unknown, evidence: Evidence): unknown => typeof value === 'string' ? withheldFigures(value, evidence) : Array.isArray(value) ? value.map(item => fix(item, evidence)) : value;
  /** Checks one entry's fields; false when a field that must stand whole (a measure's value, an event's date) does not. */
  const check = (entry: FigureEntry, fields: readonly string[], label: string, whole: readonly string[] = [], evidence = evidenceOf(entry.sourceUrls)) => {
    if (entry.support === 'expert-context') {
      if (entry.verification?.status !== 'corroborated') return true;
      const support = evidenceOf(entry.verification.sourceUrls);
      if (fields.some(field => JSON.stringify(fix(entry[field], support)) !== JSON.stringify(entry[field])) && entry.confidence !== 'low') { entry.confidence = 'low'; lowered++; }
      return true;
    }
    const before = fields.map(field => JSON.stringify(entry[field]));
    if (whole.some(field => JSON.stringify(fix(entry[field], evidence)) !== JSON.stringify(entry[field]))) { dropped.push(`${label}: “${excerpt(fields.map(field => fix(entry[field], evidence)).filter(value => typeof value === 'string').join(' · '))}”`); return false; }
    for (const field of fields) entry[field] = fix(entry[field], evidence);
    if (fields.some((field, index) => JSON.stringify(entry[field]) !== before[index])) redacted.push(`${label}: “${excerpt(fields.map(field => entry[field]).filter(value => typeof value === 'string').join(' · '))}”`);
    return true;
  };
  const each = (list: FigureEntry[], fields: readonly string[], label: string) => { for (const entry of list) check(entry, fields, label); };
  each(result.bottomLine as FigureEntry[], ['judgment', 'rationale'], 'Bottom line');
  each(result.subEnvironments as FigureEntry[], ['name', 'description'], 'Information sub-environments');
  each(result.culture as FigureEntry[], ['finding', 'implication'], 'Cultural overview');
  result.relations = (result.relations as FigureEntry[]).filter(entry => check(entry, ['date', 'event'], 'Relations with the United States', ['date'])) as typeof result.relations;
  each(result.symbols as FigureEntry[], ['symbol', 'meaning', 'use'], 'Symbolism');
  each(result.narratives as FigureEntry[], ['title', 'claim', 'themes', 'vehicles', 'targetAudiences', 'counterNarratives'], 'Narratives');
  each(result.actors as FigureEntry[], ['name', 'role', 'authority', 'alignment'], 'Actors');
  each(result.channels.reception as FigureEntry[], ['factor', 'effect'], 'Religion and worldview');
  each(result.channels.control as FigureEntry[], ['mechanism', 'description'], 'Media ecosystem');
  each(result.channels.outlets as FigureEntry[], ['name', 'platform', 'owner', 'alignment', 'reach', 'audience', 'language'], 'Outlets');
  result.channels.measures = (result.channels.measures as FigureEntry[]).filter(entry => check(entry, ['measure', 'value', 'asOf'], 'Measures', ['value', 'asOf'])) as typeof result.channels.measures;
  each(result.audiences as FigureEntry[], ['name', 'traits', 'access', 'attitudes', 'vulnerabilities', 'influencers'], 'Target audience analysis');
  each(result.cyber as FigureEntry[], ['description'], 'Cyber');
  each(result.indicators as FigureEntry[], ['label', 'detail'], 'Information integrity');
  // A claim's figures must be stated by its sightings or by what settled or checked it.
  for (const claim of result.claims as FigureEntry[]) check(claim, ['claim', 'attribution', 'rationale'], 'Circulating claims', [], evidenceOf([...(claim.sourceUrls ?? []), ...((claim.resolvedBy as string[] | undefined) ?? []), ...(claim.verification?.sourceUrls ?? [])]));
  // Country context states the assessments it cites.
  for (const entry of result.countryContext as (FigureEntry & { references?: { id: string }[] })[])
    check(entry, ['insight', 'relevance'], 'Country context', [], { corpus: (entry.references ?? []).map(reference => references.get(reference.id) ?? '').join('\n'), stamps: [], years: new Set<string>() });
  return { redacted, dropped, lowered };
}

/* ---------- the standard's integrity checks, applied to each section ---------- */

function proxy(section: Section, anyId: string): Section[] {
  const filler = (title: string): Section => ({ title, content: '.', evidenceIds: [anyId] });
  const own = { ...section, evidenceIds: section.evidenceIds.length ? section.evidenceIds : [anyId] };
  if (normal(section.title) === 'what is happening') return [own, filler('Why it matters')];
  if (normal(section.title) === 'why it matters') return [filler('What is happening'), own];
  return [filler('What is happening'), filler('Why it matters'), own];
}
function sectionPasses(section: Section, ids: ReadonlySet<string>, corpus: string, header: Partial<FormattedReport> = {}): boolean {
  const anyId = [...ids][0];
  if (!anyId) return false;
  try { validateFormattedReport(GENERAL, { format: 'General', ...header, sections: proxy(section, anyId) }, new Set(ids), corpus); return true; } catch { return false; }
}
type Enforced = { section: Section | null; withheld: string[]; redacted: string[] };
/**
 * A section as the standard accepts it: as written; with the source-reported note its quantities need; or line by line
 * and figure by figure, each kept, kept with an unstated amount withheld in place, or withheld (a table loses only its
 * failing rows). Returns null when nothing in a non-essential section passes.
 */
function enforce(section: Section, ids: ReadonlySet<string>, corpus: string, essential: boolean): Enforced {
  if (sectionPasses(section, ids, corpus)) return { section, withheld: [], redacted: [] };
  const noted = { ...section, content: `${section.content}\n${SOURCE_REPORTED}` };
  if (sectionPasses(noted, ids, corpus)) return { section: noted, withheld: [], redacted: [] };
  const withheld: string[] = [], redacted: string[] = [];
  const passes = (content: string, visuals: ReportVisual[] = []) => sectionPasses({ ...section, content, visuals }, ids, corpus) || sectionPasses({ ...section, content: `${content}\n${SOURCE_REPORTED}`, visuals }, ids, corpus);
  const visuals = (section.visuals ?? []).flatMap((original): ReportVisual[] => {
    if (passes('.', [original])) return [original];
    // The words around the numbers keep their place with an unstated amount withheld, as a line does.
    const visual = redactWords(original, corpus), reworded = JSON.stringify(visual) !== JSON.stringify(original);
    const label = `${section.title}${visual.title ? `, “${excerpt(visual.title)}”` : ''}`, kind = visual.type === 'table' ? 'table' : visual.type === 'image' ? 'image' : 'figure';
    const wording = reworded ? [`${label}: the ${kind}'s wording`] : [];
    if (reworded && passes('.', [visual])) { redacted.push(...wording); return [visual]; }
    if (visual.type === 'table' && visual.rows?.length) {
      // A table keeps every row that passes, with an unstated amount withheld in place where that is enough.
      const rowsWithheld: string[] = [], rowsRedacted: string[] = [];
      const rows = visual.rows.flatMap(row => {
        if (passes('.', [{ ...visual, rows: [row] }])) return [row];
        const cleaned = row.map(cell => redact(cell, corpus));
        if (cleaned.some((cell, index) => cell !== row[index]) && passes('.', [{ ...visual, rows: [cleaned] }])) { rowsRedacted.push(`${label}: “${excerpt(cleaned.join(' · '))}”`); return [cleaned]; }
        rowsWithheld.push(`${label}: the row “${excerpt(redact(row.join(' · '), corpus))}”`);
        return [];
      });
      if (rows.length && passes('.', [{ ...visual, rows }])) { withheld.push(...rowsWithheld); redacted.push(...wording, ...rowsRedacted); return [{ ...visual, rows }]; }
    }
    withheld.push(`${label}: the ${kind}`);
    return [];
  });
  const lines = section.content.split('\n').flatMap(text => {
    if (!text.trim() || passes(text)) return [text];
    const cleaned = redact(text, corpus);
    if (cleaned !== text && passes(cleaned)) { redacted.push(`${section.title}: “${excerpt(cleaned)}”`); return [cleaned]; }
    withheld.push(`${section.title}: “${excerpt(cleaned)}”`);
    return [];
  });
  let content = lines.join('\n').trim();
  if (content && !sectionPasses({ ...section, content, visuals }, ids, corpus)) content = `${content}\n${SOURCE_REPORTED}`;
  if (!content && !visuals.length && !essential) return { section: null, withheld, redacted };
  const result = { ...section, content: content || 'No entry here passed the TraceGrid Report Standard\'s integrity checks; see the gaps and limitations.', visuals };
  // Lines and figures that pass one by one should pass together; if not, only the text stands.
  if (sectionPasses(result, ids, corpus) || !visuals.length) return { section: result, withheld, redacted };
  for (const visual of visuals) withheld.push(`${section.title}: the ${visual.title ? `“${excerpt(visual.title)}” ` : ''}${visual.type}`);
  return { section: { ...result, visuals: [] }, withheld, redacted };
}

/* ---------- sections ---------- */

type Cited = { support?: 'reporting' | 'expert-context'; sourceUrls?: string[]; confidence?: keyof typeof LEVEL; verification?: { status?: keyof typeof CHECKED; note?: string; sourceUrls?: string[] } };
const ASPECT: Record<(typeof CULTURE_ASPECTS)[number], string> = { population: 'Population', 'ethnic groups': 'Ethnic groups', languages: 'Languages', politics: 'Politics', infrastructure: 'Infrastructure', economy: 'Economy', other: 'Other factors' };
const LAYER: Record<(typeof CYBER_LAYERS)[number], string> = { identity: 'Identity', persona: 'Persona', logical: 'Logical', physical: 'Physical', geographic: 'Geographic' };
const APPEAL: Record<(typeof APPEALS)[number], string> = { pathos: 'Pathos (emotion)', logos: 'Logos (reason)', ethos: 'Ethos (credibility)' };
/**
 * Official and government web domains: national government and military sites, the second-level official domains
 * countries use (gov.uk, gouv.fr, gob.mx, go.jp, govt.nz, gv.at, admin.ch, gc.ca, gub.uy, nic.in), intergovernmental
 * bodies (.int, the UN system, the EU, the IMF, the World Bank, the OSCE) and government sites outside those patterns.
 */
const OFFICIAL_HOST = new RegExp([
  '(?:^|\\.)(?:gov|mil)(?:\\.[a-z]{2})?$', '(?:^|\\.)gov\\.(?:scot|wales)$', '\\.(?:gouv|gob|govt|mil)\\.[a-z]{2}$', '\\.go\\.(?:jp|kr|id|th|ke|tz|ug|cr|ci|bj|cd|pk)$',
  '(?:^|\\.)(?:gv\\.at|admin\\.ch|gc\\.ca|gub\\.uy|nic\\.in)$', '\\.int$',
  '(?:^|\\.)(?:europa\\.eu|un\\.org|unhcr\\.org|unicef\\.org|undp\\.org|wfp\\.org|imf\\.org|worldbank\\.org|osce\\.org)$',
  '(?:^|\\.)(?:kremlin\\.ru|government\\.ru|mid\\.ru|canada\\.ca|bundesregierung\\.de|auswaertiges-amt\\.de|elysee\\.fr)$',
].join('|'));
/** An official or government release: an official country document, or anything published on an official domain. */
export function isOfficial(source: InformationSource) {
  if (source.conduit === 'reference-directory') return true;
  try { return !isPost(source) && OFFICIAL_HOST.test(new URL(source.url).hostname.toLowerCase()); } catch { return false; }
}

/**
 * The Information Domain Analysis as a TraceGrid Report Standard report, with its sources and the frame's gaps and
 * limitations. Pure: the renderer and the PDF are applied by the caller.
 */
export function informationDomainReport(input: { result: ReportDraft; request: InformationDomainRequest; texts: ReadonlyMap<string, string>; open: OpenCollection }): Built {
  const { result, request, texts } = input;
  const byUrl = new Map(result.sources.map(source => [source.url, source]));
  const byId = new Map(result.sources.map(source => [source.id, source]));
  const idsOf = (urls?: readonly string[]) => [...new Set((urls ?? []).flatMap(url => byUrl.get(url)?.id ?? []))];
  /** Reporting that rests only on social posts is circumstantial, wherever it appears. */
  const socialOnly = (entry: Cited) => { const cited = idsOf(entry.sourceUrls).map(id => byId.get(id)!); return entry.support !== 'expert-context' && cited.length > 0 && cited.every(isPost); };
  /** Reporting that rests on news and web sources none of which was read in full: headlines and snippets only. */
  const headlinesOnly = (entry: Cited) => { const cited = idsOf(entry.sourceUrls).map(id => byId.get(id)!); return entry.support !== 'expert-context' && cited.length > 0 && !cited.every(isPost) && !cited.some(source => source.read === 'full'); };
  const entryIds = (entry: Cited) => [...idsOf(entry.sourceUrls), ...idsOf(entry.verification?.sourceUrls)];
  /**
   * A source the analyst named by its id in prose ("S11 states") becomes its citation when the entry cites it, and plain
   * words when it does not; text that only looks like an id ("S300") is left as written.
   */
  const linked = (text: string, own: readonly string[]) => text.replace(/\(?\bS(\d{1,3})\b\)?/g, (match, digits: string) => !byId.has(`S${digits}`) ? match : own.includes(`S${digits}`) ? `[S${digits}]` : 'another collected source');
  /** An entry's citations, and for expert context what the check found. */
  const support = (entry: Cited) => {
    const check = entry.support === 'expert-context'
      ? ` Analyst expert context, not collected reporting; check ${CHECKED[entry.verification?.status ?? 'not-checked']}${entry.verification?.note ? `: ${sentence(linked(line(entry.verification.note), entryIds(entry)))}` : '.'}${cite(idsOf(entry.verification?.sourceUrls))}`
      : '';
    return `${check}${socialOnly(entry) ? ` ${SOCIAL_ONLY}` : headlinesOnly(entry) ? ` ${HEADLINES_ONLY}` : ''}${cite(idsOf(entry.sourceUrls))}`;
  };
  /** The confidence TraceGrid allowed the entry. */
  const level = (entry: Cited) => entry.confidence ? ` ${LEVEL[entry.confidence]} confidence.` : '';
  const levelCell = (entry: Cited) => entry.confidence ? LEVEL[entry.confidence] : '—';
  /** An entry's support in a table cell: expert context and its check, a social-only or headlines-only note, citations. */
  const sourcesCell = (entry: Cited) => [entry.support === 'expert-context' ? `Expert context, check ${CHECKED[entry.verification?.status ?? 'not-checked']}${cite(idsOf(entry.verification?.sourceUrls))}` : '', socialOnly(entry) ? SOCIAL_ONLY : headlinesOnly(entry) ? HEADLINES_ONLY : '', cite(idsOf(entry.sourceUrls)).trim()].filter(Boolean).join(' ') || '—';
  const cell = (value?: string) => line(value) || '—';

  // Country reference cells cited by Country context: their own ids (C1 …), with the assessment's public source when it has one.
  const references = new Map<string, ReportSource>();
  for (const entry of result.countryContext) for (const reference of entry.references) if (!references.has(reference.id)) references.set(reference.id, {
    id: reference.id, url: reference.sourceUrl, publisher: 'TraceGrid country reference', date: reference.asOf,
    title: `${result.pmesii.countries.join(', ') || 'Country'} PMESII: ${reference.variable} · ${reference.factor}`,
    excerpt: 'Saved assessment in the TraceGrid country reference; it has no public link.',
    status: `${reference.status === 'stale' ? 'Stale' : 'Current'} assessment · context, not independently verified reporting`,
  });
  // A source as a reader reads it in the list: a post by its account and platform, a page by its outlet, and its title in
  // full as plain words.
  const sources: ReportSource[] = [
    ...result.sources.map(source => ({ id: source.id, url: source.url, publisher: (isPost(source) ? `${line(accountOf(source))} (${platformOf(source)})` : line(source.publisher)) || undefined, date: source.publishedAt ?? undefined, title: plainExcerpt(source.title ?? '', Infinity) || undefined, status: sourceStatus(source), ...(request.includeImages && source.imageUrl ? { imageUrl: source.imageUrl } : {}) })),
    ...references.values(),
  ];
  const ids = new Set(sources.map(source => source.id));
  const assessments = result.pmesii.cells.map(cell => cell.assessment).join('\n');
  const corpus = [...result.sources.map(source => sourceText(source, texts)), assessments].join('\n');
  const figures = (section: FigureSection) => result.figures.filter(figure => figure.section === section).map(figure => figure.visual as ReportVisual);
  const sections: { section: Section; essential?: boolean; key?: FigureSection }[] = [];
  const add = (section: Section, key?: FigureSection, essential = false) => sections.push({ section, key, essential });

  // 01 What is happening: every bottom-line judgment with its confidence, why it ends there, its rationale and sources.
  add({
    title: 'What is happening', headline: 'The information environment',
    content: result.bottomLine.map(judgment => `- **${sentence(line(judgment.judgment))}** ${LEVEL[judgment.confidence]} confidence; ${BASIS[judgment.basis ?? 'exhausted']}. ${sentence(line(judgment.rationale))}${support(judgment)}`).join('\n'),
    evidenceIds: result.bottomLine.flatMap(entryIds),
  }, 'situation', true);

  // 02 Why it matters: the purpose, then the analyst's reading of it, cited to the judgments it rests on.
  const whyIds = result.bottomLine.flatMap(entry => idsOf(entry.sourceUrls)), why = paragraphs(result.soWhat);
  add({
    title: 'Why it matters', headline: `${RECIPIENTS[request.recipient]} · ${DECISION_TYPES[request.decisionType]}`,
    content: [`**Purpose of this assessment:** ${sentence(line(request.purpose))}`, ...why.map((text, index) => index === why.length - 1 ? `${text}${cite(whyIds)}` : text)].join('\n'),
    evidenceIds: whyIds,
  }, 'significance', true);

  // The core areas (owner direction, 2026-10-14), each where it is relevant and supported, in the order of the owner's
  // information environment product: culture, media, narratives, target audiences, then cyber and intelligence gaps.
  if (result.culture.length || result.relations.length) add({
    title: 'Cultural overview', headline: 'Population, politics, infrastructure and economy',
    content: result.culture.length
      ? result.culture.map(entry => `- **${ASPECT[entry.aspect as keyof typeof ASPECT]}:** ${sentence(line(entry.finding))} What it means here: ${sentence(line(entry.implication))}${level(entry)}${support(entry)}`).join('\n')
      : 'The history of relations with the United States that the evidence supports is set out below.',
    evidenceIds: [...result.culture, ...result.relations].flatMap(entryIds),
    visuals: result.relations.length ? [{ type: 'table', placement: 'after', title: 'Relations with the United States', columns: ['Date', 'Event', 'Confidence', 'Sources'], rows: result.relations.map(entry => [cell(entry.date), cell(entry.event), levelCell(entry), sourcesCell(entry)]) }] : [],
  }, 'culture');

  if (result.countryContext.length) add({
    title: 'Country context', headline: `${result.pmesii.countries.join(', ') || 'Country'} · latest PMESII reference`,
    content: ['From the TraceGrid country reference, in the analyst\'s words. Saved assessments are context, not independently verified reporting.',
      ...result.countryContext.map(entry => `- **${line(entry.variable)}:** ${sentence(line(entry.insight))} ${sentence(line(entry.relevance))} Assessment of ${day(entry.asOf)}${entry.stale ? '; it rests on an assessment a week old or more' : ''}.${cite(entry.references.map(reference => reference.id))}`)].join('\n'),
    evidenceIds: result.countryContext.flatMap(entry => entry.references.map(reference => reference.id)),
  }, 'country');

  if (result.subEnvironments.length) add({
    title: 'Information sub-environments',
    content: result.subEnvironments.map(entry => `- **${line(entry.name)}:** ${sentence(line(entry.description))}${level(entry)}${support(entry)}`).join('\n'),
    evidenceIds: result.subEnvironments.flatMap(entryIds),
  }, 'environments');

  const channels = result.channels;
  if (channels.reception.length) add({
    title: 'Religion and worldview', headline: 'Reception factors: how messages land',
    content: channels.reception.map(entry => `- **${line(entry.factor)}:** ${sentence(line(entry.effect))}${level(entry)}${support(entry)}`).join('\n'),
    evidenceIds: channels.reception.flatMap(entryIds),
  }, 'worldview');

  if (result.symbols.length) add({
    title: 'Symbolism', headline: 'Symbols that carry meaning for audiences',
    content: result.symbols.map(entry => `- **${line(entry.symbol)}:** ${sentence(line(entry.meaning))}${entry.use ? ` Use and misuse: ${sentence(line(entry.use))}` : ''}${level(entry)}${support(entry)}`).join('\n'),
    evidenceIds: result.symbols.flatMap(entryIds),
  }, 'symbols');

  // Media ecosystem: who controls the environment and who has access to it, the outlets, media measures, and the official
  // and government releases TraceGrid collected, counted from what it collected rather than estimated.
  // A measure the analyst did not place goes where what it measures belongs: press freedom and broadcast or print reach to media.
  const areaOf = (entry: typeof channels.measures[number]) => entry.area ?? (/press|freedom|rank|broadcast|television|\btv\b|radio|newspaper|print|circulation|journalist|outlet/i.test(`${entry.measure} ${entry.value}`) ? 'media' : 'social');
  const measures = (area: 'media' | 'social') => channels.measures.filter(entry => areaOf(entry) === area);
  const measureTable = (title: string, list: typeof channels.measures) => ({ type: 'table' as const, placement: 'after' as const, title, columns: ['Measure', 'Value', 'As of', 'Confidence', 'Sources'], rows: list.map(entry => [cell(entry.measure), cell(entry.value), cell(entry.asOf), levelCell(entry), sourcesCell(entry)]) });
  const official = result.sources.filter(isOfficial), documents = official.filter(source => source.conduit === 'reference-directory').length;
  if (channels.control.length || channels.outlets.length || measures('media').length || official.length) add({
    title: 'Media ecosystem', headline: 'Who controls the information environment and who has access to it',
    content: [
      ...channels.control.map(entry => `- **${line(entry.mechanism)}:** ${sentence(line(entry.description))}${level(entry)}${support(entry)}`),
      ...(channels.outlets.length ? ['**Outlets**', ...channels.outlets.map(entry => `- **${line(entry.name)}** (${[entry.platform, entry.language].map(value => line(value)).filter(Boolean).join('; ')}).${entry.owner ? ` Owner: ${sentence(line(entry.owner))}` : ''}${entry.alignment ? ` Alignment: ${sentence(line(entry.alignment))}` : ''}${entry.reach ? ` Reach: ${sentence(line(entry.reach))}` : ''}${entry.audience ? ` Audience: ${sentence(line(entry.audience))}` : ''}${level(entry)}${support(entry)}`)] : []),
      ...(official.length ? [`TraceGrid collected ${official.length} official and government ${official.length === 1 ? 'release or document' : 'releases and documents'} for this run${documents ? ` (${documents} from the TraceGrid country reference)` : ''}, identified by their official, government, military or intergovernmental sites; they are listed below.`] : []),
      ...(!channels.control.length && !channels.outlets.length && !official.length ? ['The dated measures the analysis found are listed below.'] : []),
    ].join('\n'),
    evidenceIds: [...channels.control, ...channels.outlets, ...measures('media')].flatMap(entryIds).concat(official.map(source => source.id)),
    visuals: [
      ...(measures('media').length ? [measureTable('Media measures', measures('media'))] : []),
      ...(official.length ? [{ type: 'table' as const, placement: 'after' as const, title: 'Official and government releases collected', columns: ['Published', 'Publisher', 'Title', 'Kind', 'Source'], rows: official.map(source => [stamp(source.publishedAt), cell(source.publisher), cell(source.title), source.conduit === 'reference-directory' ? 'Official country document' : 'Official or government site', `[${source.id}]`]) }] : []),
    ],
  }, 'media');

  // Social media: reach in numbers with their sources and dates, then what this run collected, counted.
  const social = socialTallies(result.sources);
  /** Accounts counted once whatever their case; posts whose account could not be read are counted apart, never as one account. */
  const accountCount = (posts: readonly InformationSource[]) => {
    const names = posts.map(accountOf), known = new Set(names.filter(name => name !== UNKNOWN_ACCOUNT).map(name => name.toLowerCase())), unknown = names.filter(name => name === UNKNOWN_ACCOUNT).length;
    return `${known.size}${unknown ? ` (+${unknown} not identified)` : ''}`;
  };
  if (measures('social').length || social.posts.length) {
    const tally = (found: { ids: string[] }) => citeList(found.ids);
    const byPlatform = [...social.posts.reduce((map, post) => map.set(platformOf(post), [...(map.get(platformOf(post)) ?? []), post]), new Map<string, InformationSource[]>())].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
    add({
      title: 'Social media', headline: 'Reach in numbers, and what this run collected',
      content: [
        ...(measures('social').length ? ['Reach figures as the cited sources state them, each with its date.'] : []),
        ...(social.posts.length ? [`TraceGrid collected ${social.posts.length} social ${social.posts.length === 1 ? 'post' : 'posts'} on ${byPlatform.map(([platform]) => platform).join(', ')} for this run. The counts below describe this sample, not platform-wide volume or reach; each post is cited and linked in the sources.`] : []),
      ].join('\n'),
      evidenceIds: [...measures('social').flatMap(entryIds), ...social.posts.map(source => source.id)],
      visuals: [
        ...(measures('social').length ? [measureTable('Reach', measures('social'))] : []),
        ...(social.posts.length ? [
          { type: 'table' as const, placement: 'after' as const, title: 'Posts collected by platform', columns: ['Platform', 'Posts', 'Accounts', 'Sources'], rows: byPlatform.map(([platform, posts]) => [platform, String(posts.length), accountCount(posts), citeList(posts.map(post => post.id))]) },
          { type: 'table' as const, placement: 'after' as const, title: 'Accounts that posted', columns: ['Account', 'Posts collected', 'Sources'], rows: social.accounts.map(found => [line(found.name), String(found.count), tally(found)]) },
          // A hashtag or a mention shares its cell with the accounts that used it: handles and hashtags are words a line
          // cannot break, so two columns of them side by side could be wider than the page.
          ...(social.hashtags.length ? [{ type: 'table' as const, placement: 'after' as const, title: 'Hashtags', columns: ['Hashtag', 'Posts', 'Platforms', 'Sources'], rows: social.hashtags.map(found => [`${line(found.name)}\n${found.accounts.length ? `Used by ${found.accounts.map(line).join(', ')}` : 'Accounts not identified'}`, String(found.count), found.platforms.join(', '), tally(found)]) }] : []),
          ...(social.mentions.length ? [{ type: 'table' as const, placement: 'after' as const, title: 'Accounts mentioned in posts', columns: ['Mentioned', 'Posts', 'Sources'], rows: social.mentions.map(found => [`${line(found.name)}\n${found.accounts.length ? `By ${found.accounts.map(line).join(', ')}` : 'By accounts not identified'}`, String(found.count), tally(found)]) }] : []),
        ] : []),
      ],
    }, 'social');
  }

  if (result.narratives.length) add({
    title: 'Narratives', headline: 'Master claims, the topics that carry them and the counter-frames in circulation',
    content: result.narratives.map(entry => `- **${line(entry.title)}** (sponsor: ${line(entry.sponsor)}). What it claims: ${sentence(line(entry.claim))}${entry.themes.length ? ` Themes: ${join(entry.themes)}.` : ''}${entry.vehicles.length ? ` Vehicles: ${join(entry.vehicles)}.` : ''}${entry.targetAudiences.length ? ` Target audiences: ${join(entry.targetAudiences)}.` : ''}${entry.counterNarratives ? ` Counter-narratives: ${sentence(line(entry.counterNarratives))}` : ''}${level(entry)}${support(entry)}`).join('\n'),
    evidenceIds: result.narratives.flatMap(entryIds),
  }, 'narratives');

  if (result.claims.length) {
    const ordered = [...result.claims].sort((a, b) => (a.status === 'unconfirmed' ? 0 : 1) - (b.status === 'unconfirmed' ? 0 : 1) || b.sightings.mentions - a.sightings.mentions);
    add({
      title: 'Circulating claims', headline: 'Speculative until confirmed',
      content: ordered.map(claim => {
        const seen = claim.sightings, platforms = seen.platforms.map(entry => `${entry.platform} ${entry.mentions}`).join(', ');
        const resolution = claim.status === 'confirmed' ? ` Confirmed by${cite(idsOf(claim.resolvedBy))}.` : claim.status === 'contradicted' ? ` Refuted by${cite(idsOf(claim.resolvedBy))}.` : '';
        const own = [...idsOf(claim.sourceUrls), ...idsOf(claim.resolvedBy), ...idsOf(claim.verification?.sourceUrls)];
        const check = claim.verification ? ` Check: ${CHECKED[claim.verification.status]}${claim.verification.note ? `, ${sentence(linked(line(claim.verification.note), own))}` : '.'}${cite(idsOf(claim.verification.sourceUrls))}` : '';
        return `- **${CLAIM_LABEL[claim.status]}: ${sentence(line(claim.claim))}** ${LEVEL[claim.confidence]} confidence that it is accurate.${claim.attribution ? ` Attributed to ${sentence(line(claim.attribution))}` : ''} Seen ${seen.mentions} ${seen.mentions === 1 ? 'time' : 'times'} (${platforms}); first seen ${stamp(seen.firstSeen)}, last seen ${stamp(seen.lastSeen)}.${seen.accounts.length ? ` Accounts: ${seen.accounts.map(line).join(', ')}${seen.unidentified ? `; and ${seen.unidentified} ${seen.unidentified === 1 ? 'post' : 'posts'} whose account could not be identified` : ''}.` : seen.unidentified ? ` No account could be identified for ${seen.unidentified === 1 ? 'its post' : `its ${seen.unidentified} posts`}.` : ''}${seen.outlets.length ? ` Outlets: ${seen.outlets.map(line).join(', ')}.` : ''} ${sentence(linked(line(claim.rationale), own))}${resolution}${check}${cite(idsOf(claim.sourceUrls))}`;
      }).join('\n'),
      evidenceIds: ordered.flatMap(claim => [...idsOf(claim.sourceUrls), ...idsOf(claim.resolvedBy), ...idsOf(claim.verification?.sourceUrls)]),
      visuals: [
        { type: 'callout', placement: 'before', label: 'Speculative until confirmed', text: `These claims circulate in the reporting and social posts this run collected. Unless marked confirmed, none is established as fact as of ${stamp(result.collectedAt)}: treat them as leads to confirm, not findings. Counts describe this run's sample, not platform-wide volume.` },
        // Images carried with the claims come first, below the claims and above the record of where each was seen.
        ...(request.includeImages ? ordered.flatMap(claim => idsOf(claim.imageSourceUrls).flatMap(id => {
          const source = byId.get(id)!;
          return source.imageUrl ? [{ type: 'image' as const, placement: 'after' as const, evidenceId: id, caption: `Unverified image from ${imageOrigin(source)}${source.publishedAt ? `, ${day(source.publishedAt)}` : ''}, carried with the claim “${plainExcerpt(claim.claim, 120)}”. It shows what the source presents, not confirmation.` }] : [];
        })) : []),
        // Every sighting: when, who and where, and its headline and snippet in full as plain words. Who said it and what it
        // says share a cell, so a long handle and a long hashtag never sit in columns side by side.
        ...ordered.map(claim => ({ type: 'table' as const, placement: 'after' as const, title: `Sightings: ${plainExcerpt(claim.claim, 160)}`, columns: ['Seen', 'Where, and what it says', 'Source'],
          rows: idsOf(claim.sourceUrls).map(id => byId.get(id)!).sort((a, b) => (Date.parse(a.publishedAt ?? '') || Infinity) - (Date.parse(b.publishedAt ?? '') || Infinity)).map(source => [stamp(source.publishedAt), `${line(accountOf(source))} · ${platformOf(source)}\n${plainExcerpt([source.title, source.snippet && !source.snippet.startsWith(source.title) ? source.snippet : ''].filter(Boolean).join(' — '), Infinity) || '—'}`, `[${source.id}]`]) })),
      ],
    }, 'claims');
  }

  if (result.actors.length) add({
    title: 'Actors', headline: 'People and entities',
    content: `${result.actors.length} ${result.actors.length === 1 ? 'person or entity' : 'people and entities'} the analysis found shaping this information environment.`,
    evidenceIds: result.actors.flatMap(entryIds),
    visuals: [{ type: 'table', placement: 'after', columns: ['Actor', 'Role', 'Authority and alignment', 'Confidence', 'Sources'], rows: result.actors.map(entry => [`${line(entry.name)} (${entry.type})`, cell(entry.role), [entry.authority, entry.alignment].map(value => line(value)).filter(Boolean).join('; ') || '—', levelCell(entry), `${support(entry).trim() || '—'}`]) }],
  }, 'actors');

  if (result.audiences.length) add({
    title: 'Target audience analysis', headline: 'Traits, access and the vulnerability that matters',
    content: result.audiences.map(entry => `- **${line(entry.name)}:** ${sentence(line(entry.traits))} Access: ${sentence(line(entry.access))}${entry.attitudes ? ` Attitudes: ${sentence(line(entry.attitudes))}` : ''}${entry.vulnerabilities ? ` Vulnerabilities: ${sentence(line(entry.vulnerabilities))}` : ''}${entry.influencers ? ` Influencers: ${sentence(line(entry.influencers))}` : ''}${level(entry)}${support(entry)}`).join('\n'),
    evidenceIds: result.audiences.flatMap(entryIds),
  }, 'audiences');

  if (result.audienceLines.length) add({
    title: 'Audience lines', headline: 'Platforms, content and appeal, with measures of performance and effect',
    content: result.audienceLines.map(entry => `- **${line(entry.audience)} · ${APPEAL[entry.appeal as keyof typeof APPEAL]}:** “${line(entry.content)}”${entry.messenger ? ` Delivered openly by ${sentence(line(entry.messenger))}` : ' Messenger not named; attribute it openly before use.'} Platforms: ${join(entry.platforms) || 'not stated'}. ${sentence(line(entry.rationale))}${entry.measuresOfPerformance.length ? ` Measures of performance: ${join(entry.measuresOfPerformance)}.` : ''}${entry.measuresOfEffect.length ? ` Measures of effect: ${join(entry.measuresOfEffect)}.` : ''}${entry.risks ? ` Risks: ${sentence(line(entry.risks))}` : ''}${level(entry)}${support(entry)}`).join('\n'),
    evidenceIds: result.audienceLines.flatMap(entryIds),
    visuals: [{ type: 'callout', placement: 'before', label: 'Proposals for your decision', text: 'The analyst was instructed to propose only lawful, attributable and truthful lines; confirm that each one is before use. None is an order, an official position or a message already in use.' }],
  }, 'lines');

  const sentiment = result.sentiment;
  if (sentiment) {
    const quotations = sentiment.targets.filter(target => target.status === 'assessed').flatMap(target => target.quotations.map(quotation => ({ target, quotation })));
    add({
      title: 'Sentiment', headline: 'GRIDICON measurements',
      content: [sentence(line(sentiment.method)), sentence(line(sentiment.floor)), `${sentiment.scored} items measured; ${sentiment.notMeasured} in languages GRIDICON does not cover were not measured.`,
        ...(quotations.length ? ['**Strongest measured passages**', ...quotations.map(({ target, quotation }) => `- **${line(target.name)}:** “${line(quotation.excerpt)}” Compound ${quotation.gridicon.polarity.compound.toFixed(3)}.${cite([quotation.sourceId])}`)] : []),
        sentence(line(readerNotice(sentiment.boundaryNotice)))].join('\n'),
      evidenceIds: quotations.map(({ quotation }) => quotation.sourceId),
      visuals: [{ type: 'table', placement: 'before', title: 'Measured tone by target', columns: ['Target', 'Status', 'Measured items', 'Publishers or authors', 'Negative / neutral / positive', 'Mean compound'],
        rows: sentiment.targets.map(target => [`${line(target.name)}\n${target.kind === 'overall' ? 'All collected' : target.kind}`, target.status === 'assessed' ? 'Assessed' : 'Too few for an assessment', `${target.items} (${target.posts} posts, ${target.articles} articles)`, String(target.publishers), `${target.negative} / ${target.neutral} / ${target.positive}`, target.meanCompound === null ? '—' : target.meanCompound.toFixed(3)]) }],
    });
  }

  if (result.indicators.length) add({
    title: 'Information integrity',
    content: ['Amplification alone is not attribution, and a coherent story is not proof of coordination.', ...result.indicators.map(entry => `- **${line(entry.label)}:** ${sentence(line(entry.detail))}${level(entry)}${support(entry)}`)].join('\n'),
    evidenceIds: result.indicators.flatMap(entryIds),
  }, 'integrity');

  if (result.cyber.length) add({
    title: 'Cyber', headline: 'The five cyberspace layers',
    content: 'How each layer of cyberspace shapes access to audiences here, as the evidence shows it. Audiences are reached at the persona layer.',
    evidenceIds: result.cyber.flatMap(entryIds),
    visuals: [{ type: 'table', placement: 'after', columns: ['Layer', 'What the evidence shows', 'Audiences', 'Confidence', 'Sources'],
      rows: [...result.cyber].sort((a, b) => CYBER_LAYERS.indexOf(a.layer as (typeof CYBER_LAYERS)[number]) - CYBER_LAYERS.indexOf(b.layer as (typeof CYBER_LAYERS)[number])).map(entry => [LAYER[entry.layer as keyof typeof LAYER], cell(entry.description), entry.layer === 'persona' ? 'Where audiences are reached' : '—', levelCell(entry), sourcesCell(entry)]) }],
  }, 'cyber');

  if (result.recommendations.length) add({
    title: 'Recommendation', headline: 'For your decision',
    content: result.recommendations.map(entry => `- **${sentence(line(entry.action))}** ${sentence(line(entry.rationale))}${entry.audience ? ` Audience: ${sentence(line(entry.audience))}` : ''}${entry.channel ? ` Channel: ${sentence(line(entry.channel))}` : ''} Risks: ${sentence(line(entry.risks))}${entry.performanceIndicators.length ? ` Performance indicators: ${join(entry.performanceIndicators)}.` : ''}${entry.effectIndicators.length ? ` Effect indicators: ${join(entry.effectIndicators)}.` : ''} ${LEVEL[entry.confidence]} confidence.${support(entry)}`).join('\n'),
    evidenceIds: result.recommendations.flatMap(entryIds),
    visuals: [{ type: 'callout', placement: 'before', label: 'Decision stays with you', text: 'These recommendations answer your stated purpose. The analyst was instructed to propose only lawful, attributable and truthful activity; confirm that each one is before acting. None is an order or an official position.' }],
  }, 'recommendations');

  if (result.gaps.length) add({
    title: 'Intelligence gaps', headline: 'Named unknowns',
    content: result.gaps.map(gap => `- **${sentence(line(gap.gap))}** Impact: ${sentence(line(gap.impact))}`).join('\n'),
    evidenceIds: [],
  });

  const open = input.open.filter(item => item.read.length || item.search.length || item.note);
  if (open.length) add({
    title: 'What happens next', headline: 'Collection that would settle open questions',
    content: open.map(item => `- **${sentence(plain(item.subject))}**${item.read.length ? ` Read in full:${cite(item.read.filter(id => byId.has(id)))}.` : ''}${item.search.length ? ` Search: ${item.search.map(query => `“${plain(query)}”`).join('; ')}.` : ''}${item.note ? ` ${sentence(plain(item.note))}` : ''}`).join('\n'),
    evidenceIds: open.flatMap(item => item.read.filter(id => byId.has(id))),
  });

  // Method and coverage: what a reader needs to weigh the assessment. How the run went (the model, rounds and timings,
  // collector calls, providers and their outcomes, a register of how each source was fetched) never appears in a report
  // (owner direction, 2026-10-15); the run result keeps it for the Mission Conductor. The section cites nothing, so the
  // sources and reporting notes list only the sources the report cites.
  const run = result.run, coverage = result.coverage, agent = result.agent;
  const claimsWith = (status: 'confirmed' | 'contradicted' | 'unconfirmed') => result.claims.filter(claim => claim.status === status).length;
  // The core areas line is written once the checks have run (CORE_AREAS_LINE), from the sections they kept.
  add({
    title: 'Method and coverage', headline: 'How this assessment was produced',
    content: [
      CORE_AREAS_LINE,
      `**Analyst:** ${line(agent.scope.label)}, built for this assessment.`,
      `**Collection:** public sources from the last ${request.timeframeDays} ${request.timeframeDays === 1 ? 'day' : 'days'} to ${stamp(result.collectedAt)}: ${result.sources.length} sources, ${run.readInFull} read in full. Languages searched: ${coverage.editions.join(', ') || 'none'}${coverage.unsupportedLanguages.length ? `; not searched: ${coverage.unsupportedLanguages.join(', ')}` : ''}.`,
      ...(result.claims.length ? [`**Circulating claims:** ${claimsWith('confirmed')} confirmed, ${claimsWith('contradicted')} refuted and ${claimsWith('unconfirmed')} unconfirmed; unconfirmed claims are speculative.`] : []),
      `**Images:** ${request.includeImages ? 'included where a cited source carries one; an image is not confirmation' : 'not included; turn images on in the intake to include them'}.`,
    ].join('\n'),
    evidenceIds: [],
  });

  // Figures the analyst proposed, placed in their section (or the first, when that section is not in this report). A chart
  // sits beside its section's text only when that text is short; an image, or a chart beside long text, goes below it,
  // so the text keeps the page's width.
  for (const key of new Set(result.figures.map(figure => figure.section))) {
    const target = sections.find(entry => entry.key === key) ?? sections[0];
    const beside = target.section.content.length <= ASIDE_TEXT;
    const placed = figures(key).map(visual => visual.type === 'image' || !beside ? { ...visual, placement: visual.placement === 'before' ? 'before' as const : 'after' as const } : visual);
    target.section = { ...target.section, visuals: [...(target.section.visuals ?? []), ...placed] };
  }
  // Each image once, where it first appears.
  const shown = new Set<string>();
  for (const entry of sections) {
    const visuals = entry.section.visuals ?? [];
    const once = visuals.filter(visual => visual.type !== 'image' || !visual.evidenceId || (!shown.has(visual.evidenceId) && Boolean(shown.add(visual.evidenceId))));
    if (once.length !== visuals.length) entry.section = { ...entry.section, visuals: once };
  }

  // Every section passes the standard's integrity checks; what fails is withheld or, for an amount, withheld in place.
  const withheld: string[] = [], redacted: string[] = [];
  const checked = sections.flatMap(({ section, essential }) => {
    const unique = { ...section, evidenceIds: [...new Set(section.evidenceIds)].filter(id => ids.has(id)) };
    const outcome = enforce(unique, ids, corpus, Boolean(essential));
    withheld.push(...outcome.withheld); redacted.push(...outcome.redacted);
    return outcome.section ? [outcome.section] : [];
  });
  // Which core areas the report covers, from the sections that stood: analysed, counted by TraceGrid only, or left out.
  const analysed = new Set([
    ...(result.culture.length || result.relations.length ? ['Cultural overview'] : []), ...(channels.reception.length ? ['Religion and worldview'] : []), ...(result.symbols.length ? ['Symbolism'] : []),
    ...(channels.control.length || channels.outlets.length || measures('media').length ? ['Media ecosystem'] : []), ...(measures('social').length ? ['Social media'] : []),
    ...(result.narratives.length ? ['Narratives'] : []), ...(result.audiences.length ? ['Target audience analysis'] : []), ...(result.audienceLines.length ? ['Audience lines'] : []),
    ...(result.cyber.length ? ['Cyber'] : []), ...(result.gaps.length ? ['Intelligence gaps'] : []),
  ]);
  const present = CORE_AREAS.filter(area => checked.some(section => section.title === area));
  const covered = present.filter(area => analysed.has(area)), counted = present.filter(area => !analysed.has(area)), uncovered = CORE_AREAS.filter(area => !present.includes(area));
  const coverageLine = `**Core areas:** ${covered.length ? `covered: ${covered.join(', ')}` : 'none had enough support to analyse'}${counted.length ? `; counted by TraceGrid only, not analysed: ${counted.join(', ')}` : ''}${uncovered.length ? `; not covered, because they did not bear on the purpose or the evidence did not support them: ${uncovered.join(', ')}` : ''}. Accuracy comes before depth: each entry carries the confidence its support allows.`;
  for (const section of checked) if (section.title === 'Method and coverage') section.content = section.content.replace(CORE_AREAS_LINE, coverageLine);

  // The header and executive summary pass the same checks: a name claiming official authorship falls back to the
  // TraceGrid name, and each bottom-line judgment stands only as the checks allow it.
  const anyId = [...ids][0];
  const headerPasses = (value: Partial<FormattedReport>) => { try { validateFormattedReport(GENERAL, { format: 'General', ...value, sections: proxy({ title: 'Header', content: '.', evidenceIds: [] }, anyId) }, new Set(ids), corpus); return true; } catch { return false; } };
  const header = {
    deliverableName: line(result.deliverableName) || DELIVERABLE_NAME,
    title: line(result.title) || line(request.subject),
    focus: line(result.focus) || `${DECISION_TYPES[request.decisionType]} for ${RECIPIENTS[request.recipient].toLowerCase()}`,
  };
  const safeHeader = headerPasses(header) ? header : headerPasses({ ...header, deliverableName: DELIVERABLE_NAME }) ? { ...header, deliverableName: DELIVERABLE_NAME } : { deliverableName: DELIVERABLE_NAME, title: line(request.subject), focus: `${DECISION_TYPES[request.decisionType]} for ${RECIPIENTS[request.recipient].toLowerCase()}` };
  const lowest = result.bottomLine.reduce<'low' | 'moderate' | 'high'>((low, judgment) => RANK[judgment.confidence] < RANK[low] ? judgment.confidence : low, 'high');
  let noted = false;
  const summary = result.bottomLine.flatMap(judgment => {
    const expert = judgment.support === 'expert-context';
    const labels = [`${LEVEL[judgment.confidence]} confidence`, ...(expert ? [`analyst expert context, check ${CHECKED[judgment.verification?.status ?? 'not-checked']}`] : []), ...(socialOnly(judgment) ? ['seen only in social posts, unconfirmed'] : headlinesOnly(judgment) ? ['from headlines and snippets only'] : [])];
    const text = `${sentence(line(judgment.judgment))} (${labels.join('; ')})${cite([...idsOf(judgment.sourceUrls), ...(expert ? idsOf(judgment.verification?.sourceUrls) : [])])}`;
    const fits = (value: string) => headerPasses({ ...safeHeader, bottomLine: value }) ? 'plain' : headerPasses({ ...safeHeader, bottomLine: value, confidence: { level: LEVEL[lowest], basis: SOURCE_REPORTED } }) ? 'noted' : null;
    const outcome = fits(text);
    if (outcome) { noted ||= outcome === 'noted'; return [text]; }
    const cleaned = redact(text, corpus), retry = cleaned !== text ? fits(cleaned) : null;
    if (retry) { noted ||= retry === 'noted'; redacted.push(`Bottom line: “${excerpt(cleaned)}”`); return [cleaned]; }
    withheld.push(`Bottom line: “${excerpt(cleaned)}”`);
    return [];
  });
  // A judgment the accuracy audit lowered, or gave as the claim, does not rest on what its sources state.
  const inFull = result.bottomLine.filter(judgment => judgment.basis !== 'audited' && judgment.basis !== 'claim' && idsOf(judgment.sourceUrls).some(id => byId.get(id)?.read === 'full')).length;
  const unconfirmed = result.claims.filter(claim => claim.status === 'unconfirmed').length;
  const computed = `This is the lowest confidence among the ${result.bottomLine.length} bottom-line ${result.bottomLine.length === 1 ? 'judgment' : 'judgments'}; ${inFull} ${inFull === 1 ? 'rests' : 'rest'} on sources read in full.${unconfirmed ? ` ${unconfirmed} circulating ${unconfirmed === 1 ? 'claim remains' : 'claims remain'} unconfirmed.` : ''}${noted ? ` ${SOURCE_REPORTED}` : ''}`;
  const bottomLine = summary.join('\n') || 'No bottom-line judgment passed the TraceGrid Report Standard\'s integrity checks; see the gaps and limitations.';
  const analystBasis = sentence(line(result.confidenceBasis)), redactedBasis = redact(analystBasis, corpus);
  const basisFits = (value: string) => headerPasses({ ...safeHeader, bottomLine, confidence: { level: LEVEL[lowest], basis: value } });
  const basis = [`${analystBasis} ${computed}`.trim(), `${redactedBasis} ${computed}`.trim(), computed].find(basisFits) ?? computed;
  // The analyst's own confidence basis, when it does not stand as written, is accounted for like any other line.
  if (analystBasis && basis === `${redactedBasis} ${computed}`.trim() && redactedBasis !== analystBasis) redacted.push(`Confidence basis: “${excerpt(redactedBasis)}”`);
  else if (analystBasis && !basis.startsWith(analystBasis) && basis === computed) withheld.push(`Confidence basis: “${excerpt(redactedBasis)}”`);
  const report: FormattedReport = { format: 'General', ...safeHeader, bottomLine, confidence: { level: LEVEL[lowest], basis }, sections: checked };

  /** Where withheld entries sit: the sections they belong to, not their text. */
  const inSections = (items: readonly string[]) => [...new Set(items.map(item => item.split(/[:,“]/)[0].trim()).filter(Boolean))].join(', ');
  // The analyst's named unknowns have their own section (Intelligence gaps); the frame carries the limitations.
  const gaps = [
    ...result.limitations.map(limitation => sentence(line(limitation))),
    ...(redacted.length ? [`${redacted.length} ${redacted.length === 1 ? 'entry keeps its place with an amount' : 'entries keep their place with an amount'} withheld, because the collected sources do not state it in that form; check the cited sources for the figure, in ${inSections(redacted)}.`] : []),
    ...(withheld.length ? [`${withheld.length} ${withheld.length === 1 ? 'item was' : 'items were'} withheld because ${withheld.length === 1 ? 'it' : 'they'} did not pass the TraceGrid Report Standard's integrity checks (a number or quantity not stated in the collected sources, or a marking), in ${inSections(withheld)}.`] : []),
  ];
  return { report, sources, gaps, withheld: withheld.length };
}

/** The report drawn by the locked renderer: the TraceGrid frame, sections, visuals, sources and footer. */
export function renderInformationDomainReport(built: Built, generatedAt: string): RenderedReport {
  // The renderer's formatted-report path with these sources; the IDA keeps no workspace record.
  return renderWorkspaceBriefing({ result: { formattedReport: built.report, title: built.report.title ?? DELIVERABLE_NAME, summary: '', gaps: built.gaps } as never, generatedAt }, built.sources, { statusLabel: 'Draft · analyst review required', revision: generatedAt });
}
