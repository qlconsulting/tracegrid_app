import assert from 'node:assert/strict';
import { test } from 'node:test';
import { informationDomainDeck } from '../lib/tracegrid/analyst/information-domain/deck';
import { parseDeck } from '../lib/tracegrid/briefing-deck/spec';
import type { FormattedReport } from '../lib/tracegrid/deliverables';
import type { InformationSource } from '../lib/tracegrid/analyst/information-domain/contract';

const sources: InformationSource[] = Array.from({ length: 120 }, (_, i) => ({
  id: `src-${i + 1}`, url: `https://example.org/a/${i + 1}`, title: `Source ${i + 1} title, reasonably long and descriptive`,
  publisher: `Publisher ${i % 7}`, publishedAt: null, conduit: 'browser-collector', provider: 'x',
}));

const section = (title: string, visuals: FormattedReport['sections'][number]['visuals']): FormattedReport['sections'][number] =>
  ({ title, headline: `${title} headline`, content: 'First sentence of analysis. Second sentence with detail.\nA second paragraph line.', evidenceIds: ['src-1', 'src-2', 'bogus'], visuals });

// A report exercising every report visual type, with more sections than the deck's 12-section cap.
const report: FormattedReport = {
  format: 'General', deliverableName: 'Commander’s Information Brief', title: 'Iran Wartime Information Environment',
  focus: 'Decision focus', bottomLine: 'The bottom line, stated first.', confidence: { level: 'Moderate', basis: 'Basis.' },
  sections: [
    section('Cultural overview', [{ type: 'callout', label: 'Key', text: 'A callout body.' }]),
    section('Media ecosystem', [{ type: 'bar', title: 'Reach', unit: '%', bars: Array.from({ length: 40 }, (_, i) => ({ label: `Bar ${i}`, value: i })), caption: 'c', evidenceIds: ['src-1'] }]),
    section('Narratives', [{ type: 'line', title: 'Trend', categories: Array.from({ length: 30 }, (_, i) => `M${i}`), series: [{ name: 'A', values: Array.from({ length: 30 }, (_, i) => i) }], caption: 'c', evidenceIds: ['src-1'] }]),
    section('Actors', [{ type: 'table', title: 'Actors', columns: ['Name', 'Role', 'Note'], rows: Array.from({ length: 90 }, (_, i) => [`N${i}`, `R${i}`, 'X'.repeat(500)]), evidenceIds: ['src-1'] }]),
    section('Target audience', [{ type: 'metrics', items: Array.from({ length: 20 }, (_, i) => ({ label: `L${i}`, value: String(i) })), evidenceIds: ['src-1'] }]),
    section('Timeline', [{ type: 'timeline', items: Array.from({ length: 50 }, (_, i) => ({ date: `D${i}`, text: `Event ${i}` })) }]),
    section('Images', [{ type: 'image', evidenceId: 'src-1', caption: 'A photo' }]),
    section('Cyber', []), section('Symbolism', []), section('Religion and worldview', []),
    section('Social media', []), section('Audience lines', []), section('Intelligence gaps', []),
  ],
} as FormattedReport;

test('the composer produces a schema-valid briefing deck (images off and on)', () => {
  for (const images of [false, true]) {
    const deck = parseDeck(informationDomainDeck({ report, sources, subject: 'Iran', date: '2026-10-15' }, { images }));
    assert.ok(deck.sections.length >= 2 && deck.sections.length <= 12, `sections ${deck.sections.length}`);
    assert.equal(deck.subtitle, 'Information Domain Analysis');
    assert.equal(deck.sources.length, 120);
  }
});

test('overflow sections are folded, not dropped', () => {
  const deck = parseDeck(informationDomainDeck({ report, sources, subject: 'Iran', date: '2026-10-15' }));
  assert.equal(deck.sections.length, 12);
  assert.ok(deck.sections.some(s => s.title === 'Further analysis'), 'tail folded into Further analysis');
});

test('a minimal report still yields a valid deck', () => {
  const minimal = { format: 'General', sections: [{ title: 'T', content: 'Only line.', evidenceIds: ['x'] }] } as FormattedReport;
  const deck = parseDeck(informationDomainDeck({ report: minimal, sources: [], subject: '', date: '' }));
  assert.equal(deck.sections.length, 2);
});

test('cui marking is carried through when requested', () => {
  const deck = parseDeck(informationDomainDeck({ report, sources, subject: 'Iran', date: '2026-10-15' }, { marking: 'cui' }));
  assert.equal(deck.marking, 'cui');
});
