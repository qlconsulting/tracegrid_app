import 'server-only';
import { AGENT_TOOL_CEILING, TEABLE_BASE_API_SLOT, isTeableBaseApi, mandatedConnections, type AgentId } from '../agents/governance';

/**
 * GRIDLOCK manifest enforcement — the router-side realization of the "agent table rule".
 *
 * TraceGrid is siloed: each agent's permitted tools and tables are declared in its GRIDLOCK Agents row (its manifest),
 * and the router — not the agent reading Teable mid-run — enforces that manifest on every run. This keeps the
 * forcing-function deterministic while honoring the locked rule that missions never read tables during execution.
 *
 * The two mandated connections are always present and in order: (1) the hard-locked Teable Base API, (2) the agent's
 * primary tool. The remaining connections are variable, drawn only from the agent's allow list, up to the ceiling of 10.
 */

export type AgentManifest = {
  agentId: string;
  /** Tool ids the agent is permitted (its GRIDLOCK allow list). Empty/undefined means "no allow list loaded" → see policy. */
  allowedToolIds?: readonly string[];
  /** The agent's primary tool id (slot 2 of the 2 mandated connections). */
  primaryToolId?: string | null;
};

export type EnforcedConnections = {
  /** Final ordered connection ids for the run: Base API first, primary second, then allowed variable tools, ≤10. */
  toolIds: string[];
  /** Tool ids GRIDLOCK proposed that the manifest excluded (not on the allow list). */
  denied: string[];
  /** True when the result is within the per-run ceiling and leads with the mandated Base API. */
  valid: boolean;
};

/**
 * Enforce an agent's manifest over the tools GRIDLOCK resolved for this run.
 * - The Teable Base API always leads and is never dropped (one of the two mandated connections).
 * - The agent's primary tool is kept second when present.
 * - Every other proposed tool must be on the agent's allow list; others are denied and reported.
 * - The final set is capped at AGENT_TOOL_CEILING (10): 2 mandated + up to 8 variable.
 *
 * When no allow list is loaded (`allowedToolIds` undefined), the function does not silently widen access: it keeps only
 * the two mandated connections and reports the rest as denied, so a missing manifest fails closed, not open.
 */
export function enforceAgentManifest(manifest: AgentManifest, proposedToolIds: readonly string[]): EnforcedConnections {
  const baseApi = TEABLE_BASE_API_SLOT.providerId as string;
  const primary = manifest.primaryToolId && !isTeableBaseApi(manifest.primaryToolId) ? manifest.primaryToolId : null;
  const allow = manifest.allowedToolIds ? new Set(manifest.allowedToolIds) : null;

  const denied: string[] = [];
  const variable: string[] = [];
  for (const id of proposedToolIds) {
    if (id === baseApi || id === primary) continue; // mandated, handled separately
    if (allow === null) { denied.push(id); continue; } // fail closed: no manifest → no variable tools
    if (allow.has(id)) variable.push(id);
    else denied.push(id);
  }

  // Base API first, primary second, then variable tools, de-duplicated, capped at the ceiling.
  const ordered = [baseApi, ...(primary ? [primary] : []), ...variable.filter((id, i) => variable.indexOf(id) === i)];
  const toolIds = ordered.slice(0, AGENT_TOOL_CEILING);
  const overflow = ordered.slice(AGENT_TOOL_CEILING);
  denied.push(...overflow.filter(id => id !== baseApi));

  const valid = toolIds[0] === baseApi && toolIds.length <= AGENT_TOOL_CEILING;
  return { toolIds, denied: [...new Set(denied)], valid };
}

/** The two mandated connection ids for an agent, in order: [Teable Base API, primary tool (or null-filtered)]. */
export function mandatedConnectionIds(agentId: string): string[] {
  const [base, primary] = mandatedConnections(agentId);
  return [base.providerId as string, ...(primary.providerId ? [primary.providerId] : [])];
}

/** Whether a dispatched agent's final connection set satisfies the mandated-connection rule (Base API present + leading). */
export function connectionsSatisfyMandate(toolIds: readonly string[]): boolean {
  return toolIds.length > 0 && isTeableBaseApi(toolIds[0]);
}

export type { AgentId };
