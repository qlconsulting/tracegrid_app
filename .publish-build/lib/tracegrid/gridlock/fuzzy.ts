/** Optimal string alignment distance: insertions, deletions, substitutions and adjacent transpositions. */
export function editDistance(left: string, right: string, limit = Infinity): number {
  if (Math.abs(left.length - right.length) > limit) return limit + 1;
  let before = Array.from({ length: right.length + 1 }, (_, index) => index);
  let previous = before.slice();
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    let best = row;
    for (let column = 1; column <= right.length; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      let value = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + cost);
      if (row > 1 && column > 1 && left[row - 1] === right[column - 2] && left[row - 2] === right[column - 1]) value = Math.min(value, before[column - 2] + 1);
      current.push(value);
      best = Math.min(best, value);
    }
    if (best > limit) return limit + 1;
    before = previous;
    previous = current;
  }
  return previous[right.length];
}

const SOUNDEX: Record<string, string> = { b: '1', f: '1', p: '1', v: '1', c: '2', g: '2', j: '2', k: '2', q: '2', s: '2', x: '2', z: '2', d: '3', t: '3', l: '4', m: '5', n: '5', r: '6' };

/** American Soundex: the first letter and three digits for the consonant classes that follow. */
export function soundex(input: string): string {
  const word = input.toLowerCase().replace(/[^a-z]/g, '');
  if (!word) return '';
  let code = word[0].toUpperCase();
  let last = SOUNDEX[word[0]] ?? '';
  for (const letter of word.slice(1)) {
    const digit = SOUNDEX[letter];
    if (digit && digit !== last) code += digit;
    if (letter !== 'h' && letter !== 'w') last = digit ?? '';
    if (code.length === 4) break;
  }
  return code.padEnd(4, '0');
}

const vowel = (letter?: string) => letter !== undefined && 'aeiou'.includes(letter);
const soft = (letter?: string) => letter === 'e' || letter === 'i' || letter === 'y';

/** Lawrence Philips' original Metaphone: the consonant skeleton of how an English word sounds. */
export function metaphone(input: string): string {
  let word = input.toLowerCase().replace(/[^a-z]/g, '');
  if (!word) return '';
  if (/^(kn|gn|pn|wr|ae)/.test(word)) word = word.slice(1);
  if (word[0] === 'x') word = `s${word.slice(1)}`;
  if (word.startsWith('wh')) word = `w${word.slice(2)}`;
  let code = '';
  for (let index = 0; index < word.length; index += 1) {
    const letter = word[index], before = word[index - 1], next = word[index + 1], after = word[index + 2];
    if (letter === before && letter !== 'c') continue;
    switch (letter) {
      case 'a': case 'e': case 'i': case 'o': case 'u': if (index === 0) code += letter.toUpperCase(); break;
      case 'b': if (!(before === 'm' && index === word.length - 1)) code += 'B'; break;
      case 'c':
        if (soft(next)) code += next === 'i' && after === 'a' ? 'X' : before === 's' ? '' : 'S';
        else if (next === 'h') { code += before === 's' || after === 'r' ? 'K' : 'X'; index += 1; }
        else code += 'K';
        break;
      case 'd': if (next === 'g' && soft(after)) { code += 'J'; index += 1; } else code += 'T'; break;
      case 'g':
        if (next === 'h') { if (index === 0 || vowel(after)) code += 'K'; index += 1; }
        else if (next === 'n' && (index + 2 === word.length || (after === 'e' && word[index + 3] === 'd'))) { /* silent */ }
        else code += soft(next) && before !== 'g' ? 'J' : 'K';
        break;
      case 'h': if (vowel(next) && !'cgpst'.includes(before ?? '')) code += 'H'; break;
      case 'k': if (before !== 'c') code += 'K'; break;
      case 'p': if (next === 'h') { code += 'F'; index += 1; } else code += 'P'; break;
      case 'q': code += 'K'; break;
      case 's':
        if (next === 'h') { code += 'X'; index += 1; }
        else code += next === 'i' && (after === 'o' || after === 'a') ? 'X' : 'S';
        break;
      case 't':
        if (next === 'i' && (after === 'o' || after === 'a')) code += 'X';
        else if (next === 'h') { code += '0'; index += 1; }
        else if (!(next === 'c' && after === 'h')) code += 'T';
        break;
      case 'v': code += 'F'; break;
      case 'w': case 'y': if (vowel(next)) code += letter.toUpperCase(); break;
      case 'x': code += 'KS'; break;
      case 'z': code += 'S'; break;
      default: code += letter.toUpperCase();
    }
  }
  return code;
}

export type Correction = { word: string; distance: number; rule: 'edit' | 'metaphone' | 'soundex' };
type Candidate = { word: string; metaphone: string; soundex: string };

export function phoneticIndex(words: Iterable<string>): Candidate[] {
  return [...new Set(words)].filter(word => /^[a-z]{5,}$/.test(word)).map(word => ({ word, metaphone: metaphone(word), soundex: soundex(word) }));
}

/**
 * Layer 3. A misspelling of a doctrinal word is read as that word when exactly one candidate is nearest and either sounds
 * the same (Metaphone, allowing one edit per three letters) or is at most two edits away on a word of eight or more letters
 * with the same first letter and Soundex code. Anything else, including real words such as "warming", stays as written.
 */
export function phoneticCorrection(token: string, index: readonly Candidate[]): Correction | undefined {
  if (!/^[a-z]{5,}$/.test(token)) return undefined;
  const sound = metaphone(token);
  const code = soundex(token);
  let found: Correction | undefined;
  let tied = false;
  for (const candidate of index) {
    const length = Math.max(token.length, candidate.word.length);
    const allowance = Math.max(1, Math.floor(length / 3));
    const distance = editDistance(token, candidate.word, allowance);
    if (distance > allowance) continue;
    const rule = candidate.metaphone === sound && sound.length >= 3 ? 'metaphone' : distance <= 2 && length >= 8 && candidate.soundex === code && token[0] === candidate.word[0] ? 'soundex' : undefined;
    if (!rule) continue;
    if (!found || distance < found.distance) { found = { word: candidate.word, distance, rule }; tied = false; }
    else if (distance === found.distance && candidate.word !== found.word) tied = true;
  }
  return tied ? undefined : found;
}
