import gridiconLexicon from '@/src/localization_sandbox/gridicon_production_lexicon.json';

/**
 * GRIDICON production lexicon (frozen at convergence).  Do not hand-edit this
 * file or the JSON it imports.  Regeneration goes through
 * ``automation/gridicon-weekly.mjs`` and requires explicit owner approval per
 * ``docs/governance/gridicon-lock.md``.
 *
 * Nothing here calls the live pipeline directly.  Callers use the helpers in
 * ``lib/tracegrid/vader/gridicon-score.ts`` and
 * ``lib/tracegrid/vader/gridicon-handoff.ts``.
 */

export type GridiconEntry = {
  token: string;
  valence: number;
  language: string;
  category: string;
  role: string;
  std: number | null;
  provenance: string;
  cultural_markers?: readonly { tag: string; region: string; notes?: string }[];
  contextual_variance?: {
    baseline_valence: number;
    context_shifts: Record<string, number>;
    confidence: number;
  };
  bilingual_alignments?: readonly {
    baseline_concept: string;
    source_language: string;
    target_lexeme: string;
    alignment_confidence: number;
  }[];
};

type GridiconFile = {
  schema_version: number;
  roles: readonly string[];
  framework_categories: readonly string[];
  cultural_marker_tags: readonly string[];
  baseline_concepts: readonly string[];
  entries: readonly GridiconEntry[];
  gridicon: {
    converged_at: string;
    iterations_used: number;
    thresholds: Record<string, number>;
    final_metrics: Record<string, number | string | ReadonlyArray<string>>;
  };
};

const file = gridiconLexicon as unknown as GridiconFile;

export const GRIDICON_FRAMEWORK_CATEGORIES = file.framework_categories;
export const GRIDICON_BASELINE_CONCEPTS = file.baseline_concepts;
export const GRIDICON_ROLES = file.roles;
export const GRIDICON_ENTRIES: readonly GridiconEntry[] = file.entries;
export const GRIDICON_CONVERGENCE = file.gridicon;

const byToken = new Map<string, GridiconEntry>();
for (const entry of GRIDICON_ENTRIES) byToken.set(`${entry.language}\u0000${entry.token.toLowerCase()}`, entry);

export function gridiconLookup(language: string, token: string): GridiconEntry | undefined {
  return byToken.get(`${language}\u0000${token.toLowerCase()}`);
}

export function gridiconEntriesByLanguage(language: string): readonly GridiconEntry[] {
  return GRIDICON_ENTRIES.filter(entry => entry.language === language);
}

export const GRIDICON_COVERED_LANGUAGES: readonly string[] = Array.from(
  new Set(GRIDICON_ENTRIES.map(entry => entry.language)),
).sort();
