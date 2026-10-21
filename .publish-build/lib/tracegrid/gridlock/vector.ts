import type { AbstractMcpCategory } from './categories';
import { tokens } from './text';

/** A text that describes one category: a doctrinal capability's vocabulary, or a Mission Tool Map tool or server. */
export type VectorDoc = { category: AbstractMcpCategory; text: string };
export type Similarity = { score: number; text: string };

// Function words and the setup wording every provider description shares; neither says what a tool is for.
const STOP = new Set(`a about above after again against all also am an and any are as at be because been before being below between both but by can could
did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just me more most my
no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these they this those through
to too under until up very was we were what when where which while who whom why will with would you your yours please need needs want get make use using used
via per etc new one two three look check run find pull give tell help know see way thing things something anything
tracegrid mcp api tool server endpoint bearer authorization token key app granted grant connect connects connected directly discovery appear appears
documented streamable http https json rpc option adding require requires required authorized task tasks call calls worker supplied url uses`.split(/\s+/));
const CHARS = 4;
const CHAR_WEIGHT = 0.3;
/** Sublinear term frequency; letter groups carry fractional counts. */
const tf = (count: number) => count < 1 ? count : 1 + Math.log(count);

function features(text: string): Map<string, number> {
  const words = tokens(text).filter(word => word.length > 1 && !STOP.has(word) && !/^\d+$/.test(word));
  const counts = new Map<string, number>();
  const add = (feature: string, weight: number) => counts.set(feature, (counts.get(feature) ?? 0) + weight);
  words.forEach((word, index) => {
    add(word, 1);
    if (index > 0) add(`${words[index - 1]} ${word}`, 1);
    if (word.length > CHARS) for (let start = 0; start + CHARS <= word.length; start += 1) add(`#${word.slice(start, start + CHARS)}`, CHAR_WEIGHT);
  });
  return counts;
}

/**
 * A TF-IDF vector space over category texts: word, word-pair and letter-group features, so plurals, inflections and
 * misspellings still overlap. A category's similarity is the cosine of the prompt with its closest text. Deterministic,
 * with no model or network call.
 */
export class VectorIndex {
  private readonly idf = new Map<string, number>();
  private readonly postings = new Map<string, { doc: number; weight: number }[]>();
  private readonly docs: VectorDoc[];

  constructor(docs: readonly VectorDoc[]) {
    const seen = new Set<string>();
    this.docs = docs.filter(doc => doc.text.trim() && !seen.has(`${doc.category}\u0000${doc.text}`) && Boolean(seen.add(`${doc.category}\u0000${doc.text}`)));
    const counted = this.docs.map(doc => features(doc.text));
    const frequency = new Map<string, number>();
    for (const counts of counted) for (const feature of counts.keys()) frequency.set(feature, (frequency.get(feature) ?? 0) + 1);
    for (const [feature, count] of frequency) this.idf.set(feature, Math.log((this.docs.length + 1) / (count + 1)) + 1);
    counted.forEach((counts, doc) => {
      const weighted = [...counts.entries()].map(([feature, count]) => [feature, tf(count) * this.idf.get(feature)!] as const);
      const norm = Math.hypot(...weighted.map(([, weight]) => weight)) || 1;
      for (const [feature, weight] of weighted) {
        const list = this.postings.get(feature) ?? [];
        list.push({ doc, weight: weight / norm });
        this.postings.set(feature, list);
      }
    });
  }

  /** The prompt's best cosine in each category, with the text that produced it. */
  similarities(text: string): Map<AbstractMcpCategory, Similarity> {
    const weighted = [...features(text).entries()].filter(([feature]) => this.idf.has(feature))
      .map(([feature, count]) => [feature, tf(count) * this.idf.get(feature)!] as const);
    const norm = Math.hypot(...weighted.map(([, weight]) => weight));
    const dots = new Map<number, number>();
    if (norm) for (const [feature, weight] of weighted) for (const posting of this.postings.get(feature)!) dots.set(posting.doc, (dots.get(posting.doc) ?? 0) + (weight / norm) * posting.weight);
    const best = new Map<AbstractMcpCategory, Similarity>();
    for (const [doc, score] of dots) {
      const { category, text: source } = this.docs[doc];
      if (score > (best.get(category)?.score ?? 0)) best.set(category, { score, text: source });
    }
    return best;
  }
}

const built = new WeakMap<readonly VectorDoc[], VectorIndex>();
export function vectorIndex(docs: readonly VectorDoc[]): VectorIndex {
  let index = built.get(docs);
  if (!index) { index = new VectorIndex(docs); built.set(docs, index); }
  return index;
}
