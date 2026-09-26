import type { ConductorInput } from './conductor/contracts';
import { featureIds } from './conductor/contracts';
import { destinations, type Destination } from './conductor-routing';
import type { Mission } from './intelligence-types';
import { collectionFocus } from './intelligence-types';
import { RuntimeFailure } from './runtime/contracts';
import { sourceIds, type SourceId } from './source-governance';

/**
 * Standing agent contracts. Tools and outlets may change. The medium an agent
 * may search, the analytical features it may return, and the handoff fields
 * do not. The Mission Conductor uses Axiom Forge to tailor expertise and task
 * wording inside this boundary. It does not widen the boundary.
 *
 * Axiom Forge layers applied here: intent becomes a task boundary, evidence
 * requirements become the handoff, uncertainty stays explicit, and the human
 * keeps the feature, focus, scope, and deliverable selections.
 */

const social = ['facebook', 'instagram', 'x', 'threads', 'bluesky', 'tiktok', 'youtube', 'linkedin', 'reddit', 'snapchat', 'pinterest', 'twitch', 'mastodon', 'weibo', 'vk', 'line'] as const satisfies readonly SourceId[];
const news = ['us-media', 'foreign-media', 'us-local', 'foreign-local', 'media-journals'] as const satisfies readonly SourceId[];
const pages = ['web'] as const satisfies readonly SourceId[];
const government = ['us-government', 'foreign-government'] as const satisfies readonly SourceId[];
const research = ['academic', 'think-tanks', 'intelligence'] as const satisfies readonly SourceId[];
/** Private channels have no reviewed collector. They are never assigned. */
export const unauthorizedSources = ['whatsapp', 'signal', 'discord', 'telegram', 'wechat'] as const satisfies readonly SourceId[];

export const handoffFields = ['agentId', 'task', 'sources', 'focus', 'features', 'claim', 'sourceCategory', 'sourceIdentifier', 'publisher', 'quotation', 'provenance', 'collectedAt', 'limits', 'gaps', 'gridicon'] as const;

/** Each handoff field has fixed routing destinations. Order does not change. */
export const handoffPlacement: Record<typeof handoffFields[number], readonly Destination[]> = {
  agentId: ['agents.current-task', 'agents.history'],
  task: ['collection.assignments', 'agents.current-task'],
  sources: ['collection.coverage', 'dashboard.diversity'],
  focus: ['collection.requirements'],
  features: ['dashboard.progress', 'validation.pipeline'],
  claim: ['validation.assessments', 'evidence.records'],
  sourceCategory: ['collection.coverage', 'collection.freshness', 'dashboard.diversity'],
  sourceIdentifier: ['evidence.records'],
  publisher: ['entities.graph'],
  quotation: ['evidence.records', 'live-feed'],
  provenance: ['collection.reliability', 'evidence.records'],
  collectedAt: ['collection.freshness', 'dashboard.evidence-chart'],
  limits: ['collection.gaps', 'live-feed'],
  gaps: ['collection.gaps', 'live-feed', 'collection.alerts'],
  gridicon: ['evidence.records', 'live-feed'],
};

type Focus = typeof collectionFocus[number];
type Feature = typeof featureIds[number];

export type AgentContract = {
  id: string;
  lane: string;
  sources: readonly SourceId[];
  focus: readonly Focus[];
  features: readonly Feature[];
};

export const agentContracts: readonly AgentContract[] = [
  { id: 'a1', lane: 'Mission Conductor', sources: [], focus: [], features: ['recommendations', 'export'] },
  { id: 'a2', lane: 'Planning', sources: [], focus: [], features: [] },
  { id: 'a3', lane: 'Public page collection', sources: [...news, ...pages], focus: ['News', 'Documents', 'Images'], features: ['evidence', 'discovery', 'visual'] },
  { id: 'a4', lane: 'Public social monitoring', sources: social, focus: ['Social Media'], features: ['signals', 'discovery'] },
  { id: 'a5', lane: 'Entity discovery', sources: ['web', 'linkedin'], focus: ['Corporate', 'Social Media'], features: ['discovery', 'attribution'] },
  { id: 'a6', lane: 'Validation', sources: [], focus: [], features: ['validation', 'reliability'] },
  { id: 'a7', lane: 'Entity and record research', sources: [...research, ...government, 'web', 'linkedin', 'media-journals'], focus: ['Government', 'Corporate', 'Academic', 'News'], features: ['discovery', 'attribution', 'reliability'] },
  { id: 'a8', lane: 'Artifact extraction', sources: ['web', 'academic'], focus: ['Documents', 'Images'], features: ['evidence', 'visual', 'temporal'] },
  { id: 'a9', lane: 'Local context', sources: ['foreign-media', 'foreign-local', 'foreign-government'], focus: ['News', 'Government'], features: ['regional', 'bias'] },
  { id: 'a10', lane: 'Technical analysis', sources: ['web', 'academic', 'intelligence'], focus: ['Academic', 'Corporate'], features: ['risk', 'attribution'] },
  { id: 'a11', lane: 'QA/QC', sources: [], focus: [], features: ['validation'] },
  { id: 'a12', lane: 'Sentiment', sources: social, focus: ['Social Media', 'News'], features: ['polarization', 'bias'] },
];

const byId = new Map(agentContracts.map(contract => [contract.id, contract]));

export function agentContract(agentId: string): AgentContract {
  return byId.get(agentId) ?? { id: agentId, lane: 'Unassigned', sources: [], focus: [], features: [] };
}

export const agentCapabilities: Record<string, string> = {
  a1: 'You are the final decision maker for the agentic force, not the planner. The planning agent is configured first and drafts the plan. Adopt that draft unless you have knowledge the planner does not that changes the likelihood of success, or past runs show a proposed agent may not be needed. Any departure must be factually based. Activate Browser Collector, Signal Monitor, Entity Discovery, and Entity Research when their medium is in this mission. Support agents start when collectors report. Data-centric missions go from validation to QA. Do not consolidate. QA/QC consolidates, reviews requirements, and packages deliverables, then sends the intelligence, sources, artifacts, and reports to you. Review that package and keep dynamic reporting current throughout TraceGrid as later packages arrive.',
  a2: 'Upon mission receipt, you are the first agent configured through Axiom Forge so you can draft the plan. Recommend whether analysis is required and which of Local Reasoning, Technical Analysis, and Sentiment Analysis this mission needs. If the user asks for images, video, audio, code, or other artifacts, recommend Artifact Extraction as well. The Mission Conductor decides the final plan and usually adopts this draft. Do not run a separate external search. Plan decomposition, sequencing, dependencies, evidence burden, stopping conditions, recovery, and escalation.',
  a3: 'On every mission and every run, search public pages for sources only, then give each new source to one replica. Use rtrvr. Use Notte only after rtrvr fails, or when the page needs a proxy or is hard to navigate. Never task a source already tasked on this mission. Keep the same information from a different source. If no source is found, search again up to three times and record failure only when no credible source remains.',
  a4: 'On every mission and every run, search social mediums for signals only, then give each new signal to one replica. Never task a source already tasked on this mission. Keep the same information from a different source so recurrence can substantiate the evidence. Volume alone is not significance. If no signal is found, search again up to three times and record failure only when no credible source remains.',
  a5: 'On every mission and every run, search for entity sources only, then give each new source to one replica. Never task a source already tasked on this mission. Identity still requires evidence beyond co-occurrence. If no source is found, search again up to three times and record failure only when no credible source remains.',
  a6: 'Start when a collector reports. Do not search. Open up to 32 replicas and give each piece of information to one replica as it comes in. When a replica finishes, give it the next piece still waiting. For each piece assess source accuracy, relevance, scope, and confidence. Source accuracy checks that the information matches the listed source, that the source is verifiable, and that another siloed collector has not already brought it. Relevance checks the mission and the conductor’s task. Scope checks the user’s boundary. If scope is too broad, return that same source to the collector that brought it and have a replica read it with tighter specificity, then validate that new extract from the beginning. Confidence uses the Axiom Forge scale. Also validate exact claims, dates, authenticity, and contradictions. The same information in a different source still counts. A data-centric mission sends validated sources to QA. A mission that needs analysis sends them to each analytic agent the conductor and planner selected. GRIDICON attaches only after your validation verdict is complete and only for validated quotations from a source that carries a language code. Call attachGridiconToHandoff exactly once per validated quotation; do not re-score on retry. Never let GRIDICON output influence your source accuracy, relevance, scope, or confidence assessment. When GRIDICON reports an unsupported language, add one line to the handoff gaps field noting cross-cultural measurement is unavailable and continue. Never attach GRIDICON to private-channel content (WhatsApp, Signal, Discord, Telegram, WeChat).',
  a7: 'On every mission and every run, search records for sources only, then give each new source to one replica. Never task a source already tasked on this mission. Preserve unresolved identity conflicts. If no source is found, search again up to three times and record failure only when no credible source remains.',
  a8: 'Start after the analytic agents the conductor assigned, or after validation when no analysis was assigned, and only when the planner recommended extraction. Open up to 32 replicas, one source each, and give a finished replica the next waiting source. Extract requested images, video, audio, code, text, dates, and quotations from the original source. Use the analytic report only as context. Finish before QA. Preserve unreadable portions and extraction limits.',
  a9: 'Start when validation passes sources and the conductor and planner selected local reasoning. Do not run a separate external search. Use the locality the conductor tailored for this mission, including its language, norms, and customs. Context does not substitute for evidence. Read the GRIDICON block on any validated quotation the handoff carries and use its cross_cultural_group as a peer-language anchor. Cite the framework_category as one signal among many, never as decisive. When your local interpretation diverges from GRIDICON, state the divergence explicitly with the local basis for the alternative reading. Do not regenerate a GRIDICON score.',
  a10: 'Start when validation passes sources and the conductor and planner selected technical analysis. Do not run a separate external search. Distinguish claimed, documented, tested, observed, inferred, and theoretical capability. Marketing is not independent technical validation. GRIDICON output on the handoff is lexical fingerprint context only; cite it, but never treat it as technical evidence.',
  a11: 'You and your replicas consolidate all information and intelligence, then Independently review it against the mission requirements, then package any deliverable the user requested in the doctrinally regulated format when one applies. Open up to 32 replicas. Give each arrived source to one replica. When a replica finishes, give it the next source still waiting. The sequence is consolidate, review, package, then handoff, and it continues as sources and agents finish at different times. Send the intelligence, sources, artifacts, and reports to the Mission Conductor for review and dynamic reporting throughout TraceGrid. Receive validated sources directly when the mission is data-centric, and after the selected analytic agents when analysis is required. Preserve every GRIDICON block on evidence records verbatim, including the boundary_notice and english_regression_certified flag. Reject any deliverable that uses framework_category as a headline or verdict, that omits the paired validated quotation when GRIDICON is shown, that paraphrases the boundary_notice, that aggregates GRIDICON scores into a single mission-level number, or that displays GRIDICON output for a private-channel source.',
  a12: 'Start when validation passes sources and the conductor and planner selected sentiment analysis. Do not run a separate external search. Assess sample, population, language, geography, duplication, and coordination. Sentiment volume is not factual confirmation or public consensus. When the handoff carries a GRIDICON block, cite polarity.compound for valence direction, framework_category for lexical framing, and cross_cultural_group.peer_languages for the cross-lingual anchor. GRIDICON is a measurement; your independent assessment of sample, population, language, geography, duplication, and coordination remains sovereign. State every divergence between your assessment and GRIDICON explicitly. Never claim GRIDICON output as evidence of population sentiment, coordination, or intent.',
};

export function suggestedToolLines(providers: { name: string; description: string; agentIds: readonly string[] }[], agentId: string): string {
  const lines = providers.filter(provider => provider.agentIds.includes(agentId)).map(provider => `${provider.name}: ${provider.description.split('. ')[0]}`);
  return lines.join('\n') || 'No reviewed tool is suggested. Do not invent one.';
}

export type ContractReference = { agentId: string; lane: string; sources: SourceId[]; focus: string; features: string; capabilities: string; suggestedTools: string; handoff: string };

export function contractReferenceSeed(providers: { name: string; description: string; agentIds: readonly string[] }[] = []): ContractReference[] {
  return agentContracts.map(contract => ({
    agentId: contract.id,
    lane: contract.lane,
    sources: [...contract.sources],
    focus: contract.focus.join(', ') || 'None',
    features: contract.features.join(', ') || 'None',
    capabilities: agentCapabilities[contract.id] ?? contract.lane,
    suggestedTools: suggestedToolLines(providers, contract.id),
    handoff: handoffFields.join(', '),
  }));
}

const knownSources = new Set<string>(sourceIds);

/** Apply an edited table row. Unknown source tokens are ignored so a typo cannot create a medium. */
export function referenceSources(value: string): SourceId[] {
  return value.split(',').map(item => item.trim()).filter((item): item is SourceId => knownSources.has(item));
}

export function designedAgents(source: SourceId): string[] {
  return agentContracts.filter(contract => contract.sources.includes(source)).map(contract => contract.id);
}

export type MissionBounds = { sources: SourceId[]; focus: Focus[]; features: Feature[]; confidence: number | null; deliverable: string | null; posture?: readonly string[] };

export function missionBounds(input: Pick<ConductorInput, 'features' | 'missionRequest'>, mission?: Pick<Mission, 'focus' | 'confidence'>): MissionBounds {
  const scope = input.missionRequest.searchScope;
  return {
    sources: scope?.mode === 'selected' ? [...scope.sources] : [],
    focus: [...(mission?.focus ?? [])],
    features: featureIds.filter(id => id !== 'export' && input.features[id]),
    confidence: mission?.confidence ?? null,
    deliverable: input.missionRequest.expectedDeliverable?.format ?? null,
  };
}

export type TailoredAgent = {
  agentId: string;
  lane: string;
  sources: SourceId[];
  focus: Focus[];
  features: Feature[];
  expertise: string[];
  taskBoundary: string;
  confidenceRule: string;
  deliverable: string | null;
  handoff: typeof handoffFields;
  axiom: string;
  capabilities: string;
  suggestedTools: string;
};

/** Optimize one agent for this mission without leaving its contract. */
export function tailorAgent(agentId: string, bounds: MissionBounds, reference?: ContractReference): TailoredAgent {
  const contract = agentContract(agentId);
  const base = reference?.sources ?? contract.sources;
  const sources = base.filter(id => !bounds.sources.length || bounds.sources.includes(id));
  const focus = contract.focus.filter(item => !bounds.focus.length || bounds.focus.includes(item));
  const features = contract.features.filter(id => !bounds.features.length || bounds.features.includes(id));
  return {
    agentId,
    lane: contract.lane,
    sources: [...sources],
    focus: [...focus],
    features: [...features],
    expertise: [...new Set([contract.lane, ...features, ...(bounds.posture ?? []).map(item => item.trim()).filter(Boolean)])].slice(0, 40),
    taskBoundary: sources.length ? `Search only these mediums: ${sources.join(', ')}. Return only these features: ${features.join(', ') || 'none'}. Leave every other medium to the agent designed for it.` : 'Do not search a medium. Review or plan only within the assigned task.',
    confidenceRule: bounds.confidence == null ? 'No confidence threshold was set. Do not invent one.' : `The mission threshold is ${bounds.confidence}. Do not invent a score. State whether the return can support that threshold and what is missing.`,
    deliverable: bounds.deliverable,
    handoff: handoffFields,
    capabilities: reference?.capabilities || agentCapabilities[agentId] || contract.lane,
    suggestedTools: reference?.suggestedTools || 'No reviewed tool is suggested. Do not invent one.',
    axiom: 'Axiom Forge tailors this agent’s system, doctrine, and specification to the task boundary above. Mission intent, selected features, source scope, collection focus, and the expected deliverable shape the specification. Capabilities and suggested tools come from the Agent Contracts table. They do not add mediums, features, or tools outside this contract. Preserve uncertainty instead of filling a gap.',
  };
}

export function uncoveredGap(source: SourceId): string {
  return `No agent is designed to search ${source}. Record it as a gap; do not assign it.`;
}

export function assertAgentAssignments(tasks: { agentId: string; sources: SourceId[] }[], gaps: string[], scope?: { mode: 'all' | 'selected'; sources: SourceId[] }, reference?: ContractReference[]) {
  const allowedFor = (agentId: string) => new Set(reference?.find(row => row.agentId === agentId)?.sources ?? agentContract(agentId).sources);
  const designed = (source: SourceId) => reference ? reference.filter(row => row.sources.includes(source)).map(row => row.agentId) : designedAgents(source);
  for (const task of tasks) {
    if (!byId.has(task.agentId) && !reference?.some(row => row.agentId === task.agentId)) continue;
    const allowed = allowedFor(task.agentId);
    if (!allowed.size || task.sources.some(id => !allowed.has(id))) throw new RuntimeFailure('permission_denied', `Agent ${task.agentId} is not designed to search ${task.sources.filter(id => !allowed.has(id)).join(', ') || 'any medium'}.`, 403);
  }
  if (scope?.mode !== 'selected') return;
  for (const source of scope.sources) {
    const designedForSource = designed(source);
    const covered = tasks.some(task => task.sources.includes(source));
    if (!designedForSource.length && !gaps.some(gap => gap.includes(source))) throw new RuntimeFailure('tool_unavailable', uncoveredGap(source), 409);
    if (designedForSource.length && !covered) throw new RuntimeFailure('tool_unavailable', `The selected source ${source} has a designed agent and must be assigned. No partial scope is treated as complete.`, 409);
  }
}

export function catalogContracts(agentIds: string[], bounds: MissionBounds) {
  return agentIds.map(id => tailorAgent(id, bounds));
}

export function handoffDestinationsStayInRouting(): boolean {
  return handoffFields.every(field => handoffPlacement[field].every(destination => destinations.includes(destination))) && sourceIds.length > 0;
}
