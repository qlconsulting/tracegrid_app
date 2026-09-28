const KEEP = new Set(['news', 'ais', 'gps', 'ops', 'isis', 'sms', 'dns', 'analysis', 'series', 'species', 'status', 'bias', 'always', 'across', 'this', 'its', 'has',
  'was', 'is', 'us', 'yes', 'less', 'unless', 'focus', 'census', 'plus', 'basis', 'crisis', 'thesis', 'campus', 'corpus', 'bonus', 'virus', 'chaos', 'lens', 'pmesii']);

export function stem(word: string): string {
  if (word.length <= 3 || KEEP.has(word)) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(ches|shes|sses|xes|zes)$/.test(word)) return word.slice(0, -2);
  if (/(ss|us|is)$/.test(word)) return word;
  return word.endsWith('s') ? word.slice(0, -1) : word;
}

/** Lowercased words with punctuation removed and hyphenated words split, before stemming. */
export function words(text: string): string[] {
  return text.toLowerCase()
    .replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, ' ')
    .replace(/'s\b/g, '').replace(/[^a-z0-9&'\s-]/g, ' ').replace(/[-']/g, ' ')
    .split(/\s+/).filter(Boolean);
}

/** The words GRIDLOCK reads: `words` with plurals stemmed. */
export function tokens(text: string): string[] {
  return words(text).map(stem);
}
