import 'server-only';
import { sqlQuery } from '@/lib/teable';
import { TRACEGRID_BASE_ID } from './access-policy';
import { contractReferenceSeed, referenceSources, type ContractReference } from './agent-contracts';
import { PROVIDERS } from './provider-catalog';
import { timePhase } from './runtime/phase-timing';
import { createHeadCache } from './runtime/head-cache';

export const AGENT_CONTRACT_TABLE = 'tble94fROeKDSeuBvtH';
// Each Conductor and planner call of a preparation reads the same contract rows; a failed read is not kept.
const contractRows = createHeadCache<Awaited<ReturnType<typeof sqlQuery>>>(60000);

export async function readAgentContractReference(): Promise<ContractReference[]> {
  const seed = contractReferenceSeed(PROVIDERS);
  try {
    const existing = await contractRows.read(() => timePhase('teable.agentContracts', () => sqlQuery(TRACEGRID_BASE_ID, `SELECT "Agent_ID", "Lane", "Searches", "Returns", "Focus", "Capabilities", "Suggested_Tools", "Handoff" FROM "${TRACEGRID_BASE_ID}"."${AGENT_CONTRACT_TABLE}" LIMIT 24`)));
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
