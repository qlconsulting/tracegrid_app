import 'server-only';
import type { ConfidenceLevel, EntityType } from './contract';

/*
 * Authenticity, content reliability & bias (analytic standard §4 section 9, companion doctrine §3.5). Two reads: signals
 * that a footprint can be forged, amplified or astroturfed (automation, sockpuppetry, coordinated inauthentic behaviour,
 * manipulated or AI-generated media), and the reliability of the subject's own output — suspected bias and factually
 * unsound content. Both are framed as assessed/suspected with evidence and confidence, never asserted (the no-defamation
 * posture, §6). Amplification alone is not attribution; a coherent story is not proof of coordination.
 *
 * This layer is most load-bearing for online-account and website subjects, but runs for any subject whose footprint can
 * be staged. It is withheld for minors (heightened protection, §5.2).
 */

export const CONTENT_RELIABILITY_NOTE = 'Authenticity and content-reliability findings are assessed or suspected, framed with evidence and confidence, never asserted. Amplification alone is not attribution, and a coherent story is not proof of coordination.';
/** Entity types whose footprint most warrants the authenticity read; it still runs for others where the record calls for it. */
export const AUTHENTICITY_FIRST: readonly EntityType[] = ['online-account', 'website'];

// Properties are optional because zod infers them so under the repo's non-strict tsconfig.
type ReliabilityEntry = { confidence?: ConfidenceLevel; support?: 'reporting' | 'expert-context'; signal?: string; assessment?: string };
type ScreenResult<T> = { kept: T[]; withheld: string | null };

const WITHHELD_MINOR = 'Authenticity / content-reliability read withheld: the subject is a minor and is profiled only to what a named lawful purpose strictly requires.';

/**
 * Keeps the authenticity read for any subject but a minor, and ensures every entry carries an assessed/suspected framing
 * so no reliability finding stands as a bare assertion (the no-defamation posture).
 */
export function screenContentReliability<T extends ReliabilityEntry>(entries: readonly T[], minor: boolean): ScreenResult<T> {
  if (minor) return { kept: [], withheld: entries.length ? WITHHELD_MINOR : null };
  const kept = entries.map(entry => entry.assessment?.trim() ? entry : ({ ...entry, assessment: 'Assessed, not asserted: treated as a suspected signal pending corroboration.' }));
  return { kept, withheld: null };
}
