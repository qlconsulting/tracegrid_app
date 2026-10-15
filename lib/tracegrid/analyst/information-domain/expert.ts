import 'server-only';
import { z } from 'zod';
import { runOrganicAxiom } from '@/lib/tracegrid/conductor/axiom-organic';
import { withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { DECISION_TYPES, DEPTHS, OPTIONAL_FACETS, RECIPIENTS, expertScope, type ExpertAgent, type ExpertScope, type InformationDomainRequest, type OptionalFacet } from './contract';

export const EXPERT_AGENT_TIMEOUT_MS = 75_000;
export const EXPERT_AGENT_MAX_TOKENS = 3200;
export const LOCAL_EXPERT_MODEL = 'tracegrid-information-domain-local/1';
const ARTIFACT_MAX = 12_000;

/** The core areas every run covers where they are relevant and supported (owner direction, 2026-10-14), in the owner's product order. */
const CORE_SECTIONS = [
  'Cultural overview: the population, its ethnic groups and its languages beside the politics, infrastructure and economy that shape the information environment, each with what it means for how information moves or lands, and a dated history of relations with the United States',
  'Religion and worldview: the reception factors that explain how messages land (beliefs, communication hubs such as places of worship, controls on religious publishing, cultural dispositions)',
  'Symbolism: national and cultural symbols that carry meaning for audiences and can be used or misused',
  'Media ecosystem: who controls the information environment and who has privileged access to it (state control, foreign access and content-sharing agreements, press freedom ratings, cross-border media), with outlet cards',
  'Social media: reach in numbers, each figure with its source and date (internet and social media penetration, mobile access, platform shares)',
  'Narratives: sponsors and master claims, the topics that carry them and the counter-frames already in circulation',
  'People and entities: state and institutional actors (mandate, reporting line, authorities, oversight, record) and non-state actors, influencers and key communicators',
  'Target audience analysis: audiences with defining traits, access (channels, devices, languages) and the vulnerability that matters',
  'Audience lines: for each audience, the platforms, the content and the appeal it uses (pathos, logos or ethos), measures of performance and measures of effect; lawful, attributable and truthful',
  'Cyber: the five cyberspace layers (identity, persona, logical, physical, geographic) as they shape access to audiences, the persona layer being where audiences are reached; descriptive only',
  'Intelligence gaps: named unknowns that matter to the purpose, with their impact',
];
const OPTIONAL_SECTIONS: Record<OptionalFacet, string> = {
  sentiment: 'Sentiment: measured after the analysis by the TraceGrid GRIDICON scorer; do not score it yourself',
  'information-integrity': 'Information integrity: evidence of coordinated or inauthentic activity, with the cautions that amplification alone is not attribution and coherence is not proof of coordination',
  recommendations: 'Recommendations: actions that answer the stated purpose, each with rationale, audience, channel, risks, performance and effect indicators kept separate, and confidence',
};
/** The sections a run covers: the core areas where relevant and supported, then the optional analyses the analyst added. */
const sectionsFor = (request: InformationDomainRequest) => [...CORE_SECTIONS, ...OPTIONAL_FACETS.filter(facet => request.facets.includes(facet)).map(facet => OPTIONAL_SECTIONS[facet])];
const METHOD = 'Apply U.S. joint and Army information-environment analysis: define the information environment (physical, informational and cognitive dimensions) and its sub-environments; describe its effects through terrain and infrastructure, populace, societal structures, government and civilian communications, media and third parties; evaluate how threat and foreign actors collect, protect and project information; and close with the "so what" for the requester. Separate what sources report from analysis, separate facts from assumptions, state confidence and its basis, consider alternative explanations, and do not mirror-image.';
const GUARDRAILS = 'Use only the supplied collected sources as reporting. Label regional knowledge as expert context. Never invent sources, figures, quotations or reach. Accuracy comes before depth: include an entry only when the evidence supports it, give each a confidence, and name what is missing as a gap rather than filling an area. Recommendations and audience lines are lawful, attributable and truthful: no deception of the public, impersonation, fabricated personas, covert amplification, harassment or targeting of private individuals. Cyber analysis describes the environment; it never gives instructions for intrusion, disruption or attack, or identifies private individuals.';

function geography(scope: ExpertScope) {
  const within = scope.within.length ? ` within ${scope.within.join(', ')}` : '';
  const levels: Record<ExpertScope['level'], string> = {
    locality: `Expert on ${scope.focus}${within}: its local communities, languages and dialects, local outlets, community and religious leaders, local grievances and how information reaches people there. Broader national and regional knowledge is context only.`,
    country: `Country expert on ${scope.focus}${within}: its national institutions, media system, platforms, languages, ethnic and religious groups, political actors and foreign influence. Account for differences between its regions without narrowing to one.`,
    region: `Regional expert on ${scope.focus}: the countries in it, cross-border media and diasporas, regional powers and their influence. Account for differences between countries; do not assume one language, culture or jurisdiction for the whole region.`,
  };
  return `Expertise threshold: ${scope.label}. ${levels[scope.level]} Do not broaden or narrow this threshold.`;
}

const list = (values: string[]) => values.length ? values.join(', ') : 'none named';
const interest = (value: InformationDomainRequest['actors']) => value.mode === 'discover' ? 'to be discovered from the collected reporting' : list(value.names);

/** The Axiom Forge agent architecture state for one run, built only from the analyst's request. */
export function expertAgentState(request: InformationDomainRequest, scope: ExpertScope) {
  const sections = sectionsFor(request);
  const depth = { brief: 'Standard', standard: 'Deep (Thorough analysis)', full: 'Exhaustive (Maximum rigor)' }[request.depth];
  const sourcePolicy = request.sources.mode === 'restricted' ? `Only these sources: ${list(request.sources.include)}` : 'Open coverage of the public web, news index and social conduits';
  const exclusions = request.sources.exclude.length ? `; excluded: ${list(request.sources.exclude)}` : '';
  const imagePolicy = request.includeImages ? 'Include images only from cited sources, labelled as unverified; an image is never confirmation.' : 'Do not include images.';
  const verificationPolicy = request.verifyExpertContext ? 'Check expert context against public sources; distinguish corroborated, contradicted, unverified and not-checked context.' : 'Expert-context checking is off for this run; label that context as unchecked and never present it as verified reporting.';
  return {
    identity: {
      role: 'Information Environment Analyst', seniority: 'World-Class Expert', domain: 'Information environment and information operations analysis',
      archetype: 'Intelligence Analyst', authorityLevel: 'Advisory', riskProfile: 'Conservative',
      operationalAuthority: 'Open-source analysis under U.S. joint and Army information doctrine (JP 3-04, ADP 3-13, ATP 3-13.1, ATP 2-01.3)',
      region: request.region ?? '', country: request.country ?? '', targetAudience: RECIPIENTS[request.recipient], operationalContext: DECISION_TYPES[request.decisionType],
      additionalContext: `${geography(scope)} ${request.languages.length ? `Reads: ${list(request.languages)}.` : `Reads the languages used in ${scope.focus}.`}${request.locality ? ` Locality: ${request.locality}.` : ''}`,
    },
    mission: {
      domainOfOperation: 'Information', departmentParent: '', supportedEchelon: RECIPIENTS[request.recipient], missionFunction: 'Intelligence',
      purpose: request.purpose,
      primaryObjective: `Analyze the information environment around "${request.subject}" for ${scope.focus} over the past ${request.timeframeDays} days, answering the stated purpose.`,
      deliverableType: 'Information Domain Analysis',
      deliverableSpecifics: `Bottom line with confidence, the "so what", then each of these where it is relevant to the purpose and the evidence supports it (accuracy before depth; every entry with its confidence): ${sections.join('; ')}; limitations. ${imagePolicy}`,
      additionalContext: `Decision supported: ${DECISION_TYPES[request.decisionType]}. Depth: ${DEPTHS[request.depth]}.`,
    },
    capabilities: {
      core: ['Research', 'Strategic Analysis', 'Systems Thinking', 'Risk Assessment', 'Communication'],
      secondary: ['Technical Writing', 'Quality Assurance'],
      exclusions: GUARDRAILS,
      strengthAreas: `${scope.label}. Actors of interest: ${interest(request.actors)}. Audiences of interest: ${interest(request.audiences)}.`,
      additionalContext: METHOD,
    },
    reasoning: { style: 'Analytical', depth, justificationLevel: 'Comprehensive with citations', reflectionPreference: true, ambiguityHandling: 'Provide multiple scenarios', additionalContext: `State assumptions and the information that would change each judgment. ${verificationPolicy}` },
    collaboration: { workingMode: 'Independent', collaborationRole: 'Analyst', teamCommunicationStyle: 'Bottom line up front', additionalContext: '' },
    doctrine: { executionStyle: 'Methodical', constraintHandling: 'Strictly enforce', ambiguityResponse: 'Provide multiple options', errorTolerance: 'Low', escalationBehavior: 'Notify and recommend', assumptionPolicy: 'State explicitly', additionalContext: METHOD },
    context: { scenario: request.purpose, inScope: `${request.subject}; ${scope.label}; past ${request.timeframeDays} days`, outScope: 'Private channels, collection outside the supplied sources, and areas outside the expertise threshold except as context', constraints: `${sourcePolicy}${exclusions}. ${GUARDRAILS}` },
    references: { materials: 'JP 3-04 Information in Joint Operations; ADP 3-13 Information; ATP 3-13.1 The Conduct of Information Operations; ATP 2-01.3 Intelligence Preparation of the Battlefield', urls: '', keep: 'Source attribution, dates, confidence', avoid: 'Unsupported claims, generic regional filler' },
    style: { tone: 'Professional', voice: 'Analytical', rhythm: 'Concise', formality: 'Formal', avoidWords: '' },
    output: { generate: ['system', 'doctrine', 'spec'], structure: 'Axiom Forge agent system architecture, behavioral doctrine and specification summary', length: 'Target at most 700 tokens per artifact and return all three fields as complete JSON. Keep the expertise threshold, purpose, guardrails and section list exactly.' },
  };
}

const block = (...lines: string[]) => lines.filter(line => line !== undefined).join('\n');
/** The same layered architecture, built without a model when Axiom Forge does not complete. */
export function localExpertArtifacts(request: InformationDomainRequest, scope: ExpertScope) {
  const state = expertAgentState(request, scope);
  return {
    system: block('[AGENT SYSTEM ARCHITECTURE]', '', '[LAYER 1: CORE IDENTITY]', `Agent Role: ${state.identity.role}`, `Expertise Level: ${state.identity.seniority}`, `Domain: ${state.identity.domain}`, state.identity.additionalContext, '',
      '[LAYER 2: MISSION DIRECTIVE]', `Purpose: ${request.purpose}`, `Primary Objective: ${state.mission.primaryObjective}`, `Recipient: ${state.identity.targetAudience}`, `Decision supported: ${state.identity.operationalContext}`, '',
      '[LAYER 3: SCOPE AND SOURCES]', `In scope: ${state.context.inScope}`, `Sources: ${state.context.constraints}`, '',
      '[LAYER 4: OUTPUT CONTRACT]', state.mission.deliverableSpecifics),
    doctrine: block('[AGENT BEHAVIORAL DOCTRINE]', '', '[SECTION 1: METHOD]', METHOD, '', '[SECTION 2: EVIDENCE DISCIPLINE]', GUARDRAILS, state.reasoning.additionalContext, '', '[SECTION 3: OPERATIONAL DOCTRINE]', 'Execution Style: Methodical', 'Assumption Policy: State explicitly', 'Ambiguity: Provide multiple options with the evidence for each'),
    spec: block('[AGENT SPECIFICATION SUMMARY]', '', `Agent Type: ${state.identity.role}`, `Expertise: ${scope.label}`, `Languages: ${request.languages.length ? list(request.languages) : `those used in ${scope.focus}`}`, `Actors of interest: ${interest(request.actors)}`, `Audiences of interest: ${interest(request.audiences)}`, `Depth: ${DEPTHS[request.depth]}`, `Reasoning depth: ${state.reasoning.depth}`),
  };
}

const artifactsSchema = z.object({ data: z.object({ system: z.string().trim().min(40), doctrine: z.string().trim().min(40), spec: z.string().trim().min(20) }).passthrough(), model: z.string().min(1) }).passthrough();
type Generate = typeof runOrganicAxiom;

/** Axiom Forge builds this run's expert analyst from the analyst's request. Its output is guidance for the analysis, never evidence. */
export async function prepareExpertAgent(request: InformationDomainRequest, signal: AbortSignal, generate: Generate = runOrganicAxiom): Promise<ExpertAgent> {
  const scope = expertScope(request);
  if (!scope) throw new Error('A region, country or locality is required.');
  const generatedAt = new Date().toISOString();
  try {
    const state = expertAgentState(request, scope);
    const raw = await withApiCoordination('tracegrid-intelligence', 'information-domain-agent', () => generate('final', 'agent', state, { signal, timeoutMs: EXPERT_AGENT_TIMEOUT_MS, maxTokens: EXPERT_AGENT_MAX_TOKENS }), { signal });
    const { data, model } = artifactsSchema.parse(raw);
    return { scope, generator: 'axiom-forge', model, system: data.system.slice(0, ARTIFACT_MAX), doctrine: data.doctrine.slice(0, ARTIFACT_MAX), spec: data.spec.slice(0, ARTIFACT_MAX), generatedAt, notice: `Axiom Forge built this run's analyst. ${scope.label}.` };
  } catch (error) {
    if (signal.aborted) throw error;
    const reason = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' && /deadline|incomplete|not configured|rejected|failed|oversized/i.test(error.message) ? ` (${error.message.replace(/\s+/g, ' ').slice(0, 160)})` : '';
    return { scope, generator: 'tracegrid-local', model: LOCAL_EXPERT_MODEL, ...localExpertArtifacts(request, scope), generatedAt, notice: `Axiom Forge did not complete${reason}. TraceGrid built the specification from your inputs without a model. ${scope.label}.` };
  }
}
