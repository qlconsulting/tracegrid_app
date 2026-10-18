import { enforceAgentManifest, connectionsSatisfyMandate, mandatedConnectionIds, type AgentManifest } from './manifest-enforcement';
import type { IntakeState } from './gateway';
import type { MissionRouting } from './planner';

/** One seeded GRIDLOCK Capabilities row. The router reads these; an agent does not. */
export type GridlockCapability = { intake: string; capability: string; agents: string; note: string };
/** One seeded GRIDLOCK Tools row, reduced to the ids the manifest enforcer compares. */
export type GridlockTool = { key: string; providerId: string; agentIds: string[]; capability: string };
export type GridlockSnapshot = { capabilities: readonly GridlockCapability[]; tools: readonly GridlockTool[] };

const SOCIAL = new Set(['facebook', 'instagram', 'x', 'threads', 'bluesky', 'tiktok', 'youtube', 'linkedin', 'reddit', 'snapchat', 'pinterest', 'telegram', 'twitch']);
const SOURCE_INTAKE: Record<string, string> = {
  academic: 'Academic', 'us-government': 'Government', 'foreign-government': 'Government',
  'us-media': 'News', 'foreign-media': 'News', 'us-local': 'News', 'foreign-local': 'News', 'media-journals': 'News',
};

/** Provider id encoded in a Mission Tool Map key (`provider_<id>:<tool>`). */
export function providerIdFromToolKey(key: string): string | null {
  const match = /^provider_([^:]+)/.exec(key);
  return match?.[1] ?? null;
}

function agentIdsIn(text: string): string[] {
  return [...new Set(text.match(/\ba(?:[1-9]|1[0-2])\b/g) ?? [])];
}

/**
 * Capabilities the intake selects. Collection focus and feature scopes match the seeded Intake Input labels.
 * A phrase in the mission text matches a focus label of at least four characters. Source scope adds its label.
 */
export function matchedCapabilities(intake: IntakeState, capabilities: readonly GridlockCapability[]): GridlockCapability[] {
  const focus = new Set((intake.ui_collection_focus ?? []).map(item => item.trim().toLowerCase()));
  const features = new Set((intake.ui_feature_scopes ?? []).map(item => item.trim().toLowerCase()));
  const text = intake.raw_text_prompt.toLowerCase();
  for (const source of intake.ui_source_scope ?? []) {
    if (SOCIAL.has(source)) focus.add('social media');
    const label = SOURCE_INTAKE[source];
    if (label) focus.add(label.toLowerCase());
  }
  return capabilities.filter(row => {
    const intakeLabel = row.intake.trim().toLowerCase();
    if (!intakeLabel) return false;
    if (focus.has(intakeLabel)) return true;
    const feature = intakeLabel.match(/^(.*)\s+\(feature\)$/)?.[1];
    if (feature && features.has(feature)) return true;
    return intakeLabel.length >= 4 && !feature && text.includes(intakeLabel);
  });
}

export type ManifestDispatch = { agentId: string; toolIds: string[]; denied: string[]; valid: boolean; toolKeys: string[] };

/**
 * Intake → capability → eligible agents → enabling tools, then the manifest enforcer.
 * The allow list is the providers the GRIDLOCK Tools table assigns to that agent. A missing tools
 * list fails closed (no variable tools). The encoded primary is slot 2; the Base API stays slot 1.
 */
export function resolveGridlockDispatch(intake: IntakeState, snapshot: GridlockSnapshot): ManifestDispatch[] {
  const matched = matchedCapabilities(intake, snapshot.capabilities);
  const eligible = new Set(matched.flatMap(row => agentIdsIn(row.agents)));
  const byAgent = new Map<string, GridlockTool[]>();
  for (const tool of snapshot.tools) {
    for (const agentId of tool.agentIds) {
      const list = byAgent.get(agentId) ?? [];
      list.push(tool);
      byAgent.set(agentId, list);
    }
  }
  return [...eligible].map(agentId => {
    const tools = byAgent.get(agentId) ?? [];
    const allowed = [...new Set(tools.map(tool => tool.providerId).filter(Boolean))];
    const manifest: AgentManifest = {
      agentId,
      primaryToolId: mandatedConnectionIds(agentId)[1] ?? null,
      allowedToolIds: snapshot.tools.length ? allowed : undefined,
    };
    const proposed = tools.map(tool => tool.providerId).filter(Boolean);
    const enforced = enforceAgentManifest(manifest, proposed);
    const kept = new Set(enforced.toolIds);
    const toolKeys = tools.filter(tool => kept.has(tool.providerId)).map(tool => tool.key);
    return { agentId, toolIds: enforced.toolIds, denied: enforced.denied, valid: enforced.valid && connectionsSatisfyMandate(enforced.toolIds), toolKeys };
  });
}

/** Drop routed tools an agent's enforced manifest does not allow. Agents the tables did not select lose the row. */
export function applyGridlockManifest(routing: MissionRouting, intake: IntakeState, snapshot: GridlockSnapshot): MissionRouting {
  const dispatch = resolveGridlockDispatch(intake, snapshot);
  const allowed = new Map(dispatch.filter(item => item.valid).map(item => {
    const ids = new Set([...item.toolIds, ...item.toolKeys]);
    return [item.agentId, ids] as const;
  }));
  const rows = routing.rows.flatMap(row => {
    const agentIds = row.agentIds.filter(agentId => {
      const ids = allowed.get(agentId);
      if (!ids) return false;
      const provider = providerIdFromToolKey(row.toolId);
      return ids.has(row.toolId) || (provider !== null && ids.has(provider));
    });
    return agentIds.length ? [{ ...row, agentIds }] : [];
  });
  return {
    ...routing,
    rows,
    gridlock: {
      ...routing.gridlock,
      notes: [...routing.gridlock.notes, `GRIDLOCK manifest enforcement kept ${rows.length} tool rows for ${allowed.size} eligible agents.`],
    },
  };
}
