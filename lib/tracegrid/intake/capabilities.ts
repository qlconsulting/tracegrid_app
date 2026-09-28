import 'server-only';
import type { Mission } from '../intelligence-types';
import type { RuntimeState } from '../runtime/persistence-types';

/** Intake uses native source processing and system-model credits, independently of MCPs. */
export function intakeCapabilityReview(state: RuntimeState, mission: Mission) {
  return {
    input: mission.contentSource?.kind || (mission.supportingMaterial ? 'text' : 'request'),
    agents: state.agents.filter(agent => agent.enabled && agent.id === 'a1').map(({ id, name, role }) => ({ id, name, role })),
    connections: [] as never[],
    nativeServices: ['supported-public-page-scraping', 'public-page-reading', 'document-text-extraction', 'app-credit-source-review'],
    execution: 'MCP tools are reserved for approved mission execution. Intake does not discover, test, grant or call them.',
  };
}
export type IntakeCapabilityReview = ReturnType<typeof intakeCapabilityReview>;
