import { TRACEGRID_BASE_ID } from '../access-policy';
import { type DoctrinalReferenceRow, type FormatStandardRow, doctrinalReferenceRow, formatStandardRow, selectDeliverableDoctrine } from './deliverable-doctrine-select';

/*
 * The Contextual Intelligence Layer's answer to the intake's deliverable question (claude/teable-deliverable-format-doctrine.md):
 * the "Deliverable Format Standards" and "Doctrinal References" tables of the TraceGrid base, read through the Teable API
 * by table name, selected by the requested format and the user's service or agency. The rows are read once per process
 * and kept for fifteen minutes; a missing table or a failed read answers with no rows, never a thrown error, because
 * the deliverable question is answered at intake and must not stall it. Every reference carries its source link
 * (the direct PDF and the landing page): readers verify the standard through the link, not the table.
 */
export const DELIVERABLE_FORMAT_STANDARDS_TABLE = 'Deliverable Format Standards';
export const DOCTRINAL_REFERENCES_TABLE = 'Doctrinal References';

export type DeliverableDoctrineTables = { standards: FormatStandardRow[]; references: DoctrinalReferenceRow[]; readAt: string; available: boolean };

const TTL = 15 * 60 * 1000;
let cache: { until: number; value: Promise<DeliverableDoctrineTables> } | null = null;

async function readTables(): Promise<DeliverableDoctrineTables> {
  const readAt = new Date().toISOString();
  if (process.env.NODE_TEST_CONTEXT || !process.env.TEABLE_API_URL || !process.env.TEABLE_APP_TOKEN) return { standards: [], references: [], readAt, available: false };
  try {
    const { request } = await import('@/lib/request');
    const tables = await request<{ id: string; name: string }[]>(`/base/${TRACEGRID_BASE_ID}/table`);
    const records = async (name: string) => {
      const table = tables.find(item => item.name === name);
      if (!table) return [] as Record<string, unknown>[];
      const page = await request<{ records?: { fields: Record<string, unknown> }[] }>(`/table/${table.id}/record`, { params: { fieldKeyType: 'name', take: 1000 } });
      return (page.records ?? []).map(record => record.fields ?? {});
    };
    const [standards, references] = await Promise.all([records(DELIVERABLE_FORMAT_STANDARDS_TABLE), records(DOCTRINAL_REFERENCES_TABLE)]);
    return { standards: standards.flatMap(fields => { const row = formatStandardRow(fields); return row ? [row] : []; }), references: references.flatMap(fields => { const row = doctrinalReferenceRow(fields); return row ? [row] : []; }), readAt, available: true };
  } catch {
    return { standards: [], references: [], readAt, available: false };
  }
}

/** The two tables, shared per process. A failed read is not kept, so the next caller retries. */
export function deliverableDoctrineTables(): Promise<DeliverableDoctrineTables> {
  if (cache && Date.now() < cache.until) return cache.value;
  const value = readTables();
  cache = { until: Date.now() + TTL, value };
  value.then(result => { if (!result.available && cache?.value === value) cache = null; }, () => { if (cache?.value === value) cache = null; });
  return value;
}

export function resetDeliverableDoctrineForTests() {
  cache = null;
}

export type DeliverableDoctrine = ReturnType<typeof selectDeliverableDoctrine> & { format: string; readAt: string; available: boolean; sourceLinks: string[] };

/** The doctrine for a requested format and stated service or agency. `available` is false when the base could not be read. */
export async function deliverableDoctrineFor(format: string, serviceOrAgency?: string): Promise<DeliverableDoctrine> {
  const tables = await deliverableDoctrineTables();
  const selected = selectDeliverableDoctrine(tables.standards, tables.references, format, serviceOrAgency);
  const sourceLinks = [...new Set(selected.references.flatMap(row => [row.pdfUrl, row.landingUrl].filter(link => /^https?:\/\//.test(link))))];
  return { ...selected, format, readAt: tables.readAt, available: tables.available, sourceLinks };
}
