import 'server-only';
import { documentIdFor, issueReportPdf, type IssuedReport, type ReportPdfOptions, type ReportSurface } from '@/lib/tracegrid/report-pdf';
import { deckDocument, deckFilename } from './render';
import type { DeckSpec } from './spec';
import { DECK_PAGE } from './theme';

/*
 * Issues a TraceGrid briefing deck. Locked: see docs/governance/briefing-deck-lock.md. A deck leaves TraceGrid the
 * way every TraceGrid document does: through the single issuing path, as a protected, certified, fingerprinted PDF
 * on the deck's own page, each slide's strip carrying the document ID and where to verify it. The deck is filed
 * under the surface of the report it briefs. Its document ID is derived from its content, so it differs from the
 * report's own.
 */
export async function issueBriefingDeck(spec: DeckSpec, options: { surface: ReportSurface; issuedBy: string } & Pick<ReportPdfOptions, 'signal'>): Promise<IssuedReport & { pages: number }> {
  const { html, deck, pages } = deckDocument(spec);
  const documentId = await documentIdFor({ kind: 'briefing-deck', deck });
  const issued = await issueReportPdf({ document: html, filename: deckFilename(deck), documentId, title: `${deck.title}: briefing deck`, subject: deck.subtitle, issuedBy: options.issuedBy, page: DECK_PAGE }, options.surface, { signal: options.signal });
  return { ...issued, pages };
}
