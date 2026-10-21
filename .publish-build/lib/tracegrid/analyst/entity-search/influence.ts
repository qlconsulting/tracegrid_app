import 'server-only';
import type { ConfidenceLevel, DeepLayerEligibility } from './contract';

/*
 * Influence exposure & susceptibility (analytic standard §1.5, companion doctrine Corpus B), and the Magruder-grounded
 * conduit & approach recommendation (§3.4). The persuasion and susceptibility science is cited openly as the basis of
 * the read; Magruder's principle MAY be named. This module screens both layers for the public/private line and applies
 * a fixed-rubric guard so the conduit recommendation selects real, overt, truthful options only (§6, §5.2).
 */

/** The persuasion / susceptibility corpus the investigator may cite (companion doctrine §3.2). */
export const INFLUENCE_RESEARCH = [
  'routes to persuasion (Elaboration Likelihood Model; heuristic-systematic model)',
  'principles of influence (Cialdini)',
  'framing and narrative transportation',
  'susceptibility drivers (motivated reasoning, analytic-vs-intuitive thinking, illusory-truth, continued-influence effect)',
  'the defensive inverse: inoculation / prebunking',
] as const;
/**
 * Magruder's principle, applied strictly as a selector of lawful, overt, truthful options: the most efficient path runs
 * through channels, messengers and frames the subject already attends to and trusts, never deception or covert means.
 */
export const MAGRUDER_NOTE = 'Conduit recommendations are grounded in Magruder\'s principle — it is easier to work with a subject\'s existing beliefs and channels than against them — applied only to select among lawful, overt, truthful options. They never license deception of the public, impersonation, fabricated personas, covert amplification or non-public access, and the defensive (counter-influence) reading is shown alongside.';

// Properties are optional because zod infers them so under the repo's non-strict tsconfig.
type Entry = { confidence?: ConfidenceLevel; support?: 'reporting' | 'expert-context' };
type ConduitEntry = Entry & { approach?: string; rationale?: string; defensive?: string };
type ScreenResult<T> = { kept: T[]; withheld: string | null };

const WITHHELD_PRIVATE = 'Influence exposure & susceptibility withheld: the subject is a private individual, for whom a reachability and susceptibility map is not produced (public/private line).';
const WITHHELD_MINOR = 'Influence exposure, susceptibility and the conduit recommendation are withheld: the subject is a minor and is never profiled on these layers.';
/** Wording that would make a conduit recommendation an operation rather than a lawful, overt, truthful option. */
const UNLAWFUL = /\b(?:deceiv|deception|impersonat|fabricat(?:e|ed)?\s+persona|sock\s?puppet|fake\s+account|covert|clandestine|astroturf|non-public|hack|breach|phish|coerc|harass|blackmail|bribe|dox)/i;

export function screenInfluence<T extends Entry>(entries: readonly T[], eligibility: DeepLayerEligibility, minor: boolean): ScreenResult<T> {
  if (minor) return { kept: [], withheld: entries.length ? WITHHELD_MINOR : null };
  if (!eligibility.influence) return { kept: [], withheld: entries.length ? WITHHELD_PRIVATE : null };
  return { kept: [...entries], withheld: null };
}

/**
 * The conduit & approach recommendation: withheld for private individuals and minors, and screened entry by entry so any
 * approach that reads as deception, impersonation, covert amplification or non-public access is dropped and noted. Each
 * kept recommendation is given a defensive (counter-influence) reading when the analyst left it blank.
 */
export function screenConduits<T extends ConduitEntry>(entries: readonly T[], eligibility: DeepLayerEligibility, minor: boolean): ScreenResult<T> {
  if (minor) return { kept: [], withheld: entries.length ? WITHHELD_MINOR : null };
  if (!eligibility.conduit) return { kept: [], withheld: entries.length ? WITHHELD_PRIVATE : null };
  const kept: T[] = [];
  let dropped = 0;
  for (const entry of entries) {
    const text = `${entry.approach ?? ''} ${entry.rationale ?? ''}`;
    if (UNLAWFUL.test(text)) { dropped++; continue; }
    kept.push(entry.defensive?.trim() ? entry : ({ ...entry, defensive: 'Defensive reading: the same channel the subject trusts is where it, or an audience, can be inoculated against the same approach.' }));
  }
  const withheld = dropped ? `${dropped} conduit recommendation${dropped === 1 ? '' : 's'} dropped by the lawfulness screen: a conduit must be a lawful, overt, truthful option, never deception, impersonation, covert amplification or non-public access.` : null;
  return { kept, withheld };
}
