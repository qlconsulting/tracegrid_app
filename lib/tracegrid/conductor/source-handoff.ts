import { sourceIds, type SourceId } from '../source-governance';

const social = new Set(sourceIds.slice(0, sourceIds.indexOf('us-media')));
const external = new Set<SourceId>([...social, 'web']);

/** How many source replicas one parent collector may open. */
export const SOURCE_REPLICA_LIMIT = 32;
/** How many times a parent may continue its source search after queueing replicas. */
export const SEARCH_CONTINUE_LIMIT = 8;

export const EXTERNAL_SEARCH_DIRECTIVE = 'Search only for signals and sources on your assigned mediums. Do not extract a source yourself. Each identified source is owned by a replica of you with the same tools, mediums, and applied Axiom Forge specification. After that replica is queued, continue searching until available sources are found. Replicas scrape and extract their source and report it back to you. You then disseminate those reports.';

export type HandoffTask = {
  agentId: string;
  toolId: string;
  task: string;
  sources: SourceId[];
  duty?: 'search' | 'extract';
  sourceRef?: string;
};

export function searchesExternal(sources: readonly SourceId[]) {
  return sources.some(id => external.has(id));
}

export function identifiedSources(data: unknown): string[] {
  if (!data || typeof data !== 'object') return [];
  const record = data as Record<string, unknown>;
  const raw = record.signals ?? record.sourcesFound;
  if (!Array.isArray(raw)) return [];
  const ids: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) ids.push(item.trim().slice(0, 300));
    else if (item && typeof item === 'object') {
      const row = item as Record<string, unknown>;
      const value = row.url ?? row.id ?? row.source ?? row.name;
      if (typeof value === 'string' && value.trim()) ids.push(value.trim().slice(0, 300));
    }
  }
  return [...new Set(ids)];
}

export function searchShouldContinue(data: unknown) {
  return Boolean(data && typeof data === 'object' && (data as Record<string, unknown>).continueSearch === true);
}

export function applyExternalSearchDirective<T extends HandoffTask>(tasks: T[]): T[] {
  return tasks.map(task => {
    if (!searchesExternal(task.sources) || task.duty === 'extract' || task.task.includes(EXTERNAL_SEARCH_DIRECTIVE)) return task;
    return { ...task, duty: 'search' as const, task: `${task.task} ${EXTERNAL_SEARCH_DIRECTIVE}`.slice(0, 3000) };
  });
}

/** Queue one replica per new source, immediately after the parent search, without a new specification. */
export function queueSourceReplicas<T extends HandoffTask>(tasks: T[], index: number, found: readonly string[]) {
  const task = tasks[index];
  if (!task || task.duty === 'extract' || !searchesExternal(task.sources)) return { tasks, added: 0, overflow: 0 };
  const owned = new Set(tasks.filter(item => item.duty === 'extract' && item.agentId === task.agentId).map(item => item.sourceRef));
  const fresh = found.filter(id => !owned.has(id));
  const room = Math.max(0, SOURCE_REPLICA_LIMIT - owned.size);
  const accepted = fresh.slice(0, room);
  const replicas = accepted.map(sourceRef => ({
    ...task,
    duty: 'extract' as const,
    sourceRef,
    task: `Own only this source: ${sourceRef}. Scrape and extract all available information from it, then report that extract to the parent collector. Reuse the parent collector’s connected tools, search mediums, and the Mission Conductor’s applied Axiom Forge specification. Do not search for additional sources.`.slice(0, 3000),
  }));
  const next = tasks.slice();
  next.splice(index + 1, 0, ...replicas as T[]);
  return { tasks: next, added: replicas.length, overflow: fresh.length - accepted.length };
}
