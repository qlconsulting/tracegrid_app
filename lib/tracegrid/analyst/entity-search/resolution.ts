import 'server-only';
import type { ConfidenceLevel, EntityResolution, EntitySource } from './contract';

/*
 * Identity resolution — runs first. Entity Search resolves and disambiguates the subject before it profiles it, so the
 * run never researches the wrong "John Smith" or the wrong "Apex Systems". This module consolidates the identifiers and
 * aliases the analyst returned, judges how firmly the identity is resolved, and — when it is ambiguous or unresolved —
 * caps the confidence the rest of the run may carry (analytic standard §4.2). Deterministic and testable.
 */

const RANK: Record<ConfidenceLevel, number> = { low: 0, moderate: 1, high: 2 };
const min = (a: ConfidenceLevel, b: ConfidenceLevel): ConfidenceLevel => (RANK[a] <= RANK[b] ? a : b);
const trimUnique = (values: readonly string[], max: number) => {
  const seen = new Set<string>(), kept: string[] = [];
  for (const raw of values) { const value = raw.trim(); const key = value.toLowerCase(); if (value && !seen.has(key)) { seen.add(key); kept.push(value); } if (kept.length >= max) break; }
  return kept;
};

export type ResolutionOutcome = {
  resolution: EntityResolution;
  /** False when the identity could not be pinned to one subject on the open record. */
  resolved: boolean;
  /** The highest confidence any judgment in the run may carry, given how firmly the identity resolved. */
  cap: ConfidenceLevel;
  /** A one-line limitation when the resolution caps the run, for the report's gaps. */
  note: string | null;
};

/**
 * Consolidates the resolution the analyst returned and decides whether it is firm enough to profile on. A resolution is
 * firm when it rests on a cited source (or a seed identifier) and is at least moderate confidence; an unresolved or
 * ambiguous identity is said plainly and caps the run's confidence to that of the resolution itself.
 */
export function finalizeResolution(resolution: EntityResolution, sources: readonly EntitySource[]): ResolutionOutcome {
  const cited = new Set(sources.map(source => source.url));
  const identifiers = (resolution.identifiers ?? []).filter(item => item.kind?.trim() && item.value?.trim()).slice(0, 30);
  const aliases = trimUnique(resolution.aliases ?? [], 20);
  const sourceUrls = [...new Set((resolution.sourceUrls ?? []).filter(url => cited.has(url)))];
  const grounded = sourceUrls.length > 0 || identifiers.length > 0;
  const confidence: ConfidenceLevel = resolution.support === 'expert-context' && !sourceUrls.length ? 'low' : resolution.confidence;
  const resolved = grounded && RANK[confidence] >= RANK.moderate && Boolean(resolution.canonicalName?.trim());
  const cap: ConfidenceLevel = resolved ? 'high' : confidence;
  const note = resolved ? null
    : `Identity resolution is ${RANK[confidence] >= RANK.moderate ? 'ambiguous' : 'low-confidence'}: the run profiles the best-supported candidate and caps every judgment at ${cap} confidence. Named alternatives, if any, are in the gaps.`;
  return { resolution: { ...resolution, identifiers, aliases, sourceUrls, confidence }, resolved, cap, note };
}

/** Lowers any judgment above the resolution cap, so an unresolved identity never carries a high-confidence profile. */
export function applyResolutionCap<T extends { confidence?: ConfidenceLevel; rationale?: string }>(entries: readonly T[], cap: ConfidenceLevel): number {
  let lowered = 0;
  for (const entry of entries) {
    if (RANK[entry.confidence] > RANK[cap]) {
      entry.confidence = min(entry.confidence, cap);
      if (entry.rationale !== undefined) entry.rationale = `${entry.rationale} Capped at ${cap}: the subject's identity did not fully resolve.`;
      lowered++;
    }
  }
  return lowered;
}
