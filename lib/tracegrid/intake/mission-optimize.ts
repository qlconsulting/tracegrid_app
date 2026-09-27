import { agentContract, agentContracts, designedAgents, unauthorizedSources } from '../agent-contracts';
import { PROVIDERS } from '../provider-catalog';
import type { SourceId } from '../source-governance';
import { distinctive } from './mission-anchor';
import type { Mission } from '../intelligence-types';

export const OPTIMIZATION_MARK = 'Axiom Forge optimization.';
/** Same fourteen steps as the locked agentic loop. Kept here so the intake page does not import the execution package. */
export const OPTIMIZATION_LOOP = [
  'Read the assigned mission task', 'Load governing context', 'Review prior performance',
  'Define the task boundary', 'Form an execution plan', 'Select tools and conduits',
  'Execute the assigned task', 'Evaluate the result', 'Check gaps and contradictions',
  'Recover or extend only within authorization', 'Determine task status',
  'Perform the AxiomForge self-check', 'Complete the structured handoff', 'Record learning and remain available',
] as const;
const privateSources = new Set<string>(unauthorizedSources);

/** The first catalog MCP tool listed for this agent. Specialists do not share another agent's tool. */
export function primaryMcpTool(agentId: string) {
  return PROVIDERS.find(provider => provider.kind === 'mcp' && provider.agentIds.includes(agentId)) ?? null;
}

function intentOf(mission: Mission) {
  const saved = mission.intake?.optimization?.intent?.trim();
  if (saved) return saved;
  const description = mission.description ?? '';
  const cut = description.indexOf(OPTIMIZATION_MARK);
  const head = (cut >= 0 ? description.slice(0, cut) : description).trim();
  if (head.length >= 10) return head;
  const draft = mission.intake?.draft?.trim() ?? '';
  return draft.length >= 10 ? draft : head;
}

function contextOf(mission: Mission) {
  return [mission.supportingMaterial ?? '', mission.contentSource?.name ?? '', mission.contentSource?.text ?? ''].filter(Boolean).join('\n').slice(0, 6000);
}

/** Public sources already chosen for this mission. A selected scope stays selected. Private channels are never added. */
export function optimizationSources(mission: Mission): SourceId[] {
  const selected = mission.sourceScope?.mode === 'selected' ? mission.sourceScope.sources : null;
  const focus = new Set(mission.focus ?? []);
  const pool = selected
    ? [...selected]
    : focus.size
      ? agentContracts.filter(contract => contract.focus.some(item => focus.has(item))).flatMap(contract => [...contract.sources])
      : (['web'] as SourceId[]);
  return [...new Set(pool)].filter(id => !privateSources.has(id));
}

function endstateOf(mission: Mission, intent: string) {
  const why = mission.intake?.details?.why?.trim();
  if (why && why.length >= 3) return why.slice(0, 2000);
  const sentence = intent.split(/(?<=[.!?])\s+/)[0]?.trim() || intent;
  return sentence.slice(0, 2000);
}

function subjectOf(mission: Mission, intent: string) {
  const marks = distinctive(`${mission.name} ${intent}`).slice(0, 6);
  return marks.length ? marks.join(' ') : (mission.name.trim() || 'the stated mission');
}

function collectorLines(sources: SourceId[], subject: string) {
  const agents = [...new Set(sources.flatMap(source => designedAgents(source)))];
  return agents.map(agentId => {
    const contract = agentContract(agentId);
    const tool = primaryMcpTool(agentId);
    const toolLine = agentId === 'a3'
      ? 'Use rtrvr MCP once. Use Notte MCP only after rtrvr fails.'
      : tool
        ? `Use ${tool.name} once.`
        : `${contract.lane} does not run a separate search.`;
    return `Curate ${contract.lane} on ${subject}. ${toolLine}`;
  });
}

function gridiconLine(sources: SourceId[]) {
  return sources.length
    ? 'Apply GRIDICON to public quotations from these sources. Private channels stay unassigned and unscored.'
    : 'GRIDICON stays off because this mission has no public source quotation to score. Private channels stay unassigned and unscored.';
}

/**
 * Optional mission optimization. The user's intent and context stay intact.
 * The added brief tells the Planning Agent and Mission Conductor how to reach that endstate
 * with the existing scope, one listed MCP tool per specialist, the agentic loop, and Axiom Forge curation.
 */
export function optimizeMission(mission: Mission): Mission {
  const intent = intentOf(mission).trim();
  if (intent.length < 10) return mission;
  const context = contextOf(mission);
  const endstate = endstateOf(mission, intent);
  const subject = subjectOf(mission, intent);
  const sources = optimizationSources(mission);
  const cues = (['who', 'what', 'when', 'where', 'why'] as const)
    .map(key => mission.intake?.details?.[key]?.trim() ? `${key[0].toUpperCase()}${key.slice(1)}: ${mission.intake.details[key].trim()}` : '')
    .filter(Boolean);
  const brief = [
    `Endstate: ${endstate}`,
    `Curate the Mission Conductor and the Planning Agent on ${subject}. Curate Planning Agent on ${subject}. Apply the Axiom Forge engine inside each agent contract. The locked foundation stays. Every connected MCP tool and built-in skill stays available to them.`,
    ...collectorLines(sources, subject),
    sources.length ? `Search only these public sources: ${sources.join(', ')}.` : 'Search only the public sources already in this mission.',
    cues.length ? `Keep these cues: ${cues.join(' ')}` : '',
    'Do not switch tools. A second tool runs only after the listed tool fails and only when that agent contract names the backup.',
    `Agentic loop: ${OPTIMIZATION_LOOP.join('. ')}.`,
    gridiconLine(sources),
    'Context stays attached and is not rewritten.',
  ].filter(Boolean).join(' ');
  const prefix = `${intent}\n\n${OPTIMIZATION_MARK} `;
  const room = Math.max(0, 6000 - prefix.length);
  const fitted = brief.slice(0, Math.min(brief.length, room, 4000));
  return {
    ...mission,
    description: `${prefix}${fitted}`.slice(0, 6000),
    intake: {
      ...mission.intake,
      axiomEnabled: mission.intake?.axiomEnabled ?? false,
      optimization: { intent: intent.slice(0, 6000), context, endstate: endstate.slice(0, 2000), brief: fitted },
    },
  };
}
