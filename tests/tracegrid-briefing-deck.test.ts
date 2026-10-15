import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLAGS } from '../lib/tracegrid/briefing-deck/flags';
import { width } from '../lib/tracegrid/briefing-deck/measure';
import { cellBoxes, deckDocument, deckFilename, DeckLayoutError, flagFor } from '../lib/tracegrid/briefing-deck/render';
import type { Block, DeckSpec } from '../lib/tracegrid/briefing-deck/spec';
import { COLORS, CONTENT, CSS, GLOBE } from '../lib/tracegrid/briefing-deck/theme';

/*
 * The TraceGrid briefing deck template (Quintin, 15 October 2026): his Laos brief's slide masters in TraceGrid colors,
 * the TraceGrid globe in one place on every slide, the logo on every slide, CUI markings per the DoD marking aids
 * without a designation block, and content any report can structure as it needs. Locked:
 * docs/governance/briefing-deck-lock.md. These fixtures are neutral text, not report content.
 */

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const pages = (html: string) => html.split('<section class="page').length - 1;
const kinds = (html: string) => [...html.matchAll(/<section class="page[^"]*" data-slide="([a-z]+)"/g)].map(match => match[1]);
const sections = (html: string) => html.split('<section class="page').slice(1);

function deck(extra: Partial<DeckSpec> = {}, blocks: Block[] = [{ type: 'bullets', title: 'Findings', items: [{ text: 'Fixture finding one.', cites: [1] }, { text: 'Fixture finding two.' }] }]): DeckSpec {
  return {
    title: 'Fixture Briefing', subtitle: 'Information Domain Analysis', date: '15 October 2026',
    sources: [{ text: 'Fixture source one, 2026.', url: 'https://example.org/one' }, { text: 'Fixture source two, 2026.' }],
    sections: [
      { title: 'Bottom line', slides: [{ title: 'Bottom Line Up Front', rows: [{ cells: [{ block: { type: 'judgments', items: [{ text: 'Fixture judgment.', confidence: 'moderate', cites: [2] }] } }] }] }] },
      { title: 'Findings', divider: true, slides: [{ title: 'Findings', rows: [{ cells: blocks.map(block => ({ block })) }] }] },
    ],
    ...extra,
  };
}

test('a deck runs title page, agenda, sections with their dividers, sources and the closing slide, in that order', () => {
  const { html, pages: count } = deckDocument(deck());
  assert.deepEqual(kinds(html), ['cover', 'agenda', 'content', 'divider', 'content', 'sources', 'closing']);
  assert.equal(count, 7);
  assert.equal(pages(html), 7);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /TraceGrid analytic draft · Not an official DoW or IC product/);
  // Page numbers run from 2 after the title page.
  assert.deepEqual([...html.matchAll(/<div class="abs pnum">(\d+)<\/div>/g)].map(match => Number(match[1])), [2, 3, 4, 5, 6, 7]);
});

test('the globe sits in one place on every slide: full on the title page, faded behind the content elsewhere', () => {
  const { html } = deckDocument(deck());
  const transforms = new Set([...html.matchAll(/<g data-globe transform="([^"]+)">/g)].map(match => match[1]));
  assert.equal(transforms.size, 1, 'one globe position on every slide');
  for (const [index, page] of sections(html).entries()) {
    const globes = [...page.matchAll(/<g data-globe[^>]*><use href="#tg-sphere" stroke="([^"]+)" stroke-opacity="([^"]+)"/g)];
    if (index === 0) assert.deepEqual(globes.map(match => match[2]), ['0.62', '0.9'], 'title page: violet outside the half circle, lavender inside');
    else assert.deepEqual(globes.map(match => Number(match[2])), [GLOBE.fade], `slide ${index + 1}: faded`);
  }
  assert.deepEqual(GLOBE, { x: 1018, y: 378, r: 244, fade: 0.16 });
  assert.equal(html.match(/<path id="tg-sphere"/g)?.length, 1, 'the sphere is drawn once and referred to');
});

test('the TraceGrid logo is on every slide and OBSERVE. ANALYZE. UNDERSTAND. runs throughout', () => {
  const { html } = deckDocument(deck());
  for (const [index, page] of sections(html).entries()) {
    assert.match(page, /data-logo/, `slide ${index + 1}`);
    assert.match(page, index === 0 ? /class="abs tagline">OBSERVE\. ANALYZE\. UNDERSTAND\./ : /class="abs foot-motto">OBSERVE\. ANALYZE\. UNDERSTAND\./);
  }
  assert.match(sections(html)[0], /alt="TraceGrid"/);
});

test('a CUI deck is marked on every slide without a designation block; an unmarked deck carries no marking', () => {
  const marked = deckDocument(deck({ marking: 'cui' }));
  const count = pages(marked.html);
  assert.equal(marked.html.match(/<div class="cui top">CUI<\/div>/g)?.length, count);
  assert.equal(marked.html.match(/<div class="cui bottom">CUI<\/div>/g)?.length, count);
  assert.match(sections(marked.html)[0], /Overall marking of this brief is<\/p><div class="abs mbox">CONTROLLED UNCLASSIFIED INFORMATION<\/div>/);
  // Quintin, 15 October 2026: the designation indicator block is removed from the template.
  assert.doesNotMatch(marked.html, /Controlled by|CUI Category|Dissemination Control|POC:/);
  assert.equal(deckFilename(marked.deck), 'CUI_fixture-briefing-briefing-deck');
  assert.match(CSS, /\.cui\{[^}]*background:#502b85/);
  assert.equal(COLORS.cui, '#502b85');

  const plain = deckDocument(deck());
  assert.doesNotMatch(plain.html, /class="cui (?:top|bottom)"|Overall marking|CONTROLLED UNCLASSIFIED/);
  assert.equal(deckFilename(plain.deck), 'fixture-briefing-briefing-deck');
});

test('no gold anywhere: the palette is TraceGrid’s', () => {
  const { html } = deckDocument(deck({ marking: 'cui' }));
  for (const gold of ['#ffbf3c', '#ffc000', '#ffd700', '#d4af37', '#fbbf24', '#f59e0b', '#eab308', '#ca8a04', '#fcd34d']) assert(!html.toLowerCase().includes(gold), gold);
  assert.deepEqual([COLORS.deep, COLORS.brand, COLORS.violet], ['#2e1065', '#7429c6', '#8b5cf6']);
});

test('content structure is the report’s: rows share the height by weight, cells share a row by span', () => {
  const boxes = cellBoxes([{ weight: 2, cells: [{ span: 3, block: { type: 'text', text: 'a' } }, { span: 9, block: { type: 'text', text: 'b' } }] }, { cells: [{ block: { type: 'text', text: 'c' } }] }]);
  const height = CONTENT.height - CONTENT.gap;
  assert.equal(Math.round(boxes[0][0].h), Math.round((height * 2) / 3));
  assert.equal(Math.round(boxes[1][0].y), Math.round(CONTENT.y + (height * 2) / 3 + CONTENT.gap));
  assert.equal(Math.round(boxes[0][0].w), Math.round(((CONTENT.width - CONTENT.gap) * 3) / 12));
  assert.equal(Math.round(boxes[0][1].x), Math.round(CONTENT.x + boxes[0][0].w + CONTENT.gap));
  assert.equal(Math.round(boxes[1][0].w), CONTENT.width);
});

test('every block type draws, in any arrangement', () => {
  const all: Block[] = [
    { type: 'bullets', tone: 'deep', title: 'Strengths', items: [{ text: 'One.' }] }, { type: 'judgments', title: 'Bottom line', items: [{ text: 'J.', confidence: 'high' }, { text: 'K.', confidence: null }] },
    { type: 'figures', items: [{ value: '42%', label: 'Fixture share' }] }, { type: 'bars', title: 'Bars', unit: '%', rows: [{ label: 'A', value: 3 }, { label: 'B', value: 1.5 }] },
    { type: 'donut', parts: [{ label: 'A', value: 60 }, { label: 'B', value: 40 }], unit: '%' }, { type: 'line', title: 'Line', categories: ['2024', '2025', '2026'], series: [{ name: 'A', values: [1, null, 3] }, { name: 'B', values: [2, 2, 1] }] },
    { type: 'timeline', events: [{ when: '2024', text: 'First.' }, { when: '2026', text: 'Second.' }] }, { type: 'table', columns: ['Field', 'Value'], rows: [['A', 'B']], rowHeaders: true },
    { type: 'callout', label: 'Recommendation', text: 'Fixture recommendation.' }, { type: 'quote', text: 'Fixture quote.', attribution: 'Fixture outlet' },
    { type: 'tiles', items: ['One', 'Two'] }, { type: 'facts', heading: 'Fixture entity', rows: [{ label: 'Type', value: 'Organization' }], tags: ['OSINT'], confidence: { label: 'Identity resolution', level: 'moderate' } },
    { type: 'gaps', items: [{ title: 'Fixture gap', why: 'It matters.', close: 'Ask.' }] }, { type: 'steps', items: [{ title: 'Step one', items: [{ text: 'a' }] }, { title: 'Step two', items: [] }] },
    { type: 'layers', items: [{ name: 'Top', text: 't' }, { name: 'Bottom', text: 'b' }] }, { type: 'quadrant', center: 'Center', quadrants: ['A', 'B', 'C', 'D'] },
    { type: 'orgchart', nodes: [{ id: 'a', label: 'Head' }, { id: 'b', label: 'Unit B', parent: 'a', links: ['c'] }, { id: 'c', label: 'Unit C', parent: 'a' }] },
    { type: 'image', kind: 'source', src: PNG, caption: 'Fixture image.', credit: 'Fixture outlet', date: '2026' }, { type: 'text', title: 'Note', text: 'Fixture paragraph.' },
  ];
  const slides = all.map((block, index) => ({ title: `Block ${index + 1}`, rows: [{ cells: [{ block }, { block: { type: 'text' as const, text: 'Beside it.' } }] }] }));
  const { html } = deckDocument({ ...deck({ images: true }), sections: [{ title: 'All', slides }] });
  for (const type of new Set(all.map(block => block.type))) assert.match(html, new RegExp(`data-block="${type}"`), type);
  assert.match(html, /High confidence/);
  assert.match(html, /Confidence not stated/);
});

test('what does not fit continues on the next slide, so no statement is dropped', () => {
  const items = Array.from({ length: 36 }, (_, index) => ({ text: `ITEM-${String(index).padStart(2, '0')} fixture statement long enough to wrap across more than one line in a narrow card of the slide.` }));
  const { html } = deckDocument(deck({}, [{ type: 'bullets', title: 'Findings', items }, { type: 'text', text: 'Beside it.' }]));
  for (const item of items) assert.equal(html.split(item.text.slice(0, 7)).length - 1, 1, item.text.slice(0, 7));
  assert.match(html, />Findings \(continued\)</);

  const judgments = Array.from({ length: 14 }, (_, index) => ({ text: `JUDGMENT-${index + 1} stated with its basis.` }));
  const numbered = deckDocument(deck({}, [{ type: 'judgments', items: judgments }]));
  for (let index = 1; index <= 14; index++) assert.match(numbered.html, new RegExp(`>${index}</div><div class="abs" style="left:54px[^>]*>JUDGMENT-${index} `), `judgment ${index} keeps its number`);

  const rows = Array.from({ length: 40 }, (_, index) => [`ROW-${index}`, 'value']);
  const table = deckDocument(deck({}, [{ type: 'table', title: 'Table', columns: ['Name', 'Value'], rows }]));
  for (const [name] of rows) assert.equal(table.html.split(`>${name}<`).length - 1, 1, name);
  assert((table.html.match(/<thead>/g)?.length ?? 0) >= 2, 'the header repeats on continuation');
});

test('with images off, image cells are left out; with them on, an AI image is always labeled as one', () => {
  const image: Block = { type: 'image', kind: 'ai', src: PNG, caption: 'Fixture illustration.', credit: 'Fixture generator' };
  const off = deckDocument(deck({ images: false }, [image, { type: 'text', text: 'Beside it.' }]));
  assert(!off.html.includes(PNG));
  assert.doesNotMatch(off.html, /data-block="image"/);
  const on = deckDocument(deck({ images: true }, [image]));
  assert(on.html.includes(PNG));
  assert.match(on.html, /AI-generated illustration: <\/b>Fixture illustration\./);
  assert.throws(() => deckDocument(deck({ images: true }, [{ ...image, src: 'https://example.org/remote.png' } as Block])), 'remote images are refused: the printer never fetches them');
  assert.throws(() => deckDocument({ ...deck({ images: false }), sections: [{ title: 'Pictures', slides: [{ title: 'Pictures', rows: [{ cells: [{ block: image }] }] }] }] }), DeckLayoutError, 'a deck left with no slides says so');
});

test('nothing a report supplies becomes markup', () => {
  const { html } = deckDocument(deck({ title: 'Fixture <b>bold</b>' }, [{ type: 'bullets', items: [{ text: '<script>alert(1)</script> & "quoted"' }] }]));
  assert.doesNotMatch(html, /<script|<b>bold/);
  assert.match(html, /&#60;script&#62;alert\(1\)&#60;\/script&#62; &#38; &#34;quoted&#34;/);
});

test('flags come only from the vetted reference set', () => {
  for (const code of Object.keys(FLAGS)) assert(flagFor(code), code);
  assert.equal(flagFor('ZZ'), undefined);
  assert.match(deckDocument(deck({ flag: 'LA' })).html, /<div class="abs flag"><svg viewBox="0 0 600 400">/);
  assert.doesNotMatch(deckDocument(deck({ flag: 'ZZ' })).html, /class="abs flag"/);
  assert.throws(() => deckDocument(deck({ flag: 'laos' })));
});

test('speaker notes print after the slides, and a deck is laid out the same way every time', () => {
  const spec = deck();
  spec.sections[1].slides[0].speakerNotes = 'Fixture notes for the findings slide.';
  const first = deckDocument(spec), second = deckDocument(spec);
  assert.equal(first.html, second.html);
  assert.deepEqual(kinds(first.html).slice(-2), ['closing', 'notes']);
  assert.match(first.html, /<h4>Slide 5 · Findings<\/h4><p>Fixture notes for the findings slide\.<\/p>/);
});

test('text is measured with the embedded font, a little wide so nothing overflows', () => {
  // Chromium sets this title at 781.4 px in the embedded Inter ExtraBold; the template allows 3%.
  const measured = width('Laos Information Environment', { size: 54, weight: 800, spacing: -0.015 });
  assert(measured > 781.4 && measured < 781.4 * 1.05, String(measured));
});
