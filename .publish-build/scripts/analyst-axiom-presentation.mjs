import { createHash } from 'node:crypto';

export const sha256 = text => createHash('sha256').update(text).digest('hex');
export const WITHHELD = '\u0000withheld-original-text\u0000';

const occurrences = (text, snippet) => text.split(snippet).length - 1;

/** Applies presentation substitutions to an original file. Each anchor must appear exactly as often as declared. */
export function applyPresentation(original, entries = []) {
  let text = original;
  for (const entry of entries) {
    const count = entry.count ?? 1;
    if (entry.pattern) {
      const matches = text.match(new RegExp(entry.pattern, 'g')) ?? [];
      if (matches.length !== count) throw new Error(`Presentation pattern matched ${matches.length} times, expected ${count}: ${entry.pattern}`);
      text = text.replace(new RegExp(entry.pattern, 'g'), () => entry.to);
    } else {
      if (occurrences(text, entry.from) !== count) throw new Error(`Presentation anchor found ${occurrences(text, entry.from)} times, expected ${count}: ${entry.from.slice(0, 80)}`);
      text = text.split(entry.from).join(entry.to);
    }
  }
  return text;
}

/** Reverses presentation substitutions on the copy. Text whose original is withheld becomes a marker on both sides. */
export function comparableCopy(copy, entries = []) {
  let text = copy;
  for (const entry of [...entries].reverse()) {
    const count = entry.count ?? 1;
    if (occurrences(text, entry.to) !== count) throw new Error(`Presentation change found ${occurrences(text, entry.to)} times, expected ${count}: ${entry.to.slice(0, 80)}`);
    text = text.split(entry.to).join(entry.pattern ? WITHHELD : entry.from);
  }
  return text;
}

export function comparableOriginal(original, entries = []) {
  return entries.filter(entry => entry.pattern).reduce((text, entry) => text.replace(new RegExp(entry.pattern, 'g'), () => WITHHELD), original);
}
