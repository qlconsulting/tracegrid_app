import 'server-only';
import { drawBlock, type Box } from './blocks';
import { FLAGS } from './flags';
import { clamp, wrap, type Font } from './measure';
import { parseDeck, type Block, type Deck, type DeckSpec, type Row, type Slide } from './spec';
import { backdrop, chrome, CONTENT, coverSlide, CSS, dividerSlide, esc, GLOBE_DEFS, NOTES, px } from './theme';

/*
 * Lays a deck out page by page. Locked: see docs/governance/briefing-deck-lock.md. The order is fixed (title page,
 * agenda, each section with its divider when it has one, sources, closing slide, then any speaker notes); what goes
 * on each content slide is the report's to choose. Rows share the content area's height by weight and cells share a
 * row's width by span; a block that does not fit continues on a slide of its own titled "(continued)". With the
 * Images switch off, image cells are left out and their rows close up.
 */

export class DeckLayoutError extends Error { constructor(message: string) { super(message); this.name = 'DeckLayoutError'; } }
const MAX_PAGES = 90, MAX_CONTINUATIONS = 12;
const SAFE_FLAG = /^<svg viewBox="[\d. ]+">(?:<(?:rect|circle|path|polygon)(?: (?:x|y|width|height|cx|cy|r|d|points|fill)="[#\w .,-]*")+\/>)+<\/svg>$/;
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const notesFont: Font = { size: 10.5, weight: 400 };

/** The flag for a country code, when the reference set has one that passes the template's check. */
export function flagFor(code?: string): string | undefined {
  const svg = code ? FLAGS[code] : undefined;
  return svg && SAFE_FLAG.test(svg) ? svg : undefined;
}

/** The file name: CUI decks say so in their name, as the DoD marking aid asks of files sent out. */
export function deckFilename(deck: Pick<Deck, 'title' | 'marking'>): string {
  const slug = deck.title.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'briefing';
  return `${deck.marking === 'cui' ? 'CUI_' : ''}${slug}-briefing-deck`;
}

/** The boxes of a slide's cells, in slide pixels. */
export function cellBoxes(rows: readonly Row[]): Box[][] {
  const weights = rows.map(row => row.weight ?? 1), total = sum(weights), height = CONTENT.height - CONTENT.gap * (rows.length - 1);
  let y = CONTENT.y;
  return rows.map((row, r) => {
    const h = (height * weights[r]) / total, spans = row.cells.map(cell => cell.span ?? 12 / row.cells.length), spanTotal = sum(spans);
    const widthAvail = CONTENT.width - CONTENT.gap * (row.cells.length - 1);
    let x = CONTENT.x;
    const boxes = row.cells.map((_, c) => { const w = (widthAvail * spans[c]) / spanTotal, box = { x, y, w, h }; x += w + CONTENT.gap; return box; });
    y += h + CONTENT.gap;
    return boxes;
  });
}

function notesLine(deck: Deck, notes: string | undefined, cites: readonly number[]): string {
  if (notes) return `<div class="abs notes">${esc(clamp(notes, NOTES.width, notesFont, 3))}</div>`;
  const used = [...new Set(cites)].sort((a, b) => a - b);
  if (!used.length) return '';
  const listed = used.map(n => deck.sources[n - 1] ? `[${n}] ${deck.sources[n - 1].text}` : `[${n}]`).join(' · ');
  const text = clamp(`Sources  ${listed}`, NOTES.width, notesFont, 2);
  return `<div class="abs notes"><b>Sources</b>&nbsp; ${esc(text.replace(/^Sources\s+/, ''))}</div>`;
}

/** Leaves image cells out when the Images switch is off, closing up rows, slides and sections. */
function withoutImages(deck: Deck): Deck {
  if (deck.images) return deck;
  const keep = (block: Block) => block.type !== 'image';
  const sections = deck.sections.map(section => ({
    ...section,
    slides: section.slides.map(slide => ({ ...slide, rows: slide.rows.map(row => ({ ...row, cells: row.cells.filter(cell => keep(cell.block)) })).filter(row => row.cells.length) })).filter(slide => slide.rows.length),
  })).filter(section => section.slides.length);
  if (!sections.length) throw new DeckLayoutError('With images off, the deck has no slides left.');
  return { ...deck, sections };
}

type Pager = { next: () => number };
function contentPages(deck: Deck, slide: Slide, pager: Pager, flag?: string): string[] {
  const pages: string[] = [];
  let rows: Row[] = slide.rows, title = slide.title, round = 0;
  while (rows.length) {
    const grid = cellBoxes(rows), rests: Block[] = [], cites: number[] = [];
    let body = '';
    rows.forEach((row, r) => row.cells.forEach((cell, c) => {
      const drawn = drawBlock(cell.block, grid[r][c]);
      body += `<div data-block="${cell.block.type}">${drawn.html}</div>`;
      cites.push(...drawn.cites);
      if (drawn.rest) rests.push(drawn.rest);
    }));
    const n = pager.next();
    pages.push(`<section class="page" data-slide="content">${backdrop()}${chrome(n, deck.marking, title, flag)}${body}${notesLine(deck, round ? undefined : slide.notes, cites)}</section>`);
    rows = rests.length ? [{ cells: rests.map(block => ({ block })) }] : [];
    title = `${slide.title} (continued)`;
    if (++round > MAX_CONTINUATIONS) throw new DeckLayoutError(`"${slide.title}" does not fit in ${MAX_CONTINUATIONS} slides.`);
  }
  return pages;
}

function agendaPage(deck: Deck, pager: Pager, flag?: string): string {
  const items = deck.sections.map(section => ({ title: section.title, sub: section.summary ?? section.slides.map(slide => slide.title).join(' · ') }));
  if (deck.sources.length) items.push({ title: 'Sources', sub: 'Every source the report cites, numbered' });
  const cols = items.length <= 4 ? 1 : items.length <= 8 ? 2 : 3, rows = Math.ceil(items.length / cols), colW = (1150 - (cols - 1) * 56) / cols;
  const sub: Font = { size: 13, weight: 500 };
  const html = items.map((item, index) => `<div class="ag"><div class="n">${index + 1}</div><div><div class="t">${esc(clamp(item.title, colW - 56, { size: 21, weight: 700 }, 2))}</div><div class="s">${esc(clamp(item.sub, colW - 56, sub, 2))}</div></div></div>`).join('');
  return `<section class="page" data-slide="agenda">${backdrop()}${chrome(pager.next(), deck.marking, 'Agenda', flag)}<div class="agenda" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},auto)">${html}</div></section>`;
}

function sourcePages(deck: Deck, pager: Pager, flag?: string): string[] {
  if (!deck.sources.length) return [];
  const colW = (1180 - 48) / 2, textW = colW - 30, f: Font = { size: 11.5, weight: 400 }, avail = 476;
  const entries = deck.sources.map((source, index) => {
    const lines = wrap(source.text, textW, f).length, h = lines * 11.5 * 1.5 + (source.url ? 14 : 0) + 7;
    return { n: index + 1, source, h };
  });
  const pages: string[] = [];
  let at = 0;
  while (at < entries.length) {
    const columns: (typeof entries)[] = [[], []];
    // When the rest fit on this page, split them evenly between the two columns; otherwise fill each column in turn.
    const total = sum(entries.slice(at).map(entry => entry.h)), target = total <= 2 * avail ? Math.min(avail, total / 2) : avail;
    for (const [c, column] of columns.entries()) {
      let used = 0;
      const limit = c === 0 ? target : avail;
      while (at < entries.length && (used + entries[at].h <= limit + 0.5 || !column.length)) { used += entries[at].h; column.push(entries[at]); at++; }
    }
    const body = columns.map((column, c) => {
      let y = CONTENT.y + 4;
      return column.map(entry => {
        const out = `<div class="src" style="left:${px(54 + c * (colW + 48))};top:${px(y)};width:${px(colW)};padding-left:30px"><b>[${entry.n}]</b>${esc(entry.source.text)}${entry.source.url ? `<span class="u">${esc(entry.source.url)}</span>` : ''}</div>`;
        y += entry.h; return out;
      }).join('');
    }).join('');
    const n = pager.next();
    pages.push(`<section class="page" data-slide="sources">${backdrop()}${chrome(n, deck.marking, pages.length ? 'Sources (continued)' : 'Sources', flag)}${body}`
      + `<div class="abs notes">Numbered as the report numbers them. TraceGrid analytic draft · Not an official DoW or IC product.</div></section>`);
  }
  return pages;
}

function speakerNotePages(deck: Deck, slides: { n: number; slide: Slide }[], pager: Pager, flag?: string): string[] {
  const withNotes = slides.filter(entry => entry.slide.speakerNotes);
  if (!withNotes.length) return [];
  const f: Font = { size: 12.5, weight: 400 }, avail = CONTENT.height + 20;
  const pages: string[] = [];
  let index = 0;
  while (index < withNotes.length) {
    let y = CONTENT.y, body = '';
    while (index < withNotes.length) {
      const { n, slide } = withNotes[index];
      const room = Math.floor((CONTENT.y + avail - y - 22) / (12.5 * 1.5));
      const lines = wrap(slide.speakerNotes!, CONTENT.width, f);
      if (room < 2 && body) break;
      const shown = lines.length <= room ? slide.speakerNotes! : `${lines.slice(0, room).join(' ')}…`;
      body += `<div class="sn" style="top:${px(y)}"><h4>Slide ${n} · ${esc(slide.title)}</h4><p>${esc(shown)}</p></div>`;
      y += 22 + Math.min(lines.length, room) * 12.5 * 1.5 + 14;
      if (lines.length > room) { withNotes[index] = { n, slide: { ...slide, speakerNotes: `…${lines.slice(room).join(' ')}` } }; break; }
      index++;
    }
    pages.push(`<section class="page" data-slide="notes">${backdrop()}${chrome(pager.next(), deck.marking, 'Speaker Notes', flag)}${body}</section>`);
    if (pages.length > 30) throw new DeckLayoutError('The speaker notes run past 30 pages.');
  }
  return pages;
}

/** The deck as one HTML document, ready for the issuing path, and the parsed deck it was laid out from. */
export function deckDocument(input: DeckSpec): { html: string; pages: number; deck: Deck } {
  const deck = withoutImages(parseDeck(input));
  const flag = flagFor(deck.flag);
  let count = 1;
  const pager: Pager = { next: () => ++count };
  const pages = [coverSlide(deck.title, deck.subtitle, deck.date, deck.marking)];
  if (deck.agenda) pages.push(agendaPage(deck, pager, flag));
  const numbered: { n: number; slide: Slide }[] = [];
  for (const section of deck.sections) {
    if (section.divider) pages.push(dividerSlide(section.title, pager.next(), deck.marking));
    for (const slide of section.slides) { numbered.push({ n: count + 1, slide }); pages.push(...contentPages(deck, slide, pager, flag)); }
  }
  pages.push(...sourcePages(deck, pager, flag));
  pages.push(dividerSlide(deck.closing.title, pager.next(), deck.marking, deck.closing.subtitle, 'closing')
    .replace('</section>', '<div class="abs notes" style="text-align:center">TraceGrid analytic draft · Not an official DoW or IC product</div></section>'));
  pages.push(...speakerNotePages(deck, numbered, pager, flag));
  if (pages.length > MAX_PAGES) throw new DeckLayoutError(`The deck runs to ${pages.length} pages; the limit is ${MAX_PAGES}.`);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(deck.title)}</title><style>${CSS}</style></head><body>${GLOBE_DEFS}${pages.join('')}</body></html>`;
  return { html, pages: pages.length, deck };
}
