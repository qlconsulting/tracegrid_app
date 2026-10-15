import 'server-only';
import type { ConfidenceLevel, DeepLayerEligibility } from './contract';

/*
 * Sphere of influence — relational / network analysis (analytic standard §1.6, companion doctrine Corpus C). The
 * surrounding network is both a measure of the subject's stature and a set of channels to it. The analyst craft is made
 * rigorous with social-network science, cited openly. Associates are characterised by role and tie only to illuminate
 * the subject; an associate who is a private individual is never deep-profiled, which the schema enforces structurally.
 *
 * This module screens the layer for the public/private line and ranks the network with a lightweight, deterministic
 * centrality proxy so the inner circle, bridges and gatekeepers surface first.
 */

/** The social-network-science base the investigator may cite (companion doctrine §4.1). */
export const NETWORK_RESEARCH = [
  'strength of weak ties (bridging ties carry novel reach)',
  'structural holes and brokerage (bridges are high-value nodes)',
  'centrality — degree, betweenness (gatekeepers), eigenvector/PageRank',
  'homophily and community structure',
  'tie typing and reciprocity (mutual vs one-way; personal / professional / financial / ideological)',
] as const;

// Properties are optional because zod infers them so under the repo's non-strict tsconfig.
type NetworkEntry = { confidence?: ConfidenceLevel; support?: 'reporting' | 'expert-context'; name?: string; role?: string; tie?: string; direction?: string };
type ScreenResult<T> = { kept: T[]; withheld: string | null };

const WITHHELD_PRIVATE = 'Sphere-of-influence read withheld: the subject is a private individual, for whom a network and reach map is not produced (public/private line).';
const WITHHELD_MINOR = 'Sphere-of-influence read withheld: the subject is a minor and is never profiled on the network layer.';

/** How central a tie reads, from its role and direction: the inner circle and brokers outrank the periphery. */
function centrality(entry: NetworkEntry): number {
  const text = `${entry.role ?? ''} ${entry.tie ?? ''}`.toLowerCase();
  let score = 0;
  if (/inner circle|closest|confidant|family|co-?founder|chief|board|principal/.test(text)) score += 3;
  if (/bridge|broker|gatekeeper|liaison|connector|intermediar/.test(text)) score += 2;
  if (/mutual|reciprocal|two-way/.test(`${entry.direction ?? ''}`.toLowerCase())) score += 1;
  if (/partner|investor|mentor|patron|collaborator|ally|parent|subsidiary/.test(text)) score += 1;
  return score;
}

/** Keeps the network layer only for eligible subjects; ranks the kept ties by the centrality proxy, most central first. */
export function screenNetwork<T extends NetworkEntry>(entries: readonly T[], eligibility: DeepLayerEligibility, minor: boolean): ScreenResult<T> {
  if (minor) return { kept: [], withheld: entries.length ? WITHHELD_MINOR : null };
  if (!eligibility.network) return { kept: [], withheld: entries.length ? WITHHELD_PRIVATE : null };
  const kept = [...entries].sort((a, b) => centrality(b) - centrality(a));
  return { kept, withheld: null };
}
