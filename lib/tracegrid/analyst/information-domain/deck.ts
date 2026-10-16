import 'server-only';
import type { Block, DeckSpec, Item, Row, Section, Slide } from '@/lib/tracegrid/briefing-deck/spec';
import type { FormattedReport, FormattedReportSection } from '@/lib/tracegrid/deliverables';
import type { InformationSource } from './contract';

/*
 * Composes an Information Domain Analysis into the TraceGrid briefing-deck template. A composer, not the template: it
 * lives outside the locked deck files (docs/governance/briefing-deck-lock.md, "What stays free") and only chooses what
 * goes on the slides. The template measures text, sizes it and carries overflow onto continuation slides, so this maps
 * the report's content faithfully and lets the template lay it out; every value is clamped to the schema's bounds so
 * the deck always parses. The intake Images switch governs images the same way it governs the PDF.
 *
 * v1 scope (owner approval 2026-10-15): the written analysis, its visuals (callouts, bars, lines, tables, metrics,
 * timelines) and the full Sources list. Images and the country flag are follow-ups — a deck without them still renders
 * and stays schema-valid.
 */

const SUBTITLE = 'Information Domain Analysis';
const DECK_SECTION_LIMIT = 12;

const clamp = (value: string | undefined | null, max: number): string => {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  return text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
};

const confidenceWord = (level?: string | null): 'high' | 'moderate' | 'low' | null => {
  const word = (level ?? '').toLowerCase();
  return word === 'high' || word === 'moderate' || word === 'low' ? word : null;
};

const host = (url: string): string => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const validUrl = (url: string): boolean => { try { const u = new URL(url); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; } };

/** report evidence id -> its 1-based number in the deck's Sources list (the same order as the report). */
function sourceNumbers(sources: readonly InformationSource[]): Map<string, number> {
  const map = new Map<string, number>();
  sources.forEach((source, index) => { if (source.id) map.set(source.id, index + 1); });
  return map;
}

const citesOf = (evidenceIds: readonly string[] | undefined, numbers: Map<string, number>): number[] | undefined => {
  if (!evidenceIds?.length) return undefined;
  const cites = [...new Set(evidenceIds.map(id => numbers.get(id)).filter((n): n is number => typeof n === 'number'))].slice(0, 12);
  return cites.length ? cites : undefined;
};

/** Splits a section's text into bullet items, each carrying the section's citations. */
function bulletItems(content: string, cites: number[] | undefined): Item[] {
  const parts = content
    .split(/\n+/)
    .flatMap(line => line.split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/))
    .map(part => part.trim())
    .filter(Boolean);
  const items = (parts.length ? parts : [content.trim()])
    .slice(0, 60)
    .map(text => ({ text: clamp(text, 900), ...(cites ? { cites } : {}) }))
    .filter(item => item.text.length > 0);
  return items.length ? items : [{ text: '—', ...(cites ? { cites } : {}) }];
}

type ReportVisual = NonNullable<FormattedReportSection['visuals']>[number];

/** Maps one report visual to a deck block, or null when it carries nothing the deck can show (e.g. an image, v1). */
function visualBlock(visual: ReportVisual, cites: number[] | undefined): Block | null {
  const title = visual.title ? clamp(visual.title, 80) : undefined;
  const unit = visual.unit ? clamp(visual.unit, 8) : undefined;
  switch (visual.type) {
    case 'callout': {
      const text = clamp(visual.text, 600);
      if (!text) return null;
      return { type: 'callout', label: clamp(visual.label ?? visual.title ?? 'Note', 40) || 'Note', text, ...(cites ? { cites } : {}) };
    }
    case 'bar': {
      const rows = (visual.bars ?? []).filter(bar => Number.isFinite(bar.value)).slice(0, 14)
        .map(bar => ({ label: clamp(bar.label, 40) || '—', value: Math.max(0, Number(bar.value)) }));
      if (rows.length < 1) return null;
      return { type: 'bars', ...(title ? { title } : {}), ...(unit ? { unit } : {}), rows, ...(cites ? { cites } : {}) };
    }
    case 'line': {
      const n = Math.min(24, (visual.categories ?? []).length);
      if (n < 2) return null;
      const categories = (visual.categories ?? []).slice(0, n).map(category => clamp(category, 24) || '—');
      const series = (visual.series ?? []).slice(0, 4).map(entry => ({
        name: clamp(entry.name, 40) || '—',
        values: Array.from({ length: n }, (_, i) => { const value = entry.values?.[i]; return Number.isFinite(value) ? Number(value) : null; }),
      }));
      if (series.length < 1) return null;
      return { type: 'line', ...(title ? { title } : {}), ...(unit ? { unit } : {}), categories, series, ...(cites ? { cites } : {}) };
    }
    case 'table': {
      const columns = (visual.columns ?? []).slice(0, 6).map(column => clamp(column, 60) || '—');
      if (columns.length < 1) return null;
      const rows = (visual.rows ?? []).slice(0, 80).map(row => columns.map((_, i) => clamp(row?.[i], 400)));
      if (rows.length < 1) return null;
      return { type: 'table', ...(title ? { title } : {}), columns, rows, ...(cites ? { cites } : {}) };
    }
    case 'metrics': {
      const items = (visual.items ?? [])
        .map(item => ({ value: clamp(item.value ?? item.label, 24), label: clamp(item.label ?? item.text, 140) }))
        .filter(item => item.value.length > 0 && item.label.length > 0)
        .slice(0, 16);
      if (items.length < 1) return null;
      return { type: 'figures', ...(title ? { title } : {}), items };
    }
    case 'timeline': {
      const events = (visual.items ?? [])
        .map(item => ({ when: clamp(item.date ?? item.label, 24) || '—', text: clamp(item.text ?? item.label, 400) }))
        .filter(event => event.text.length > 0)
        .slice(0, 40);
      if (events.length < 1) return null;
      return { type: 'timeline', ...(title ? { title } : {}), events };
    }
    default:
      // 'image' and anything else: the deck's image pipeline embeds bytes, a follow-up; the PDF still carries images.
      return null;
  }
}

/** A report section becomes one or more slides: its text first, then up to two visuals a slide. */
function sectionSlides(section: FormattedReportSection, numbers: Map<string, number>): Slide[] {
  const cites = citesOf(section.evidenceIds, numbers);
  const title = clamp(section.headline ?? section.title, 90) || clamp(section.title, 90) || 'Section';
  const blocks = (section.visuals ?? []).map(visual => visualBlock(visual, cites)).filter((block): block is Block => block !== null);
  const textRow: Row = { cells: [{ block: { type: 'bullets', items: bulletItems(section.content ?? '', cites) } }] };
  const slides: Slide[] = [];
  const first = blocks.slice(0, 2);
  slides.push({ title, rows: [textRow, ...first.map(block => ({ cells: [{ block }] }))] });
  for (let i = 2; i < blocks.length; i += 3) {
    slides.push({ title: clamp(`${title} (continued)`, 90), rows: blocks.slice(i, i + 3).map(block => ({ cells: [{ block }] })) });
  }
  return slides;
}

export type InformationDomainDeckInput = {
  report: FormattedReport;
  sources: readonly InformationSource[];
  subject: string;
  date: string;
};

export type InformationDomainDeckOptions = { images?: boolean; marking?: 'none' | 'cui' };

/** Builds the DeckSpec for a finished Information Domain Analysis. Pure; the service issues it through the locked path. */
export function informationDomainDeck(input: InformationDomainDeckInput, options: InformationDomainDeckOptions = {}): DeckSpec {
  const { report, sources } = input;
  const numbers = sourceNumbers(sources);

  const execRows: Row[] = [];
  const bottomLine = clamp(report.bottomLine, 600);
  if (bottomLine) execRows.push({ cells: [{ block: { type: 'callout', label: 'Bottom line', text: bottomLine } }] });
  if (report.confidence) {
    execRows.push({ cells: [{ block: {
      type: 'facts',
      title: 'Confidence',
      rows: [{ label: clamp(report.confidence.level, 30) || 'Level', value: clamp(report.confidence.basis, 300) || '—' }],
      confidence: { label: 'Overall', level: confidenceWord(report.confidence.level) },
    } }] });
  }
  if (!execRows.length) execRows.push({ cells: [{ block: { type: 'bullets', items: [{ text: clamp(report.focus, 900) || clamp(input.subject, 900) || '—' }] } }] });

  const exec: Section = { title: 'Executive Summary', divider: false, slides: [{ title: clamp(report.deliverableName ?? 'Executive Summary', 90) || 'Executive Summary', rows: execRows.slice(0, 3) }] };

  const toSection = (section: FormattedReportSection): Section => ({
    title: clamp(section.title, 60) || 'Section',
    ...(section.headline ? { summary: clamp(section.headline, 160) } : {}),
    divider: true,
    slides: sectionSlides(section, numbers),
  });
  // The deck template caps a deck at 12 sections. The run has up to a dozen or more, so the overflow is folded into a
  // final "Further analysis" section (its slides keep their own titles) rather than dropped — nothing is lost.
  const maxReportSections = DECK_SECTION_LIMIT - 1;
  let reportSections: Section[];
  if (report.sections.length <= maxReportSections) {
    reportSections = report.sections.map(toSection);
  } else {
    const head = report.sections.slice(0, maxReportSections - 1).map(toSection);
    const tailSlides = report.sections.slice(maxReportSections - 1).flatMap(section => sectionSlides(section, numbers)).slice(0, 40);
    reportSections = [...head, {
      title: 'Further analysis', divider: true,
      slides: tailSlides.length ? tailSlides : [{ title: 'Further analysis', rows: [{ cells: [{ block: { type: 'bullets', items: [{ text: '—' }] } }] }] }],
    }];
  }

  const deckSources = sources.slice(0, 400).map(source => ({
    text: clamp(`${source.publisher || host(source.url) || 'Source'} — ${source.title}`, 600) || clamp(source.title, 600) || 'Source',
    ...(validUrl(source.url) ? { url: source.url } : {}),
  }));

  return {
    title: clamp(report.title ?? input.subject, 140) || 'Information Environment Assessment',
    subtitle: SUBTITLE,
    date: clamp(input.date, 40) || new Date().toISOString().slice(0, 10),
    marking: options.marking ?? 'none',
    images: Boolean(options.images),
    agenda: true,
    sections: [exec, ...reportSections],
    sources: deckSources,
    closing: { title: 'QUESTIONS' },
  };
}
