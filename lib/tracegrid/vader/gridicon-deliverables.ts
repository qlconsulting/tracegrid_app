import type { FormattedReport } from '../deliverables';
import { GRIDICON_BOUNDARY_NOTICE, type GridiconHandoffBlock } from './gridicon-handoff';

/**
 * QA/QC guard for GRIDICON output in deliverables.  a11 runs this against
 * every evidence record before packaging.  Any violation is a QA reject.
 *
 * The rules are the ones the governance lock enforces at the UI and
 * automation layers; the guard exists so a deliverable authored by an agent
 * or Teable workflow cannot silently drop the boundary_notice, use the
 * framework_category as a verdict, or show GRIDICON without the paired
 * validated quotation.
 */

const PRIVATE_CHANNELS = new Set(['whatsapp', 'signal', 'discord', 'telegram', 'wechat']);

export type EvidenceRecord = {
  id?: string | null;
  quotation?: string | null;
  quotationLanguage?: string | null;
  sourceCategory?: string | null;
  gridicon?: GridiconHandoffBlock | null;
};

export class GridiconDeliverableError extends Error {
  constructor(message: string, public readonly evidenceId: string | null | undefined) {
    super(`gridicon-deliverables: ${evidenceId ? evidenceId + ': ' : ''}${message}`);
    this.name = 'GridiconDeliverableError';
  }
}

/** Return true if the record has usable GRIDICON output, false otherwise. */
function hasBlock(block: GridiconHandoffBlock | null | undefined): block is GridiconHandoffBlock {
  return block !== null && block !== undefined;
}

/** Reject a record whose GRIDICON block violates the deliverable contract. */
export function assertGridiconOnEvidence(record: EvidenceRecord): void {
  const block = record.gridicon;
  if (!hasBlock(block)) return;
  const evidenceId = record.id ?? null;
  if (!record.quotation || record.quotation.trim() === '') {
    throw new GridiconDeliverableError(
      'GRIDICON block is present without a paired validated quotation.',
      evidenceId,
    );
  }
  if (record.sourceCategory && PRIVATE_CHANNELS.has(record.sourceCategory.toLowerCase())) {
    throw new GridiconDeliverableError(
      `GRIDICON must not be attached to a private-channel source (${record.sourceCategory}).`,
      evidenceId,
    );
  }
  if (block.boundary_notice !== GRIDICON_BOUNDARY_NOTICE) {
    throw new GridiconDeliverableError(
      'GRIDICON boundary_notice has been paraphrased or removed.',
      evidenceId,
    );
  }
  if (block.english_regression_certified !== true) {
    throw new GridiconDeliverableError(
      'GRIDICON block is missing english_regression_certified: true.',
      evidenceId,
    );
  }
  const compound = block.polarity?.compound;
  if (typeof compound !== 'number' || compound < -1 || compound > 1) {
    throw new GridiconDeliverableError(
      `GRIDICON compound out of bounds: ${compound}.`,
      evidenceId,
    );
  }
}

/** Reject a formatted report that uses framework_category as a headline or verdict. */
export function assertGridiconInReport(
  report: FormattedReport | undefined,
  records: readonly EvidenceRecord[],
): void {
  if (!report) return;
  const evidenceById = new Map(records.filter(record => record.id).map(record => [record.id as string, record]));
  const categoriesInPlay = new Set<string>();
  for (const record of records) {
    if (record.gridicon) categoriesInPlay.add(record.gridicon.framework_category.toLowerCase());
  }
  for (const section of report.sections) {
    // Assert every cited record with a GRIDICON block is intact.
    for (const evidenceId of section.evidenceIds) {
      const record = evidenceById.get(evidenceId);
      if (record) assertGridiconOnEvidence(record);
    }
    const headingLower = section.title.toLowerCase();
    for (const category of categoriesInPlay) {
      if (headingLower === category) {
        throw new GridiconDeliverableError(
          `Report section title "${section.title}" is a GRIDICON framework_category; framework_category cannot be a headline.`,
          null,
        );
      }
      const firstLine = section.content.split(/\n|\.\s+/)[0]?.toLowerCase() ?? '';
      if (firstLine.startsWith(category) && !firstLine.includes('gridicon')) {
        throw new GridiconDeliverableError(
          `Report section "${section.title}" opens with a bare GRIDICON framework_category verdict; label it as a GRIDICON measurement.`,
          null,
        );
      }
    }
  }
}
