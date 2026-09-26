import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Faithful port of SentimentIntensityAnalyzer from cjhutto/vaderSentiment (MIT).
 * Cite: Hutto, C.J. & Gilbert, E.E. (2014). VADER: A Parsimonious Rule-based Model
 * for Sentiment Analysis of Social Media Text. ICWSM-14.
 * This module scores text. It does not search, translate, or judge a sample.
 */

const B_INCR = 0.293;
const B_DECR = -0.293;
const C_INCR = 0.733;
const N_SCALAR = -0.74;
const PUNCTUATION = new Set(`!"#$%&'()*+,-./:;<=>?@[\\]^_\`{|}~`);

const NEGATE = new Set([
  'aint', 'arent', 'cannot', 'cant', 'couldnt', 'darent', 'didnt', 'doesnt',
  "ain't", "aren't", "can't", "couldn't", "daren't", "didn't", "doesn't",
  'dont', 'hadnt', 'hasnt', 'havent', 'isnt', 'mightnt', 'mustnt', 'neither',
  "don't", "hadn't", "hasn't", "haven't", "isn't", "mightn't", "mustn't",
  'neednt', "needn't", 'never', 'none', 'nope', 'nor', 'not', 'nothing', 'nowhere',
  'oughtnt', 'shant', 'shouldnt', 'uhuh', 'wasnt', 'werent',
  "oughtn't", "shan't", "shouldn't", 'uh-uh', "wasn't", "weren't",
  'without', 'wont', 'wouldnt', "won't", "wouldn't", 'rarely', 'seldom', 'despite',
]);

const BOOSTER_DICT: Record<string, number> = {
  absolutely: B_INCR, amazingly: B_INCR, awfully: B_INCR,
  completely: B_INCR, considerable: B_INCR, considerably: B_INCR,
  decidedly: B_INCR, deeply: B_INCR, effing: B_INCR, enormous: B_INCR, enormously: B_INCR,
  entirely: B_INCR, especially: B_INCR, exceptional: B_INCR, exceptionally: B_INCR,
  extreme: B_INCR, extremely: B_INCR,
  fabulously: B_INCR, flipping: B_INCR, flippin: B_INCR, frackin: B_INCR, fracking: B_INCR,
  fricking: B_INCR, frickin: B_INCR, frigging: B_INCR, friggin: B_INCR, fully: B_INCR,
  fuckin: B_INCR, fucking: B_INCR, fuggin: B_INCR, fugging: B_INCR,
  greatly: B_INCR, hella: B_INCR, highly: B_INCR, hugely: B_INCR,
  incredible: B_INCR, incredibly: B_INCR, intensely: B_INCR,
  major: B_INCR, majorly: B_INCR, more: B_INCR, most: B_INCR, particularly: B_INCR,
  purely: B_INCR, quite: B_INCR, really: B_INCR, remarkably: B_INCR,
  so: B_INCR, substantially: B_INCR,
  thoroughly: B_INCR, total: B_INCR, totally: B_INCR, tremendous: B_INCR, tremendously: B_INCR,
  uber: B_INCR, unbelievably: B_INCR, unusually: B_INCR, utter: B_INCR, utterly: B_INCR,
  very: B_INCR,
  almost: B_DECR, barely: B_DECR, hardly: B_DECR, 'just enough': B_DECR,
  'kind of': B_DECR, kinda: B_DECR, kindof: B_DECR, 'kind-of': B_DECR,
  less: B_DECR, little: B_DECR, marginal: B_DECR, marginally: B_DECR,
  occasional: B_DECR, occasionally: B_DECR, partly: B_DECR,
  scarce: B_DECR, scarcely: B_DECR, slight: B_DECR, slightly: B_DECR, somewhat: B_DECR,
  'sort of': B_DECR, sorta: B_DECR, sortof: B_DECR, 'sort-of': B_DECR,
};

const SPECIAL_CASES: Record<string, number> = {
  'the shit': 3, 'the bomb': 3, 'bad ass': 1.5, badass: 1.5, 'bus stop': 0,
  'yeah right': -2, 'kiss of death': -1.5, 'to die for': 3,
  'beating heart': 3.1, 'broken heart': -2.9,
};

export type VaderPolarity = { neg: number; neu: number; pos: number; compound: number };

const lexiconDir = dirname(fileURLToPath(import.meta.url));

function table(name: string): Map<string, string> {
  const rows = new Map<string, string>();
  for (const line of readFileSync(join(lexiconDir, name), 'utf8').replace(/\n$/, '').split('\n')) {
    if (!line.trim()) continue;
    const [key, value] = line.trim().split('\t');
    if (key !== undefined && value !== undefined) rows.set(key, value);
  }
  return rows;
}

const lexicon = new Map<string, number>();
for (const [word, measure] of table('vader_lexicon.txt')) lexicon.set(word, Number(measure));
const emojis = table('emoji_utf8_lexicon.txt');

/**
 * Merge additional tokens into the shared VADER lexicon.  Called at module
 * load by ``gridicon-lexicon.ts`` to add culturally nuanced entries.  Each
 * token's valence must stay inside VADER's -4..+4 range or the merge throws.
 * The merge is additive: existing English keys are only overwritten when the
 * caller explicitly wants that (GRIDICON pins its one English overlap,
 * ``propaganda``, to VADER's own value so English scoring is unchanged).
 */
export function registerLexiconEntries(
  entries: Iterable<{ token: string; valence: number }>,
): void {
  for (const entry of entries) {
    if (typeof entry.token !== 'string' || entry.token.trim() === '') continue;
    if (!Number.isFinite(entry.valence) || entry.valence < -4 || entry.valence > 4) {
      throw new Error(`valence out of VADER range for token ${JSON.stringify(entry.token)}: ${entry.valence}`);
    }
    lexicon.set(entry.token.toLowerCase(), entry.valence);
  }
}

/** Look up a token in the shared lexicon.  Returns undefined when absent. */
export function lookupLexicon(token: string): number | undefined {
  return lexicon.get(token.toLowerCase());
}

function isUpper(word: string): boolean {
  let cased = false;
  for (const char of word) {
    const upper = char.toUpperCase();
    const lower = char.toLowerCase();
    if (upper === lower) continue;
    cased = true;
    if (char !== upper) return false;
  }
  return cased;
}

function stripPunctuationIfWord(token: string): string {
  let start = 0;
  let end = token.length;
  while (start < end && PUNCTUATION.has(token[start]!)) start += 1;
  while (end > start && PUNCTUATION.has(token[end - 1]!)) end -= 1;
  const stripped = token.slice(start, end);
  return stripped.length <= 2 ? token : stripped;
}

function negated(words: string[]): boolean {
  const lower = words.map(word => word.toLowerCase());
  return lower.some(word => NEGATE.has(word) || word.includes("n't"));
}

function normalize(score: number, alpha = 15): number {
  const norm = score / Math.sqrt(score * score + alpha);
  if (norm < -1) return -1;
  if (norm > 1) return 1;
  return norm;
}

function pythonRound(value: number, digits: number): number {
  const factor = 10 ** digits;
  const shifted = value * factor;
  const sign = shifted < 0 ? -1 : 1;
  const absolute = Math.abs(shifted);
  const base = Math.floor(absolute);
  const fraction = absolute - base;
  const whole = Math.abs(fraction - 0.5) < 1e-8 ? (base % 2 === 0 ? base : base + 1) : Math.round(absolute);
  const rounded = (sign * whole) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function hasBooster(token: string): boolean {
  return Object.hasOwn(BOOSTER_DICT, token);
}

function scalarIncDec(word: string, valence: number, capDifferential: boolean): number {
  const lower = word.toLowerCase();
  if (!hasBooster(lower)) return 0;
  let scalar = BOOSTER_DICT[lower]!;
  if (valence < 0) scalar *= -1;
  if (isUpper(word) && capDifferential) scalar += valence > 0 ? C_INCR : -C_INCR;
  return scalar;
}

function butCheck(words: string[], sentiments: number[]): number[] {
  const lower = words.map(word => word.toLowerCase());
  const butAt = lower.indexOf('but');
  if (butAt < 0) return sentiments;
  for (let cursor = 0; cursor < sentiments.length; cursor += 1) {
    const sentiment = sentiments[cursor]!;
    const index = sentiments.indexOf(sentiment);
    if (index < butAt) sentiments.splice(index, 1, sentiment * 0.5);
    else if (index > butAt) sentiments.splice(index, 1, sentiment * 1.5);
  }
  return sentiments;
}

function specialIdioms(valence: number, words: string[], index: number): number {
  const lower = words.map(word => word.toLowerCase());
  const sequences = [
    `${lower[index - 1]} ${lower[index]}`,
    `${lower[index - 2]} ${lower[index - 1]} ${lower[index]}`,
    `${lower[index - 2]} ${lower[index - 1]}`,
    `${lower[index - 3]} ${lower[index - 2]} ${lower[index - 1]}`,
    `${lower[index - 3]} ${lower[index - 2]}`,
  ];
  for (const sequence of sequences) {
    if (Object.hasOwn(SPECIAL_CASES, sequence)) {
      valence = SPECIAL_CASES[sequence]!;
      break;
    }
  }
  if (lower.length - 1 > index) {
    const ahead = `${lower[index]} ${lower[index + 1]}`;
    if (Object.hasOwn(SPECIAL_CASES, ahead)) valence = SPECIAL_CASES[ahead]!;
  }
  if (lower.length - 1 > index + 1) {
    const ahead = `${lower[index]} ${lower[index + 1]} ${lower[index + 2]}`;
    if (Object.hasOwn(SPECIAL_CASES, ahead)) valence = SPECIAL_CASES[ahead]!;
  }
  for (const gram of [
    `${lower[index - 3]} ${lower[index - 2]} ${lower[index - 1]}`,
    `${lower[index - 3]} ${lower[index - 2]}`,
    `${lower[index - 2]} ${lower[index - 1]}`,
  ]) {
    if (hasBooster(gram)) valence += BOOSTER_DICT[gram]!;
  }
  return valence;
}

function negationCheck(valence: number, words: string[], start: number, index: number): number {
  const lower = words.map(word => word.toLowerCase());
  if (start === 0 && negated([lower[index - 1]!])) return valence * N_SCALAR;
  if (start === 1) {
    if (lower[index - 2] === 'never' && (lower[index - 1] === 'so' || lower[index - 1] === 'this')) return valence * 1.25;
    if (lower[index - 2] === 'without' && lower[index - 1] === 'doubt') return valence;
    if (negated([lower[index - 2]!])) return valence * N_SCALAR;
  }
  if (start === 2) {
    const neverSo = lower[index - 3] === 'never' && (lower[index - 2] === 'so' || lower[index - 2] === 'this');
    const nearbySo = lower[index - 1] === 'so' || lower[index - 1] === 'this';
    if (neverSo || nearbySo) return valence * 1.25;
    if (lower[index - 3] === 'without' && (lower[index - 2] === 'doubt' || lower[index - 1] === 'doubt')) return valence;
    if (negated([lower[index - 3]!])) return valence * N_SCALAR;
  }
  return valence;
}

function leastCheck(valence: number, words: string[], index: number): number {
  const lower = words.map(word => word.toLowerCase());
  const previous = lower[index - 1];
  if (previous === undefined || lexicon.has(previous) || previous !== 'least') return valence;
  if (index > 1) {
    const before = lower[index - 2];
    if (before !== 'at' && before !== 'very') return valence * N_SCALAR;
    return valence;
  }
  return valence * N_SCALAR;
}

function sentimentValence(valence: number, words: string[], item: string, index: number, capDifferential: boolean): number {
  const lower = item.toLowerCase();
  if (!lexicon.has(lower)) return valence;
  valence = lexicon.get(lower)!;
  const next = words[index + 1]?.toLowerCase();
  if (lower === 'no' && next !== undefined && lexicon.has(next)) valence = 0;
  const prev1 = words[index - 1]?.toLowerCase();
  const prev2 = words[index - 2]?.toLowerCase();
  const prev3 = words[index - 3]?.toLowerCase();
  if (prev1 === 'no' || prev2 === 'no' || (prev3 === 'no' && (prev1 === 'or' || prev1 === 'nor'))) {
    valence = lexicon.get(lower)! * N_SCALAR;
  }
  if (isUpper(item) && capDifferential) valence += valence > 0 ? C_INCR : -C_INCR;
  for (let start = 0; start < 3; start += 1) {
    const earlier = words[index - (start + 1)];
    if (earlier === undefined || lexicon.has(earlier.toLowerCase())) continue;
    let scalar = scalarIncDec(earlier, valence, capDifferential);
    if (start === 1 && scalar !== 0) scalar *= 0.95;
    if (start === 2 && scalar !== 0) scalar *= 0.9;
    valence += scalar;
    valence = negationCheck(valence, words, start, index);
    if (start === 2) valence = specialIdioms(valence, words, index);
  }
  return leastCheck(valence, words, index);
}

function punctuationEmphasis(text: string): number {
  const exclamations = Math.min(text.split('!').length - 1, 4);
  const questions = text.split('?').length - 1;
  const questionAmplifier = questions > 1 ? (questions <= 3 ? questions * 0.18 : 0.96) : 0;
  return exclamations * 0.292 + questionAmplifier;
}

function scoreValence(sentiments: number[], text: string): VaderPolarity {
  if (sentiments.length === 0) return { neg: 0, neu: 0, pos: 0, compound: 0 };
  let sum = sentiments.reduce((total, value) => total + value, 0);
  const emphasis = punctuationEmphasis(text);
  if (sum > 0) sum += emphasis;
  else if (sum < 0) sum -= emphasis;
  const compound = normalize(sum);
  let positive = 0;
  let negative = 0;
  let neutral = 0;
  for (const value of sentiments) {
    if (value > 0) positive += value + 1;
    if (value < 0) negative += value - 1;
    if (value === 0) neutral += 1;
  }
  if (positive > Math.abs(negative)) positive += emphasis;
  else if (positive < Math.abs(negative)) negative -= emphasis;
  const total = positive + Math.abs(negative) + neutral;
  return {
    neg: pythonRound(Math.abs(negative / total), 3),
    neu: pythonRound(Math.abs(neutral / total), 3),
    pos: pythonRound(Math.abs(positive / total), 3),
    compound: pythonRound(compound, 4),
  };
}

function withoutEmoji(text: string): string {
  let result = '';
  let previousSpace = true;
  for (const char of text) {
    const description = emojis.get(char);
    if (description !== undefined) {
      if (!previousSpace) result += ' ';
      result += description;
      previousSpace = false;
    } else {
      result += char;
      previousSpace = char === ' ';
    }
  }
  return result.trim();
}

/** Upstream polarity_scores. neg, neu, and pos are proportions; compound is the normalized valence. */
export function polarityScores(text: string): VaderPolarity {
  const prepared = withoutEmoji(String(text));
  const words = prepared.split(/\s+/).filter(word => word.length > 0).map(stripPunctuationIfWord);
  const capDifferential = words.some(isUpper) && words.some(word => !isUpper(word));
  const sentiments: number[] = [];
  words.forEach((item, index) => {
    if (hasBooster(item.toLowerCase())) {
      sentiments.push(0);
      return;
    }
    if (index < words.length - 1 && item.toLowerCase() === 'kind' && words[index + 1]!.toLowerCase() === 'of') {
      sentiments.push(0);
      return;
    }
    sentiments.push(sentimentValence(0, words, item, index, capDifferential));
  });
  return scoreValence(butCheck(words, sentiments), prepared);
}
