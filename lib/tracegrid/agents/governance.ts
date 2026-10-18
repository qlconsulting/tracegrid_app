import { chosenAdministratorEmail } from '../access-policy';

/** GRIDLOCK may add MCP tools until the agent holds this many, including the two baseline slots. */
export const AGENT_TOOL_CEILING = 10;
export const BASELINE_SLOT_COUNT = 2;

export type AgentBrain = 'teable' | 'xai' | 'google' | 'anthropic';
export type AgentId = 'a1' | 'a2' | 'a3' | 'a4' | 'a5' | 'a6' | 'a7' | 'a8' | 'a9' | 'a10' | 'a11' | 'a12';
export type BaselineSlot = { providerId: string | null; label: string };

const empty = (label = 'Unallocated'): BaselineSlot => ({ providerId: null, label });
const slot = (providerId: string, label: string): BaselineSlot => ({ providerId, label });

/**
 * One brain and two baseline slots for each agent. Empty slots stay initialized.
 * LeadsAgent has no catalog entry, so that slot stays empty until Quintin names it.
 */
export const AGENT_ORCHESTRATION: Record<AgentId, { name: string; brain: AgentBrain; slots: readonly [BaselineSlot, BaselineSlot] }> = {
  a1: { name: 'Mission Conductor', brain: 'anthropic', slots: [empty(), empty()] },
  a2: { name: 'Planning', brain: 'anthropic', slots: [empty(), empty()] },
  a3: { name: 'Public Page Collection', brain: 'xai', slots: [slot('rtrvr-mcp', 'Retriever'), slot('notte-mcp', 'Notte')] },
  a4: { name: 'Public Social Monitoring', brain: 'xai', slots: [empty(), empty()] },
  a5: { name: 'Entity Discovery', brain: 'xai', slots: [slot('keenable-mcp', 'Keenable'), slot('brightdata-mcp', 'Bright Data')] },
  a6: { name: 'Validation', brain: 'google', slots: [empty(), empty()] },
  a7: { name: 'Entity and Record Research', brain: 'anthropic', slots: [empty('LeadsAgent'), slot('tracetify-mcp', 'Tracetify')] },
  a8: { name: 'Artifact Extraction', brain: 'google', slots: [slot('miromiro-mcp', 'MiroMiro'), slot('customjs-mcp', 'CustomJS')] },
  a9: { name: 'Local Context', brain: 'google', slots: [slot('tavily-mcp', 'Tavily'), slot('worldmonitor', 'World Monitor')] },
  a10: { name: 'Technical Analysis', brain: 'anthropic', slots: [slot('tavily-mcp', 'Tavily'), slot('worldmonitor', 'World Monitor')] },
  a11: { name: 'QA/QC', brain: 'anthropic', slots: [empty(), empty()] },
  a12: { name: 'Sentiment', brain: 'google', slots: [slot('tavily-mcp', 'Tavily'), slot('worldmonitor', 'World Monitor')] },
};

const AGENTS = Object.keys(AGENT_ORCHESTRATION) as AgentId[];

export function isAgentId(value: string): value is AgentId {
  return AGENTS.includes(value as AgentId);
}

export function agentBrain(agentId: string): AgentBrain {
  return isAgentId(agentId) ? AGENT_ORCHESTRATION[agentId].brain : 'teable';
}

export function baselineProviderIds(agentId: string): string[] {
  if (!isAgentId(agentId)) return [];
  return AGENT_ORCHESTRATION[agentId].slots.flatMap(item => item.providerId ? [item.providerId] : []);
}

/** A structural override exists only for Quintin. There is no environment switch. */
export function assertStructuralOverride(email: string | undefined): void {
  if (!chosenAdministratorEmail(email ?? '')) throw new Error('Only Quintin can change the agent orchestration constraints.');
}

type Carried = { toolIds: string[]; splitOps?: { first: string[]; second: string[] }; unassigned: string[] };

/** Keep the encoded baseline tools, then GRIDLOCK's tools, and stop at the ceiling. Split ops stays the allocator's own decision. */
export function governCarriedTools<T extends Carried>(agentId: string, allocation: T, tools: readonly { id: string; providerId?: string }[]): T {
  const baselines = baselineProviderIds(agentId).flatMap(providerId => {
    const match = tools.find(tool => tool.id === providerId || tool.providerId === providerId);
    return match ? [match.id] : [];
  });
  const merged = [...baselines, ...allocation.toolIds.filter(id => !baselines.includes(id))];
  const toolIds = merged.slice(0, AGENT_TOOL_CEILING);
  const dropped = merged.slice(AGENT_TOOL_CEILING);
  return { ...allocation, toolIds, splitOps: toolIds.length > 15 ? allocation.splitOps : undefined, unassigned: [...new Set([...allocation.unassigned, ...dropped])] };
}
