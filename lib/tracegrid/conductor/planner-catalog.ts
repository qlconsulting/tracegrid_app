import { housekeeping } from '../gridlock/binding';
import { tokens } from '../gridlock/text';
import type { RuntimeState } from '../runtime/persistence-types';
import type { planningCatalog } from './service';

/** The planner reads at most this many tools. A catalog this size or smaller reaches it whole. */
export const PLANNER_TOOL_LIMIT = 48;
/** At most this many tools from one connection in one GRIDLOCK category reach the planner. */
export const PLANNER_TOOLS_PER_CONNECTION_CATEGORY = 3;
/** Each agent keeps at least this many of its tools in the planner's list, when it has that many. */
export const PLANNER_TOOLS_PER_AGENT = 4;

type Catalog = ReturnType<typeof planningCatalog>;
type CatalogTool = Catalog['tools'][number];
export type PlannerCatalog = Catalog & { toolListNote?: string };

// Function words, and words every tool description shares, say nothing about what a mission needs.
const STOP = new Set(`the and for with from that this into over about after before their there these those them they then than what when where which while who
whom why how are was were been being have has had having does did doing can could should would will shall may might must not nor only own same such too very
also any all each few more most other some both just per via etc use uses using used get gets make makes find finds tool tools data api mcp server`.split(/\s+/));
// Names are split at case changes and separators ("getTelegramChannelPosts", "search_news"), as the coverage ranking reads them.
const words = (text: string) => new Set(tokens(text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_:./]+/g, ' ')).filter(word => word.length > 2 && !STOP.has(word) && !/^\d+$/.test(word)));

/**
 * The tool list the planner reads. A catalog of at most 48 tools is returned unchanged. A longer one is ranked in GRIDLOCK's
 * order or, when GRIDLOCK routed nothing, by how many of the mission's words a tool's name and purpose share; account, health
 * and job-status tools come last either way. Then each agent gets its first 4 tools, each selected Source Scope input keeps the
 * first tool that collects it, and the list fills to 48 in order. At most 3 tools come from one connection in one GRIDLOCK
 * category; only an agent's 4 or an input's one tool may go past that, when nothing else serves it. A tool without a category
 * counts only toward 48. A routing note says how many tools the planner read. Plan checks, coverage and tool exhaustion keep
 * using the full catalog.
 */
export function plannerCatalog(catalog: Catalog, state: Pick<RuntimeState, 'tools'>, missionText: string): PlannerCatalog {
  const total = catalog.tools.length;
  if (total <= PLANNER_TOOL_LIMIT) return catalog;
  const routed = Boolean(catalog.gridlock && catalog.gridlock.status !== 'FAIL');
  const mission = words(missionText);
  const overlap = (tool: CatalogTool) => { let count = 0; for (const word of words(`${tool.name} ${tool.purpose}`)) if (mission.has(word)) count++; return count; };
  const ranked = catalog.tools
    .map((tool, index) => ({ tool, index, service: housekeeping(tool.name), score: routed ? 0 : overlap(tool) }))
    .sort((left, right) => Number(left.service) - Number(right.service) || right.score - left.score || left.index - right.index)
    .map(item => item.tool);
  const connectionOf = new Map(state.tools.map(tool => [tool.id, tool.connectionId]));
  const group = (tool: CatalogTool) => tool.category ? `${connectionOf.get(tool.id) ?? tool.providerId ?? tool.provider ?? tool.id}\u0000${tool.category}` : undefined;
  const kept = new Set<string>();
  const inGroup = new Map<string, number>();
  const room = (tool: CatalogTool) => { const key = group(tool); return key === undefined || (inGroup.get(key) ?? 0) < PLANNER_TOOLS_PER_CONNECTION_CATEGORY; };
  const keep = (tool: CatalogTool) => { kept.add(tool.id); const key = group(tool); if (key !== undefined) inGroup.set(key, (inGroup.get(key) ?? 0) + 1); };
  const full = () => kept.size >= PLANNER_TOOL_LIMIT;
  for (const agent of catalog.agents) {
    const own = ranked.filter(tool => tool.agentIds.includes(agent.id));
    let held = own.filter(tool => kept.has(tool.id)).length;
    for (const strict of [true, false]) for (const tool of own) {
      if (held >= PLANNER_TOOLS_PER_AGENT || full()) break;
      if (!kept.has(tool.id) && (!strict || room(tool))) { keep(tool); held++; }
    }
  }
  for (const { source } of catalog.gridlock?.sources ?? []) {
    const collecting = ranked.filter(tool => tool.sources?.includes(source));
    if (full() || !collecting.length || collecting.some(tool => kept.has(tool.id))) continue;
    const ordered = [...collecting.filter(tool => tool.reach !== 'broad'), ...collecting.filter(tool => tool.reach === 'broad')];
    keep(ordered.find(room) ?? ordered[0]);
  }
  for (const tool of ranked) {
    if (full()) break;
    if (!kept.has(tool.id) && room(tool)) keep(tool);
  }
  const tools = ranked.filter(tool => kept.has(tool.id));
  const note = `Planner tool list: ${tools.length} of ${total} connected tools, ${routed ? "in GRIDLOCK's order" : "ranked by how many of the mission's words each tool's name and purpose share"}, account and status tools last, with at most ${PLANNER_TOOLS_PER_CONNECTION_CATEGORY} from one connection in one category, at least ${PLANNER_TOOLS_PER_AGENT} for each agent and one for each selected source. The other ${total - tools.length} still count when the plan is checked and when a tool falls back.`;
  const agents = catalog.agents.map(agent => ({ ...agent, toolIds: agent.toolIds.filter(id => kept.has(id)) }));
  return catalog.gridlock
    ? { ...catalog, tools, agents, gridlock: { ...catalog.gridlock, notes: [...catalog.gridlock.notes, note] } }
    : { ...catalog, tools, agents, toolListNote: note };
}
