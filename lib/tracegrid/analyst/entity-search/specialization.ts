import 'server-only';
import { ENTITY_TYPES, RECIPIENTS, type EntitySearchRequest, type OptionalFacet } from './contract';

/*
 * Deterministic agent specialization for Entity Search. The SYSTEM assigns every Axiom Forge specifying trait from the
 * analyst's intake — no agent or model decides scope. Principle (owner, 2026-10-15): tailor as tight as the inputs
 * reliably allow; where a single-choice scope trait is not reliably inferable, take the most encompassing option rather
 * than risk a gross error by guessing small. Capabilities are additive, so they carry the granularity (entity type and
 * facets) — a capability can only widen competence, never set scope wrongly. Domain stays Information: Entity Search is
 * open-source information analysis whatever the entity, and a site's or account's cyber nature is carried in capabilities.
 */

export type PresentationProfile = { directive: string; justificationLevel: string; teamCommunicationStyle: string; rhythm: string };

const RECIPIENT_PROFILE: Record<keyof typeof RECIPIENTS, { targetAudience: string; presentation: PresentationProfile }> = {
  analyst: {
    targetAudience: 'Intelligence Community',
    presentation: { directive: 'Present for a fellow analyst: show the full evidence chain, disambiguation, sourcing and the basis of each confidence judgment. Depth and traceability over brevity.', justificationLevel: 'Comprehensive with citations', teamCommunicationStyle: 'Analytic, evidence-forward', rhythm: 'Thorough' },
  },
  commander: {
    targetAudience: 'Military leadership and operational commanders',
    presentation: { directive: 'Present for a commander or decision-maker: bottom line and the specific exposure first, concise, framed around the decision; detail only where it changes a decision.', justificationLevel: 'Key judgments with brief rationale', teamCommunicationStyle: 'Bottom line up front, decision-focused', rhythm: 'Concise' },
  },
  executive: {
    targetAudience: 'Executive Leadership',
    presentation: { directive: 'Present for executive leadership: strategic stature and implications in plain language with minimal jargon; what it means and what to decide.', justificationLevel: 'Key judgments, plain-language rationale', teamCommunicationStyle: 'Executive, strategic', rhythm: 'Concise' },
  },
  partner: {
    targetAudience: 'External partner / releasable audience',
    presentation: { directive: 'Present for an external partner: releasable and sanitized, attributable to public sources, no sensitive methods; written to be passed outside the organization.', justificationLevel: 'Source-attributed, methods withheld', teamCommunicationStyle: 'Measured, releasable', rhythm: 'Concise' },
  },
};

/** The specialist capability each entity type reliably implies (additive, on top of the base core). */
const TYPE_CAPABILITY: Record<keyof typeof ENTITY_TYPES, string> = {
  person: 'Biographic and OSINT Profiling',
  organization: 'Corporate and Financial Intelligence',
  place: 'Geospatial and Regional Analysis',
  thing: 'Technical and Market Analysis',
  'online-account': 'Social-Media and Account Forensics',
  website: 'Infrastructure, DNS and Passive-DNS Analysis',
};

const FACET_CAPABILITY: Record<OptionalFacet, string> = {
  sentiment: 'Audience Sentiment Assessment',
  'decision-profile': 'Behavioral and Decision Analysis',
  influence: 'Influence Exposure Analysis',
  sphere: 'Network and Link Analysis',
  recommendations: 'Engagement and Conduit Planning',
};

const BASE_CORE = ['Research', 'Identity Resolution', 'Strategic Analysis', 'Network Analysis', 'Risk Assessment'] as const;

export type Specialization = {
  targetAudience: string;
  archetype: string;
  riskProfile: string;
  authorityLevel: string;
  domainOfOperation: string;
  departmentParent: string;
  supportedEchelon: string;
  missionFunction: string;
  operationalAuthority: string;
  core: string[];
  secondary: string[];
  presentation: PresentationProfile;
};

const unique = (values: readonly string[]) => [...new Set(values.filter(Boolean))];

/** Assigns the full specialization deterministically from the request. No model is consulted. */
export function specialize(request: EntitySearchRequest): Specialization {
  const profile = RECIPIENT_PROFILE[request.recipient];
  return {
    targetAudience: profile.targetAudience,
    archetype: 'Intelligence Analyst',
    riskProfile: 'Conservative',
    authorityLevel: 'Advisory',
    domainOfOperation: 'Information',
    missionFunction: 'Intelligence',
    operationalAuthority: 'Overt open-source analysis under the TraceGrid entity-analysis doctrine',
    // Not reliably inferable → broadest safe superset, never guess small.
    departmentParent: 'Interagency',
    supportedEchelon: 'National Strategic',
    // Capabilities default all-on (owner, 2026-10-15): the entity's own type capability (a known input) plus every
    // analytic facet skill, so the investigator is maximally competent. Facet selection still governs report sections.
    core: unique([...BASE_CORE, TYPE_CAPABILITY[request.entityType], ...Object.values(FACET_CAPABILITY)]),
    secondary: ['Technical Writing', 'Quality Assurance'],
    presentation: profile.presentation,
  };
}
