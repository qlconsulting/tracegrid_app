import type { ConductorRun } from './conductor/contracts';
import type { Evidence, Invocation, Registry } from './runtime/contracts';
import type { EvidenceGovernance } from './source-governance';
import { activeConductorRun } from './conductor-surface';

/**
 * Closed routing contract for the Mission Conductor.
 *
 * The conductor is the only publisher. Every durable fact is classified into
 * exactly one information kind. Each kind has a fixed destination list. The
 * same registry snapshot always yields the same records, in the same order.
 * Pages render a destination slice. They do not invent, dismiss, or reassign
 * a fact the conductor has already published.
 *
 * Classification order for one evidence record:
 * 1. A later copy of the same digest from the same source is omitted.
 * 2. The same digest from a different source is kept. It is not a duplicate.
 * 3. The earliest copy from a source is a collection return.
 * 4. Governance on that copy is a validation record.
 * 5. A Contradicted status, including a revision into Contradicted, is a contradiction.
 * 6. A non-empty governance.publisher is an organization entity.
 * Nothing in this module reads claim prose to invent people, places, or events.
 */

export const informationKinds = ['mission-baseline', 'assignment', 'stage', 'collection-return', 'duplicate', 'validation', 'contradiction', 'gap', 'qa', 'entity', 'execution', 'failure'] as const;
export type InformationKind = typeof informationKinds[number];

export const destinations = [
  'dashboard.confidence', 'dashboard.evidence-count', 'dashboard.missions', 'dashboard.executions', 'dashboard.progress', 'dashboard.evidence-chart', 'dashboard.diversity',
  'collection.assignments', 'collection.requirements', 'collection.status', 'collection.coverage', 'collection.freshness', 'collection.reliability', 'collection.gaps', 'collection.alerts',
  'live-feed',
  'validation.assessments', 'validation.triage', 'validation.dedup', 'validation.queue', 'validation.pipeline',
  'evidence.records',
  'entities.graph',
  'agents.performance', 'agents.current-task', 'agents.confidence', 'agents.history', 'agents.failures',
] as const;
export type Destination = typeof destinations[number];

/** Fixed publish order. Replay does not reorder a kind. */
export const routes: Record<InformationKind, readonly Destination[]> = {
  'mission-baseline': ['dashboard.missions', 'dashboard.progress', 'collection.requirements'],
  assignment: ['collection.assignments', 'collection.requirements', 'collection.status', 'agents.current-task'],
  stage: ['dashboard.progress', 'live-feed', 'validation.pipeline'],
  'collection-return': ['live-feed', 'evidence.records', 'dashboard.evidence-count', 'dashboard.evidence-chart', 'dashboard.executions', 'collection.coverage', 'collection.freshness', 'validation.triage', 'agents.history'],
  duplicate: ['validation.dedup'],
  validation: ['validation.assessments', 'validation.queue', 'dashboard.confidence', 'agents.confidence', 'collection.reliability', 'dashboard.diversity', 'evidence.records'],
  contradiction: ['live-feed', 'validation.assessments', 'collection.alerts', 'collection.gaps'],
  gap: ['collection.gaps', 'live-feed', 'collection.alerts'],
  qa: ['validation.queue', 'dashboard.progress', 'validation.pipeline'],
  entity: ['entities.graph'],
  execution: ['agents.performance', 'agents.history', 'dashboard.executions'],
  failure: ['agents.failures', 'agents.history', 'agents.performance', 'collection.alerts'],
};

/** Policy constant. Recovery is operator-directed. No page may display another value. */
export const AUTO_RECOVERY = 'Disabled' as const;

/** Fixed contribution scale. Indeterminate is excluded from the average. */
export const confidencePoints: Record<EvidenceGovernance['confidenceContribution'], number | null> = {
  'Strongly Increases': 90,
  'Moderately Increases': 75,
  'Slightly Increases': 60,
  Neutral: 50,
  'Slightly Decreases': 40,
  'Moderately Decreases': 25,
  'Strongly Decreases': 10,
  Indeterminate: null,
};

export const sourceWeightPoints: Record<EvidenceGovernance['sourceWeight'], number | null> = {
  'Very High': 95,
  High: 80,
  Moderate: 60,
  Low: 35,
  'Very Low': 20,
  Unknown: null,
  Rejected: 0,
};

export type RoutedRecord = {
  id: string;
  kind: InformationKind;
  destinations: readonly Destination[];
  at: string;
  sourceId: string;
  agentId: string;
  title: string;
  summary: string;
  status: string;
  fields: Record<string, string | number>;
};

export type RoutingInput = {
  run?: ConductorRun;
  evidence?: Evidence[];
  invocations?: Invocation[];
  missions?: { id: string; name: string }[];
};

const publisher = 'Mission Conductor';

function text(value: unknown, max = 500): string {
  const raw = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  return raw.replace(/\s+/g, ' ').trim().slice(0, max);
}

function record(partial: Omit<RoutedRecord, 'destinations'>): RoutedRecord {
  return { ...partial, destinations: routes[partial.kind] };
}

function missionEvidence(run: ConductorRun | undefined, evidence: Evidence[]): Evidence[] {
  if (!run) return [];
  return evidence.filter(item => item.missionId === run.id).slice().sort((a, b) => a.collectedAt.localeCompare(b.collectedAt) || a.id.localeCompare(b.id));
}

function requirementStatus(status: string): string {
  if (/complete|finished|passed/i.test(status)) return 'Complete';
  if (/block|fail/i.test(status)) return 'At Risk';
  if (/collect|running|validat/i.test(status)) return 'In Progress';
  return 'Active';
}

function category(item: Evidence): string {
  return item.governance?.sourceCategory || 'unspecified';
}

/** Publisher, source id, or page URL. A missing identity is not a second source. */
function sourceIdentity(item: Evidence): string | null {
  const identifier = item.governance?.sourceIdentifier?.trim();
  if (identifier) return `id:${identifier.toLowerCase()}`;
  const data = item.data;
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    for (const key of ['sourceUrl', 'url', 'resolvedUrl']) {
      const value = record[key];
      if (typeof value === 'string' && /^https?:\/\//i.test(value)) {
        try {
          const url = new URL(value);
          url.search = '';
          url.hash = '';
          return `url:${url.href.toLowerCase()}`;
        } catch { /* An unreadable URL is not a second source. */ }
      }
    }
  }
  const publisher = item.governance?.publisher?.trim();
  return publisher ? `publisher:${publisher.toLowerCase()}` : null;
}

/** Same digest and same source collapses. A named different source stays. */
function repeatedSource(item: Evidence, seen: Map<string, Set<string | null>>): boolean {
  const source = sourceIdentity(item);
  const sources = seen.get(item.digest);
  if (!sources) {
    seen.set(item.digest, new Set([source]));
    return false;
  }
  if (source == null || sources.has(source)) return true;
  sources.add(source);
  return false;
}

export function routeConductor(input: RoutingInput): RoutedRecord[] {
  const run = input.run;
  const evidence = missionEvidence(run, input.evidence ?? []);
  const invocations = (input.invocations ?? []).filter(item => !run || item.missionId === run.id).slice().sort((a, b) => (a.finishedAt || a.startedAt).localeCompare(b.finishedAt || b.startedAt) || a.id.localeCompare(b.id));
  const rows: RoutedRecord[] = [];
  if (run) {
    const mission = input.missions?.find(item => item.id === run.id);
    rows.push(record({ id: `mission-baseline:${run.id}`, kind: 'mission-baseline', at: run.updatedAt, sourceId: run.id, agentId: 'a1', title: mission?.name || run.id, summary: `Mission status ${run.status}.`, status: run.status, fields: {} }));
    for (const agent of run.agents.filter(agent => agent.id !== 'a1' && (agent.toolIds.length > 0 || /collect|assigned/i.test(agent.status))).slice().sort((a, b) => a.id.localeCompare(b.id))) {
      rows.push(record({ id: `assignment:${run.id}:${agent.id}`, kind: 'assignment', at: run.updatedAt, sourceId: agent.id, agentId: agent.id, title: agent.name, summary: agent.task, status: requirementStatus(agent.status), fields: { tools: agent.toolIds.length } }));
    }
    for (const stage of run.stages.filter(stage => stage.status !== 'pending')) {
      rows.push(record({ id: `stage:${run.id}:${stage.id}`, kind: 'stage', at: run.updatedAt, sourceId: stage.id, agentId: 'a1', title: stage.label, summary: stage.detail || `${stage.label} is ${stage.status}.`, status: stage.status, fields: {} }));
    }
    for (const [index, gap] of (run.result?.gaps ?? []).entries()) {
      rows.push(record({ id: `gap:${run.id}:${index}`, kind: 'gap', at: run.result?.generatedAt ?? run.updatedAt, sourceId: String(index), agentId: 'a1', title: 'Conductor limitation', summary: gap, status: 'Open', fields: {} }));
    }
    for (const [index, blocker] of run.blockers.entries()) {
      rows.push(record({ id: `gap:${run.id}:blocker:${index}`, kind: 'gap', at: run.updatedAt, sourceId: String(index), agentId: 'a1', title: 'Conductor blocker', summary: blocker, status: 'Open', fields: {} }));
    }
    if (run.result?.qa) rows.push(record({ id: `qa:${run.id}`, kind: 'qa', at: run.result.qa.reviewedAt || run.result.generatedAt, sourceId: run.id, agentId: 'a11', title: 'QA/QC review', summary: `QA status ${run.result.qa.status}.`, status: run.result.qa.status, fields: {} }));
  }
  const seen = new Map<string, Set<string | null>>();
  for (const item of evidence) {
    if (repeatedSource(item, seen)) continue;
    rows.push(record({ id: `collection-return:${item.id}`, kind: 'collection-return', at: item.collectedAt, sourceId: item.id, agentId: item.agentId, title: publisher, summary: text(item.data), status: item.governance?.evidenceStatus || 'Received', fields: { category: category(item) } }));
    if (item.governance) {
      const points = confidencePoints[item.governance.confidenceContribution];
      const weight = sourceWeightPoints[item.governance.sourceWeight];
      rows.push(record({
        id: `validation:${item.id}`, kind: 'validation', at: item.governance.reviewedAt || item.collectedAt, sourceId: item.id, agentId: 'a1', title: item.governance.validationStatus, summary: item.governance.weightingRationale, status: item.governance.validationStatus,
        fields: { ...(points == null ? {} : { confidence: points }), ...(weight == null ? {} : { reliability: weight }), category: category(item), independence: item.governance.independenceStatus, evidenceStatus: item.governance.evidenceStatus, collector: item.agentId },
      }));
    }
    const contradicted = item.governance?.validationStatus === 'Contradicted' || (item.governanceHistory ?? []).some(revision => revision.value.validationStatus === 'Contradicted');
    if (contradicted) {
      const revision = [...(item.governanceHistory ?? [])].reverse().find(entry => entry.value.validationStatus === 'Contradicted');
      rows.push(record({ id: `contradiction:${item.id}`, kind: 'contradiction', at: revision?.at || item.governance?.reviewedAt || item.collectedAt, sourceId: item.id, agentId: 'a1', title: 'Earlier assessment revised', summary: revision ? `Previous status ${revision.previous.validationStatus}; current status ${revision.value.validationStatus}. ${revision.value.weightingRationale}` : item.governance?.weightingRationale || 'Marked contradicted.', status: 'Contradicted', fields: { category: category(item) } }));
    }
    const name = item.governance?.publisher?.trim();
    if (name) rows.push(record({ id: `entity:${item.id}:${name.toLowerCase()}`, kind: 'entity', at: item.collectedAt, sourceId: item.id, agentId: 'a1', title: name, summary: `Published source recorded on ${item.id}.`, status: item.governance?.validationStatus || 'Received', fields: { type: 'Organization', category: 1 } }));
  }
  for (const item of invocations) {
    const at = item.finishedAt || item.startedAt;
    if (item.error) rows.push(record({ id: `failure:${item.id}`, kind: 'failure', at, sourceId: item.id, agentId: item.agentId, title: `Task ${item.taskId}`, summary: item.error.message, status: item.status, fields: { ...(item.durationMs == null ? {} : { durationMs: item.durationMs }) } }));
    else rows.push(record({ id: `execution:${item.id}`, kind: 'execution', at, sourceId: item.id, agentId: item.agentId, title: `Task ${item.taskId}`, summary: `${item.toolId} ${item.status}`, status: item.status, fields: { ...(item.durationMs == null ? {} : { durationMs: item.durationMs }) } }));
  }
  return rows.sort((a, b) => a.kind.localeCompare(b.kind) || a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}

export function routeRegistry(registry: Pick<Registry, 'activeMissionId' | 'conductorRuns' | 'evidence' | 'invocations' | 'missions'>): RoutedRecord[] {
  return routeConductor({ run: activeConductorRun(registry), evidence: registry.evidence, invocations: registry.invocations, missions: registry.missions });
}

export function recordsFor(rows: readonly RoutedRecord[], destination: Destination): RoutedRecord[] {
  return rows.filter(row => row.destinations.includes(destination));
}

export function meanField(rows: readonly RoutedRecord[], field: string): number | null {
  const values = rows.map(row => row.fields[field]).filter((value): value is number => typeof value === 'number');
  if (!values.length) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

export function formatConfidence(value: number | null): string {
  return value == null ? 'Not measured' : `${value}`;
}

const progressFor: Record<string, number> = { Complete: 100, 'In Progress': 50, 'At Risk': 25, Active: 10 };

export function requirementRows(rows: readonly RoutedRecord[]) {
  return recordsFor(rows, 'collection.status').map(row => ({ id: row.sourceId, title: row.summary, owner: row.title, status: row.status, updated: row.at, progress: progressFor[row.status] ?? 0 }));
}

export function coverageRows(rows: readonly RoutedRecord[]) {
  const returns = recordsFor(rows, 'collection.coverage');
  const contradicted = new Set(recordsFor(rows, 'collection.gaps').filter(row => row.kind === 'contradiction').map(row => String(row.fields.category ?? 'unspecified')));
  const validated = new Set(recordsFor(rows, 'collection.reliability').filter(row => row.status === 'Validated').map(row => String(row.fields.category ?? 'unspecified')));
  const groups = new Map<string, RoutedRecord[]>();
  for (const row of returns) {
    const key = String(row.fields.category ?? 'unspecified');
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.keys()].sort().map(key => {
    const items = groups.get(key) ?? [];
    const status = contradicted.has(key) ? 'Gap' : validated.has(key) ? 'Strong' : 'Adequate';
    const coverage = status === 'Gap' ? 0 : status === 'Strong' ? 100 : 50;
    return { id: key, name: key, status, coverage, sources: items.length, signals: items.length, detail: `${items.length} conductor-published return${items.length === 1 ? '' : 's'} in ${key}.` };
  });
}

export function freshnessRows(rows: readonly RoutedRecord[]) {
  const groups = new Map<string, RoutedRecord>();
  for (const row of recordsFor(rows, 'collection.freshness')) {
    const key = String(row.fields.category ?? 'unspecified');
    const current = groups.get(key);
    if (!current || row.at > current.at) groups.set(key, row);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, row]) => {
    const status = row.status === 'Superseded' || row.status === 'Unavailable' ? 'Stale' : row.status === 'Unable to Verify' ? 'Delayed' : 'Current';
    return { id: key, name: key, status, freshness: status === 'Current' ? 100 : status === 'Delayed' ? 50 : 0, lastUpdate: row.at, cadence: 'Not scheduled', detail: `Latest conductor return is ${row.status}.` };
  });
}

export function reliabilityRows(rows: readonly RoutedRecord[]) {
  const groups = new Map<string, RoutedRecord[]>();
  for (const row of recordsFor(rows, 'collection.reliability')) {
    const key = String(row.fields.category ?? 'unspecified');
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.keys()].sort().map(key => {
    const items = groups.get(key) ?? [];
    const score = meanField(items, 'reliability');
    const rating = score == null ? 'Review Required' : score >= 80 ? 'High Confidence' : score >= 60 ? 'Moderate Confidence' : 'Review Required';
    return { id: key, name: key, score: score ?? 0, measured: score != null, rating, history: `${items.length} assessed`, detail: items[0]?.summary ?? '', corroboration: String(items[0]?.fields.independence ?? 'Unknown'), provenance: key };
  });
}

export function alertRows(rows: readonly RoutedRecord[]) {
  return recordsFor(rows, 'collection.alerts').map(row => ({ id: row.id, title: row.title, summary: row.summary, priority: row.kind === 'failure' ? 'High' : 'High', source: publisher, timestamp: row.at }));
}

export function entityGraph(rows: readonly RoutedRecord[]) {
  const nodes = new Map<string, { id: string; name: string; category: number; symbolSize: number; at: string }>();
  const links: { source: string; target: string; at: string }[] = [];
  for (const row of recordsFor(rows, 'entities.graph')) {
    const id = `publisher:${row.title.toLowerCase()}`;
    const existing = nodes.get(id);
    if (!existing || row.at < existing.at) nodes.set(id, { id, name: row.title, category: 1, symbolSize: 42, at: existing && existing.at < row.at ? existing.at : row.at });
    const evidenceId = `evidence:${row.sourceId}`;
    nodes.set(evidenceId, { id: evidenceId, name: row.sourceId, category: 0, symbolSize: 28, at: row.at });
    links.push({ source: evidenceId, target: id, at: row.at });
  }
  return { nodes: [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id)), links: links.sort((a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target)) };
}

export function agentPosture(rows: readonly RoutedRecord[], agentId: string) {
  const task = recordsFor(rows, 'agents.current-task').find(row => row.agentId === agentId);
  const confidence = meanField(recordsFor(rows, 'agents.confidence').filter(row => row.fields.collector === agentId), 'confidence');
  const history = recordsFor(rows, 'agents.history').filter(row => row.agentId === agentId);
  const failures = recordsFor(rows, 'agents.failures').filter(row => row.agentId === agentId);
  return { task: task?.summary ?? '', status: task?.status ?? '', confidence, history, failures };
}
