import 'server-only';
import type { FrameworkReference, ReferenceFramework } from './framework-types';

/**
 * TraceGrid Technique Mapping reader (Phase 1, report-enrichment).
 *
 * The mapping table is an internal, admin-curated overlay (tblmSAwuJRigFwl8xws). This reader returns
 * only the curated rows an analyst run may use to CLASSIFY an already-observed, already-cited finding
 * with a DISARM/ATT&CK technique ID — never to route collection, never as evidence.
 *
 * Invariants enforced here:
 *  - Only rows whose `Curation Status` is `Reviewed` or `Approved` are returned. `Draft` rows are inert.
 *  - The projection is PUBLIC-SAFE: `Collectors`, `GRIDLOCK Categories`, `Primary GRIDLOCK Category`,
 *    `Notes` and the curation longtext (`Observables / Evidence`, `Benign & Disconfirming`,
 *    `Abstention Conditions`) are NEVER read into the result, so they cannot leak into output.
 *  - Active-Baseline gating of the linked technique is applied by `tagsForReferences`, which tags a
 *    technique only when it is present in the run's Active-Baseline references. A mapping to a Staged or
 *    absent technique therefore produces no tag.
 *
 * The reader is transport-agnostic: it consumes an injected page reader (same shape discipline as
 * `loadFrameworkDictionary`), so it is fully unit-testable without Teable and the caller controls
 * authentication, pacing and fail-soft behaviour.
 */

export const MAPPING_TABLE_ID = 'tblmSAwuJRigFwl8xws';
const REVIEWED = new Set(['Reviewed', 'Approved']);
const CONFIDENCES = new Set(['High', 'Medium', 'Low']);

/** A mapping row as read from Teable with field keys as NAMES. */
export type MappingRow = { fields: Record<string, unknown> };
/** Injected page reader; mirrors the catalog `FrameworkPage` contract but keyed by field name. */
export type MappingPage = (input: { tableId: string; take: 100; skip: number }) => Promise<{ records: MappingRow[] }>;

/** Public-safe curated mapping. Server-only overlay fields are deliberately absent from this type. */
export type ReviewedMapping = {
  key: string;
  disarmId: string;
  attackIds: string[];
  relationType: string;
  confidence: '' | 'High' | 'Medium' | 'Low';
  reportSections: string[];
  purpose: string;
};

/** A finished, public-safe tag: the curated relation applied to a technique that is live in this run. */
export type FrameworkTag = {
  framework: ReferenceFramework;
  version: string;
  id: string;
  name: string;
  summary: string;
  relationType: string;
  confidence: string;
  reportSections: string[];
};

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim());
// Link fields arrive as [{id,title}] or [title]; the official technique ID is the title's leading token.
const linkIds = (value: unknown): string[] => {
  const one = (item: unknown): string => {
    const title = item && typeof item === 'object' ? text((item as { title?: unknown }).title) : text(item);
    return title.split(/\s+/)[0] ?? '';
  };
  return (Array.isArray(value) ? value.map(one) : [one(value)]).filter(Boolean);
};
const multi = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(text).filter(Boolean) : text(value) ? text(value).split(/\s*;\s*/).filter(Boolean) : [];

/**
 * Loads Reviewed/Approved mappings, public-safe. Pages in 100s through the injected reader.
 * Throws from the reader propagate to the caller, which is responsible for fail-soft (empty + notice),
 * exactly as `frameworks.ts` wraps the catalog reader.
 */
export async function loadReviewedMappings(read: MappingPage): Promise<ReviewedMapping[]> {
  const mappings: ReviewedMapping[] = [];
  for (let skip = 0; skip < 5000; skip += 100) {
    const { records } = await read({ tableId: MAPPING_TABLE_ID, take: 100, skip });
    for (const record of records ?? []) {
      const fields = record.fields ?? {};
      if (!REVIEWED.has(text(fields['Curation Status']))) continue;
      const disarmId = linkIds(fields['DISARM Technique'])[0] ?? '';
      const confidence = text(fields['Mapping Confidence']);
      mappings.push({
        key: text(fields['Mapping Key']),
        disarmId,
        attackIds: linkIds(fields['ATT&CK Technique']),
        relationType: text(fields['Relation Type']),
        confidence: (CONFIDENCES.has(confidence) ? confidence : '') as ReviewedMapping['confidence'],
        reportSections: multi(fields['Report Sections']),
        purpose: text(fields['Mapping Purpose']),
      });
    }
    if (!records || records.length < 100) break;
  }
  return mappings;
}

type RunReference = Pick<FrameworkReference, 'framework' | 'version' | 'id' | 'name' | 'summary'>;

/**
 * Builds public-safe tags for techniques that are actually present in this run's references.
 * `references` are the run's Active-Baseline matches (from `frameworkContextForRun`), so a mapping whose
 * technique is not live (Staged, superseded, or simply not relevant to this run) yields no tag. The
 * technique's name/summary come from the live reference, never from the mapping row.
 */
export function tagsForReferences(mappings: readonly ReviewedMapping[], references: readonly RunReference[]): FrameworkTag[] {
  const byId = new Map(references.map(reference => [reference.id, reference] as const));
  const tags: FrameworkTag[] = [];
  const seen = new Set<string>();
  for (const mapping of mappings) {
    for (const id of [mapping.disarmId, ...mapping.attackIds].filter(Boolean)) {
      const reference = byId.get(id);
      if (!reference) continue;
      const dedupe = `${mapping.key}|${id}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      tags.push({
        framework: reference.framework,
        version: reference.version,
        id: reference.id,
        name: reference.name,
        summary: reference.summary,
        relationType: mapping.relationType,
        confidence: mapping.confidence,
        reportSections: mapping.reportSections,
      });
    }
  }
  return tags;
}
