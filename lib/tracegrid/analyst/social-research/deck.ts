import 'server-only';
import type { Block, DeckSpec, Item, Row, Section, Slide } from '@/lib/tracegrid/briefing-deck/spec';
import type { FormattedReport, FormattedReportSection } from '@/lib/tracegrid/deliverables';

/*
 * Composes a Social Research report into the TraceGrid briefing-deck template (owner direction, 2026-10-16: the same
 * optional presentation the other Analyst Workspace tools offer). A composer, not the template: it lives outside the
 * locked deck files (docs/governance/briefing-deck-lock.md, "What stays free") and only chooses what goes on the
 * slides; the template measures, sizes and continues text. The deck carries the report's own content and sources and
 * is issued through the single locked deck path, filed under the report's surface.
 */

/** The report's sources as the deck lists them (the renderer's source records, by shape). */
type ReportSource = { readonly id: string; readonly url?: string; readonly publisher?: string; readonly title?: string };

const SUBTITLE = 'Social Research';
const DECK_SECTION_LIMIT = 12;
const clamp = (value: string | undefined | null, max: number): string => {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  return text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
};
const host = (url: string | undefined) => { try { return new URL(url ?? '').hostname.replace(/^www\./, ''); } catch { return ''; } };
const validUrl = (url: string | undefined) => { try { const parsed = new URL(url ?? ''); return parsed.protocol === 'https:' || parsed.protocol === 'http:'; } catch { return false; } };
const confidenceWord = (level?: string | null): 'high' | 'moderate' | 'low' | null => { const word = (level ?? '').toLowerCase(); return word === 'high' || word === 'moderate' || word === 'low' ? word : null; };

/** Citations as the deck numbers them: each source's place in the deck's Sources list. */
function numbering(sources: readonly ReportSource[]) { return new Map(sources.map((source, index) => [source.id, index + 1])); }
function citesOf(ids: readonly string[], numbers: ReadonlyMap<string, number>): number[] | undefined {
  const found = [...new Set(ids.map(id => numbers.get(id)).filter((value): value is number => typeof value === 'number'))].slice(0, 12);
  return found.length ? found : undefined;
}

/** A section's lines as bullets: each carries the citations it writes inline, or the section's own when it writes none. */
function bullets(section: FormattedReportSection, numbers: ReadonlyMap<string, number>): Item[] {
  const fallback = citesOf(section.evidenceIds, numbers);
  const items = section.content.split('\n').map(line => line.trim()).filter(Boolean).slice(0, 60).map(line => {
    const own = [...line.matchAll(/\[([A-Z]{1,2}\d{1,3})\]/g)].map(match => match[1]);
    const text = clamp(line.replace(/^[-•*]\s+/, '').replace(/\s*\[([A-Z]{1,2}\d{1,3})\]/g, '').replace(/\*\*([^*]+)\*\*/g, '$1'), 900);
    const cites = own.length ? citesOf(own, numbers) : undefined;
    return { text, ...(cites ? { cites } : {}) };
  }).filter(item => item.text.length > 0);
  if (!items.length) return [{ text: '—', ...(fallback ? { cites: fallback } : {}) }];
  // A section whose lines cite nothing carries its sources on its last line.
  if (fallback && !items.some(item => item.cites)) items[items.length - 1] = { ...items[items.length - 1], cites: fallback };
  return items;
}

function sectionSlides(section: FormattedReportSection, numbers: ReadonlyMap<string, number>): Slide[] {
  const title = clamp(section.headline ?? section.title, 90) || 'Section';
  const items = bullets(section, numbers);
  const slides: Slide[] = [];
  for (let index = 0; index < items.length; index += 8) slides.push({ title: index ? clamp(`${title} (continued)`, 90) : title, rows: [{ cells: [{ block: { type: 'bullets', items: items.slice(index, index + 8) } as Block }] }] });
  return slides;
}

export type SocialResearchDeckInput = { report: FormattedReport; sources: readonly ReportSource[]; subject: string; date: string };

/** The DeckSpec for a finished Social Research report. Pure; the service issues it through the locked path. */
export function socialResearchDeck(input: SocialResearchDeckInput): DeckSpec {
  const { report, sources } = input;
  const numbers = numbering(sources);
  const execRows: Row[] = [];
  const bottomLine = clamp(report.bottomLine, 600);
  if (bottomLine) execRows.push({ cells: [{ block: { type: 'callout', label: 'Bottom line', text: bottomLine } }] });
  if (report.confidence) execRows.push({ cells: [{ block: { type: 'facts', title: 'Confidence', rows: [{ label: clamp(report.confidence.level, 30) || 'Level', value: clamp(report.confidence.basis, 300) || '—' }], confidence: { label: 'Overall', level: confidenceWord(report.confidence.level) } } }] });
  if (!execRows.length) execRows.push({ cells: [{ block: { type: 'bullets', items: [{ text: clamp(report.focus, 900) || clamp(input.subject, 900) || '—' }] } }] });
  const exec: Section = { title: 'Executive Summary', divider: false, slides: [{ title: clamp(report.deliverableName ?? 'Executive Summary', 90) || 'Executive Summary', rows: execRows.slice(0, 3) }] };

  const toSection = (section: FormattedReportSection): Section => ({ title: clamp(section.title, 60) || 'Section', ...(section.headline ? { summary: clamp(section.headline, 160) } : {}), divider: true, slides: sectionSlides(section, numbers) });
  const room = DECK_SECTION_LIMIT - 1;
  const reportSections = report.sections.length <= room ? report.sections.map(toSection) : [
    ...report.sections.slice(0, room - 1).map(toSection),
    { title: 'Further analysis', divider: true, slides: report.sections.slice(room - 1).flatMap(section => sectionSlides(section, numbers)).slice(0, 40) },
  ];
  return {
    title: clamp(report.title ?? input.subject, 140) || 'Social Research',
    subtitle: SUBTITLE,
    date: clamp(input.date, 40) || new Date().toISOString().slice(0, 10),
    marking: 'none',
    images: false,
    agenda: true,
    sections: [exec, ...reportSections],
    sources: sources.slice(0, 400).map(source => ({ text: clamp(`${source.publisher || host(source.url) || 'Source'} — ${source.title ?? host(source.url)}`, 600) || 'Source', ...(validUrl(source.url) ? { url: source.url } : {}) })),
    closing: { title: 'QUESTIONS' },
  };
}
