import 'server-only';
import { sqlQuery } from '@/lib/teable';
import { TRACEGRID_BASE_ID } from './access-policy';
import { contractReferenceSeed, referenceSources, type ContractReference } from './agent-contracts';
import { PROVIDERS } from './provider-catalog';
import { timePhase } from './runtime/phase-timing';

export const AGENT_CONTRACT_TABLE = 'tble94fROeKDSeuBvtH';

export async function readAgentContractReference(): Promise<ContractReference[]> {
  const seed = contractReferenceSeed(PROVIDERS);
  try {
    const existing = await timePhase('teable.agentContracts', () => sqlQuery(TRACEGRID_BASE_ID, `SELECT "Agent_ID", "Lane", "Searches", "Returns", "Focus", "Capabilities", "Suggested_Tools", "Handoff" FROM "${TRACEGRID_BASE_ID}"."${AGENT_CONTRACT_TABLE}" LIMIT 24`));
    const rows = existing.rows.map(row => ({
      agentId: String(row.Agent_ID ?? ''),
      lane: String(row.Lane ?? ''),
      sources: referenceSources(String(row.Searches ?? '')),
      focus: String(row.Focus ?? ''),
      features: String(row.Returns ?? ''),
      capabilities: String(row.Capabilities ?? ''),
      suggestedTools: String(row.Suggested_Tools ?? ''),
      handoff: String(row.Handoff ?? ''),
    })).filter(row => row.agentId);
    return rows.length ? rows : seed;
  } catch {
    return seed;
  }
}
