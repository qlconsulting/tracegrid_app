import { unauthorizedSources } from '../agent-contracts';
import { AGENT_REPLICA_COUNT, replicaRoom, type SplitOps } from '../governance/split-ops';
import { collectedEvidenceUrl } from '../source-retrieval/url';
import { type SourceId } from '../source-governance';

const privateChannels = new Set<string>(unauthorizedSources);

/** Browser Collector, Signal Monitor, Entity Discovery, and Entity Research. Support agents start when these collectors report. */
export const EXTERNAL_COLLECTOR_IDS = ['a3', 'a4', 'a5', 'a7'] as const;

/** Planning overhead plus collection preparation/dispatch, validation, extraction and QA checkpoints per source. */
export const MISSION_STEP_LIMIT = 512 + EXTERNAL_COLLECTOR_IDS.length * 512 * 5;

export function isExternalCollector(agentId: string) {
  return (EXTERNAL_COLLECTOR_IDS as readonly string[]).includes(agentId);
}

/** How many source replicas one parent collector may open. */
export const SOURCE_REPLICA_LIMIT = AGENT_REPLICA_COUNT;
/** How many times a parent may continue its source search after queueing replicas. */
export const SEARCH_CONTINUE_LIMIT = 8;

export const EXTERNAL_SEARCH_DIRECTIVE = 'On every mission and every run, search only for sources and signals. One source per replica, using your tools, mediums, and applied Axiom Forge specification. When that replica finishes, give it the next waiting source until no new source can be found. Never task a source already tasked on this mission. The same information in a different source stays, so recurrence can substantiate the evidence. If a search finds no source, search again up to three times. Record failure only when no credible source remains.';

export type HandoffTask = {
  agentId: string;
  toolId: string;
  task: string;
  sources: SourceId[];
  duty?: 'search' | 'extract';
  sourceRef?: string;
};

/** Record and official mediums fan out the same way web and social do. Private channels stay excluded. */
export function searchesExternal(sources: readonly SourceId[]) {
  return sources.some(id => !privateChannels.has(id));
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

/** Public links cited on a collected page. Unsafe, private, and credential URLs are dropped. The page's own URL is not a new source. */
export function pageLinks(data: unknown): string[] {
  if (!data || typeof data !== 'object') return [];
  const record = data as Record<string, unknown>;
  const base = typeof record.url === 'string' ? record.url : typeof record.sourceUrl === 'string' ? record.sourceUrl : '';
  let baseHref = '';
  try { if (base) baseHref = collectedEvidenceUrl(base).href; } catch { baseHref = ''; }
  const listed = [record.links, record.pageLinks, record.citedLinks].flatMap(value => Array.isArray(value) ? value : []);
  const blobs = ['text', 'markdown', 'html', 'content'].map(key => record[key]).filter((value): value is string => typeof value === 'string');
  const candidates: string[] = [];
  for (const item of listed) {
    if (typeof item === 'string') candidates.push(item);
    else if (item && typeof item === 'object') {
      const row = item as Record<string, unknown>;
      const value = row.url ?? row.href;
      if (typeof value === 'string') candidates.push(value);
    }
  }
  for (const blob of blobs) {
    for (const match of blob.matchAll(/https:\/\/[^\s<>"')\]]+/gi)) candidates.push(match[0].replace(/[.,;:]+$/, ''));
    for (const match of blob.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)) candidates.push(match[1]);
  }
  const ids: string[] = [];
  for (const value of candidates) {
    const trimmed = value.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    let absolute = trimmed;
    if (base && !/^https?:\/\//i.test(trimmed)) {
      try { absolute = new URL(trimmed, base).href; } catch { continue; }
    }
    try {
      const href = collectedEvidenceUrl(absolute).href.slice(0, 300);
      if (href !== baseHref) ids.push(href);
    } catch { /* Unsafe, private, or credential links are not opened. */ }
  }
  return [...new Set(ids)];
}

type UpdatedTask<T extends HandoffTask> = Omit<T, 'duty' | 'sourceRef'> & HandoffTask;

export function applyExternalSearchDirective<T extends HandoffTask>(tasks: T[]): UpdatedTask<T>[] {
  return tasks.map(task => {
    if (!isExternalCollector(task.agentId) || !searchesExternal(task.sources) || task.duty === 'extract' || task.task.includes(EXTERNAL_SEARCH_DIRECTIVE)) return task;
    return { ...task, duty: 'search' as const, task: `${task.task} ${EXTERNAL_SEARCH_DIRECTIVE}`.slice(0, 3000) };
  });
}

export function extractTaskText(sourceRef: string, openedFromPage = false) {
  const follow = openedFromPage
    ? 'This page was opened from a link on a collected source. Capture every fact, quotation, date, name, and figure on it that bears on the mission. Do not open links found on this page.'
    : 'Capture every fact, quotation, date, name, and figure on it that bears on the mission. Return every public link cited on this page so each linked page is opened once and its information is captured.';
  return `Own only this source: ${sourceRef}. ${follow} Reuse the parent collector’s connected tools, search mediums, and the Mission Conductor’s applied Axiom Forge specification. Do not search for additional sources. When this source is finished, take the next source still waiting.`.slice(0, 3000);
}

function openReplicaTools(tasks: readonly HandoffTask[], agentId: string) {
  return tasks.filter(item => item.duty === 'extract' && item.agentId === agentId).map(item => item.toolId);
}

/**
 * Each parent opens at most 32 replicas. Sources beyond that wait until one of that parent's replicas finishes and is re-tasked.
 * Another parent keeps its own 32. Under TraceGrid split ops each half opens at most 16, only on its own tools.
 */
export function queueSourceReplicas<T extends HandoffTask>(tasks: T[], index: number, found: readonly string[], claimed: ReadonlySet<string> = new Set(), splitOps?: SplitOps): { tasks: UpdatedTask<T>[]; added: number; waiting: string[] } {
  const task = tasks[index];
  if (!task || task.duty === 'extract' || !isExternalCollector(task.agentId) || !searchesExternal(task.sources)) return { tasks, added: 0, waiting: [] as string[] };
  const owned = new Set<string>([...claimed, ...tasks.filter(item => item.duty === 'extract').map(item => item.sourceRef).filter((id): id is string => Boolean(id))]);
  const fresh = found.filter(id => !owned.has(id));
  const room = replicaRoom(openReplicaTools(tasks, task.agentId), task.toolId, splitOps);
  const accepted = fresh.slice(0, room);
  const replicas = accepted.map(sourceRef => ({ ...task, duty: 'extract' as const, sourceRef, task: extractTaskText(sourceRef) }));
  const next: UpdatedTask<T>[] = tasks.slice();
  next.splice(index + 1, 0, ...replicas);
  return { tasks: next, added: replicas.length, waiting: fresh.slice(room) };
}

/** Links found on a collected page. One hop only: the caller does not pass links from a page that was itself opened from a link. */
export function queuePageLinks<T extends HandoffTask>(tasks: T[], index: number, found: readonly string[], claimed: ReadonlySet<string> = new Set(), splitOps?: SplitOps): { tasks: UpdatedTask<T>[]; added: number; waiting: string[]; opened: string[] } {
  const task = tasks[index];
  if (!task || task.duty !== 'extract' || !isExternalCollector(task.agentId)) return { tasks, added: 0, waiting: [] as string[], opened: [] as string[] };
  const owned = new Set<string>([...claimed, ...tasks.filter(item => item.duty === 'extract').map(item => item.sourceRef).filter((id): id is string => Boolean(id))]);
  const fresh = found.filter(id => !owned.has(id));
  const room = replicaRoom(openReplicaTools(tasks, task.agentId), task.toolId, splitOps);
  const accepted = fresh.slice(0, room);
  const replicas = accepted.map(sourceRef => ({ ...task, duty: 'extract' as const, sourceRef, task: extractTaskText(sourceRef, true) }));
  const next: UpdatedTask<T>[] = tasks.slice();
  next.splice(index + 1, 0, ...replicas);
  return { tasks: next, added: replicas.length, waiting: fresh.slice(room), opened: accepted };
}

/** The replica that just finished takes the next waiting source. The same tools and specification stay in place. */
export function retaskReplica<T extends HandoffTask>(task: T, sourceRef: string, openedFromPage = false): UpdatedTask<T> & { duty: 'extract'; sourceRef: string } {
  return { ...task, duty: 'extract', sourceRef, task: extractTaskText(sourceRef, openedFromPage) };
}
