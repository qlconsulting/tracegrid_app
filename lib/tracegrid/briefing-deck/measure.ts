import 'server-only';
import { INTER_ADVANCES, INTER_RUNS, INTER_UNITS_PER_EM } from './assets';

/*
 * Text measurement for the briefing deck template. The printer runs no scripts, so every slide is laid out on the
 * server: each line is measured with Inter's own advance widths (the font the deck embeds), wrapped as the browser
 * wraps it at spaces and after hyphens and dashes, and given a small allowance for kerning and rounding.
 */

export type Weight = 400 | 500 | 600 | 700 | 800 | 900;
const ALLOWANCE = 1.03;

const tables = new Map<Weight, Map<number, number>>();
function table(weight: Weight): Map<number, number> {
  let found = tables.get(weight);
  if (found) return found;
  found = new Map();
  const digits = INTER_ADVANCES[weight];
  let index = 0;
  for (const [low, high] of INTER_RUNS) for (let cp = low; cp <= high; cp++, index++) {
    const width = parseInt(digits.slice(index * 3, index * 3 + 3), 36);
    if (width) found.set(cp, width);
  }
  tables.set(weight, found);
  return found;
}
/** Characters Inter lacks are set in a fallback font; they are measured as wide as Inter's widest common letters. */
const FALLBACK = 1400;

export type Font = { size: number; weight: Weight; spacing?: number; upper?: boolean };

/** Width in px of a single line of text. `spacing` is letter-spacing in em. */
export function width(text: string, font: Font): number {
  const widths = table(font.weight);
  const value = font.upper ? text.toUpperCase() : text;
  let units = 0, count = 0;
  for (const char of value) { units += widths.get(char.codePointAt(0)!) ?? FALLBACK; count++; }
  return (units / INTER_UNITS_PER_EM) * font.size * ALLOWANCE + (font.spacing ?? 0) * font.size * count;
}

/** Break opportunities: after spaces, and after hyphens and dashes inside words. */
function pieces(text: string): string[] {
  return text.replace(/\s+/g, ' ').trim().match(/[^\s\-‐-—]*[\-‐-—]+|[^\s\-‐-—]+\s*|\s+/g) ?? [];
}

/** The text wrapped to `max` px, as lines. A word longer than a line is broken between characters. */
export function wrap(text: string, max: number, font: Font): string[] {
  const lines: string[] = [];
  let current = '';
  for (const piece of pieces(text)) {
    const candidate = current + piece;
    if (width(candidate.trimEnd(), font) <= max) { current = candidate; continue; }
    if (current.trim()) lines.push(current.trimEnd());
    current = '';
    let rest = piece;
    while (width(rest.trimEnd(), font) > max) {
      let cut = 1;
      while (cut < rest.length && width(rest.slice(0, cut + 1), font) <= max) cut++;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    current = rest.trimStart();
  }
  if (current.trim()) lines.push(current.trimEnd());
  return lines.length ? lines : [''];
}

export function lines(text: string, max: number, font: Font): number {
  return wrap(text, max, font).length;
}

/** Height in px of the text wrapped to `max` px with the given line height (a multiple of the size). */
export function height(text: string, max: number, font: Font, lineHeight: number): number {
  return lines(text, max, font) * font.size * lineHeight;
}

/** The text cut to at most `count` lines of `max` px, ending in an ellipsis when it was cut. */
export function clamp(text: string, max: number, font: Font, count: number): string {
  const wrapped = wrap(text, max, font);
  if (wrapped.length <= count) return text;
  let last = wrapped[count - 1];
  while (last && width(`${last}…`, font) > max) last = last.slice(0, -1);
  return `${wrapped.slice(0, count - 1).join(' ')} ${last.trimEnd()}…`.trim();
}
