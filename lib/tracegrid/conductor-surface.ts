import type { ConductorRun } from './conductor/contracts';
import type { Evidence, Registry } from './runtime/contracts';

const running = new Set(['accepted', 'planning', 'specifying', 'collecting', 'validating', 'consolidating']);

export function activeConductorRun(registry: Pick<Registry, 'activeMissionId' | 'conductorRuns'>): ConductorRun | undefined {
  if (registry.activeMissionId === null) return undefined;
  const runs = registry.conductorRuns ?? [];
  return runs.find(run => run.id === registry.activeMissionId) ?? (runs.length === 1 ? runs[0] : undefined);
}

export function conductorIsLive(run: ConductorRun | undefined): boolean {
  return Boolean(run && running.has(run.status));
}

export type ConductorAssignment = { id: string; agentId: string; agentName: string; requirement: string; status: string; tools: number; splitOps?: { first: number; second: number } };

/** Collection tasks the Mission Conductor has assigned. Specialists do not assign themselves. */
export function conductorAssignments(run: ConductorRun | undefined): ConductorAssignment[] {
  if (!run) return [];
  return run.agents.filter(agent => agent.id !== 'a1' && (agent.toolIds.length > 0 || /collect|assigned/i.test(agent.status))).map(agent => ({
    id: agent.id,
    agentId: agent.id,
    agentName: agent.name,
    requirement: agent.task,
    status: agent.status,
    tools: agent.toolIds.length,
    ...(agent.splitOps ? { splitOps: { first: agent.splitOps.first.length, second: agent.splitOps.second.length } } : {}),
  }));
}

export type ConductorFeedItem = { id: string; at: string; kind: 'status' | 'return' | 'correction'; summary: string; agentName: string };

function summarize(data: unknown): string {
  const text = typeof data === 'string' ? data : JSON.stringify(data ?? '');
  return text.replace(/\s+/g, ' ').trim().slice(0, 500);
}

/** Live feed entries published by the Mission Conductor. Specialist returns appear only after the Conductor records them. */
export function conductorFeed(run: ConductorRun | undefined, evidence: Evidence[] = [], agents: { id: string; name: string }[] = []): ConductorFeedItem[] {
  if (!run) return [];
  const name = (id?: string) => agents.find(agent => agent.id === id)?.name ?? run.agents.find(agent => agent.id === id)?.name ?? 'Mission Conductor';
  const items: ConductorFeedItem[] = run.stages.filter(stage => stage.status !== 'pending').map(stage => ({
    id: `stage:${stage.id}`,
    at: run.updatedAt,
    kind: 'status',
    summary: stage.detail || `${stage.label} is ${stage.status}.`,
    agentName: 'Mission Conductor',
  }));
  for (const record of evidence.filter(item => item.missionId === run.id)) {
    items.push({ id: `return:${record.id}`, at: record.collectedAt, kind: 'return', summary: summarize(record.data), agentName: `Mission Conductor · from ${name(record.agentId)}` });
    for (const revision of record.governanceHistory ?? []) {
      items.push({ id: `correction:${record.id}:${revision.at}`, at: revision.at, kind: 'correction', summary: `Earlier assessment was revised. Previous status ${revision.previous.validationStatus}; current status ${revision.value.validationStatus}. ${revision.value.weightingRationale}`.slice(0, 500), agentName: 'Mission Conductor' });
    }
  }
  for (const [index, gap] of (run.result?.gaps ?? []).entries()) items.push({ id: `gap:${index}`, at: run.result?.generatedAt ?? run.updatedAt, kind: 'correction', summary: gap, agentName: 'Mission Conductor' });
  return items.sort((a, b) => a.at.localeCompare(b.at));
}
