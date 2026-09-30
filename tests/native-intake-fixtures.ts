import { seedCommit } from './storage-fixtures';
import { controlledLearning } from './learning-fixtures';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
export function nativeIntakeFixture() {
  const initial = seedCommit();
  Object.assign(initial.state, { connections: [], tools: [], grants: [], missions: [], tasks: [], agents: [{ id: 'a1', name: 'Mission Conductor', role: 'Oversight', enabled: true, missionIds: [], configuration: {} }] });
  const rows: Commit[] = [initial];
  const journal: Journal = {
    async head() { return structuredClone(rows.at(-1)!); },
    async append(commit) { if (commit.version !== rows.at(-1)!.version + 1) throw Error('CAS'); rows.push(structuredClone(commit)); },
    async completions() { return []; },
  };
  const learning = controlledLearning(['a1']);
  return { rows, journal, learning, store: createDurableStore(journal, learning), get state() { return rows.at(-1)!.state; } };
}
