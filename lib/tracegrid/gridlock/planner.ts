import { sourceIds, type SourceId } from '../source-governance';
import { abstractMcpCategories, type AbstractMcpCategory } from './categories';
import { bindTools, housekeeping, type CategoryToolRow, type MissionToolMapReader, type ToolBinding } from './binding';
import { candidateCategories, coverageCategories, resolveIntakeWithHistory, type GatewayResult, type IntakeState, type ProfileRow, type WorkspaceMission } from './gateway';
import { semanticFailure, semanticLookup } from './semantic';
import { SOURCE_LABELS, unassignableSource, type SourceReach } from './source-scope';

/** A Mission Tool Map row the planner may assign, with the rank of its category in this mission's routing and the inputs it collects. */
export type PlanningMapRow = { toolId: string; agentIds: string[]; capability: string; category: AbstractMcpCategory; rank: number; sources?: SourceId[]; reach?: SourceReach };

/** For one selected Source Scope input: how many connected tools collect it directly and broadly, and the planned servers that would. */
export type SourceRouting = { source: SourceId; label: string; direct: number; broad: number; planned: string[] };

export type GridlockRouting = {
  status: ToolBinding['status'];
  source: string;
  categories: { category: AbstractMcpCategory; priority: 'primary' | 'secondary' | 'candidate' | 'coverage'; reasons: string[]; active: number; planned: string[] }[];
  /** Present only when the intake selected Source Scope inputs TraceGrid collects. */
  sources?: SourceRouting[];
  excluded: GatewayResult['excluded'];
  notes: string[];
  /** How many tools GRIDLOCK routed. 0: the mission has no usable collection tool, and routingGaps says so. */
  routed?: number;
};
export type MissionRouting = { rows: PlanningMapRow[]; gridlock: GridlockRouting };

const planningRow = (row: CategoryToolRow, rank: number): PlanningMapRow =>
  ({ toolId: row.toolId, agentIds: [...row.agentIds], capability: row.capability ?? row.name, category: row.category, rank, ...(row.sources ? { sources: [...row.sources] } : {}), ...(row.reach ? { reach: row.reach } : {}) });
const active = (row: CategoryToolRow) => row.renderable && row.agentIds.length > 0;

/** The selected inputs TraceGrid collects, in Source Scope order. Private channels are left to the unassigned-source gap. */
export function selectedSources(intake: Pick<IntakeState, 'ui_source_scope'>): SourceId[] {
  const selected = new Set(intake.ui_source_scope ?? []);
  return sourceIds.filter(id => selected.has(id) && !unassignableSource(id));
}

/**
 * Source Scope binding: every connected row that lists a selected input, so each input reaches the planner with the tools
 * that collect it even when its category was not resolved. Direct tools rank before broad ones.
 */
function sourceBinding(rows: readonly CategoryToolRow[], selected: readonly SourceId[]) {
  const entries: SourceRouting[] = selected.map(source => {
    const listing = rows.filter(row => row.sources?.includes(source));
    const usable = listing.filter(active);
    return { source, label: SOURCE_LABELS[source], direct: usable.filter(row => row.reach !== 'broad').length, broad: usable.filter(row => row.reach === 'broad').length, planned: [...new Set(listing.filter(row => !row.renderable).map(row => row.provider))] };
  });
  const bound = rows.filter(row => active(row) && selected.some(source => row.sources?.includes(source)))
    .sort((left, right) => Number(left.reach === 'broad') - Number(right.reach === 'broad'));
  return { entries, bound };
}

/** Layer 2's view of the Mission Tool Map: each tool's name and each server's capability text, under the row's category. */
export function mapProfiles(rows: readonly CategoryToolRow[]): ProfileRow[] {
  return rows.flatMap(row => [{ category: row.category, text: row.name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_:]+/g, ' ') }, ...(row.capability ? [{ category: row.category, text: row.capability }] : [])]);
}

/**
 * The planner's tools for one mission: GRIDLOCK resolves the intake (and, for shorthand, the workspace history) into
 * Abstract MCP Categories, then reads the Mission Tool Map by those categories. Only rows found that way reach the
 * planner. When a resolved category has no connected server, the doctrine's covering discipline is bound as well.
 */
export async function routeMission(intake: IntakeState, history: readonly WorkspaceMission[], reader: MissionToolMapReader, source: string): Promise<MissionRouting> {
  const everything = await reader.rowsForCategories(abstractMcpCategories);
  const semantic = await semanticLookup([intake.raw_text_prompt, ...history.map(mission => mission.raw_text_prompt)]);
  const result = resolveIntakeWithHistory(intake, history, { profiles: mapProfiles(everything), semantic });
  const notes = semantic ? result.notes : [...result.notes, `The semantic model was unavailable (${semanticFailure() || 'not loaded'}), so Layer 2 used lexical similarity.`];
  const selected = selectedSources(intake);
  const bySource = sourceBinding(everything, selected);
  const sources = selected.length ? { sources: bySource.entries } : {};
  // A missing category authorizes no tool: when nothing resolves, only the Source Scope inputs the owner selected route the tools
  // that collect them, as they do beside bound categories. A housekeeping tool (credits, health, status) never comes in this way, and
  // the text's exclusions stay in the routing record.
  const scoped = () => {
    const kept = new Set<string>();
    return bySource.bound.filter(row => !housekeeping(row.key) && !kept.has(row.toolId) && Boolean(kept.add(row.toolId)))
      .map(row => planningRow(row, Number(row.reach === 'broad')));
  };
  if (!result.categories.length) {
    const rows = scoped();
    // (Saying so when the owner's selection keeps a tool in a category the text excluded.)
    const kept = rows.some(row => result.excluded.some(entry => entry.category === row.category)) ? ', including some in a category the text excluded' : '';
    return { rows, gridlock: { status: 'FAIL', source, categories: [], ...sources, excluded: result.excluded, routed: rows.length,
      notes: [...notes, rows.length ? `GRIDLOCK resolved no category, so it routed only the tools of the Source Scope inputs the owner selected${kept}.`
        : 'GRIDLOCK resolved no category, so it routed no tool.'] } };
  }
  const binding = await bindTools(result, reader);
  // A category counts as served only when a connected tool collects for it. One served only by housekeeping tools ("check crawl
  // status") reports no active tool, shows as a gap and brings in coverage; a served category counts all its active tools.
  const served = (rows: readonly CategoryToolRow[]) => rows.some(row => !housekeeping(row.key)) ? rows.length : 0;
  const categories: GridlockRouting['categories'] = binding.categories.map(entry => ({
    category: entry.category, priority: entry.priority, reasons: result.categories.find(item => item.category === entry.category)?.reasons ?? [],
    active: served(entry.active), planned: [...new Set(entry.planned.map(row => row.provider))],
  }));
  const bound = [...binding.categories];
  const add = async (wanted: AbstractMcpCategory[], priority: 'candidate' | 'coverage', reason: (category: AbstractMcpCategory) => string) => {
    if (!wanted.length) return;
    const rows = await reader.rowsForCategories(wanted);
    for (const category of wanted) {
      const inCategory = rows.filter(row => row.category === category);
      bound.push({ category, priority: 'secondary', active: inCategory.filter(active), planned: inCategory.filter(row => !row.renderable) });
      categories.push({ category, priority, reasons: [reason(category)], active: served(inCategory.filter(active)), planned: [...new Set(inCategory.filter(row => !row.renderable).map(row => row.provider))] });
    }
  };
  await add(candidateCategories(result), 'candidate', category => `next by text evidence (${result.scores?.find(score => score.category === category)?.final ?? 0})`);
  const uncovered = binding.categories.filter(entry => !served(entry.active)).map(entry => entry.category);
  const excluded = new Set(result.excluded.map(entry => entry.category));
  const cover = uncovered.length ? coverageCategories().filter(category => !excluded.has(category) && !bound.some(entry => entry.category === category)) : [];
  await add(cover, 'coverage', () => `covers ${uncovered.join(', ')}, which ${uncovered.length > 1 ? 'have' : 'has'} no connected server`);
  const seen = new Set<string>();
  const rows = bound.flatMap((entry, rank) => entry.active.filter(row => !seen.has(row.toolId) && seen.add(row.toolId)).map(row => planningRow(row, rank)));
  for (const row of bySource.bound) if (!seen.has(row.toolId) && seen.add(row.toolId)) rows.push(planningRow(row, bound.length + Number(row.reach === 'broad')));
  // A housekeeping tool collects nothing ("check crawl status"), so a binding of those alone counts as nothing usable.
  const collecting = [...bound.flatMap(entry => entry.active), ...bySource.bound].some(row => !housekeeping(row.key));
  if (!rows.length || !collecting) {
    // Nothing that collects in the resolved categories, the candidates, coverage or Source Scope: no tool is routed, housekeeping
    // tools included, and the routing says so rather than offering the rest of the map.
    return { rows: [], gridlock: { status: 'FAIL', source, categories, ...sources, excluded: result.excluded, routed: 0,
      notes: [...notes, 'GRIDLOCK found no connected tool that collects for what it resolved, so it routed no tool.'] } };
  }
  // Rows from the candidates, coverage or Source Scope are usable tools, so a binding that found none in the resolved categories
  // is PARTIAL, not FAIL, once they are bound.
  return { rows, gridlock: { status: binding.status === 'FAIL' || (binding.status === 'PASS' && uncovered.length) ? 'PARTIAL' : binding.status, source, categories, ...sources,
    excluded: result.excluded, routed: rows.length, notes } };
}

/**
 * Owner-visible gaps: a mission GRIDLOCK routed no tool for, resolved categories whose servers are not connected, and selected
 * inputs no connected tool collects.
 */
export function routingGaps(gridlock: GridlockRouting): string[] {
  const none = gridlock.routed === 0 ? [gridlock.categories.length
    ? 'GRIDLOCK routed no tool: no connected tool collects for what this mission asks. Until one is connected, the mission has no usable collection tool.'
    : 'GRIDLOCK routed no tool: it could not resolve what this mission should collect. Name the sources or subjects to collect, or select Source Scope inputs.'] : [];
  const categories = gridlock.categories.filter(entry => (entry.priority === 'primary' || entry.priority === 'secondary') && !entry.active).map(entry =>
    `GRIDLOCK resolved ${entry.category}, but no connected server serves it${entry.planned.length ? ` (planned: ${entry.planned.slice(0, 4).join(', ')})` : ''}.${gridlock.categories.some(item => item.priority === 'coverage' && item.active > 0) ? ' Open-source collection covers it until one is connected.' : ''}`);
  const uncollected = (gridlock.sources ?? []).filter(entry => !entry.direct && !entry.broad);
  const sources = uncollected.length
    ? [`GRIDLOCK found no connected tool in the Mission Tool Map that collects ${uncollected.map(entry => `${entry.label}${entry.planned.length ? ` (planned: ${entry.planned.slice(0, 3).join(', ')})` : ''}`).join(', ')}.`.slice(0, 2000)]
    : [];
  return [...none, ...categories, ...sources];
}
