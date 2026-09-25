import { sourceIds, type SourceId } from '../source-governance';

const social = new Set(sourceIds.slice(0, sourceIds.indexOf('us-media')));
const external = new Set<SourceId>([...social, 'web']);

/** How many source replicas one parent collector may open. */
export const SOURCE_REPLICA_LIMIT = 32;
/** How many times a parent may continue its source search after queueing replicas. */
export const SEARCH_CONTINUE_LIMIT = 8;

export const EXTERNAL_SEARCH_DIRECTIVE = 'Search only for signals and sources on your assigned mediums. Do not extract a source yourself. Up to 32 replicas of you, with the same tools, mediums, and applied Axiom Forge specification, own one source each. When a replica finishes, it takes the next source still waiting. Keep searching until no new source can be found, then disseminate the reports.';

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

export function extractTaskText(sourceRef: string) {
  return `Own only this source: ${sourceRef}. Scrape and extract all available information from it, then report that extract to the parent collector. Reuse the parent collector’s connected tools, search mediums, and the Mission Conductor’s applied Axiom Forge specification. Do not search for additional sources. When this source is finished, take the next source still waiting.`.slice(0, 3000);
}

/** Open at most 32 replicas. Sources beyond that wait until a replica finishes and is re-tasked. */
export function queueSourceReplicas<T extends HandoffTask>(tasks: T[], index: number, found: readonly string[]) {
  const task = tasks[index];
  if (!task || task.duty === 'extract' || !searchesExternal(task.sources)) return { tasks, added: 0, waiting: [] as string[] };
  const owned = new Set(tasks.filter(item => item.duty === 'extract' && item.agentId === task.agentId).map(item => item.sourceRef));
  const fresh = found.filter(id => !owned.has(id));
  const room = Math.max(0, SOURCE_REPLICA_LIMIT - owned.size);
  const accepted = fresh.slice(0, room);
  const replicas = accepted.map(sourceRef => ({ ...task, duty: 'extract' as const, sourceRef, task: extractTaskText(sourceRef) }));
  const next = tasks.slice();
  next.splice(index + 1, 0, ...replicas as T[]);
  return { tasks: next, added: replicas.length, waiting: fresh.slice(room) };
}

/** The replica that just finished takes the next waiting source. The same tools and specification stay in place. */
export function retaskReplica<T extends HandoffTask>(task: T, sourceRef: string): T {
  return { ...task, duty: 'extract', sourceRef, task: extractTaskText(sourceRef) };
}
