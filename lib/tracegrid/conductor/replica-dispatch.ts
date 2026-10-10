import { queueSourceReplicas, retaskReplica, SOURCE_REPLICA_LIMIT, type HandoffTask } from './source-handoff';

/** One API call on one dispatch. Base calls are named. Supplemental calls are one assigned MCP tool. */
export type OneCall = { kind: 'base'; name: string } | { kind: 'mcp'; toolId: string };

export type LeadEvent = {
  type: 'dispatch' | 'handoff' | 'redispatch' | 'stop';
  replica: number;
  call?: OneCall;
  signal?: string;
  /** Replicas still open, including this one, when the event is recorded. */
  inFlight: number;
};

/**
 * The existing 32-replica queue. Each dispatch is one call.
 * A signal is handed on while the other open replicas are still in flight.
 * The lead then retasks that same replica onto the next outstanding call.
 * Dispatch stops when no call and no waiting signal remain.
 */
export function runLeadDispatch(input: {
  parent: HandoffTask;
  calls: readonly OneCall[];
  signalsFor: (call: OneCall, sourceRef?: string) => readonly string[];
}): { events: LeadEvent[]; maxInFlight: number } {
  const pending = [...input.calls];
  const events: LeadEvent[] = [];
  let tasks: HandoffTask[] = [{ ...input.parent }];
  let maxInFlight = 0;
  const waiting: string[] = [];
  const handed = new Set<string>();
  const open: { replica: number; call: OneCall; sourceRef?: string }[] = [];

  const admit = (found: readonly string[]) => {
    if (!found.length) return;
    const queued = queueSourceReplicas(tasks, 0, found);
    tasks = queued.tasks;
    for (const id of queued.waiting) if (!waiting.includes(id)) waiting.push(id);
    if (tasks.filter(task => task.duty === 'extract' && task.agentId === input.parent.agentId).length > SOURCE_REPLICA_LIMIT) {
      throw new Error('The existing replica queue opened more than 32 sub-agents.');
    }
  };

  const assign = (replica: number, type: 'dispatch' | 'redispatch') => {
    const call = pending.shift();
    if (!call || open.length >= SOURCE_REPLICA_LIMIT) return false;
    const sourceRef = waiting.shift();
    if (sourceRef) {
      const held = tasks.find(task => task.duty === 'extract' && task.sourceRef === sourceRef);
      if (held) Object.assign(held, retaskReplica(held, sourceRef));
    }
    open.push({ replica, call, sourceRef });
    events.push({ type, replica, call, inFlight: open.length });
    maxInFlight = Math.max(maxInFlight, open.length);
    return true;
  };

  let nextReplica = 1;
  while (pending.length && open.length < SOURCE_REPLICA_LIMIT && nextReplica <= SOURCE_REPLICA_LIMIT) {
    assign(nextReplica, 'dispatch');
    nextReplica += 1;
  }

  while (open.length) {
    const slot = open[0];
    const found = input.signalsFor(slot.call, slot.sourceRef).map(id => id.trim()).filter(id => id && !handed.has(id));
    for (const signal of found) handed.add(signal);
    if (found.length) {
      events.push({ type: 'handoff', replica: slot.replica, signal: found[0], inFlight: open.length });
      admit(found);
    }
    open.shift();
    if (pending.length) assign(slot.replica, 'redispatch');
    while (pending.length && open.length < SOURCE_REPLICA_LIMIT && nextReplica <= SOURCE_REPLICA_LIMIT) {
      assign(nextReplica, 'dispatch');
      nextReplica += 1;
    }
  }

  events.push({ type: 'stop', replica: 0, inFlight: 0 });
  return { events, maxInFlight };
}
