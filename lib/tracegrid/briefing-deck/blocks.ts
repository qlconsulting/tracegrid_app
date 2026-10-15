import 'server-only';
import type { Block, BlockOf, Confidence } from './spec';
import { clamp, wrap, width, type Font, type Weight } from './measure';
import { COLORS, esc, FONT, px, SERIES } from './theme';

/*
 * The blocks of the TraceGrid briefing deck template. Locked: see docs/governance/briefing-deck-lock.md. Each block
 * draws into the box its cell gives it, in the template's type scale, picking the largest size whose text fits.
 * List-like blocks (bullets, judgments, figures, tiles, tables, timelines, facts, gaps, text) hand back what does not
 * fit, which the deck carries onto a continuation slide, so no statement is dropped. Drawings (charts, diagrams,
 * images) scale to their box. All text is escaped; nothing a report supplies becomes markup.
 */

export type Box = { x: number; y: number; w: number; h: number };
/** A block as drawn: its markup, the part that did not fit (if any) and the source numbers it shows. */
export type Drawn = { html: string; rest?: Block; cites: number[] };
type Numbered = { start?: number };

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const font = (size: number, weight: Weight, extra: Partial<Font> = {}): Font => ({ size, weight, ...extra });
const cite = (cites?: readonly number[]) => cites?.length ? `<span class="cite">${cites.join(',')}</span>` : '';
/** What a citation mark adds when measuring: its digits, set smaller, after a thin space. */
const withCite = (text: string, cites?: readonly number[]) => cites?.length ? `${text} ${cites.join(',').replace(/\d/g, '0').slice(0, Math.ceil(cites.join(',').length * 0.62))}` : text;
const allCites = (...lists: (readonly number[] | undefined)[]) => [...new Set(lists.flatMap(list => list ?? []))];
const frame = (box: Box, inner: string, style = '') => `<div class="card" style="left:${px(box.x)};top:${px(box.y)};width:${px(box.w)};height:${px(box.h)}${style}">${inner}</div>`;
const heading = (title: string, x: number, y: number, w: number) => `<div class="h3 abs" style="left:${px(x)};top:${px(y)};width:${px(w)}">${esc(title)}</div>`;
const TONE: Record<string, string> = { deep: COLORS.deep, brand: COLORS.brand, violet: '#6d28d9' };

/** The lines of `text` that fit `rows` lines, and what is left. */
function splitText(text: string, max: number, f: Font, rows: number): [string, string] {
  const wrapped = wrap(text, max, f);
  return [wrapped.slice(0, rows).join(' '), wrapped.slice(rows).join(' ')];
}

/* ---------- Lists ---------- */

type Item = { text: string; cites?: number[] };
/** Stacks items of `max` px width from `top` within `avail` px at the largest fitting size; returns the layout. */
function stack(items: readonly Item[], max: number, avail: number, sizes: readonly number[], weight: Weight, lh: number, gapRatio: number) {
  for (const size of sizes) {
    const f = font(size, weight), gap = Math.round(size * gapRatio);
    const heights = items.map(item => wrap(withCite(item.text, item.cites), max, f).length * size * lh);
    if (sum(heights) + gap * (items.length - 1) <= avail) return { size, gap, shown: [...items], heights, rest: [] as Item[] };
  }
  const size = sizes[sizes.length - 1], f = font(size, weight), gap = Math.round(size * gapRatio), line = size * lh;
  const shown: Item[] = [], heights: number[] = [];
  let used = 0;
  for (let index = 0; index < items.length; index++) {
    const item = items[index], rows = wrap(withCite(item.text, item.cites), max, f).length, need = rows * line + (shown.length ? gap : 0);
    if (used + need <= avail) { shown.push(item); heights.push(rows * line); used += need; continue; }
    const room = Math.floor((avail - used - (shown.length ? gap : 0)) / line);
    if (room >= 2 || !shown.length) {
      const [first, second] = splitText(item.text, max, f, Math.max(1, room));
      if (second) {
        shown.push({ text: `${first}…` }); heights.push(Math.max(1, room) * line);
        return { size, gap, shown, heights, rest: [{ text: `…${second}`, cites: item.cites }, ...items.slice(index + 1)] };
      }
    }
    return { size, gap, shown, heights, rest: items.slice(index) };
  }
  return { size, gap, shown, heights, rest: [] as Item[] };
}

function bullets(block: BlockOf<'bullets'>, box: Box): Drawn {
  const tone = block.tone ?? 'card', column = tone !== 'card';
  const top = column ? 45 : block.title ? 33 : 12;
  const max = box.w - 2 - 28 - 14;
  const laid = stack(block.items, max, box.h - 2 - top - 12, [18, 16, 15, 14, 13, 12], 400, 1.42, 0.45);
  let y = top;
  const items = laid.shown.map((item, index) => {
    const out = `<div class="li" style="left:28px;top:${px(y)};width:${px(max)};font:400 ${laid.size}px/1.42 ${FONT}"><i style="left:-14px;top:${px(laid.size * 0.71 - 2.5)}"></i>${esc(item.text)}${cite(item.cites)}</div>`;
    y += laid.heights[index] + laid.gap;
    return out;
  }).join('');
  const head = column ? `<div class="colh" style="background:${TONE[tone]}">${esc(block.title ?? '')}</div>` : block.title ? heading(block.title, 14, 12, box.w - 30) : '';
  const rest = laid.rest.length ? { ...block, title: block.title ? `${block.title} (continued)` : undefined, items: laid.rest } as Block : undefined;
  return { html: frame(box, head + items), rest, cites: allCites(...laid.shown.map(item => item.cites)) };
}

function paragraph(block: BlockOf<'text'>, box: Box): Drawn {
  const top = block.title ? 33 : 12, max = box.w - 2 - 28;
  const laid = stack([{ text: block.text, cites: block.cites }], max, box.h - 2 - top - 12, [16, 15, 14, 13, 12], 400, 1.5, 0);
  const shown = laid.shown[0];
  const html = frame(box, (block.title ? heading(block.title, 14, 12, box.w - 30) : '')
    + `<div class="li" style="left:14px;top:${top}px;width:${px(max)};font:400 ${laid.size}px/1.5 ${FONT}">${esc(shown?.text ?? '')}${laid.rest.length ? '' : cite(block.cites)}</div>`);
  const rest = laid.rest.length ? { ...block, title: block.title ? `${block.title} (continued)` : undefined, text: laid.rest[0].text } as Block : undefined;
  return { html, rest, cites: allCites(block.cites) };
}

const CONFIDENCE_LABEL: Record<Confidence, string> = { high: 'High', moderate: 'Moderate', low: 'Low' };
const chipFont = font(10, 700, { spacing: 0.12, upper: true });
function chip(level: Confidence | null | undefined, x: number, y: number) {
  const label = level ? `${CONFIDENCE_LABEL[level]} confidence` : 'Confidence not stated';
  return { html: `<span class="conf ${level ?? 'none'}" style="left:${px(x)};top:${px(y)}">${esc(label)}</span>`, w: width(label, chipFont) + 20, label };
}

function judgments(block: BlockOf<'judgments'> & Numbered, box: Box): Drawn {
  const start = block.start ?? 1, top = block.title ? 24 : 0;
  const chipW = Math.max(...block.items.map(item => chip(item.confidence, 0, 0).w));
  const max = box.w - 4 - 32 - 22 - 16 - chipW - 16;
  const rows = (size: number) => block.items.map(item => Math.max(wrap(withCite(item.text, item.cites), max, font(size, 500)).length * size * 1.45, 22) + 26);
  let size = 12.5, heights = rows(size), gap = 12, fitCount = block.items.length;
  for (const candidate of [15.5, 14.5, 13.5, 12.5]) {
    const hs = rows(candidate), g = Math.round(candidate * 0.75);
    if (sum(hs) + g * (hs.length - 1) <= box.h - top) { size = candidate; heights = hs; gap = g; break; }
    size = candidate; heights = hs; gap = g;
  }
  let used = 0;
  for (let index = 0; index < heights.length; index++) {
    if (used + heights[index] > box.h - top && index > 0) { fitCount = index; break; }
    used += heights[index] + gap;
  }
  let y = top;
  const html = (block.title ? heading(block.title, box.x, box.y, box.w) : '') + block.items.slice(0, fitCount).map((item, index) => {
    const h = heights[index], c = chip(item.confidence, box.w - 16 - chipW, 14);
    const out = `<div class="abs" style="left:${px(box.x)};top:${px(box.y + y)};width:${px(box.w)};height:${px(h)};border-left:4px solid ${COLORS.brand};background:${COLORS.panel};border-radius:0 6px 6px 0">`
      + `<div class="abs" style="left:16px;top:13px;width:22px;font:800 ${size}px/1.45 ${FONT};color:${COLORS.brand}">${start + index}</div>`
      + `<div class="abs" style="left:54px;top:13px;width:${px(max)};font:500 ${size}px/1.45 ${FONT};color:${COLORS.ink}">${esc(item.text)}${cite(item.cites)}</div>${c.html}</div>`;
    y += h + gap;
    return out;
  }).join('');
  const rest = fitCount < block.items.length ? { ...block, start: start + fitCount, items: block.items.slice(fitCount) } as Block : undefined;
  return { html, rest, cites: allCites(...block.items.slice(0, fitCount).map(item => item.cites)) };
}

function gaps(block: BlockOf<'gaps'> & Numbered, box: Box): Drawn {
  const start = block.start ?? 1, max = box.w - 2 - 32 - 70;
  const detail = (item: BlockOf<'gaps'>['items'][number]) => [item.why ? `Why it matters: ${item.why}` : '', item.close ? `To close it: ${item.close}` : ''].filter(Boolean);
  const measure = (size: number) => block.items.map(item => 28 + wrap(item.title, max, font(size, 600)).length * size * 1.4
    + sum(detail(item).map(line => wrap(line, max, font(12.5, 400)).length * 12.5 * 1.4)) + (detail(item).length ? 4 : 0));
  let size = 13.5, heights = measure(13.5);
  for (const candidate of [15.5, 14.5, 13.5]) { const hs = measure(candidate); size = candidate; heights = hs; if (sum(hs) + 12 * (hs.length - 1) <= box.h) break; }
  let used = 0, count = block.items.length;
  for (let index = 0; index < heights.length; index++) { if (used + heights[index] > box.h && index > 0) { count = index; break; } used += heights[index] + 12; }
  let y = 0;
  const html = block.items.slice(0, count).map((item, index) => {
    const lines = detail(item).map(line => `<div style="font:400 12.5px/1.4 ${FONT};color:${COLORS.grey};margin-top:3px">${esc(line)}</div>`).join('');
    const out = frame({ x: box.x, y: box.y + y, w: box.w, h: heights[index] },
      `<div class="abs" style="left:16px;top:14px;font:800 12px/1 ${FONT};letter-spacing:.12em;color:#fff;background:${COLORS.brand};border-radius:4px;padding:6px 8px;white-space:nowrap">GAP ${start + index}</div>`
      + `<div class="abs" style="left:86px;top:13px;width:${px(max)}"><div style="font:600 ${size}px/1.4 ${FONT};color:${COLORS.ink}">${esc(item.title)}</div>${lines}</div>`);
    y += heights[index] + 12;
    return out;
  }).join('');
  return { html, rest: count < block.items.length ? { ...block, start: start + count, items: block.items.slice(count) } as Block : undefined, cites: [] };
}

function figures(block: BlockOf<'figures'>, box: Box): Drawn {
  const top = block.title ? 24 : 0, n = block.items.length;
  const cols = Math.max(1, Math.min(n, Math.floor((box.w + 12) / (210 + 12))));
  let rows = Math.ceil(n / cols), tileH = (box.h - top - (rows - 1) * 12) / rows, count = n;
  if (tileH < 68) { rows = Math.max(1, Math.floor((box.h - top + 12) / (68 + 12))); count = Math.min(n, rows * cols); tileH = (box.h - top - (rows - 1) * 12) / rows; }
  tileH = Math.min(tileH, 150);
  const tileW = (box.w - (cols - 1) * 12) / cols, valueSize = tileH >= 112 ? 30 : tileH >= 84 ? 26 : 22;
  const labelFont = font(10.5, 600, { spacing: 0.08, upper: true });
  const html = (block.title ? heading(block.title, box.x, box.y, box.w) : '') + block.items.slice(0, count).map((item, index) => {
    const x = box.x + (index % cols) * (tileW + 12), y = box.y + top + Math.floor(index / cols) * (tileH + 12);
    const value = fitValue(item.value, tileW - 30, valueSize);
    const labelRows = Math.max(1, Math.floor((tileH - 26 - value.size - 8) / (10.5 * 1.3)));
    return frame({ x, y, w: tileW, h: tileH },
      `<div class="abs" style="left:14px;top:12px;width:${px(tileW - 28)};font:800 ${value.size}px/1 ${FONT};color:${COLORS.brand};letter-spacing:-.01em;white-space:nowrap">${esc(value.text)}${cite(item.cites)}</div>`
      + `<div class="abs" style="left:14px;top:${px(12 + value.size + 8)};width:${px(tileW - 28)};font:600 10.5px/1.3 ${FONT};letter-spacing:.08em;text-transform:uppercase;color:#3d3a4b">${esc(clamp(item.label, tileW - 28, labelFont, labelRows))}</div>`);
  }).join('');
  return { html, rest: count < n ? { ...block, title: block.title ? `${block.title} (continued)` : undefined, items: block.items.slice(count) } as Block : undefined, cites: allCites(...block.items.slice(0, count).map(item => item.cites)) };
}
function fitValue(text: string, max: number, size: number) {
  for (let s = size; s >= 16; s -= 2) if (width(text, font(s, 800, { spacing: -0.01 })) <= max) return { text, size: s };
  return { text: clamp(text, max, font(16, 800), 1), size: 16 };
}

function tiles(block: BlockOf<'tiles'>, box: Box): Drawn {
  const top = block.title ? 33 : 12, innerW = box.w - 2 - 28;
  const cols = Math.max(1, Math.min(6, block.items.length, Math.floor((innerW + 10) / (150 + 10))));
  const tileW = (innerW - (cols - 1) * 10) / cols, three = block.items.some(item => wrap(item, tileW - 28, font(14, 700)).length > 2), tileH = three ? 64 : 50;
  const fitRows = Math.max(1, Math.floor((box.h - 2 - top - 12 + 10) / (tileH + 10)));
  const count = Math.min(block.items.length, fitRows * cols);
  const html = frame(box, (block.title ? heading(block.title, 14, 12, box.w - 30) : '') + block.items.slice(0, count).map((item, index) => {
    const x = 14 + (index % cols) * (tileW + 10), y = top + Math.floor(index / cols) * (tileH + 10);
    const size = wrap(item, tileW - 28, font(14, 700)).length <= 2 ? 14 : 13;
    return `<div class="abs" style="left:${px(x)};top:${px(y)};width:${px(tileW)};height:${tileH}px;border-radius:6px;background:${COLORS.tile};padding:0 14px;display:flex;align-items:center;font:700 ${size}px/1.25 ${FONT};color:${COLORS.deep}">${esc(clamp(item, tileW - 28, font(size, 700), three ? 3 : 2))}</div>`;
  }).join('') + (block.cites?.length ? `<div class="abs" style="right:12px;top:10px">${cite(block.cites)}</div>` : ''));
  return { html, rest: count < block.items.length ? { ...block, items: block.items.slice(count) } as Block : undefined, cites: allCites(block.cites) };
}

function facts(block: BlockOf<'facts'>, box: Box): Drawn {
  const innerW = box.w - 2 - 28, valueW = innerW - 108;
  let y = block.title ? 33 : 12, out = block.title ? heading(block.title, 14, 12, box.w - 30) : '';
  if (block.heading) {
    const text = clamp(block.heading, innerW, font(22, 800), 2), rows = wrap(text, innerW, font(22, 800)).length;
    out += `<div class="abs" style="left:14px;top:${px(y)};width:${px(innerW)};font:800 22px/1.2 ${FONT};color:${COLORS.deep}">${esc(text)}</div>`; y += rows * 26.4 + 4;
  }
  if (block.subheading) { out += `<div class="abs" style="left:14px;top:${px(y)};width:${px(innerW)};font:600 14px/1.3 ${FONT};color:${COLORS.grey}">${esc(clamp(block.subheading, innerW, font(14, 600), 1))}</div>`; y += 26; }
  const footer = (block.tags?.length ? 30 * Math.ceil(block.tags.length / 8) : 0) + (block.confidence ? 34 : 0);
  let count = 0;
  for (const row of block.rows) {
    const h = wrap(withCite(row.value, row.cites), valueW, font(13.5, 500)).length * 13.5 * 1.45 + 14;
    if (y + h > box.h - 12 - footer && count > 0) break;
    out += `<div class="abs" style="left:14px;top:${px(y)};width:${px(innerW)};height:${px(h)};border-bottom:1px solid #eee9f5">`
      + `<div class="abs" style="left:0;top:8px;width:96px;font:700 10.5px/1.5 ${FONT};letter-spacing:.1em;text-transform:uppercase;color:${COLORS.grey}">${esc(row.label)}</div>`
      + `<div class="abs" style="left:108px;top:7px;width:${px(valueW)};font:500 13.5px/1.45 ${FONT};color:${COLORS.ink}">${esc(row.value)}${cite(row.cites)}</div></div>`;
    y += h; count++;
  }
  if (block.tags?.length) { out += `<div class="abs" style="left:14px;top:${px(y + 12)};width:${px(innerW)}">${block.tags.map(tag => `<span class="chip">${esc(tag)}</span>`).join('')}</div>`; }
  if (block.confidence) {
    const c = chip(block.confidence.level, 0, 0);
    out += `<div class="abs" style="left:14px;bottom:14px;width:${px(innerW)};height:24px"><span class="abs" style="left:0;top:7px;font:700 10px/1 ${FONT};letter-spacing:.12em;text-transform:uppercase;color:${COLORS.grey}">${esc(block.confidence.label)}</span>`
      + `<span class="conf ${block.confidence.level ?? 'none'}" style="left:${px(width(block.confidence.label, chipFont) + 12)};top:0">${esc(c.label)}</span></div>`;
  }
  const rest = count < block.rows.length ? { ...block, heading: undefined, subheading: undefined, title: `${block.title ?? block.heading ?? 'Profile'} (continued)`, rows: block.rows.slice(count), tags: undefined, confidence: undefined } as Block : undefined;
  return { html: frame(box, out), rest, cites: allCites(...block.rows.slice(0, count).map(row => row.cites)) };
}

/* ---------- Tables and timelines ---------- */

function table(block: BlockOf<'table'>, box: Box): Drawn {
  const top = block.title ? 24 : 0, cols = block.columns.length;
  const weights = block.columns.map((column, index) => Math.sqrt(Math.max(column.length, ...block.rows.map(row => row[index].length), 6)));
  const total = sum(weights);
  const widths = weights.map(value => Math.min(0.55, Math.max(cols > 1 ? 0.12 : 1, value / total)));
  const scale = box.w / sum(widths.map(value => value * box.w)) || 1;
  const colW = widths.map(value => value * box.w * scale);
  let size = 11, heights: number[] = [];
  const measure = (s: number) => block.rows.map(row => Math.max(...row.map((cell, index) => wrap(cell || '–', colW[index] - 28, font(s, 500)).length)) * s * 1.35 + 18);
  for (const candidate of [13, 12, 11]) { size = candidate; heights = measure(candidate); if (sum(heights) <= box.h - top - 34) break; }
  let used = 0, count = block.rows.length;
  for (let index = 0; index < heights.length; index++) { if (used + heights[index] > box.h - top - 34 && index > 0) { count = index; break; } used += heights[index]; }
  const head = block.columns.map((column, index) => `<th style="width:${px(colW[index])}">${esc(column)}</th>`).join('');
  const body = block.rows.slice(0, count).map((row, r) => `<tr>${row.map((cell, index) => `<td style="background:${r % 2 ? COLORS.panel : '#fff'};${index === 0 && block.rowHeaders ? `font-weight:700;color:${COLORS.deep};` : ''}">${esc(cell || '–')}</td>`).join('')}</tr>`).join('');
  const html = (block.title ? heading(block.title, box.x, box.y, box.w) : '')
    + `<table class="abs" style="left:${px(box.x)};top:${px(box.y + top)};width:${px(box.w)};border-collapse:separate;border-spacing:0;table-layout:fixed;font:500 ${size}px/1.35 ${FONT};color:${COLORS.ink}">`
    + `<thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  return { html, rest: count < block.rows.length ? { ...block, title: `${block.title ?? 'Table'} (continued)`, rows: block.rows.slice(count) } as Block : undefined, cites: allCites(block.cites) };
}

function timeline(block: BlockOf<'timeline'>, box: Box): Drawn {
  const top = block.title ? 24 : 0, n = block.events.length;
  const perRow = Math.max(1, Math.floor((box.w + 10) / (160 + 10)));
  const capacity = Math.max(perRow, Math.floor(box.w / 92));
  const count = Math.min(n, capacity), events = block.events.slice(0, count);
  const step = box.w / count, alternate = count > perRow || (box.h - top >= 300 && count >= 4);
  const axis = (y: number) => `<div class="abs" style="left:${px(box.x)};top:${px(y)};width:${px(box.w)};height:3px;border-radius:2px;background:linear-gradient(90deg,${COLORS.deep},${COLORS.brand})"></div>`;
  const dot = (cx: number, cy: number) => `<div class="abs" style="left:${px(cx - 8)};top:${px(cy - 6.5)};width:16px;height:16px;border-radius:50%;background:#fff;border:3px solid ${COLORS.brand}"></div>`;
  let html = block.title ? heading(block.title, box.x, box.y, box.w) : '';
  if (!alternate) {
    const axisY = box.y + top + 34, textTop = axisY + 22, colW = step - 10, avail = box.y + box.h - textTop;
    const size = [13, 12, 11.5, 10.5, 10].find(s => events.every(event => wrap(withCite(event.text, event.cites), colW, font(s, 400)).length * s * 1.35 <= avail)) ?? 10;
    html += axis(axisY) + events.map((event, index) => {
      const x = box.x + index * step;
      return `<div class="abs" style="left:${px(x)};top:${px(axisY - 26)};width:${px(colW)};font:800 12px/1 ${FONT};color:${COLORS.deep};white-space:nowrap;overflow:hidden">${esc(event.when)}</div>${dot(x + 8, axisY + 1.5)}`
        + `<div class="abs" style="left:${px(x)};top:${px(textTop)};width:${px(colW)};font:400 ${size}px/1.35 ${FONT};color:${COLORS.ink}">${esc(clamp(event.text, colW, font(size, 400), Math.max(1, Math.floor(avail / (size * 1.35)))))}${cite(event.cites)}</div>`;
    }).join('');
  } else {
    const half = (box.h - top - 4) / 2, axisY = box.y + top + half, cardW = Math.min(2 * step - 12, 236), connector = Math.min(40, half * 0.28), cardH = half - connector;
    html += axis(axisY) + events.map((event, index) => {
      const cx = box.x + index * step + step / 2, above = index % 2 === 0;
      const x = Math.min(Math.max(box.x, cx - cardW / 2), box.x + box.w - cardW), y = above ? axisY - connector - cardH : axisY + connector + 3;
      const size = [14, 13, 12, 11.5, 10.5, 10].find(s => wrap(withCite(event.text, event.cites), cardW - 22, font(s, 500)).length * s * 1.38 <= cardH - 38) ?? 10;
      const rows = Math.max(1, Math.floor((cardH - 38) / (size * 1.38)));
      return `<div class="abs" style="left:${px(cx - 0.5)};top:${px(above ? axisY - connector : axisY + 3)};width:1px;height:${px(connector)};background:#cfc8dc"></div>${dot(cx, axisY + 1.5)}`
        + frame({ x, y, w: cardW, h: cardH }, `<div class="abs" style="left:11px;top:10px;width:${px(cardW - 22)};font:800 13px/1 ${FONT};color:${COLORS.deep};white-space:nowrap;overflow:hidden">${esc(event.when)}</div>`
          + `<div class="abs" style="left:11px;top:29px;width:${px(cardW - 22)};font:500 ${size}px/1.38 ${FONT};color:${COLORS.ink}">${esc(clamp(event.text, cardW - 22, font(size, 500), rows))}${cite(event.cites)}</div>`);
    }).join('');
  }
  return { html, rest: count < n ? { ...block, title: `${block.title ?? 'Timeline'} (continued)`, events: block.events.slice(count) } as Block : undefined, cites: allCites(...events.map(event => event.cites)) };
}

/* ---------- Callouts ---------- */

function callout(block: BlockOf<'callout'>, box: Box): Drawn {
  const max = box.w - 36;
  const size = [16, 15, 14, 13].find(s => 12 + 15 + wrap(withCite(block.text, block.cites), max, font(s, 600)).length * s * 1.45 + 12 <= box.h) ?? 13;
  const rows = Math.max(1, Math.floor((box.h - 39) / (size * 1.45)));
  const shown = clamp(block.text, max, font(size, 600), rows);
  const html = `<div class="abs" style="left:${px(box.x)};top:${px(box.y)};width:${px(box.w)};height:${px(box.h)};border-radius:6px;background:linear-gradient(90deg,${COLORS.deep},#4c1d95);padding:12px 18px;display:flex;flex-direction:column;justify-content:center">`
    + `<div style="font:800 11px/1 ${FONT};letter-spacing:.14em;text-transform:uppercase;color:#ddd6fe;margin-bottom:4px">${esc(block.label)}</div>`
    + `<div style="font:600 ${size}px/1.45 ${FONT};color:#fff">${esc(shown)}${cite(block.cites)}</div></div>`;
  return { html, cites: allCites(block.cites) };
}

function quote(block: BlockOf<'quote'>, box: Box): Drawn {
  const max = box.w - 30;
  const size = [17, 16, 15, 14, 13].find(s => 14 + wrap(`“${block.text}”`, max, font(s, 600)).length * s * 1.45 + 34 <= box.h) ?? 13;
  const rows = Math.max(1, Math.floor((box.h - 48) / (size * 1.45)));
  const html = frame(box, `<div class="abs" style="left:15px;top:0;bottom:0;width:${px(max)};display:flex;flex-direction:column;justify-content:center;gap:10px">`
    + `<div style="font:600 ${size}px/1.45 ${FONT};color:#fff">${esc(clamp(`“${block.text}”`, max, font(size, 600), rows))}</div>`
    + `<div style="font:600 10.5px/1.3 ${FONT};color:#c4b5fd;letter-spacing:.06em;text-transform:uppercase">${esc(block.attribution)}${cite(block.cites)}</div></div>`, `;background:${COLORS.deep};border:none`);
  return { html, cites: allCites(block.cites) };
}

/* ---------- Charts ---------- */

const chartCard = (block: { title?: string; caption?: string; cites?: number[] }, box: Box) => {
  const top = block.title ? 33 : 12, innerW = box.w - 2 - 28;
  const caption = block.caption ? clamp(block.caption, innerW, font(10.5, 500), 2) : '';
  const captionH = caption ? wrap(caption, innerW, font(10.5, 500)).length * 10.5 * 1.4 + 8 : 0;
  return { top, innerW, area: box.h - 2 - top - 12 - captionH, caption, captionH };
};
const captionHtml = (caption: string, x: number, y: number, w: number) => caption ? `<div class="abs" style="left:${px(x)};top:${px(y)};width:${px(w)};font:500 10.5px/1.4 ${FONT};color:${COLORS.grey}">${esc(caption)}</div>` : '';
const number = (value: number, unit = '') => `${Number.isInteger(value) ? value : Number(value.toFixed(2))}${unit}`;

function bars(block: BlockOf<'bars'>, box: Box): Drawn {
  const c = chartCard(block, box), n = block.rows.length;
  const labelW = Math.min(160, Math.max(...block.rows.map(row => width(row.label, font(12.5, 600)))) + 10);
  const valueW = Math.max(...block.rows.map(row => width(number(row.value, block.unit), font(12.5, 700)))) + 10;
  const barMax = Math.max(40, c.innerW - labelW - 12 - valueW), mx = Math.max(...block.rows.map(row => row.value)) || 1;
  const rowH = Math.min(46, c.area / n), thick = Math.max(10, Math.min(26, rowH * 0.6));
  const size = rowH < 22 ? 11 : 12.5;
  const rows = block.rows.map((row, index) => {
    const y = c.top + 4 + index * rowH, w = Math.max(3, (row.value / mx) * barMax);
    return `<div class="abs" style="left:14px;top:${px(y + (rowH - size) / 2)};width:${px(labelW - 6)};font:600 ${size}px/1 ${FONT};color:${COLORS.ink};white-space:nowrap;overflow:hidden">${esc(row.label)}</div>`
      + `<div class="abs" style="left:${px(14 + labelW)};top:${px(y + (rowH - thick) / 2)};width:${px(w)};height:${px(thick)};background:${COLORS.brand};border-radius:3px"></div>`
      + `<div class="abs" style="left:${px(14 + labelW + w + 8)};top:${px(y + (rowH - size) / 2)};font:700 ${size}px/1 ${FONT};color:${COLORS.deep};white-space:nowrap">${esc(number(row.value, block.unit))}</div>`;
  }).join('');
  return { html: frame(box, (block.title ? heading(block.title + '', 14, 12, box.w - 30) : '') + rows + captionHtml(c.caption, 14, box.h - 2 - 12 - c.captionH + 6, c.innerW) + (block.cites?.length ? `<div class="abs" style="right:12px;top:10px">${cite(block.cites)}</div>` : '')), cites: allCites(block.cites) };
}

function donut(block: BlockOf<'donut'>, box: Box): Drawn {
  const c = chartCard(block, box), total = sum(block.parts.map(part => part.value)) || 1;
  const side = box.w >= box.h * 1.25;
  const legendH = block.parts.length * 22;
  const diameter = Math.max(80, Math.min(side ? Math.min(c.area, c.innerW * 0.5) : Math.min(c.innerW, c.area - legendH - 10), 260));
  const r = diameter / 2 - 17, cx = side ? 14 + diameter / 2 : box.w / 2, cy = c.top + (side ? c.area / 2 : diameter / 2);
  let angle = -Math.PI / 2;
  const arcs = block.parts.map((part, index) => {
    const next = angle + (2 * Math.PI * part.value) / total, large = next - angle > Math.PI ? 1 : 0;
    const d = `M${(cx + r * Math.cos(angle)).toFixed(1)} ${(cy + r * Math.sin(angle)).toFixed(1)} A${r.toFixed(1)} ${r.toFixed(1)} 0 ${large} 1 ${(cx + r * Math.cos(next - 1e-4)).toFixed(1)} ${(cy + r * Math.sin(next - 1e-4)).toFixed(1)}`;
    angle = next;
    return `<path d="${d}" stroke="${SERIES[index % SERIES.length]}" stroke-width="34" fill="none"/>`;
  }).join('');
  const top = [...block.parts].sort((a, b) => b.value - a.value)[0];
  const center = `<text x="${cx}" y="${cy - 2}" text-anchor="middle" font-family="${FONT.replace(/"/g, '')}" font-weight="800" font-size="${Math.round(r * 0.42)}" fill="${COLORS.deep}">${esc(number(top.value, block.unit ?? ''))}</text>`
    + `<text x="${cx}" y="${cy + Math.round(r * 0.28)}" text-anchor="middle" font-family="${FONT.replace(/"/g, '')}" font-weight="600" font-size="10" fill="${COLORS.grey}" letter-spacing="1">${esc(top.label.toUpperCase())}</text>`;
  const lx = side ? 14 + diameter + 18 : 14, ly = side ? c.top + Math.max(0, (c.area - legendH) / 2) : c.top + diameter + 10, lw = side ? box.w - 2 - lx - 14 : c.innerW;
  const legend = block.parts.map((part, index) => `<div class="abs" style="left:${px(lx)};top:${px(ly + index * 22)};width:${px(lw)};height:18px;display:flex;align-items:center;gap:8px;font:600 12.5px/1 ${FONT};color:${COLORS.ink}">`
    + `<i style="width:12px;height:12px;border-radius:3px;background:${SERIES[index % SERIES.length]};flex:none"></i><span style="white-space:nowrap;overflow:hidden">${esc(part.label)}</span><span style="margin-left:auto;font-weight:800;color:${COLORS.deep}">${esc(number(part.value, block.unit ?? ''))}</span></div>`).join('');
  const svg = `<svg class="abs" style="left:0;top:0" width="${box.w - 2}" height="${box.h - 2}" viewBox="0 0 ${box.w - 2} ${box.h - 2}">${arcs}${center}</svg>`;
  return { html: frame(box, svg + (block.title ? heading(block.title, 14, 12, box.w - 30) : '') + legend + captionHtml(c.caption, 14, box.h - 2 - 12 - c.captionH + 6, c.innerW) + (block.cites?.length ? `<div class="abs" style="right:12px;top:10px">${cite(block.cites)}</div>` : '')), cites: allCites(block.cites) };
}

function lineChart(block: BlockOf<'line'>, box: Box): Drawn {
  const c = chartCard(block, box), legendH = block.series.length > 1 ? 20 : 0;
  const values = block.series.flatMap(series => series.values.filter((value): value is number => value !== null));
  const lo = Math.min(0, ...values), hi = Math.max(...values, 1) * 1.1;
  const left = 14 + Math.max(...[lo, hi / 2, hi].map(value => width(number(Number(value.toPrecision(3))), font(10, 500)))) + 8, plotW = box.w - 2 - left - 18;
  const plotTop = c.top + legendH + 6, plotH = c.area - legendH - 26;
  const x = (index: number) => left + (block.categories.length === 1 ? plotW / 2 : (index / (block.categories.length - 1)) * plotW);
  const y = (value: number) => plotTop + plotH - ((value - lo) / (hi - lo || 1)) * plotH;
  const grid = [0, 0.25, 0.5, 0.75, 1].map(t => { const value = lo + (hi - lo) * t, yy = y(value);
    return `<line x1="${left}" x2="${left + plotW}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="${COLORS.rule}" stroke-width="1"/><text x="${left - 6}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end" font-family="TG Inter" font-weight="500" font-size="10" fill="${COLORS.grey}">${esc(number(Number(value.toPrecision(3))))}</text>`; }).join('');
  const every = Math.max(1, Math.ceil(block.categories.length / Math.max(1, Math.floor(plotW / 64))));
  const labels = block.categories.map((category, index) => index % every ? '' : `<text x="${x(index).toFixed(1)}" y="${(plotTop + plotH + 16).toFixed(1)}" text-anchor="middle" font-family="TG Inter" font-weight="500" font-size="10" fill="${COLORS.grey}">${esc(category)}</text>`).join('');
  const lines = block.series.map((series, s) => {
    const color = SERIES[s % SERIES.length];
    const runs: string[] = []; let current = '';
    series.values.forEach((value, index) => { if (value === null) { if (current) runs.push(current); current = ''; return; } current += `${current ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`; });
    if (current) runs.push(current);
    return runs.map(d => `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round"/>`).join('')
      + series.values.map((value, index) => value === null ? '' : `<circle cx="${x(index).toFixed(1)}" cy="${y(value).toFixed(1)}" r="2.6" fill="${color}"/>`).join('');
  }).join('');
  const legend = block.series.length > 1 ? block.series.map((series, s) => `<span style="display:inline-flex;align-items:center;gap:6px;margin-right:14px"><i style="width:14px;height:3px;background:${SERIES[s % SERIES.length]}"></i>${esc(series.name)}</span>`).join('') : '';
  const svg = `<svg class="abs" style="left:0;top:0" width="${box.w - 2}" height="${box.h - 2}" viewBox="0 0 ${box.w - 2} ${box.h - 2}">${grid}${labels}${lines}</svg>`;
  return { html: frame(box, svg + (block.title ? heading(block.title + (block.unit ? ` (${block.unit})` : ''), 14, 12, box.w - 30) : '')
    + (legend ? `<div class="abs" style="left:${px(left)};top:${px(c.top)};font:600 11px/1 ${FONT};color:${COLORS.ink}">${legend}</div>` : '')
    + captionHtml(c.caption, 14, box.h - 2 - 12 - c.captionH + 6, c.innerW) + (block.cites?.length ? `<div class="abs" style="right:12px;top:10px">${cite(block.cites)}</div>` : '')), cites: allCites(block.cites) };
}

/* ---------- Diagrams ---------- */

function steps(block: BlockOf<'steps'>, box: Box): Drawn {
  const n = block.items.length, arrow = 32, cardW = (box.w - (n - 1) * arrow) / n, cardH = box.h - 26, max = cardW - 2 - 28 - 14;
  const colors = [COLORS.deep, COLORS.brand, '#6d28d9', '#4c1d95', COLORS.brandLow];
  const titleSize = 16, size = [15.5, 14.5, 13.5, 12.5].find(s => block.items.every(item => {
    const titleH = wrap(item.title, cardW - 30, font(titleSize, 800)).length * titleSize * 1.25;
    return 40 + titleH + 18 + sum(item.items.map(entry => wrap(withCite(entry.text, entry.cites), max, font(s, 400)).length * s * 1.45 + 8)) <= cardH;
  })) ?? 12.5;
  const html = block.items.map((item, index) => {
    const x = box.x + index * (cardW + arrow), titleH = wrap(item.title, cardW - 30, font(titleSize, 800)).length * titleSize * 1.25;
    let y = 40 + titleH + 18;
    const entries = item.items.map(entry => { const rows = Math.max(1, Math.floor((cardH - y - 12) / (size * 1.45))); const shown = clamp(entry.text, max, font(size, 400), rows);
      const out = `<div class="li" style="left:28px;top:${px(y)};width:${px(max)};font:400 ${size}px/1.45 ${FONT}"><i style="left:-14px;top:${px(size * 0.72 - 2.5)}"></i>${esc(shown)}${cite(entry.cites)}</div>`;
      y += wrap(shown, max, font(size, 400)).length * size * 1.45 + 8; return out; }).join('');
    const badge = `<div class="abs" style="left:${px(x + 14)};top:${px(box.y)};width:52px;height:52px;border-radius:50%;background:${colors[index % colors.length]};color:#fff;font:800 20px/52px ${FONT};text-align:center;box-shadow:0 0 0 6px #fff;z-index:2">${index + 1}</div>`;
    const card = frame({ x, y: box.y + 26, w: cardW, h: cardH }, `<div class="abs" style="left:14px;top:40px;width:${px(cardW - 30)};font:800 ${titleSize}px/1.25 ${FONT};color:${COLORS.deep}">${esc(item.title)}</div>${entries}`);
    const link = index < n - 1 ? `<div class="abs" style="left:${px(x + cardW + 2)};top:${px(box.y + 26 + cardH / 2 - 2)};width:${arrow - 12}px;height:4px;background:${COLORS.brand}"></div><div class="abs" style="left:${px(x + cardW + arrow - 12)};top:${px(box.y + 26 + cardH / 2 - 8)};width:0;height:0;border-left:10px solid ${COLORS.brand};border-top:8px solid transparent;border-bottom:8px solid transparent"></div>` : '';
    return card + badge + link;
  }).join('');
  return { html, cites: allCites(...block.items.flatMap(item => item.items.map(entry => entry.cites))) };
}

function layers(block: BlockOf<'layers'>, box: Box): Drawn {
  const n = block.items.length, offset = 14, h = Math.min(62, (box.h - (n - 1) * 12) / n), w = box.w - (n - 1) * offset;
  const colors = [COLORS.deep, '#3b0f7a', '#4c1d95', COLORS.brandLow, '#6d28d9', COLORS.brand, COLORS.violet];
  const descW = w - 36 - 170 - 16;
  const html = block.items.map((item, index) => `<div class="abs" style="left:${px(box.x + index * offset)};top:${px(box.y + index * (h + 12))};width:${px(w)};height:${px(h)};border-radius:6px;background:${colors[Math.round((index / Math.max(1, n - 1)) * 5)]};display:flex;align-items:center;gap:16px;padding:0 18px;color:#fff">`
    + `<div style="width:170px;flex:none;font:800 13px/1.2 ${FONT};letter-spacing:.12em;text-transform:uppercase">${esc(item.name)}</div>`
    + `<div style="font:500 12.5px/1.4 ${FONT};color:#f5f3ff">${esc(clamp(item.text, descW, font(12.5, 500), Math.max(1, Math.floor((h - 8) / 17.5))))}</div></div>`).join('');
  return { html, cites: [] };
}

function quadrant(block: BlockOf<'quadrant'>, box: Box): Drawn {
  const captionH = block.caption ? wrap(block.caption, box.w, font(11, 500)).length * 15.4 + 8 : 0;
  const k = Math.min(box.w / 430, (box.h - captionH) / 330), w = 430 * k, h = 330 * k;
  const fills = [COLORS.deep, COLORS.brand, '#4c1d95', '#6d28d9'], spots = [[105, 75], [325, 75], [105, 265], [325, 265]];
  const svg = `<svg class="abs" style="left:${px(box.x)};top:${px(box.y)}" width="${w}" height="${h}" viewBox="0 0 430 330">`
    + [[10, 10], [220, 10], [10, 170], [220, 170]].map(([x, y], index) => `<rect x="${x}" y="${y}" width="200" height="150" rx="14" fill="${fills[index]}"/>`).join('')
    + block.quadrants.map((label, index) => `<text x="${spots[index][0]}" y="${spots[index][1]}" text-anchor="middle" font-family="TG Inter" font-weight="800" font-size="${label.length > 14 ? 13 : 17}" fill="#fff" letter-spacing="1.5">${esc(label.toUpperCase())}</text>`).join('')
    + `<circle cx="215" cy="165" r="62" fill="#fff" stroke="${COLORS.violet}" stroke-width="3"/>`
    + wrap(block.center.toUpperCase(), 104, font(11, 800, { spacing: 0.09 })).slice(0, 3).map((row, index, all) => `<text x="215" y="${(169 - ((all.length - 1) * 16) / 2 + index * 16).toFixed(1)}" text-anchor="middle" font-family="TG Inter" font-weight="800" font-size="11" fill="${COLORS.deep}" letter-spacing="1">${esc(row)}</text>`).join('')
    + '</svg>';
  return { html: svg + (block.caption ? captionHtml(block.caption, box.x + 4, box.y + h + 8, box.w - 8) : ''), cites: [] };
}

type OrgNode = BlockOf<'orgchart'>['nodes'][number] & { kids: OrgNode[]; depth: number; stacked?: boolean; x?: number; y?: number; w?: number };
function orgchart(block: BlockOf<'orgchart'>, box: Box): Drawn {
  const byId = new Map<string, OrgNode>(block.nodes.map(node => [node.id, { ...node, kids: [], depth: 0 }]));
  const roots: OrgNode[] = [];
  for (const node of byId.values()) { const parent = node.parent ? byId.get(node.parent) : undefined; if (parent && parent !== node) parent.kids.push(node); else roots.push(node); }
  const setDepth = (node: OrgNode, depth: number) => { node.depth = depth; node.kids.forEach(kid => setDepth(kid, depth + 1)); };
  roots.forEach(root => setDepth(root, 0));
  const all = [...byId.values()];
  const columns = (node: OrgNode): number => node.stacked || !node.kids.length ? 1 : sum(node.kids.map(columns));
  const gapX = 14, widthFor = () => { const leaves = sum(roots.map(columns)); return Math.min(200, (box.w - (leaves - 1) * gapX) / leaves); };
  // When the chart is too wide, groups of leaves hang as stacked lists under their parent, deepest first, as the Turkey chart drew them.
  const groups = all.filter(node => node.depth >= 1 && node.kids.length >= 2 && node.kids.every(kid => !kid.kids.length)).sort((a, b) => b.depth - a.depth || b.kids.length - a.kids.length);
  for (const group of groups) { if (widthFor() >= 140) break; group.stacked = true; }
  const nodeW = widthFor();
  const captionH = block.caption ? wrap(block.caption, box.w * 0.34, font(11.5, 500)).length * 17 + 48 : 0;
  const depth = Math.max(...all.filter(node => !all.some(parent => parent.stacked && parent.kids.includes(node))).map(node => node.depth));
  const nodeH = 48, stackRows = Math.max(0, ...all.filter(node => node.stacked).map(node => node.kids.length)), stackH = stackRows * 50;
  const levelGap = Math.max(26, Math.min(60, (box.h - (depth + 1) * nodeH - stackH) / Math.max(1, depth)));
  if (nodeW < 92) {
    // Too wide to draw: an indented outline instead.
    const items = all.filter(node => !node.parent || !byId.has(node.parent)).flatMap(function walk(node): { text: string }[] { return [{ text: `${' '.repeat(node.depth)}${node.label}` }, ...node.kids.flatMap(walk)]; });
    return bullets({ type: 'bullets', items }, box);
  }
  let cursor = 0;
  const place = (node: OrgNode) => {
    node.y = box.y + node.depth * (nodeH + levelGap); node.w = nodeW;
    if (node.stacked || !node.kids.length) { node.x = box.x + cursor * (nodeW + gapX); cursor++; }
    else { node.kids.forEach(place); node.x = (node.kids[0].x! + node.kids[node.kids.length - 1].x!) / 2; }
    if (node.stacked) node.kids.forEach((kid, index) => { kid.x = node.x! + 24; kid.w = nodeW - 10; kid.y = node.y! + nodeH + 14 + index * 50; });
  };
  roots.forEach(place);
  const label = (node: OrgNode, fill: string, ink: string, border?: string, h = nodeH) => {
    const rows = wrap(node.label, node.w! - 16, font(12.5, 700)).slice(0, 2);
    return `<rect x="${node.x!.toFixed(1)}" y="${node.y!.toFixed(1)}" width="${node.w!.toFixed(1)}" height="${h}" rx="8" fill="${fill}"${border ? ` stroke="${border}" stroke-width="1.5"` : ''}/>`
      + rows.map((row, index) => `<text x="${(node.x! + node.w! / 2).toFixed(1)}" y="${(node.y! + h / 2 + (index - (rows.length - 1) / 2) * 15 + 4.5).toFixed(1)}" text-anchor="middle" font-family="TG Inter" font-weight="700" font-size="12.5" fill="${ink}">${esc(rows.length === 2 && index === 1 && wrap(node.label, node.w! - 16, font(12.5, 700)).length > 2 ? clamp(row, node.w! - 16, font(12.5, 700), 1) : row)}</text>`).join('');
  };
  const lines: string[] = [], boxes: string[] = [];
  for (const node of all) {
    const stackedChild = node.parent ? byId.get(node.parent)?.stacked : false;
    if (stackedChild) continue;
    for (const kid of node.stacked ? [] : node.kids) {
      const px1 = node.x! + node.w! / 2, py1 = node.y! + nodeH, cx = kid.x! + kid.w! / 2, cy = kid.y!, mid = (py1 + cy) / 2;
      lines.push(`<path d="M${px1.toFixed(1)} ${py1.toFixed(1)} V${mid.toFixed(1)} H${cx.toFixed(1)} V${cy.toFixed(1)}" fill="none" stroke="${COLORS.deep}" stroke-width="1.6"/>`);
    }
    if (node.stacked) {
      const spine = node.x! + 12, last = node.kids[node.kids.length - 1];
      lines.push(`<path d="M${spine.toFixed(1)} ${(node.y! + nodeH).toFixed(1)} V${(last.y! + 20).toFixed(1)}" fill="none" stroke="${COLORS.deep}" stroke-width="1.6"/>`);
      node.kids.forEach(kid => { lines.push(`<path d="M${spine.toFixed(1)} ${(kid.y! + 20).toFixed(1)} H${kid.x!.toFixed(1)}" fill="none" stroke="${COLORS.deep}" stroke-width="1.6"/>`); boxes.push(label(kid, COLORS.tile, COLORS.deep, undefined, 40)); });
    }
    for (const target of node.links ?? []) {
      const other = byId.get(target);
      if (other) lines.push(`<path d="M${(node.x! + 20).toFixed(1)} ${(node.y! + nodeH).toFixed(1)} L${(other.x! + other.w! / 2 + 30).toFixed(1)} ${other.y!.toFixed(1)}" fill="none" stroke="${COLORS.deep}" stroke-width="1.4" stroke-dasharray="6 5"/>`);
    }
    boxes.push(node.depth === 0 ? label(node, COLORS.deep, '#fff') : node.depth === 1 ? label(node, COLORS.brand, '#fff') : label(node, '#fff', COLORS.ink, COLORS.brand));
  }
  const dashed = all.some(node => node.links?.length);
  const legend = dashed || block.caption ? `<div class="abs" style="right:${px(1280 - box.x - box.w)};top:${px(box.y + box.h - captionH)};width:${px(box.w * 0.34)};font:500 12px/1.5 ${FONT};color:${COLORS.ink}">`
    + `<div style="display:flex;align-items:center;gap:10px"><i style="width:34px;border-top:2px solid ${COLORS.deep}"></i>Reports to</div>`
    + (dashed ? `<div style="display:flex;align-items:center;gap:10px;margin-top:6px"><i style="width:34px;border-top:2px dashed ${COLORS.deep}"></i>Coordination link</div>` : '')
    + (block.caption ? `<div style="margin-top:10px;color:${COLORS.grey};font-size:11.5px">${esc(block.caption)}</div>` : '') + '</div>' : '';
  return { html: `<svg class="abs" style="left:0;top:0" width="1280" height="720" viewBox="0 0 1280 720">${lines.join('')}${boxes.join('')}</svg>${legend}`, cites: [] };
}

/* ---------- Images ---------- */

const IMAGE_LABEL = { source: 'Source image', licensed: 'Licensed photo', ai: 'AI-generated illustration' } as const;
function picture(block: BlockOf<'image'>, box: Box): Drawn {
  const innerW = box.w - 2 - 20, label = `${IMAGE_LABEL[block.kind]}: `;
  const captionRows = Math.max(2, Math.min(6, Math.floor((box.h * 0.42 - 30) / (10.5 * 1.35))));
  const caption = clamp(`${label}${block.caption}`, innerW, font(10.5, 500), captionRows), credit = clamp(`${block.credit}${block.date ? ` · ${block.date}` : ''}`, innerW, font(9.5, 500), 1);
  const captionH = wrap(caption, innerW, font(10.5, 500)).length * 10.5 * 1.35 + 9.5 * 1.35 + 18;
  const shownCaption = caption.slice(label.length);
  const html = frame(box, `<img class="abs" src="${block.src}" alt="" style="left:0;top:0;width:100%;height:${px(box.h - 2 - captionH)};object-fit:contain;background:${COLORS.panel}">`
    + `<div class="abs" style="left:10px;top:${px(box.h - 2 - captionH + 7)};width:${px(innerW)};font:500 10.5px/1.35 ${FONT};color:${COLORS.ink}"><b style="font-weight:700;color:${block.kind === 'ai' ? COLORS.cui : COLORS.deep}">${esc(label)}</b>${esc(shownCaption)}`
    + `<div style="font-size:9.5px;color:${COLORS.muted};margin-top:3px">${esc(credit)}</div></div>`);
  return { html, cites: [] };
}

export function drawBlock(block: Block, box: Box): Drawn {
  switch (block.type) {
    case 'bullets': return bullets(block, box);
    case 'text': return paragraph(block, box);
    case 'judgments': return judgments(block, box);
    case 'gaps': return gaps(block, box);
    case 'figures': return figures(block, box);
    case 'tiles': return tiles(block, box);
    case 'facts': return facts(block, box);
    case 'table': return table(block, box);
    case 'timeline': return timeline(block, box);
    case 'callout': return callout(block, box);
    case 'quote': return quote(block, box);
    case 'bars': return bars(block, box);
    case 'donut': return donut(block, box);
    case 'line': return lineChart(block, box);
    case 'steps': return steps(block, box);
    case 'layers': return layers(block, box);
    case 'quadrant': return quadrant(block, box);
    case 'orgchart': return orgchart(block, box);
    case 'image': return picture(block, box);
  }
}
