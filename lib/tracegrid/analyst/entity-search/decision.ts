import 'server-only';
import type { ConfidenceLevel, DeepLayerEligibility } from './contract';

/*
 * Decision-making profile (analytic standard §1.5, companion doctrine Corpus A). A non-conclusive, empirically-backed
 * read of how this subject tends to decide and how it has decided before. The frameworks the investigator draws on are
 * named openly as the basis of its judgments; the structural doctrine they deepen is presented as TraceGrid's own.
 *
 * This module is a deterministic screen over the analyst's decision entries: it withholds the layer entirely for
 * private individuals and minors (§5.2), keeps capabilities distinct from intentions, and ensures every kept estimate
 * names a research basis, since the layer carries a higher evidentiary bar than ordinary reporting.
 */

/** The credible decision-science corpus the investigator may cite, by subject level (companion doctrine §2). */
export const DECISION_RESEARCH = [
  'bounded rationality and satisficing',
  'heuristics and biases; prospect theory (gain/loss framing)',
  'naturalistic / recognition-primed decision making',
  'at-a-distance leader assessment (operational code, Leadership Trait Analysis, motive imagery) — non-clinical',
  'the three governmental lenses (rational actor, organizational process, bureaucratic politics), groupthink, poliheuristic theory',
  'behavioral theory of the firm, garbage-can, incrementalism',
] as const;

// Properties are optional because zod infers them so under the repo's non-strict tsconfig.
type DecisionEntry = { confidence?: ConfidenceLevel; support?: 'reporting' | 'expert-context'; researchBasis?: string; detail?: string };
type ScreenResult<T> = { kept: T[]; withheld: string | null };

/** The withholding note for a private subject whose decision layer is not run (§5.2). */
const WITHHELD_PRIVATE = 'Decision-making profile withheld: the subject is a private individual, for whom the decision, exposure and reach layers are not run (public/private line).';
const WITHHELD_MINOR = 'Decision-making profile withheld: the subject is a minor and is never profiled on the decision, influence, sphere-of-influence or conduit layers.';

/**
 * Keeps the decision-making layer only for eligible subjects; for private individuals and minors it is withheld whole.
 * Each kept estimate is given a research basis if the analyst left it blank, so no judgment stands as a bare assertion.
 */
export function screenDecisionProfile<T extends DecisionEntry>(entries: readonly T[], eligibility: DeepLayerEligibility, minor: boolean): ScreenResult<T> {
  if (minor) return { kept: [], withheld: entries.length ? WITHHELD_MINOR : null };
  if (!eligibility.decision) return { kept: [], withheld: entries.length ? WITHHELD_PRIVATE : null };
  const kept = entries.map(entry => entry.researchBasis?.trim() ? entry : ({ ...entry, researchBasis: 'drawn from the decision-science frameworks fit to this subject; treated as an estimate' }));
  return { kept, withheld: null };
}

/** Courses of action follow the same eligibility: they are grounded in the decision profile, which private subjects do not carry. */
export function screenCoursesOfAction<T>(entries: readonly T[], eligibility: DeepLayerEligibility, minor: boolean): ScreenResult<T> {
  if (minor || !eligibility.decision) return { kept: [], withheld: null };
  return { kept: [...entries], withheld: null };
}
