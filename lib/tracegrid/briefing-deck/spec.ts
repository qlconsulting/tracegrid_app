import 'server-only';
import { z } from 'zod';

/*
 * The content of a TraceGrid briefing deck: what a report puts on its slides, never how they look. The look is the
 * locked template (docs/governance/briefing-deck-lock.md); the content is free. A deck is sections of slides, each
 * slide up to three rows of up to four cells, each cell one block, so every report can structure and package its own
 * information: a bottom line, cards, figures, charts, a timeline, tables, diagrams, images, gaps. Text is plain (no
 * markup) and carries the report's source numbers; the template measures it, sizes it within its type scale and
 * carries what does not fit onto continuation slides, so nothing is dropped.
 */

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional();
/** The report's source numbers a statement rests on: [n] in its Sources list. */
const cites = z.array(z.number().int().min(1).max(999)).max(12).optional();
export const confidenceSchema = z.enum(['high', 'moderate', 'low']);

export const itemSchema = z.object({ text: text(900), cites });
/** Header style of a list: a card title, or a colored bar (columns such as Strengths and Weaknesses). */
export const toneSchema = z.enum(['card', 'deep', 'brand', 'violet']);

const bullets = z.object({ type: z.literal('bullets'), title: optionalText(80), tone: toneSchema.optional(), items: z.array(itemSchema).min(1).max(60) });
const judgments = z.object({
  type: z.literal('judgments'), title: optionalText(80),
  items: z.array(itemSchema.extend({ confidence: confidenceSchema.nullable().optional() })).min(1).max(30),
});
const figures = z.object({ type: z.literal('figures'), title: optionalText(80), items: z.array(z.object({ value: text(24), label: text(140), cites })).min(1).max(16) });
const number = z.number().finite().min(0);
const bars = z.object({
  type: z.literal('bars'), title: optionalText(80), unit: z.string().max(8).optional(),
  rows: z.array(z.object({ label: text(40), value: number })).min(1).max(14), caption: optionalText(300), cites,
});
const donut = z.object({
  type: z.literal('donut'), title: optionalText(80), unit: z.string().max(8).optional(),
  parts: z.array(z.object({ label: text(40), value: number })).min(2).max(6), caption: optionalText(300), cites,
});
const line = z.object({
  type: z.literal('line'), title: optionalText(80), unit: z.string().max(8).optional(), categories: z.array(text(24)).min(2).max(24),
  series: z.array(z.object({ name: text(40), values: z.array(z.number().finite().nullable()) })).min(1).max(4), caption: optionalText(300), cites,
}).refine(chart => chart.series.every(series => series.values.length === chart.categories.length), 'Every line series has one value per category.');
const timeline = z.object({ type: z.literal('timeline'), title: optionalText(80), events: z.array(z.object({ when: text(24), text: text(400), cites })).min(1).max(40) });
const table = z.object({
  type: z.literal('table'), title: optionalText(80), columns: z.array(text(60)).min(1).max(6),
  rows: z.array(z.array(z.string().trim().max(400))).min(1).max(80), cites,
  /** The first column names each row (set in bold), as in a label-and-value table. */
  rowHeaders: z.boolean().optional(),
}).refine(grid => grid.rows.every(row => row.length === grid.columns.length), 'Every table row has one cell per column.');
const callout = z.object({ type: z.literal('callout'), label: text(40), text: text(600), cites });
const quote = z.object({ type: z.literal('quote'), text: text(400), attribution: text(120), cites });
const tiles = z.object({ type: z.literal('tiles'), title: optionalText(80), items: z.array(text(120)).min(1).max(30), cites });
const facts = z.object({
  type: z.literal('facts'), title: optionalText(80), heading: optionalText(120), subheading: optionalText(160),
  rows: z.array(z.object({ label: text(30), value: text(300), cites })).max(16), tags: z.array(text(24)).max(20).optional(),
  confidence: z.object({ label: text(40), level: confidenceSchema.nullable() }).optional(),
});
const gaps = z.object({ type: z.literal('gaps'), items: z.array(z.object({ title: text(300), why: optionalText(400), close: optionalText(400) })).min(1).max(24) });
const steps = z.object({ type: z.literal('steps'), items: z.array(z.object({ title: text(80), items: z.array(itemSchema).max(6) })).min(2).max(5) });
const layers = z.object({ type: z.literal('layers'), items: z.array(z.object({ name: text(30), text: text(240) })).min(2).max(7) });
const quadrant = z.object({ type: z.literal('quadrant'), center: text(40), quadrants: z.tuple([text(30), text(30), text(30), text(30)]), caption: optionalText(240) });
const orgchart = z.object({
  type: z.literal('orgchart'),
  nodes: z.array(z.object({ id: z.string().regex(/^[\w-]{1,40}$/), label: text(80), parent: z.string().optional(), links: z.array(z.string()).max(4).optional() })).min(2).max(30),
  caption: optionalText(300),
});
/**
 * A picture. Only when the deck's Images switch is on, and only embedded (never fetched by the printer):
 * source images first; a licensed photo or an AI-generated image only when no source image exists and it is certain
 * to be accurate. An AI image is always labeled as one.
 */
const image = z.object({
  type: z.literal('image'), src: z.string().max(4_000_000).regex(/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/),
  kind: z.enum(['source', 'licensed', 'ai']), caption: text(300), credit: text(200), date: optionalText(40),
});
const paragraph = z.object({ type: z.literal('text'), title: optionalText(80), text: text(3000), cites });

export const blockSchema = z.union([bullets, judgments, figures, bars, donut, line, timeline, table, callout, quote, tiles, facts, gaps, steps, layers, quadrant, orgchart, image, paragraph]);
/*
 * The types, written out: the project compiles without strict null checks, under which zod cannot tell required
 * fields from optional ones, so composers build decks against these and the schemas check them at run time.
 */
export type Confidence = 'high' | 'moderate' | 'low';
export type Tone = 'card' | 'deep' | 'brand' | 'violet';
export type Item = { text: string; cites?: number[] };
type Titled = { title?: string };
type Cited = { cites?: number[] };
export type BlockMap = {
  bullets: Titled & { type: 'bullets'; tone?: Tone; items: Item[] };
  judgments: Titled & { type: 'judgments'; items: (Item & { confidence?: Confidence | null })[] };
  figures: Titled & { type: 'figures'; items: { value: string; label: string; cites?: number[] }[] };
  bars: Titled & Cited & { type: 'bars'; unit?: string; rows: { label: string; value: number }[]; caption?: string };
  donut: Titled & Cited & { type: 'donut'; unit?: string; parts: { label: string; value: number }[]; caption?: string };
  line: Titled & Cited & { type: 'line'; unit?: string; categories: string[]; series: { name: string; values: (number | null)[] }[]; caption?: string };
  timeline: Titled & { type: 'timeline'; events: { when: string; text: string; cites?: number[] }[] };
  table: Titled & Cited & { type: 'table'; columns: string[]; rows: string[][]; rowHeaders?: boolean };
  callout: Cited & { type: 'callout'; label: string; text: string };
  quote: Cited & { type: 'quote'; text: string; attribution: string };
  tiles: Titled & Cited & { type: 'tiles'; items: string[] };
  facts: Titled & { type: 'facts'; heading?: string; subheading?: string; rows: { label: string; value: string; cites?: number[] }[]; tags?: string[]; confidence?: { label: string; level: Confidence | null } };
  gaps: { type: 'gaps'; items: { title: string; why?: string; close?: string }[] };
  steps: { type: 'steps'; items: { title: string; items: Item[] }[] };
  layers: { type: 'layers'; items: { name: string; text: string }[] };
  quadrant: { type: 'quadrant'; center: string; quadrants: [string, string, string, string]; caption?: string };
  orgchart: { type: 'orgchart'; nodes: { id: string; label: string; parent?: string; links?: string[] }[]; caption?: string };
  image: { type: 'image'; src: string; kind: 'source' | 'licensed' | 'ai'; caption: string; credit: string; date?: string };
  text: Titled & Cited & { type: 'text'; text: string };
};
export type BlockOf<T extends keyof BlockMap> = BlockMap[T];
export type Block = BlockMap[keyof BlockMap];

/** A cell spans part of its row's twelve columns (equal shares when no row gives spans). */
export const cellSchema = z.object({ span: z.number().min(1).max(12).optional(), block: blockSchema });
/** A row takes a share of the slide's height by weight (equal when none is given). */
export const rowSchema = z.object({ weight: z.number().min(0.2).max(5).optional(), cells: z.array(cellSchema).min(1).max(4) });
export const slideSchema = z.object({
  title: text(90), rows: z.array(rowSchema).min(1).max(3),
  /** The line under the content. When absent, the template lists the sources the slide cites. */
  notes: optionalText(400),
  /** The report's fuller text for this slide; it prints on notes pages after the slides. */
  speakerNotes: optionalText(6000),
});
export const sectionSchema = z.object({
  title: text(60), summary: optionalText(160),
  /** A divider slide before the section, as the Information Domain Analysis deck has. */
  divider: z.boolean().default(false),
  slides: z.array(slideSchema).min(1).max(40),
});
export const deckSchema = z.object({
  title: text(140),
  /** The feature line under the title, for example "Information Domain Analysis". */
  subtitle: text(80),
  date: text(40),
  /** Chosen by whoever issues the deck: TraceGrid never marks a deck on its own. */
  marking: z.enum(['none', 'cui']).default('none'),
  /** The intake's Images switch, which governs the PDF and the deck alike. Off: image blocks are left out. */
  images: z.boolean().default(false),
  /** The country of a report about one country (an ISO 3166-1 alpha-2 code), for the flag in each title band. */
  flag: z.string().regex(/^[A-Z]{2}$/).optional(),
  agenda: z.boolean().default(true),
  sections: z.array(sectionSchema).min(1).max(12),
  sources: z.array(z.object({ text: text(600), url: z.string().url().max(800).optional() })).max(400).default([]),
  closing: z.object({ title: text(40), subtitle: optionalText(60) }).default({ title: 'QUESTIONS' }),
});
export type Cell = { span?: number; block: Block };
export type Row = { weight?: number; cells: Cell[] };
export type Slide = { title: string; rows: Row[]; notes?: string; speakerNotes?: string };
export type Section = { title: string; summary?: string; divider?: boolean; slides: Slide[] };
/** What a report hands the template. */
export type DeckSpec = {
  title: string; subtitle: string; date: string; marking?: 'none' | 'cui'; images?: boolean; flag?: string; agenda?: boolean;
  sections: Section[]; sources?: { text: string; url?: string }[]; closing?: { title: string; subtitle?: string };
};
/** The same, checked, with its defaults filled in. */
export type Deck = Required<Omit<DeckSpec, 'flag' | 'sections'>> & { flag?: string; sections: (Section & { divider: boolean })[] };
export const parseDeck = (input: DeckSpec): Deck => deckSchema.parse(input) as unknown as Deck;
