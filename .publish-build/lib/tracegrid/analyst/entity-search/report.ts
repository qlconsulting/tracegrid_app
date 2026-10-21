import 'server-only';
import { renderWorkspaceBriefing, type RenderedReport, type ReportSource } from '@/lib/tracegrid/deliverable-export';
import { reportVisualSchema, validateFormattedReport, type ExpectedDeliverable, type FormattedReport, type ReportVisual } from '@/lib/tracegrid/deliverables';
import { DELIVERABLE_NAMES, PROFILE_DIMENSIONS, delink, type ConfidenceLevel, type EntitySearchRequest, type EntitySearchResult, type EntitySource, type FigureSection, type JudgmentBasis, type ProfileDimension } from './contract';
import { sourceIdsIn } from './rounds';
import { accountOf, isPost, platformOf } from './social';

/*
 * The Entity Search analysis in the TraceGrid Report Standard. It is laid out as a report tailored as General: identity
 * resolution first, the descriptive profile, current reporting, circulating claims, the evaluative synthesis, the deep
 * layers where the subject is eligible and the record supports them, authenticity, sentiment, recommendations, gaps,
 * method and every source. Every statement carries its citation; nothing is cut for length. The locked renderer draws
 * the frame on the server and the run issues the result as a protected PDF; the browser never receives this markup.
 */

type Section = FormattedReport['sections'][number];
export type ReportDraft = Omit<EntitySearchResult, 'report'>;
/** Collection that would settle what is still open: a judgment's reads and searches, or a claim's confirming search. */
export type OpenCollection = { subject: string; read: string[]; search: string[]; note?: string }[];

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
const SOURCE_REPORTED = 'Quantities in this section are source-reported and not independently verified.';
export const WITHHELD_AMOUNT = '(amount withheld: not stated this way in the collected sources)';
export const SOCIAL_ONLY = 'Seen only in social posts; unconfirmed.';
export const HEADLINES_ONLY = 'From headlines and snippets only; none of its sources was read in full.';
const DIMENSION: Record<ProfileDimension, string> = {
  biographic: 'Biographic / identity', geographic: 'Geographic / physical', political: 'Political / governmental', legal: 'Legal & criminal record', economic: 'Economic / financial',
  security: 'Security / capability', social: 'Social ties', moral: 'Moral / worldview', scientific: 'Scientific / technical', learning: 'Learning & expertise', 'online-footprint': 'Online & media footprint',
};
const COA = { initiate: 'May initiate', respond: 'May take up in response' } as const;
const CONDUIT_KIND = { reach: 'Reach the subject', observe: 'Observe its activity', engage: 'Engage its sphere' } as const;

/** The longest section text a chart may sit beside; beside longer text it would squeeze the text to half the page. */
const ASIDE_TEXT = 900;
/**
 * GRIDICON's handoff notice as a reader reads it: the internal agents it names (a12, a6) become the analytic judgment
 * they stand for. The notice itself is unchanged for the agents it travels with.
 */
export const readerNotice = (notice: string) => notice.replace(/\ba\d{1,2}\s+or\s+a\d{1,2}\s+judgment\b/gi, 'analytic judgment').replace(/\ba\d{1,2}\b/g, 'the analyst');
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
 * A collected page's headline or snippet as plain words: no markdown, links, percent-encoded addresses or tags, and cut
 * at a word with an ellipsis rather than mid-word.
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
const plain = (value?: string | null) => line(delink(value ?? ''));
const paragraphs = (value?: string | null) => (value ?? '').split(/\n\s*\n/).map(line).filter(Boolean);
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
const an = (word: string) => `${/^(?:X\b|[AEIOU])/i.test(word) ? 'an' : 'a'} ${word}`;
const imageOrigin = (source: EntitySource) => isPost(source) ? `${an(platformOf(source))} post by ${line(accountOf(source))}` : line(accountOf(source));
const excerpt = (value: string) => { const text = value.replace(/^\s*-\s*/, '').replace(/\*{2,}/g, '').replace(/\s+/g, ' ').trim(); return text.length > 110 ? `${text.slice(0, 109)}…` : text; };

type Built = { report: FormattedReport; sources: ReportSource[]; gaps: string[]; withheld: number };

/**
 * What a reader needs about a source in the sources and reporting notes: whether its full text was read, and whether
 * the analyst named it. How a source was fetched, by which collector or provider, in which round, and whether a fetch
 * failed is run mechanics and never appears in a report (owner direction, 2026-10-15); the run keeps it for the Mission
 * Conductor.
 */
export function sourceStatus(source: EntitySource): string {
  const how = source.read === 'full' ? 'Read in full' : isPost(source) ? `${platformOf(source)} post` : 'Headline and snippet';
  return [how, source.provider === 'named by analyst' ? 'named by you' : ''].filter(Boolean).join(' · ');
}

/* ---------- amounts, markings and figure numbers ---------- */

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
function stated(value: string, corpus: string) {
  return [...new Set([value, value.replace(/,/g, '')])].some(form => new RegExp(`(?<![\\d.,])${escapeRegex(form)}(?![\\d]|[.,]\\d)`).test(corpus));
}
const unstated = (texts: readonly (string | undefined)[], corpus: string, stamps: readonly string[] = []) => texts.some(text => {
  let rest = text ?? '';
  for (const stamp of stamps) rest = rest.split(stamp).join(' ');
  return [...rest.matchAll(NUMBER)].some(match => !stated(match[0], corpus));
});
function stampsOf(sources: readonly EntitySource[]) {
  const forms = new Set<string>();
  for (const source of sources) {
    const at = source.publishedAt ? new Date(source.publishedAt) : null;
    if (!at || Number.isNaN(at.getTime())) continue;
    const iso = at.toISOString(), date = iso.slice(0, 10), minute = iso.slice(11, 16);
    for (const form of [`${date} ${minute}`, `${date}T${minute}`, date, minute]) forms.add(form);
  }
  return [...forms].sort((a, b) => b.length - a.length);
}
const AMOUNT = /[$€£¥]\s?\d[\d,]*(?:\.\d+)?(?:\s*(?:k|m|bn?|thousand|million|billion|trillion)\b)?|\b\d[\d,]*(?:\.\d+)?\s*(?:%|per\s?cent\b|percent\b|thousand\b|million\b|billion\b|trillion\b|followers\b|subscribers\b|employees\b)/gi;
const MARKING = /\b(?:TOP\s+SECRET|TS\/SCI|NOFORN)\b/gi;
function redact(text: string, corpus: string) {
  const lower = corpus.toLowerCase(), known = (match: string) => lower.includes(match.toLowerCase());
  return text.replace(AMOUNT, match => known(match) ? match : WITHHELD_AMOUNT)
    .replace(MARKING, match => known(match) ? match : '(marking withheld)');
}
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

const sourceText = (source: EntitySource, texts: ReadonlyMap<string, string>) => [source.title, source.publisher, source.snippet ?? '', texts.get(source.id) ?? ''].join('\n');

/** The analyst's proposed figures that pass the standard: a valid visual citing collected sources, every number stated in them. */
export function checkedFigures(figures: readonly ModelFigure[], sources: readonly EntitySource[], texts: ReadonlyMap<string, string>, includeImages: boolean) {
  const byId = new Map(sources.map(source => [source.id, source]));
  const kept: { section: FigureSection; visual: ReportVisual }[] = [];
  let dropped = 0;
  for (const figure of figures) {
    const ids = sourceIdsIn(figure.sourceIds ?? []).filter(id => byId.has(id));
    let visual: Record<string, unknown> | null = null, corpus = '';
    if (figure.type === 'image') {
      const id = sourceIdsIn([figure.imageId ?? '']).find(found => byId.has(found)) ?? ids[0];
      const source = id ? byId.get(id) : undefined;
      if (includeImages && source?.imageUrl && figure.caption) {
        corpus = sourceText(source, texts);
        visual = { type: 'image', evidenceId: id, caption: `Unverified image from ${imageOrigin(source)}${source.publishedAt ? `, ${day(source.publishedAt)}` : ''}. ${line(figure.caption)}`, ...(figure.title ? { title: line(figure.title) } : {}) };
      }
    } else if (ids.length) {
      const cited = ids.map(id => byId.get(id)!), stamps = stampsOf(cited);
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
    if (parsed?.success && (passes('.') || passes(SOURCE_REPORTED))) kept.push({ section: figure.section ?? 'summary', visual: parsed.data });
    else dropped++;
  }
  return { kept, dropped };
}
export type ModelFigure = { section?: FigureSection; type?: 'bar' | 'line' | 'metrics' | 'timeline' | 'table' | 'image'; title?: string; caption?: string; unit?: string; bars?: { label?: string; value?: number }[]; categories?: string[]; series?: { name?: string; values?: number[] }[]; items?: { label?: string; value?: string; date?: string; text?: string }[]; columns?: string[]; rows?: string[][]; sourceIds?: string[]; imageId?: string };

/* ---------- figures in entries: stated in the sources each entry cites ---------- */

export const FIGURE_WITHHELD = '(figure withheld)';
const FIGURE = /(?<![\p{L}\p{N}.,])(?:[$€£¥]\s?)?\d[\d,]*(?:\.\d+)?(?:st|nd|rd|th)?(?:\s?(?:%|per\s?cent\b|percent\b|thousand\b|million\b|billion\b|trillion\b|bn\b))?(?![\p{L}\p{N}])/giu;
type Evidence = { corpus: string; stamps: string[]; years: ReadonlySet<string> };
const figureStated = (figure: string, evidence: Evidence) => [...figure.matchAll(NUMBER)].every(match => stated(match[0], evidence.corpus) || evidence.years.has(match[0]));
function withheldFigures(text: string, evidence: Evidence) {
  const inStamp: [number, number][] = [];
  for (const stamp of evidence.stamps) for (let at = text.indexOf(stamp); at >= 0; at = text.indexOf(stamp, at + 1)) inStamp.push([at, at + stamp.length]);
  return text.replace(FIGURE, (match: string, offset: number) => inStamp.some(([start, end]) => offset >= start && offset + match.length <= end) || figureStated(match, evidence) ? match : FIGURE_WITHHELD);
}
type FigureEntry = Record<string, unknown> & { support?: 'reporting' | 'expert-context'; sourceUrls?: string[]; confidence?: string; verification?: { status?: string; sourceUrls?: string[] } };
type FigureLists = Pick<ReportDraft, 'bottomLine' | 'profile' | 'currentReporting' | 'stature' | 'vulnerabilities' | 'decisionProfile' | 'influence' | 'network' | 'contentReliability' | 'claims'>;
/**
 * Every figure an entry states must be stated in the sources that entry cites (accuracy before depth). A figure they do
 * not state is withheld in place. Expert context is checked against the sources that corroborated it, and is low
 * confidence when they do not state its figures. Proposals set targets rather than state facts, and are not checked.
 */
export function checkStatedFigures(result: FigureLists, sources: readonly EntitySource[], texts: ReadonlyMap<string, string>) {
  const byUrl = new Map(sources.map(source => [source.url, source]));
  const evidenceOf = (urls: readonly string[] = []): Evidence => {
    const cited = urls.flatMap(url => byUrl.get(url) ?? []);
    return { corpus: cited.map(source => sourceText(source, texts)).join('\n'), stamps: stampsOf(cited), years: new Set(cited.flatMap(source => source.publishedAt ? [new Date(source.publishedAt).toISOString().slice(0, 4)] : [])) };
  };
  const redacted: string[] = [], dropped: string[] = [];
  let lowered = 0;
  const fix = (value: unknown, evidence: Evidence): unknown => typeof value === 'string' ? withheldFigures(value, evidence) : Array.isArray(value) ? value.map(item => fix(item, evidence)) : value;
  const check = (entry: FigureEntry, fields: readonly string[], label: string, whole: readonly string[] = [], evidence = evidenceOf(entry.sourceUrls)) => {
    if (entry.support === 'expert-context') {
      if (entry.verification?.status !== 'corroborated') return true;
      const supportEvidence = evidenceOf(entry.verification.sourceUrls);
      if (fields.some(field => JSON.stringify(fix(entry[field], supportEvidence)) !== JSON.stringify(entry[field])) && entry.confidence !== 'low') { entry.confidence = 'low'; lowered++; }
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
  each(result.profile as FigureEntry[], ['finding', 'implication'], 'Descriptive profile');
  each(result.currentReporting as FigureEntry[], ['headline', 'direction'], 'Current reporting');
  each(result.stature as FigureEntry[], ['finding', 'detail'], 'Strategic stature');
  each(result.vulnerabilities as FigureEntry[], ['exposure', 'detail'], 'Specific vulnerabilities');
  each(result.decisionProfile as FigureEntry[], ['pattern', 'detail'], 'Decision-making profile');
  each(result.influence as FigureEntry[], ['channel', 'susceptibility', 'detail'], 'Influence exposure');
  each(result.network as FigureEntry[], ['name', 'role', 'tie', 'direction'], 'Sphere of influence');
  each(result.contentReliability as FigureEntry[], ['signal', 'assessment'], 'Content reliability');
  for (const claim of result.claims as FigureEntry[]) check(claim, ['claim', 'attribution', 'rationale'], 'Circulating claims', [], evidenceOf([...(claim.sourceUrls ?? []), ...((claim.resolvedBy as string[] | undefined) ?? []), ...(claim.verification?.sourceUrls ?? [])]));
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
function enforce(section: Section, ids: ReadonlySet<string>, corpus: string, essential: boolean): Enforced {
  if (sectionPasses(section, ids, corpus)) return { section, withheld: [], redacted: [] };
  const noted = { ...section, content: `${section.content}\n${SOURCE_REPORTED}` };
  if (sectionPasses(noted, ids, corpus)) return { section: noted, withheld: [], redacted: [] };
  const withheld: string[] = [], redacted: string[] = [];
  const passes = (content: string, visuals: ReportVisual[] = []) => sectionPasses({ ...section, content, visuals }, ids, corpus) || sectionPasses({ ...section, content: `${content}\n${SOURCE_REPORTED}`, visuals }, ids, corpus);
  const visuals = (section.visuals ?? []).flatMap((original): ReportVisual[] => {
    if (passes('.', [original])) return [original];
    const visual = redactWords(original, corpus), reworded = JSON.stringify(visual) !== JSON.stringify(original);
    const label = `${section.title}${visual.title ? `, “${excerpt(visual.title)}”` : ''}`, kind = visual.type === 'table' ? 'table' : visual.type === 'image' ? 'image' : 'figure';
    const wording = reworded ? [`${label}: the ${kind}'s wording`] : [];
    if (reworded && passes('.', [visual])) { redacted.push(...wording); return [visual]; }
    if (visual.type === 'table' && visual.rows?.length) {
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
  if (sectionPasses(result, ids, corpus) || !visuals.length) return { section: result, withheld, redacted };
  for (const visual of visuals) withheld.push(`${section.title}: the ${visual.title ? `“${excerpt(visual.title)}” ` : ''}${visual.type}`);
  return { section: { ...result, visuals: [] }, withheld, redacted };
}

/* ---------- sections ---------- */

type Cited = { support?: 'reporting' | 'expert-context'; sourceUrls?: string[]; confidence?: keyof typeof LEVEL; verification?: { status?: keyof typeof CHECKED; note?: string; sourceUrls?: string[] } };

/**
 * The Entity Search analysis as a TraceGrid Report Standard report, with its sources and the frame's gaps and
 * limitations. Pure: the renderer and the PDF are applied by the caller.
 */
export function entitySearchReport(input: { result: ReportDraft; request: EntitySearchRequest; texts: ReadonlyMap<string, string>; open: OpenCollection }): Built {
  const { result, request, texts } = input;
  const byUrl = new Map(result.sources.map(source => [source.url, source]));
  const byId = new Map(result.sources.map(source => [source.id, source]));
  const idsOf = (urls?: readonly string[]) => [...new Set((urls ?? []).flatMap(url => byUrl.get(url)?.id ?? []))];
  const socialOnly = (entry: Cited) => { const cited = idsOf(entry.sourceUrls).map(id => byId.get(id)!); return entry.support !== 'expert-context' && cited.length > 0 && cited.every(isPost); };
  const headlinesOnly = (entry: Cited) => { const cited = idsOf(entry.sourceUrls).map(id => byId.get(id)!); return entry.support !== 'expert-context' && cited.length > 0 && !cited.every(isPost) && !cited.some(source => source.read === 'full'); };
  const entryIds = (entry: Cited) => [...idsOf(entry.sourceUrls), ...idsOf(entry.verification?.sourceUrls)];
  /**
   * A source the analyst named by its id in prose ("S11 states") becomes its citation when the entry cites it, and plain
   * words when it does not; text that only looks like an id ("S300") is left as written.
   */
  const linked = (text: string, own: readonly string[]) => text.replace(/\(?\bS(\d{1,3})\b\)?/g, (match, digits: string) => !byId.has(`S${digits}`) ? match : own.includes(`S${digits}`) ? `[S${digits}]` : 'another collected source');
  const support = (entry: Cited) => {
    const check = entry.support === 'expert-context'
      ? ` Analyst expert context, not collected reporting; check ${CHECKED[entry.verification?.status ?? 'not-checked']}${entry.verification?.note ? `: ${sentence(linked(line(entry.verification.note), entryIds(entry)))}` : '.'}${cite(idsOf(entry.verification?.sourceUrls))}`
      : '';
    return `${check}${socialOnly(entry) ? ` ${SOCIAL_ONLY}` : headlinesOnly(entry) ? ` ${HEADLINES_ONLY}` : ''}${cite(idsOf(entry.sourceUrls))}`;
  };
  const level = (entry: Cited) => entry.confidence ? ` ${LEVEL[entry.confidence]} confidence.` : '';
  const levelCell = (entry: Cited) => entry.confidence ? LEVEL[entry.confidence] : '—';
  const sourcesCell = (entry: Cited) => [entry.support === 'expert-context' ? `Expert context, check ${CHECKED[entry.verification?.status ?? 'not-checked']}${cite(idsOf(entry.verification?.sourceUrls))}` : '', socialOnly(entry) ? SOCIAL_ONLY : headlinesOnly(entry) ? HEADLINES_ONLY : '', cite(idsOf(entry.sourceUrls)).trim()].filter(Boolean).join(' ') || '—';
  const cell = (value?: string) => line(value) || '—';

  // A source as a reader reads it in the list: a post by its account and platform, a page by its outlet, and its title in
  // full as plain words.
  const sources: ReportSource[] = result.sources.map(source => ({ id: source.id, url: source.url, publisher: (isPost(source) ? `${line(accountOf(source))} (${platformOf(source)})` : line(source.publisher)) || undefined, date: source.publishedAt ?? undefined, title: plainExcerpt(source.title ?? '', Infinity) || undefined, status: sourceStatus(source), ...(request.includeImages && source.imageUrl ? { imageUrl: source.imageUrl } : {}) }));
  const ids = new Set(sources.map(source => source.id));
  const corpus = result.sources.map(source => sourceText(source, texts)).join('\n');
  const figures = (section: FigureSection) => result.figures.filter(figure => figure.section === section).map(figure => figure.visual as ReportVisual);
  const sections: { section: Section; essential?: boolean; key?: FigureSection }[] = [];
  const add = (section: Section, key?: FigureSection, essential = false) => sections.push({ section, key, essential });

  // 01 What is happening: the bottom-line judgments with confidence, why they end there, rationale and sources.
  add({
    title: 'What is happening', headline: `${DELIVERABLE_NAMES[request.entityType]} · the bottom line`,
    content: result.bottomLine.map(judgment => `- **${sentence(line(judgment.judgment))}** ${LEVEL[judgment.confidence]} confidence; ${BASIS[judgment.basis ?? 'exhausted']}. ${sentence(line(judgment.rationale))}${support(judgment)}`).join('\n') || 'No bottom-line judgment cleared the integrity checks; see the gaps.',
    evidenceIds: result.bottomLine.flatMap(entryIds),
  }, 'summary', true);

  // 02 Why it matters: the purpose, then the analyst's reading of it and significance.
  const whyIds = result.bottomLine.flatMap(entry => idsOf(entry.sourceUrls)), why = paragraphs(result.soWhat);
  add({
    title: 'Why it matters', headline: `For the ${line(request.recipient)} · ${line(request.decisionType)}`,
    content: [`**Purpose of this inquiry:** ${sentence(line(request.purpose))}`, ...why.map((text, index) => index === why.length - 1 ? `${text}${cite(whyIds)}` : text)].join('\n') || `**Purpose of this inquiry:** ${sentence(line(request.purpose))}`,
    evidenceIds: whyIds,
  }, undefined, true);

  // 02 Identity resolution (essential): who/what the entity is, canonical identifiers, and a confidence in the resolution itself.
  const resolution = result.resolution;
  add({
    title: 'Identity resolution', headline: 'Who or what the subject is',
    content: [
      `**${sentence(line(resolution.canonicalName) || line(request.subject))}** (${line(DELIVERABLE_NAMES[request.entityType])}). ${sentence(line(resolution.summary))} ${LEVEL[resolution.confidence]} confidence in the resolution.${support(resolution)}`,
      resolution.disambiguation ? `Disambiguation: ${sentence(line(resolution.disambiguation))}` : '',
      resolution.aliases.length ? `Known aliases: ${join(resolution.aliases)}.` : '',
    ].filter(Boolean).join('\n'),
    evidenceIds: entryIds(resolution),
    visuals: resolution.identifiers.length ? [{ type: 'table', placement: 'after', title: 'Canonical identifiers', columns: ['Identifier', 'Value'], rows: resolution.identifiers.map(item => [cell(item.kind), cell(item.value)]) }] : [],
  }, 'resolution', true);

  // 03 Descriptive profile: the dimensions relevant to the type, each a fact paired with what it means.
  if (result.profile.length) {
    const byDimension = PROFILE_DIMENSIONS.filter(dimension => result.profile.some(entry => entry.dimension === dimension));
    add({
      title: 'Descriptive profile', headline: 'The groundwork across the doctrine\'s dimensions',
      content: byDimension.map(dimension => {
        const entries = result.profile.filter(entry => entry.dimension === dimension);
        return [`**${DIMENSION[dimension]}**`, ...entries.map(entry => `- ${sentence(line(entry.finding))} What it means: ${sentence(line(entry.implication))}${level(entry)}${support(entry)}`)].join('\n');
      }).join('\n'),
      evidenceIds: result.profile.flatMap(entryIds),
    }, 'profile');
  }

  // 04 Current reporting: recent activity and the direction of change within the time window.
  if (result.currentReporting.length) add({
    title: 'Current reporting', headline: `The motion · past ${request.timeframeDays} ${request.timeframeDays === 1 ? 'day' : 'days'}`,
    content: result.currentReporting.map(entry => `- **${sentence(line(entry.headline))}**${entry.date ? ` (${line(entry.date)})` : ''} ${entry.direction ? `Direction: ${sentence(line(entry.direction))}` : ''}${level(entry)}${support(entry)}`).join('\n'),
    evidenceIds: result.currentReporting.flatMap(entryIds),
  }, 'reporting');

  // 05 Circulating & unconfirmed claims: speculative until a non-social source read in full settles them.
  if (result.claims.length) {
    const ordered = [...result.claims].sort((a, b) => (a.status === 'unconfirmed' ? 0 : 1) - (b.status === 'unconfirmed' ? 0 : 1) || b.sightings.mentions - a.sightings.mentions);
    add({
      title: 'Circulating claims', headline: 'Speculative until confirmed',
      content: ordered.map(claim => {
        const seen = claim.sightings, platforms = seen.platforms.map(entry => `${entry.platform} ${entry.mentions}`).join(', ');
        const resolution = claim.status === 'confirmed' ? ` Confirmed by${cite(idsOf(claim.resolvedBy))}.` : claim.status === 'contradicted' ? ` Refuted by${cite(idsOf(claim.resolvedBy))}.` : '';
        const own = [...idsOf(claim.sourceUrls), ...idsOf(claim.resolvedBy), ...idsOf(claim.verification?.sourceUrls)];
        const check = claim.verification ? ` Check: ${CHECKED[claim.verification.status]}${claim.verification.note ? `, ${sentence(linked(line(claim.verification.note), own))}` : '.'}${cite(idsOf(claim.verification.sourceUrls))}` : '';
        return `- **${CLAIM_LABEL[claim.status]}: ${sentence(line(claim.claim))}** ${LEVEL[claim.confidence]} confidence that it is accurate.${claim.attribution ? ` Attributed to ${sentence(line(claim.attribution))}` : ''} Seen ${seen.mentions} ${seen.mentions === 1 ? 'time' : 'times'} (${platforms}); first seen ${stamp(seen.firstSeen)}, last seen ${stamp(seen.lastSeen)}. ${sentence(linked(line(claim.rationale), own))}${resolution}${check}${cite(idsOf(claim.sourceUrls))}`;
      }).join('\n'),
      evidenceIds: ordered.flatMap(claim => [...idsOf(claim.sourceUrls), ...idsOf(claim.resolvedBy), ...idsOf(claim.verification?.sourceUrls)]),
      visuals: [{ type: 'callout', placement: 'before', label: 'Speculative until confirmed', text: `These claims circulate in the reporting and social posts this run collected. Unless marked confirmed, none is established as fact as of ${stamp(result.collectedAt)}: treat them as leads to confirm. Counts describe this run's sample, not platform-wide volume.` }],
    }, 'claims');
  }

  // 06 Evaluative synthesis: stature, exposure, the decision-making profile, and probable courses of action.
  const synthesis: string[] = [];
  if (result.stature.length) synthesis.push('**Strategic stature**', ...result.stature.map(entry => `- ${sentence(line(entry.finding))}${entry.detail ? ` ${sentence(line(entry.detail))}` : ''}${level(entry)}${support(entry)}`));
  if (result.vulnerabilities.length) synthesis.push('**Specific vulnerabilities / exposure**', ...result.vulnerabilities.map(entry => `- ${sentence(line(entry.exposure))}${entry.detail ? ` ${sentence(line(entry.detail))}` : ''}${level(entry)}${support(entry)}`));
  if (result.decisionProfile.length) synthesis.push('**Decision-making profile**', ...result.decisionProfile.map(entry => `- ${sentence(line(entry.pattern))}${entry.detail ? ` ${sentence(line(entry.detail))}` : ''}${entry.researchBasis ? ` Basis: ${sentence(line(entry.researchBasis))}` : ''}${level(entry)}${support(entry)}`));
  if (result.coursesOfAction.length) synthesis.push('**Probable courses of action**', ...result.coursesOfAction.map(entry => `- **${COA[entry.kind]}:** ${sentence(line(entry.action))}${entry.rationale ? ` ${sentence(line(entry.rationale))}` : ''}${level(entry)}${support(entry)}`));
  if (synthesis.length) add({
    title: 'Evaluative synthesis', headline: 'Stature, exposure, decision-making and courses of action',
    content: ['Capabilities and intentions are kept distinct: stated or inferred intentions are estimates, never facts.', ...synthesis].join('\n'),
    evidenceIds: [...result.stature, ...result.vulnerabilities, ...result.decisionProfile, ...result.coursesOfAction].flatMap(entryIds),
  }, 'synthesis');

  // 07 Influence exposure & susceptibility.
  if (result.influence.length) add({
    title: 'Influence exposure and susceptibility', headline: 'Where the subject is reachable',
    content: result.influence.map(entry => `- **${sentence(line(entry.channel))}**${entry.susceptibility ? ` Susceptibility: ${sentence(line(entry.susceptibility))}` : ''}${entry.detail ? ` ${sentence(line(entry.detail))}` : ''}${level(entry)}${support(entry)}`).join('\n'),
    evidenceIds: result.influence.flatMap(entryIds),
  }, 'influence');

  // 08 Sphere of influence & network analysis: associates by role and tie only.
  if (result.network.length) add({
    title: 'Sphere of influence and network analysis', headline: 'The network around the subject',
    content: 'Associates are characterised by role and tie only, to illuminate the subject; private associates are not deep-profiled.',
    evidenceIds: result.network.flatMap(entryIds),
    visuals: [{ type: 'table', placement: 'after', columns: ['Associate', 'Role', 'Tie and direction', 'Confidence', 'Sources'], rows: result.network.map(entry => [cell(entry.name), cell(entry.role), [entry.tie, entry.direction].map(value => line(value)).filter(Boolean).join('; ') || '—', levelCell(entry), sourcesCell(entry)]) }],
  }, 'network');

  // 09 Authenticity, content reliability & bias: assessed/suspected, never asserted.
  if (result.contentReliability.length) add({
    title: 'Authenticity, content reliability and bias', headline: 'Assessed, not asserted',
    content: ['Amplification alone is not attribution, and a coherent story is not proof of coordination. Findings are assessed or suspected with evidence, never asserted.', ...result.contentReliability.map(entry => `- **${sentence(line(entry.signal))}**${entry.assessment ? ` ${sentence(line(entry.assessment))}` : ''}${level(entry)}${support(entry)}`)].join('\n'),
    evidenceIds: result.contentReliability.flatMap(entryIds),
  }, 'authenticity');

  // 10 Sentiment: GRIDICON measurements, including the audience's reception of the subject.
  const sentiment = result.sentiment;
  if (sentiment) {
    const quotations = sentiment.targets.filter(target => target.status === 'assessed').flatMap(target => target.quotations.map(quotation => ({ target, quotation })));
    add({
      title: 'Sentiment', headline: 'GRIDICON measurements · reach is not favorability',
      content: [sentence(line(sentiment.method)), sentence(line(sentiment.floor)), `${sentiment.scored} items measured; ${sentiment.notMeasured} in languages GRIDICON does not cover were not measured.`,
        ...(quotations.length ? ['**Strongest measured passages**', ...quotations.map(({ target, quotation }) => `- **${line(target.name)}:** “${line(quotation.excerpt)}” Compound ${quotation.gridicon.polarity.compound.toFixed(3)}.${cite([quotation.sourceId])}`)] : []),
        sentence(line(readerNotice(sentiment.boundaryNotice)))].join('\n'),
      evidenceIds: quotations.map(({ quotation }) => quotation.sourceId),
      visuals: [{ type: 'table', placement: 'before', title: 'Measured tone by target', columns: ['Target', 'Status', 'Measured items', 'Publishers or authors', 'Negative / neutral / positive', 'Mean compound'],
        rows: sentiment.targets.map(target => [`${line(target.name)}\n${target.kind === 'overall' ? 'All collected' : target.kind}`, target.status === 'assessed' ? 'Assessed' : 'Too few for an assessment', `${target.items} (${target.posts} posts, ${target.articles} articles)`, String(target.publishers), `${target.negative} / ${target.neutral} / ${target.positive}`, target.meanCompound === null ? '—' : target.meanCompound.toFixed(3)]) }],
    }, 'sentiment');
  }

  // 11 Recommendations, incl. the Magruder-grounded conduit & approach read with its defensive reading.
  if (result.recommendations.length || result.conduits.length) add({
    title: 'Recommendations', headline: 'For your decision',
    content: [
      ...result.recommendations.map(entry => `- **${sentence(line(entry.action))}**${entry.rationale ? ` ${sentence(line(entry.rationale))}` : ''}${entry.risks ? ` Risks: ${sentence(line(entry.risks))}` : ''}${level(entry)}${support(entry)}`),
      ...(result.conduits.length ? ['**Conduit & approach (Magruder-grounded: lawful, overt, truthful options only)**',
        ...result.conduits.map(entry => `- **${CONDUIT_KIND[entry.kind]}:** ${sentence(line(entry.approach))}${entry.rationale ? ` ${sentence(line(entry.rationale))}` : ''}${entry.defensive ? ` Defensive reading: ${sentence(line(entry.defensive))}` : ''}${level(entry)}${support(entry)}`)] : []),
    ].join('\n'),
    evidenceIds: [...result.recommendations, ...result.conduits].flatMap(entryIds),
    visuals: [{ type: 'callout', placement: 'before', label: 'Decision stays with you', text: 'These answer your stated purpose. The investigator was instructed to propose only lawful, overt and truthful activity, with the defensive reading alongside; confirm each before acting. None is an order or an official position.' }],
  }, 'recommendations');

  // 12 Intelligence gaps.
  if (result.gaps.length) add({
    title: 'Intelligence gaps', headline: 'Named unknowns',
    content: result.gaps.map(gap => `- **${sentence(line(gap.gap))}** Impact: ${sentence(line(gap.impact))}`).join('\n'),
    evidenceIds: [],
  }, 'gaps');

  const open = input.open.filter(item => item.read.length || item.search.length || item.note);
  if (open.length) add({
    title: 'What happens next', headline: 'Collection that would settle open questions',
    content: open.map(item => `- **${sentence(plain(item.subject))}**${item.read.length ? ` Read in full:${cite(item.read.filter(id => byId.has(id)))}.` : ''}${item.search.length ? ` Search: ${item.search.map(query => `“${plain(query)}”`).join('; ')}.` : ''}${item.note ? ` ${sentence(plain(item.note))}` : ''}`).join('\n'),
    evidenceIds: open.flatMap(item => item.read.filter(id => byId.has(id))),
  });

  // 13 Method and coverage: what a reader needs to weigh the analysis. How the run went (the model, rounds and timings,
  // collector calls, providers and their outcomes, a register of how each source was fetched) never appears in a report
  // (owner direction, 2026-10-15); the run result keeps it for the Mission Conductor. The section cites nothing, so the
  // sources and reporting notes list only the sources the report cites.
  const run = result.run, coverage = result.coverage, agent = result.agent, posture = result.posture;
  const claimsWith = (status: 'confirmed' | 'contradicted' | 'unconfirmed') => result.claims.filter(claim => claim.status === status).length;
  add({
    title: 'Method and coverage', headline: 'How this analysis was produced',
    content: [
      `**Investigator:** ${line(agent.scope.label)}, built for this assessment.`,
      `**Safety posture:** ${line(DELIVERABLE_NAMES[posture.entityType])}${posture.status ? `, subject status ${line(posture.status)}` : ''}. ${posture.minor ? 'The subject is a minor: the decision, influence, sphere and conduit layers are never run.' : posture.statusCheck ? sentence(line(posture.statusCheck)) : posture.eligibility.decision ? 'Eligible for the full analysis, including the deep layers.' : 'Private individual: the specific-vulnerabilities synthesis and the decision, influence, sphere and conduit layers are withheld.'}`,
      `**Collection:** public sources from the last ${request.timeframeDays} ${request.timeframeDays === 1 ? 'day' : 'days'} to ${stamp(result.collectedAt)}: ${result.sources.length} sources, ${run.readInFull} read in full. Languages searched: ${coverage.editions.join(', ') || 'none'}${coverage.unsupportedLanguages.length ? `; not searched: ${coverage.unsupportedLanguages.join(', ')}` : ''}.`,
      ...(result.claims.length ? [`**Circulating claims:** ${claimsWith('confirmed')} confirmed, ${claimsWith('contradicted')} refuted and ${claimsWith('unconfirmed')} unconfirmed; unconfirmed claims are speculative.`] : []),
      `**Images:** ${request.includeImages ? 'included where a cited source carries one; an image is not confirmation' : 'not included; turn images on in the intake to include them'}.`,
    ].join('\n'),
    evidenceIds: [],
  }, 'method');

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

  // The header and executive summary pass the same checks.
  const anyId = [...ids][0];
  const headerPasses = (value: Partial<FormattedReport>) => { try { validateFormattedReport(GENERAL, { format: 'General', ...value, sections: proxy({ title: 'Header', content: '.', evidenceIds: [] }, anyId ?? 'S1') }, new Set(ids), corpus); return true; } catch { return false; } };
  const deliverableName = DELIVERABLE_NAMES[request.entityType];
  const header = {
    deliverableName: line(result.deliverableName) || deliverableName,
    title: line(result.title) || line(resolution.canonicalName) || line(request.subject),
    focus: line(result.focus) || `${line(request.decisionType)} for the ${line(request.recipient)}`,
  };
  const safeHeader = headerPasses(header) ? header : headerPasses({ ...header, deliverableName }) ? { ...header, deliverableName } : { deliverableName, title: line(request.subject), focus: `${line(request.decisionType)} for the ${line(request.recipient)}` };
  const lowest = result.bottomLine.reduce<ConfidenceLevel>((low, judgment) => RANK[judgment.confidence] < RANK[low] ? judgment.confidence : low, 'high');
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
  if (analystBasis && basis === `${redactedBasis} ${computed}`.trim() && redactedBasis !== analystBasis) redacted.push(`Confidence basis: “${excerpt(redactedBasis)}”`);
  else if (analystBasis && !basis.startsWith(analystBasis) && basis === computed) withheld.push(`Confidence basis: “${excerpt(redactedBasis)}”`);
  const report: FormattedReport = { format: 'General', ...safeHeader, bottomLine, confidence: { level: LEVEL[lowest], basis }, sections: checked };

  /** Where withheld entries sit: the sections they belong to, not their text. */
  const inSections = (items: readonly string[]) => [...new Set(items.map(item => item.split(/[:,“]/)[0].trim()).filter(Boolean))].join(', ');
  const gaps = [
    ...result.limitations.map(limitation => sentence(line(limitation))),
    ...(redacted.length ? [`${redacted.length} ${redacted.length === 1 ? 'entry keeps its place with an amount' : 'entries keep their place with an amount'} withheld, because the collected sources do not state it in that form; check the cited sources for the figure, in ${inSections(redacted)}.`] : []),
    ...(withheld.length ? [`${withheld.length} ${withheld.length === 1 ? 'item was' : 'items were'} withheld because ${withheld.length === 1 ? 'it' : 'they'} did not pass the TraceGrid Report Standard's integrity checks (a number or quantity not stated in the collected sources, or a marking), in ${inSections(withheld)}.`] : []),
  ];
  return { report, sources, gaps, withheld: withheld.length };
}

/** The report drawn by the locked renderer: the TraceGrid frame, sections, visuals, sources and footer. */
export function renderEntitySearchReport(built: Built, generatedAt: string): RenderedReport {
  return renderWorkspaceBriefing({ result: { formattedReport: built.report, title: built.report.title ?? 'Entity Search', summary: '', gaps: built.gaps } as never, generatedAt }, built.sources, { statusLabel: 'Draft · analyst review required', revision: generatedAt });
}
