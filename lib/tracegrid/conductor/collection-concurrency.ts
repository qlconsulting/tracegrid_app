import { replicaRoom, type SplitOps } from '../governance/split-ops';

export type ConcurrentTask = { agentId: string; toolId: string; task: string; duty?: 'search' | 'extract'; sourceRef?: string };

/** Stable identity for a plan slot. Retasking a replica changes the source, so the new source is not already collected. */
export function collectionKey(task: ConcurrentTask) {
  return `${task.agentId}:${task.toolId}:${task.duty ?? ''}:${task.sourceRef ?? ''}:${task.task}`;
}

/**
 * Indexes that can start now. Independent agents start together. Each agent stays inside its
 * replica room: 32 shared replicas, or 16 on each split-ops half. The parent search is one of
 * those replicas. One parent search stays in front of that agent's extracts. An extract exists
 * only after its search has queued it.
 */
export function admitCollectionWave(input: {
  tasks: readonly ConcurrentTask[];
  done: ReadonlySet<string>;
  inFlight: ReadonlySet<string>;
  splitOps: (agentId: string) => SplitOps | undefined;
}): number[] {
  // Every in-flight task of an agent holds one of its replicas, the parent search included.
  const openExtractTools = new Map<string, string[]>();
  for (const task of input.tasks) {
    if (input.inFlight.has(collectionKey(task))) {
      const open = openExtractTools.get(task.agentId) ?? [];
      open.push(task.toolId);
      openExtractTools.set(task.agentId, open);
    }
  }
  const admitted: number[] = [];
  const candidates = input.tasks.map((task, index) => ({ task, index })).filter(({ task }) => {
    const key = collectionKey(task);
    return !input.done.has(key) && !input.inFlight.has(key);
  });
  const started = new Set(input.tasks.filter(task => input.done.has(collectionKey(task)) || input.inFlight.has(collectionKey(task))).map(task => task.agentId));
  candidates.sort((left, right) => Number(started.has(left.task.agentId)) - Number(started.has(right.task.agentId)) || left.index - right.index);
  for (const { task, index } of candidates) {
    const open = openExtractTools.get(task.agentId) ?? [];
    if (replicaRoom(open, task.toolId, input.splitOps(task.agentId)) <= 0) continue;
    const parentOpen = task.duty !== 'extract' && (admitted.some(slot => input.tasks[slot].agentId === task.agentId && input.tasks[slot].duty !== 'extract') || input.tasks.some(item => item.agentId === task.agentId && item.duty !== 'extract' && input.inFlight.has(collectionKey(item))));
    if (parentOpen) continue;
    admitted.push(index);
    open.push(task.toolId);
    openExtractTools.set(task.agentId, open);
  }
  return admitted;
}
