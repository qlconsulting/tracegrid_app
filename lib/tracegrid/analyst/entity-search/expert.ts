import 'server-only';
import { z } from 'zod';
import { runOrganicAxiom } from '@/lib/tracegrid/conductor/axiom-organic';
import { withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { DECISION_TYPES, DEPTHS, ENTITY_TYPES, OPTIONAL_FACETS, RECIPIENTS, SUBJECT_STATUSES, deepLayersAllowed, entityScope, isMinor, type EntityScope, type EntitySearchRequest, type OptionalFacet } from './contract';

export const EXPERT_AGENT_TIMEOUT_MS = 75_000;
export const EXPERT_AGENT_MAX_TOKENS = 3200;
export const LOCAL_EXPERT_MODEL = 'tracegrid-entity-search-local/1';
const ARTIFACT_MAX = 12_000;

/** The report sections every eligible run covers where they are relevant and supported (analytic standard §4). */
const CORE_SECTIONS = [
  'Identity resolution: who/what the entity is, disambiguated against look-alikes, with canonical identifiers and a confidence in the resolution itself — this runs first',
  'Descriptive profile across the doctrine\'s dimensions relevant to the entity type: biographic/origin, geographic/physical, political/governmental, legal & criminal record (charge-vs-conviction, presumption of innocence), economic/financial, security, social ties, moral/worldview, scientific/technical, learning & expertise, and the online & media footprint',
  'Current reporting: recent activity, events and status within the time window, with the direction of change',
  'Circulating & unconfirmed claims: speculative until a non-social source read in full confirms or refutes them, every sighting cited',
  'Evaluative synthesis: strategic stature, specific exposure (analytic, bounded), and probable courses of action grounded in the subject\'s past patterns and self-appraisal, capabilities kept distinct from intentions',
];
const DEEP_SECTIONS: Record<Exclude<OptionalFacet, 'sentiment' | 'recommendations'>, string> = {
  'decision-profile': 'Decision-making profile: how the subject tends to decide and has decided before — recurring patterns, risk posture (gain/loss framing), the decision unit, heuristics and biases in play — each an estimate naming its research basis (bounded rationality, prospect theory, naturalistic decision making; for documented leaders, non-clinical at-a-distance methods; the governmental lenses, poliheuristic theory; behavioral theory of the firm)',
  influence: 'Influence exposure & susceptibility: activity across the information and cognitive domains, the channels and key communicators that reach the subject, and the appeals and messengers it is most susceptible to (Elaboration Likelihood Model, Cialdini, framing, illusory-truth, continued-influence; the defensive inoculation inverse)',
  sphere: 'Sphere of influence & network analysis: the inner circle, bridges and gatekeepers, audience quality and engagement, connection typing and reciprocity, and the direction of influence (strength of weak ties, structural holes, centrality) — associates by role and tie only',
};
const OPTIONAL_SECTIONS: Record<'sentiment' | 'recommendations', string> = {
  sentiment: 'Sentiment: measured after the analysis by the TraceGrid GRIDICON scorer, including the audience\'s reception of the subject; do not score it yourself',
  recommendations: 'Recommendations and a conduit & approach read grounded in Magruder\'s principle (lawful, overt, truthful options only; the defensive reading shown alongside)',
};

const sectionsFor = (request: EntitySearchRequest) => {
  const eligible = deepLayersAllowed(request.entityType, request.subjectStatus);
  const deep = (['decision-profile', 'influence', 'sphere'] as const).filter(facet => request.facets.includes(facet) && (facet === 'sphere' ? eligible.network : facet === 'influence' ? eligible.influence : eligible.decision)).map(facet => DEEP_SECTIONS[facet]);
  const optional = (['recommendations', 'sentiment'] as const).filter(facet => request.facets.includes(facet)).map(facet => OPTIONAL_SECTIONS[facet]);
  return [...CORE_SECTIONS, ...deep, ...optional, 'Authenticity, content reliability & bias: signals that the footprint can be forged, amplified or astroturfed, and the reliability of the subject\'s own output, framed as assessed/suspected (no defamation); Intelligence gaps'];
};

const METHOD = 'Apply the TraceGrid entity-analysis doctrine. Resolve and disambiguate the subject first, so the run never profiles the wrong entity. Recover its first-party and ambient digital footprint across every open conduit (the mosaic principle: no corroborated detail is too small). Build the descriptive profile across the doctrine\'s dimensions, read current reporting for direction, then write the evaluative synthesis — strategic stature, specific exposure, and probable courses of action grounded in the subject\'s past patterns and its own self-appraisal. Where the open record allows and the subject is eligible, deepen it with the decision-making, influence-exposure and sphere-of-influence layers, each a non-conclusive estimate naming its basis in the record and in named research. Distinguish capabilities from intentions, judge content and not just source, and do not mirror-image.';
const GUARDRAILS = 'Overt open-source only: lawful, attributable and truthful; public sources read as any member of the public could; no deception, impersonation or fabricated personas, no non-public access, no covert amplification, no harassment, and no targeting of private individuals. The public/private line is enforced: public figures, public-role holders, organizations, places, things, sites and domains get the full analysis; for private individuals the specific-vulnerabilities synthesis, the decision-making, influence-exposure and sphere-of-influence layers and the conduit recommendation are withheld; minors are never profiled on those layers. Associates are characterised by role and tie only, never deep-profiled. Legal and criminal findings keep the charge-vs-conviction distinction and the presumption of innocence; content-reliability and bias findings are assessed or suspected, never asserted. The analysis is non-clinical (no psychiatric or mental-health diagnosis). The conduit recommendation, grounded in Magruder\'s principle, selects lawful, overt, truthful options only and shows the defensive reading alongside. Nothing is fabricated; depth is never invented; the decision stays with the user.';

const TYPE_THRESHOLDS: Record<EntitySearchRequest['entityType'], string> = {
  person: 'Biographic and OSINT specialist on the subject and its domain, sector or region: its history, affiliations, positions, footprint and associates. For a documented principal, literate in non-clinical at-a-distance leader-assessment.',
  organization: 'Corporate-intelligence analyst on the subject\'s sector and jurisdiction: ownership and governance, filings and registries, capital structure, dependencies, regulatory exposure and leadership.',
  place: 'Geospatial and regional analyst on the place: its setting, governance, infrastructure, presence and the activity around it; where a geography is in play, the national-attributes picture.',
  thing: 'Technical and market analyst on the object, asset, product or technology: maker, model, provenance, capabilities, standards, supply chain and market data.',
  'online-account': 'Social-media and OSINT analyst on the account and its platform: operator, authenticity, audience quality, engagement, network and pattern-of-life.',
  website: 'Infrastructure and OSINT analyst on the domain: registration, DNS, certificates, hosting and passive-DNS relationships, operators and content.',
};
function threshold(scope: EntityScope) {
  const context = scope.context.length ? ` Context that scopes the subject: ${scope.context.join('; ')}.` : '';
  return `Expertise threshold: ${scope.label}. ${TYPE_THRESHOLDS[scope.type]}${context} Do not broaden or narrow this threshold.`;
}

const list = (values: string[]) => values.length ? values.join(', ') : 'none named';
const relationships = (value: EntitySearchRequest['relationships']) => value.mode === 'discover' ? 'to be discovered from the collected reporting' : list(value.names);

/** The Axiom Forge agent architecture state for one run, built only from the analyst's request. */
export function expertAgentState(request: EntitySearchRequest, scope: EntityScope) {
  const sections = sectionsFor(request);
  const depth = { brief: 'Standard', standard: 'Deep (Thorough analysis)', full: 'Exhaustive (Maximum rigor)' }[request.depth];
  const sourcePolicy = request.sources.mode === 'restricted' ? `Only these sources: ${list(request.sources.include)}` : 'Open coverage of the public web, news index and social conduits';
  const exclusions = request.sources.exclude.length ? `; excluded: ${list(request.sources.exclude)}` : '';
  const status = request.subjectStatus ? SUBJECT_STATUSES[request.subjectStatus] : 'not applicable to this entity type';
  const imagePolicy = request.includeImages ? 'Include images only from cited sources, labelled as unverified; an image is never confirmation.' : 'Do not include images.';
  const verificationPolicy = request.verifyExpertContext ? 'Check expert context against public sources; distinguish corroborated, contradicted, unverified and not-checked context.' : 'Expert-context checking is off for this run; label that context as unchecked and never present it as verified reporting.';
  return {
    identity: {
      role: `${ENTITY_TYPES[request.entityType]} analysis specialist`, seniority: 'World-Class Expert', domain: 'Open-source entity analysis and digital-footprint intelligence',
      archetype: 'Intelligence Analyst', authorityLevel: 'Advisory', riskProfile: 'Conservative',
      operationalAuthority: 'Overt open-source analysis under the TraceGrid entity-analysis doctrine',
      region: request.locationContext ?? '', country: '', targetAudience: RECIPIENTS[request.recipient], operationalContext: DECISION_TYPES[request.decisionType],
      additionalContext: `${threshold(scope)} Subject status: ${status}. ${request.languages.length ? `Reads: ${list(request.languages)}.` : 'Reads the subject\'s own languages plus English.'}`,
    },
    mission: {
      domainOfOperation: 'Information', departmentParent: '', supportedEchelon: RECIPIENTS[request.recipient], missionFunction: 'Intelligence',
      purpose: request.purpose,
      primaryObjective: `Resolve and profile "${request.subject}" (${ENTITY_TYPES[request.entityType]}), answering the stated purpose, over the past ${request.timeframeDays} days for the current-reporting layer.`,
      deliverableType: 'Entity Search',
      deliverableSpecifics: `Bottom line with confidence, the "so what", then each of these where it is relevant to the purpose and the evidence supports it (accuracy before depth; every entry with its confidence): ${sections.join('; ')}; limitations. ${imagePolicy}`,
      additionalContext: `Decision supported: ${DECISION_TYPES[request.decisionType]}. Depth: ${DEPTHS[request.depth]}.${isMinor(request.entityType, request.subjectStatus) ? ' The subject is a minor: profile only to what the named lawful purpose strictly requires, and never on the decision, influence, sphere or conduit layers.' : ''}`,
    },
    capabilities: {
      core: ['Research', 'Identity Resolution', 'Strategic Analysis', 'Network Analysis', 'Risk Assessment'],
      secondary: ['Technical Writing', 'Quality Assurance'],
      exclusions: GUARDRAILS,
      strengthAreas: `${scope.label}. Relationships of interest: ${relationships(request.relationships)}.${request.knownIdentifiers.length ? ` Seed identifiers: ${list(request.knownIdentifiers)}.` : ''}`,
      additionalContext: METHOD,
    },
    reasoning: { style: 'Analytical', depth, justificationLevel: 'Comprehensive with citations', reflectionPreference: true, ambiguityHandling: 'Provide multiple scenarios', additionalContext: `State assumptions and the information that would change each judgment. The deep layers carry a higher evidentiary bar: each judgment names its basis in the record and the research it draws on. ${verificationPolicy}` },
    collaboration: { workingMode: 'Independent', collaborationRole: 'Analyst', teamCommunicationStyle: 'Bottom line up front', additionalContext: '' },
    doctrine: { executionStyle: 'Methodical', constraintHandling: 'Strictly enforce', ambiguityResponse: 'Provide multiple options', errorTolerance: 'Low', escalationBehavior: 'Notify and recommend', assumptionPolicy: 'State explicitly', additionalContext: METHOD },
    context: { scenario: request.purpose, inScope: `${request.subject}; ${scope.label}; descriptive profile not time-bound, current reporting over the past ${request.timeframeDays} days`, outScope: 'Private channels, collection outside the supplied sources, deep-profiling of private associates, and anything the public/private line withholds', constraints: `${sourcePolicy}${exclusions}. ${GUARDRAILS}` },
    references: { materials: 'The TraceGrid entity-analysis doctrine; the decision-, influence- and network-science corpus; Magruder\'s principle for the conduit recommendation', urls: '', keep: 'Source attribution, dates, confidence, the named research basis of each deep-layer estimate', avoid: 'Unsupported claims, invented depth, generic filler' },
    style: { tone: 'Professional', voice: 'Analytical', rhythm: 'Concise', formality: 'Formal', avoidWords: '' },
    output: { generate: ['system', 'doctrine', 'spec'], structure: 'Axiom Forge agent system architecture, behavioral doctrine and specification summary', length: 'Target at most 700 tokens per artifact and return all three fields as complete JSON. Keep the expertise threshold, purpose, guardrails and section list exactly.' },
  };
}

const block = (...lines: string[]) => lines.filter(line => line !== undefined).join('\n');
/** The same layered architecture, built without a model when Axiom Forge does not complete. */
export function localExpertArtifacts(request: EntitySearchRequest, scope: EntityScope) {
  const state = expertAgentState(request, scope);
  return {
    system: block('[AGENT SYSTEM ARCHITECTURE]', '', '[LAYER 1: CORE IDENTITY]', `Agent Role: ${state.identity.role}`, `Expertise Level: ${state.identity.seniority}`, `Domain: ${state.identity.domain}`, state.identity.additionalContext, '',
      '[LAYER 2: MISSION DIRECTIVE]', `Purpose: ${request.purpose}`, `Primary Objective: ${state.mission.primaryObjective}`, `Recipient: ${state.identity.targetAudience}`, `Decision supported: ${state.identity.operationalContext}`, '',
      '[LAYER 3: SCOPE AND SOURCES]', `In scope: ${state.context.inScope}`, `Sources: ${state.context.constraints}`, '',
      '[LAYER 4: OUTPUT CONTRACT]', state.mission.deliverableSpecifics),
    doctrine: block('[AGENT BEHAVIORAL DOCTRINE]', '', '[SECTION 1: METHOD]', METHOD, '', '[SECTION 2: EVIDENCE DISCIPLINE]', GUARDRAILS, state.reasoning.additionalContext, '', '[SECTION 3: OPERATIONAL DOCTRINE]', 'Execution Style: Methodical', 'Assumption Policy: State explicitly', 'Ambiguity: Provide multiple options with the evidence for each'),
    spec: block('[AGENT SPECIFICATION SUMMARY]', '', `Agent Type: ${state.identity.role}`, `Expertise: ${scope.label}`, `Languages: ${request.languages.length ? list(request.languages) : 'the subject\'s own languages plus English'}`, `Relationships of interest: ${relationships(request.relationships)}`, `Seed identifiers: ${list(request.knownIdentifiers)}`, `Depth: ${DEPTHS[request.depth]}`, `Reasoning depth: ${state.reasoning.depth}`),
  };
}

const artifactsSchema = z.object({ data: z.object({ system: z.string().trim().min(40), doctrine: z.string().trim().min(40), spec: z.string().trim().min(20) }).passthrough(), model: z.string().min(1) }).passthrough();
type Generate = typeof runOrganicAxiom;

/** Axiom Forge builds this run's expert investigator from the analyst's request. Its output is guidance, never evidence. */
export async function prepareExpertAgent(request: EntitySearchRequest, signal: AbortSignal, generate: Generate = runOrganicAxiom): Promise<import('./contract').ExpertAgent> {
  const scope = entityScope(request);
  const generatedAt = new Date().toISOString();
  try {
    const state = expertAgentState(request, scope);
    const raw = await withApiCoordination('tracegrid-intelligence', 'entity-search-agent', () => generate('final', 'agent', state, { signal, timeoutMs: EXPERT_AGENT_TIMEOUT_MS, maxTokens: EXPERT_AGENT_MAX_TOKENS }), { signal });
    const { data, model } = artifactsSchema.parse(raw);
    return { scope, generator: 'axiom-forge', model, system: data.system.slice(0, ARTIFACT_MAX), doctrine: data.doctrine.slice(0, ARTIFACT_MAX), spec: data.spec.slice(0, ARTIFACT_MAX), generatedAt, notice: `Axiom Forge built this run's investigator. ${scope.label}.` };
  } catch (error) {
    if (signal.aborted) throw error;
    const reason = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' && /deadline|incomplete|not configured|rejected|failed|oversized/i.test(error.message) ? ` (${error.message.replace(/\s+/g, ' ').slice(0, 160)})` : '';
    return { scope, generator: 'tracegrid-local', model: LOCAL_EXPERT_MODEL, ...localExpertArtifacts(request, scope), generatedAt, notice: `Axiom Forge did not complete${reason}. TraceGrid built the specification from your inputs without a model. ${scope.label}.` };
  }
}
