import 'server-only';
import { z } from 'zod';
import { plainDocument, type ReportSurface } from './report-pdf';
import { documentExportHtml } from '@/vendor/writing-studio/lib/document-export';

/*
 * Documents composed in the browser (TraceGrid Report Standard, owner approval 2026-10-14): the Intelligence Information
 * Report, Grid media reviews and Writing Studio reports. The browser sends only their content; the print layout is built
 * here on the server, so it never reaches the browser, and the result is issued as a protected PDF.
 */

const text = (max: number) => z.string().max(max);
const picture = z.object({ id: text(200), dataUrl: text(6_000_000), caption: text(2_000), origin: z.enum(['generated', 'manual']) }).strict();
const writingReport = z.object({
  pictures: z.array(picture).max(24).optional(), picturesLocked: z.boolean().optional(), pictureNotice: text(2_000).optional(),
  title: z.string().trim().min(1).max(300), content: z.string().min(1).max(400_000), eyebrow: text(300).optional(), subtitle: text(600).optional(),
  audience: text(300).optional(), date: text(120).optional(), sources: z.array(text(2_048)).max(500).optional(), appearance: z.record(z.string(), z.unknown()).optional(),
}).strip();
export const composeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('intelligence-information-report'), title: z.string().trim().min(1).max(300), text: z.string().min(1).max(400_000), filename: text(200).optional() }).strict(),
  z.object({ kind: z.literal('grid-media-review'), title: z.string().trim().min(1).max(300), blocks: z.array(z.object({ label: text(200).optional(), text: text(200_000), monospace: z.boolean().optional() }).strict()).min(1).max(60), filename: text(200).optional() }).strict(),
  z.object({ kind: z.literal('writing-studio'), report: writingReport }).strict(),
]);
export type ComposeRequest = z.infer<typeof composeSchema>;
export const COMPOSE_SURFACE: Record<ComposeRequest['kind'], ReportSurface> = { 'intelligence-information-report': 'intelligence-information-report', 'grid-media-review': 'grid-media-review', 'writing-studio': 'writing-studio' };
const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 96) || 'tracegrid-document';
/**
 * The Writing Studio export as Browser Run prints it: the cover is the first page itself, full bleed, with none of the
 * running header and footer. Chromium otherwise puts an empty page before a first page that has its own page name.
 */
export function writingStudioPrint(html: string) {
  const cover = '<style>.export-cover{page:auto}@page :first{margin:0;@top-center{content:none;background:transparent}@bottom-left{content:none}@bottom-right{content:none}}</style>';
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${cover}</head>`) : `${cover}${html}`;
}

/** The print document for one composed request. */
export function composedDocument(input: ComposeRequest): { title: string; filename: string; document: string } {
  if (input.kind === 'writing-studio') return { title: input.report.title ?? 'TraceGrid document', filename: slug(input.report.title ?? ''), document: writingStudioPrint(documentExportHtml(input.report as Parameters<typeof documentExportHtml>[0], { toolbar: false })) };
  const filename = slug(input.filename || input.title || 'tracegrid-document');
  const blocks = input.kind === 'intelligence-information-report' ? [{ text: input.text ?? '', monospace: true }] : (input.blocks ?? []).map(block => ({ label: block.label, text: block.text ?? '', monospace: block.monospace }));
  return { title: input.title ?? 'TraceGrid document', filename, document: plainDocument(input.title ?? 'TraceGrid document', blocks, filename) };
}
