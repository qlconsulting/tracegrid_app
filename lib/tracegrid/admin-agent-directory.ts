import 'server-only';
import catalog from './mcp-registry.json';
import type { Identity } from './runtime/contracts';

/** Display metadata only. A directory entry grants no tools or mission authority. */
export function administratorAgentDirectory(actor: Identity | null) {
  if (actor?.role !== 'administrator') return [];
  return catalog.agents.map(({ id, lane, role, summary }) => ({ id, name: lane, role, summary }));
}
