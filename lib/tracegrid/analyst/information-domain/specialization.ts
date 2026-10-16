import 'server-only';
import { DECISION_TYPES, RECIPIENTS, type InformationDomainRequest, type OptionalFacet } from './contract';

/*
 * Deterministic agent specialization for Information Domain Analysis. The SYSTEM assigns every Axiom Forge specifying
 * trait from the analyst's intake — no agent or model decides scope — so the specification is consistent, fast and never
 * a guess. Principle (owner, 2026-10-15): tailor as tight as the inputs reliably allow; where a single-choice scope
 * trait is not reliably inferable, take the most encompassing option rather than risk a gross error by guessing small.
 * Granularity lives in capabilities, which are additive: a capability can only widen competence, never narrow scope
 * wrongly, so it may be as specific as the signals support.
 */

export type PresentationProfile = {
  /** One directive the agent and analysis follow when presenting for this recipient. */
  directive: string;
  justificationLevel: string;
  teamCommunicationStyle: string;
  rhythm: string;
};

/** Recipient reliably identifies the audience and how to present to it (the recipient is a known, selected input). */
const RECIPIENT_PROFILE: Record<keyof typeof RECIPIENTS, { targetAudience: string; presentation: PresentationProfile }> = {
  analyst: {
    targetAudience: 'Intelligence Community',
    presentation: { directive: 'Present for a fellow analyst: show the full evidence chain, competing hypotheses, sourcing and the basis of each confidence judgment. Depth and traceability over brevity.', justificationLevel: 'Comprehensive with citations', teamCommunicationStyle: 'Analytic, evidence-forward', rhythm: 'Thorough' },
  },
  commander: {
    targetAudience: 'Military leadership and operational commanders',
    presentation: { directive: 'Present for a commander or decision-maker: bottom line and recommendations first, concise, framed around the decision and mission impact; carry detail only where it changes a decision.', justificationLevel: 'Key judgments with brief rationale', teamCommunicationStyle: 'Bottom line up front, decision-focused', rhythm: 'Concise' },
  },
  executive: {
    targetAudience: 'Executive Leadership',
    presentation: { directive: 'Present for executive leadership: strategic implications in plain language with minimal jargon; what it means and what to decide, not how it was derived.', justificationLevel: 'Key judgments, plain-language rationale', teamCommunicationStyle: 'Executive, strategic', rhythm: 'Concise' },
  },
  partner: {
    targetAudience: 'External partner / releasable audience',
    presentation: { directive: 'Present for an external partner: releasable and sanitized, attributable to public sources, no sensitive methods or internal reasoning; written to be passed outside the organization.', justificationLevel: 'Source-attributed, methods withheld', teamCommunicationStyle: 'Measured, releasable', rhythm: 'Concise' },
  },
};

/** The decision the run supports (known input). It refines the operational context, never the agent's own function. */
const DECISION_CAPABILITY: Partial<Record<keyof typeof DECISION_TYPES, string>> = {
  'engagement-planning': 'Engagement and Partnership Planning',
  'communication-planning': 'Information Operations Planning',
  'counter-disinformation': 'Counter-Disinformation Analysis',
  'policy-decision': 'Decision and Policy Support',
};

/** Capabilities the facet reliably implies (additive). */
const FACET_CAPABILITY: Record<OptionalFacet, string> = {
  sentiment: 'Audience Sentiment Assessment',
  'information-integrity': 'Influence Operations and Coordinated-Activity Analysis',
  recommendations: 'Information Operations Planning',
};

/** The base core for every IDA analyst, then the always-on doctrinal areas (IDA always covers media, social and cyber). */
const BASE_CORE = ['Research', 'Strategic Analysis', 'Systems Thinking', 'Risk Assessment', 'Communication'] as const;
const DOCTRINAL_CORE = ['Information-Environment Analysis', 'Media and Social-Media Analysis', 'Cyber-Environment Analysis'] as const;

export type Specialization = {
  /** identity */
  targetAudience: string;
  archetype: string;
  riskProfile: string;
  authorityLevel: string;
  /** mission (single-choice scope traits: known value, else broadest safe superset) */
  domainOfOperation: string;
  departmentParent: string;
  supportedEchelon: string;
  missionFunction: string;
  operationalAuthority: string;
  /** capabilities (additive, granular) */
  core: string[];
  secondary: string[];
  /** presentation */
  presentation: PresentationProfile;
};

const unique = (values: readonly string[]) => [...new Set(values.filter(Boolean))];

/** Assigns the full specialization deterministically from the request. No model is consulted. */
export function specialize(request: InformationDomainRequest): Specialization {
  const profile = RECIPIENT_PROFILE[request.recipient];
  return {
    // Known for this tool — not a guess.
    targetAudience: profile.targetAudience,
    archetype: 'Intelligence Analyst',
    riskProfile: 'Conservative',
    authorityLevel: 'Advisory',
    domainOfOperation: 'Information',
    missionFunction: 'Intelligence',
    operationalAuthority: 'Open-source analysis under U.S. joint and Army information doctrine (JP 3-04, ADP 3-13, ATP 3-13.1, ATP 2-01.3)',
    // Not reliably inferable → broadest safe superset, never guess small.
    departmentParent: 'Interagency',
    supportedEchelon: 'National Strategic',
    // Capabilities are additive and default all-on (owner, 2026-10-15): the agent carries every analytic skill the tool
    // may need, not only the facets selected. Facet selection still governs which report sections appear.
    core: unique([...BASE_CORE, ...DOCTRINAL_CORE, ...Object.values(FACET_CAPABILITY), ...Object.values(DECISION_CAPABILITY)]),
    secondary: ['Technical Writing', 'Quality Assurance'],
    presentation: profile.presentation,
  };
}
