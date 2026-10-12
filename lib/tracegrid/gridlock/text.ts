const KEEP = new Set(['news', 'ais', 'gps', 'ops', 'isis', 'sms', 'dns', 'analysis', 'series', 'species', 'status', 'bias', 'always', 'across', 'this', 'its', 'has',
  'was', 'is', 'us', 'yes', 'less', 'unless', 'focus', 'census', 'plus', 'basis', 'crisis', 'thesis', 'campus', 'corpus', 'bonus', 'virus', 'chaos', 'lens', 'pmesii']);

export function stem(word: string): string {
  if (word.length <= 3 || KEEP.has(word)) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(ches|shes|sses|xes|zes)$/.test(word)) return word.slice(0, -2);
  if (/(ss|us|is)$/.test(word)) return word;
  return word.endsWith('s') ? word.slice(0, -1) : word;
}

// Letters that carry no combining mark to strip ("Białowieża", "Søndergaard", "Đà Nẵng").
const FOLDED: Record<string, string> = { ł: 'l', Ł: 'L', ø: 'o', Ø: 'O', đ: 'd', Đ: 'D', ß: 'ss', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', þ: 'th', Þ: 'Th', ı: 'i', ħ: 'h', Ħ: 'H' };

/** Text with its accents and special letters folded to plain Latin letters, so an accented name reads as one word ("Giurgiulești"). */
export function foldAccents(text: string): string {
  return /[^\x00-\x7f]/.test(text) ? text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[łŁøØđĐßæÆœŒþÞıħĦ]/g, letter => FOLDED[letter] ?? letter) : text;
}

/** Lowercased words with punctuation removed, accents folded and hyphenated words split, before stemming. */
export function words(text: string): string[] {
  return foldAccents(text).toLowerCase()
    .replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, ' ')
    .replace(/'s\b/g, '').replace(/[^a-z0-9&'\s-]/g, ' ').replace(/[-']/g, ' ')
    .split(/\s+/).filter(Boolean);
}

/** The words GRIDLOCK reads: `words` with plurals stemmed. */
export function tokens(text: string): string[] {
  return words(text).map(stem);
}
