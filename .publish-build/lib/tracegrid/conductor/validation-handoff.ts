import type { featureIds } from './contracts';

type Feature = typeof featureIds[number];

/** Local Reasoning, Technical Analysis, and Sentiment Analysis. */
export const ANALYTIC_AGENT_IDS = ['a9', 'a10', 'a12'] as const;
export const EXTRACTION_AGENT_ID = 'a8';

/** How many validation replicas may be open at once. A finished replica takes the next piece. */
export const VALIDATION_REPLICA_LIMIT = 32;

export const VALIDATION_DIRECTIVE = 'Review only this one piece of information. Up to 32 replicas may be open. When a replica finishes, give it the next piece still waiting. Assess source accuracy, relevance, scope, and confidence. Source accuracy checks that the information matches the listed source, that the source is verifiable rather than fabricated, and that another collector has not already brought this same source. Relevance checks that it matches the mission and the conductor’s task. Scope checks the user’s requested boundary. Confidence uses the Axiom Forge scale. Return scope out when the source is broader than requested.';

/** Open at most 32 replicas. Each finished replica takes the next waiting piece until every item is assigned. */
export function validationReplicaQueue<T>(items: readonly T[]): T[] {
  const open = items.slice(0, VALIDATION_REPLICA_LIMIT);
  const waiting = items.slice(VALIDATION_REPLICA_LIMIT);
  const order: T[] = [];
  while (open.length) {
    const item = open.shift()!;
    order.push(item);
    if (waiting.length) open.push(waiting.shift()!);
  }
  return order;
}

export type ValidationAssessment = { sourceAccuracy: 'pass' | 'fail'; relevance: 'pass' | 'fail'; scope: 'in' | 'out'; confidence: string };

export type ValidationUnit = { evidenceId: string; agentId: string; sourceUrl: string };

export function validationUnits<T extends { id: string; agentId: string }>(evidence: readonly T[], sourceUrl: (item: T) => string): ValidationUnit[] {
  return evidence.map(item => ({ evidenceId: item.id, agentId: item.agentId, sourceUrl: sourceUrl(item) }));
}

/** Collectors are siloed. The same source from a second collector is not a second source. */
export function duplicateSources(units: readonly ValidationUnit[]): Set<string> {
  const seen = new Map<string, string>();
  const duplicates = new Set<string>();
  for (const unit of units) {
    const key = unit.sourceUrl.trim().toLowerCase();
    const owner = seen.get(key);
    if (owner && owner !== unit.agentId) duplicates.add(unit.evidenceId);
    else if (!owner) seen.set(key, unit.agentId);
  }
  return duplicates;
}

export function selectedFeatures(features: Partial<Record<Feature, boolean>>): Feature[] {
  return (Object.entries(features) as [Feature, boolean | undefined][]).filter(([, on]) => on).map(([id]) => id);
}

/** Sentiment in a place needs local reasoning and sentiment. Technical work is a separate requirement. */
export function analyticAgentsFor(features: Partial<Record<Feature, boolean>>): string[] {
  const on = new Set(selectedFeatures(features));
  const agents: string[] = [];
  if (on.has('regional') || on.has('bias') || on.has('polarization')) agents.push('a9');
  if (on.has('risk') || on.has('attribution')) agents.push('a10');
  if (on.has('polarization') || on.has('bias')) agents.push('a12');
  return agents;
}

export function extractionRequired(features: Partial<Record<Feature, boolean>>) {
  const on = new Set(selectedFeatures(features));
  return on.has('visual') || on.has('temporal');
}

const artifactSource = String.raw`\b(visual evidence|images?|videos?|audio|recordings?|code|source code|photographs?|screenshots?|diagrams?|pdfs?|documents?)\b`;

function clauseRequestsArtifact(clause: string) {
  let positive = false;
  for (const match of clause.matchAll(new RegExp(artifactSource, 'gi'))) {
    const before = clause.slice(0, match.index ?? 0);
    if (/\b(?:skip|ignore|omit|exclude|without|don't|do not)\b/i.test(before)) continue;
    if (/\bno\b/i.test(before) && !/\b(?:extract|collect|include|return|find|read|use|show|from)\b/i.test(before)) continue;
    if (/\bnot\s+(?:an?|any|the|this|that|these|those)?\s*$/i.test(before)) continue;
    positive = true;
  }
  return positive;
}

/** Images, video, audio, code, and similar requested artifacts require Artifact Extraction. A negated mention does not. */
export function extractionRequested(request: string, features: Partial<Record<Feature, boolean>> = {}) {
  return extractionRequired(features) || request.split(/[.\n;]+/).some(clauseRequestsArtifact);
}

/** The planner recommends. The conductor keeps that set unless a past run says an agent is not needed. */
export function decideAnalyticAgents(features: Partial<Record<Feature, boolean>>, past: readonly { text: string }[] = [], request = '') {
  const recommendation = analyticAgentsFor(features);
  if (extractionRequested(request, features)) recommendation.push(EXTRACTION_AGENT_ID);
  const declined: string[] = [];
  const assigned = recommendation.filter(agentId => {
    const notNeeded = agentId!==EXTRACTION_AGENT_ID&&past.some(note => note.text.includes(agentId) && /not needed|unnecessary/i.test(note.text));
    if (notNeeded) declined.push(agentId);
    return !notNeeded;
  });
  return { analysisRequired: recommendation.length > 0, recommendation, assigned, declined };
}

export function analyticDecisionNote(decision: ReturnType<typeof decideAnalyticAgents>) {
  if (!decision.analysisRequired) return '';
  const declined = decision.declined.length ? ` Conductor declined ${decision.declined.join(', ')} because past runs assessed that agent was not needed.` : ' Conductor adopted the planner’s recommendation.';
  return `Planning recommends ${decision.recommendation.join(', ')}. Conductor assigned ${decision.assigned.join(', ') || 'none'}.${declined}`.slice(0, 2000);
}

const dropBasis = /not needed|unnecessary|unlikely to succeed|lower likelihood of success/i;
const addBasis = /required for success|higher likelihood of success|more likely to succeed/i;

/** A departure is factual only when the note names the agent and states why success changes or why the agent is not needed. */
export function factualBasis(agentId: string, notes: readonly { text: string }[], change: 'drop' | 'add') {
  const basis = change === 'drop' ? dropBasis : addBasis;
  return notes.some(note => note.text.includes(agentId) && basis.test(note.text));
}

/** The conductor adopts the planner’s draft. A task leaves or joins only with a factual basis. */
export function adoptPlannerDraft<T extends { agentId: string; toolId: string }>(draft: readonly T[], conductor: readonly T[], factual: readonly { text: string }[]) {
  const kept = draft.filter(task => !factualBasis(task.agentId, factual, 'drop'));
  const added = conductor.filter(task => !draft.some(item => item.agentId === task.agentId && item.toolId === task.toolId) && factualBasis(task.agentId, factual, 'add'));
  return { tasks: [...kept, ...added], dropped: draft.filter(task => !kept.includes(task)).map(task => task.agentId), added: added.map(task => task.agentId) };
}

/** Data-centric missions go to QA. Analysis or extraction receives the validated sources first. */
export function validationRoute(features: Partial<Record<Feature, boolean>>, assigned?: readonly string[], request = ''): { destination: 'qa' | 'analysis' | 'extraction'; agents: string[] } {
  const chosen = assigned ? [...assigned] : [...analyticAgentsFor(features), ...(extractionRequested(request, features) ? [EXTRACTION_AGENT_ID] : [])];
  const analytic = chosen.filter(id => id !== EXTRACTION_AGENT_ID);
  const agents = [...analytic, ...(chosen.includes(EXTRACTION_AGENT_ID) ? [EXTRACTION_AGENT_ID] : [])];
  if (!agents.length) return { destination: 'qa', agents: [] };
  return { destination: analytic.length ? 'analysis' : 'extraction', agents };
}

export const EXTRACTION_DIRECTIVE = 'Extract only from the original source. The analytic report is context for which artifacts meet the mission request. Do not extract from the report in place of the source. Own this one source. When you finish, take the next source still waiting. Report the extract before QA.';

/** Analytic agents name the sources that meet the extraction request. Extraction receives those original sources plus the analysis. */
export function extractionPackets<T extends { id: string }>(sources: readonly T[], reports: readonly unknown[]) {
  const selected = [...new Set(reports.flatMap(report => {
    if (!report || typeof report !== 'object') return [];
    const ids = (report as { extractionEvidenceIds?: unknown }).extractionEvidenceIds;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  }))];
  const chosen = selected.length ? sources.filter(source => selected.includes(source.id)) : sources;
  return chosen.map(source => ({
    originalSource: source,
    analysis: reports.filter(report => {
      if (!report || typeof report !== 'object') return false;
      const ids = (report as { extractionEvidenceIds?: unknown }).extractionEvidenceIds;
      return !Array.isArray(ids) || ids.includes(source.id);
    }),
  }));
}

export function scopeKickbacks<T extends { evidenceId: string; sourceUrl: string; assessment?: ValidationAssessment }>(findings: readonly T[], returned: ReadonlySet<string>) {
  return findings.filter(finding => finding.assessment?.scope === 'out' && !returned.has(finding.sourceUrl));
}

export function rescopeTaskText(sourceUrl: string) {
  return `Own only this source: ${sourceUrl}. The prior extract was outside the user’s requested scope. Read this same source again with tighter specificity and return only the portion inside the mission boundary.`.slice(0, 3000);
}
