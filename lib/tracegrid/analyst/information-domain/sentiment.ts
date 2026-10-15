import 'server-only';
import { accountOf, isPost } from './social';
import { attachGridiconToHandoff, GRIDICON_BOUNDARY_NOTICE } from '@/lib/tracegrid/vader/gridicon-handoff';
import type { GridiconMeasurement, InformationSource, SentimentAssessment, SentimentTarget } from './contract';

/** A target's tone is assessed only on at least this many measured items from this many independent publishers or authors. */
export const SENTIMENT_MIN_ITEMS = 5;
export const SENTIMENT_MIN_PUBLISHERS = 3;
const QUOTE = 280, SAMPLES = 3, MAX_SENTENCES = 60;
/** VADER's standard cut-offs on the GRIDICON compound: at or above 0.05 is positive, at or below -0.05 negative. */
const tone = (compound: number) => compound >= 0.05 ? 'positive' : compound <= -0.05 ? 'negative' : 'neutral';

const ENGLISH = new Set(['the', 'and', 'of', 'to', 'in', 'is', 'that', 'for', 'with', 'on', 'was', 'are', 'it', 'as', 'at', 'by', 'this', 'from', 'be', 'have', 'has', 'not', 'they', 'were', 'which', 'their', 'will', 'would', 'been', 'its', 'but', 'or', 'an', 'he', 'she', 'we', 'you', 'said']);
/** Function words of other languages written in Latin script, so their text is not taken for English. */
const OTHER = new Set(['de', 'la', 'el', 'los', 'las', 'que', 'y', 'en', 'del', 'por', 'una', 'para', 'con', 'le', 'les', 'des', 'et', 'est', 'du', 'pour', 'dans', 'une', 'pas', 'il', 'che', 'di', 'della', 'e', 'per', 'non', 'sono', 'um', 'uma', 'não', 'com', 'os', 'das', 'der', 'die', 'das', 'und', 'ist', 'nicht', 'mit', 'het', 'een', 'van', 'zijn', 'niet', 'ng', 'mga', 'sa', 'ang', 'yang', 'dan', 'di', 'ini', 'itu', 've', 'bir', 'bu', 'için', 'na', 'ya', 'wa', 'kwa', 'się', 'nie', 'jest', 'w', 'z']);

/**
 * Whether a text is English, the one language GRIDICON's tone is reliable in: Latin script, a high share of English
 * function words, and well over any other Latin-script language's. Everything else is not measured rather than guessed.
 */
export function isEnglish(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length < 20 || letters.filter(letter => /[A-Za-z]/.test(letter)).length / letters.length < 0.95) return false;
  const words = text.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean);
  if (words.length < 6) return false;
  const english = words.filter(word => ENGLISH.has(word)).length / words.length, other = words.filter(word => OTHER.has(word) && !ENGLISH.has(word)).length / words.length;
  return english >= 0.08 && english >= other * 3;
}

const sentences = (text: string) => text.split(/(?<=[.!?…])\s+|\n+/).map(part => part.trim()).filter(part => part.length >= 20).slice(0, MAX_SENTENCES);
/** One GRIDICON measurement through its sanctioned handoff entry point, paired with the quotation it measures. */
function measure(quotation: string): GridiconMeasurement | null {
  return (attachGridiconToHandoff({ quotation, quotationLanguage: 'eng' }).gridicon ?? null) as GridiconMeasurement | null;
}
/** A post's own text once: a caption whose first line is also its title is not counted twice. */
const postText = (source: InformationSource) => {
  const title = source.title.trim(), snippet = (source.snippet ?? '').trim();
  return snippet.startsWith(title) ? snippet : [title, snippet].filter(Boolean).join(' ');
};
/** One publisher per outlet: the site for articles, the account for posts. */
const publisherOf = (source: InformationSource) => {
  if (isPost(source)) return accountOf(source).trim().toLowerCase();
  try { return new URL(source.url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return source.publisher.trim().toLowerCase(); }
};

type Scored = { source: InformationSource; kind: 'post' | 'article'; compound: number; sample: { excerpt: string; gridicon: GridiconMeasurement } };

/**
 * Measures what the run read from the information environment: social posts (their own text) and articles read in full
 * (sentence by sentence). Headlines and snippets of unread articles, expert-context check results and official documents
 * are not measured. Non-English text is counted as not measured.
 */
export function scoreSources(sources: readonly InformationSource[], texts: ReadonlyMap<string, string>): { scored: Scored[]; notMeasured: number } {
  const scored: Scored[] = [];
  let notMeasured = 0;
  for (const source of sources) {
    if (source.purpose === 'verification' || source.purpose === 'reference') continue;
    const full = texts.get(source.id), post = isPost(source) ? postText(source) : '';
    if (!full && !post) continue;
    const text = full ?? post;
    if (source.conduit === 'news-index' && source.edition && source.edition !== 'English' || !isEnglish(text)) { notMeasured++; continue; }
    const parts = full ? sentences(full) : [post.slice(0, 2_000)];
    const measured = parts.flatMap(part => { const gridicon = measure(part); return gridicon ? [{ part, gridicon }] : []; });
    if (!measured.length) { notMeasured++; continue; }
    const compound = measured.reduce((total, item) => total + item.gridicon.polarity.compound, 0) / measured.length;
    const strongest = measured.reduce((best, item) => Math.abs(item.gridicon.polarity.compound) > Math.abs(best.gridicon.polarity.compound) ? item : best);
    scored.push({ source, kind: isPost(source) ? 'post' : 'article', compound, sample: { excerpt: strongest.part.slice(0, QUOTE), gridicon: strongest.gridicon } });
  }
  return { scored, notMeasured };
}

function target(kind: SentimentTarget['kind'], name: string, items: readonly Scored[]): SentimentTarget {
  const publishers = new Set(items.map(item => publisherOf(item.source))).size;
  const assessed = items.length >= SENTIMENT_MIN_ITEMS && publishers >= SENTIMENT_MIN_PUBLISHERS;
  const counts = { negative: 0, neutral: 0, positive: 0 };
  for (const item of items) counts[tone(item.compound)]++;
  return {
    kind, name, status: assessed ? 'assessed' : 'insufficient', items: items.length, posts: items.filter(item => item.kind === 'post').length, articles: items.filter(item => item.kind === 'article').length, publishers, ...counts,
    meanCompound: items.length ? Number((items.reduce((total, item) => total + item.compound, 0) / items.length).toFixed(4)) : null,
    quotations: [...items].sort((a, b) => Math.abs(b.compound) - Math.abs(a.compound)).slice(0, SAMPLES).map(item => ({ sourceId: item.source.id, sourceUrl: item.source.url, excerpt: item.sample.excerpt, gridicon: item.sample.gridicon })),
  };
}

type Named = { name?: string; title?: string; sourceUrls?: string[] };
/**
 * Measured tone overall, and of the sources the analysis cites for each narrative, actor and audience (tone of those
 * sources, not tone toward the target). A target below the floor is insufficient for a defensible assessment.
 * Measurements are not evidence or intent.
 */
export function assessSentiment(sources: readonly InformationSource[], texts: ReadonlyMap<string, string>, analysis: { narratives?: Named[]; actors?: Named[]; audiences?: Named[] }): SentimentAssessment {
  const { scored, notMeasured } = scoreSources(sources, texts);
  const byUrl = new Map(scored.map(item => [item.source.url, item]));
  const cited = (entry: Named) => [...new Set(entry.sourceUrls ?? [])].flatMap(url => byUrl.get(url) ?? []);
  const targets: SentimentTarget[] = [
    target('overall', 'Social posts', scored.filter(item => item.kind === 'post')),
    target('overall', 'Articles read in full', scored.filter(item => item.kind === 'article')),
    ...(analysis.narratives ?? []).map(entry => target('narrative', entry.title ?? 'Narrative', cited(entry))),
    ...(analysis.actors ?? []).map(entry => target('actor', entry.name ?? 'Actor', cited(entry))),
    ...(analysis.audiences ?? []).map(entry => target('audience', entry.name ?? 'Audience', cited(entry))),
  ].filter(item => item.kind === 'overall' || item.items > 0);
  return {
    method: 'GRIDICON measurements (VADER polarity) through the sanctioned handoff entry point, on English social posts and English articles read in full, sentence by sentence. Tone counts use the standard ±0.05 compound cut-offs; the mean is of item means. A target shows the tone of the sources cited for it, not tone toward it.',
    floor: `A tone is assessed only on at least ${SENTIMENT_MIN_ITEMS} measured items from at least ${SENTIMENT_MIN_PUBLISHERS} independent publishers or authors; below that it is insufficient for a defensible assessment.`,
    boundaryNotice: GRIDICON_BOUNDARY_NOTICE, scored: scored.length, notMeasured, languages: scored.length ? ['eng'] : [], targets,
  };
}
