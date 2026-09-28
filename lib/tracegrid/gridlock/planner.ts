import { abstractMcpCategories, type AbstractMcpCategory } from './categories';
import { bindTools, type CategoryToolRow, type MissionToolMapReader, type ToolBinding } from './binding';
import { candidateCategories, coverageCategories, resolveIntakeWithHistory, type GatewayResult, type IntakeState, type ProfileRow, type WorkspaceMission } from './gateway';
import { semanticFailure, semanticLookup } from './semantic';

/** A Mission Tool Map row the planner may assign, with the rank of its category in this mission's routing. */
export type PlanningMapRow = { toolId: string; agentIds: string[]; capability: string; category: AbstractMcpCategory; rank: number };

export type GridlockRouting = {
  status: ToolBinding['status'];
  source: string;
  categories: { category: AbstractMcpCategory; priority: 'primary' | 'secondary' | 'candidate' | 'coverage'; reasons: string[]; active: number; planned: string[] }[];
  excluded: GatewayResult['excluded'];
  notes: string[];
};
export type MissionRouting = { rows: PlanningMapRow[]; gridlock: GridlockRouting };

const planningRow = (row: CategoryToolRow, rank: number): PlanningMapRow =>
  ({ toolId: row.toolId, agentIds: [...row.agentIds], capability: row.capability ?? row.name, category: row.category, rank });
const active = (row: CategoryToolRow) => row.renderable && row.agentIds.length > 0;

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
  if (!result.categories.length) {
    const rows = everything.filter(active).map(row => planningRow(row, 0));
    return { rows, gridlock: { status: 'FAIL', source, categories: [], excluded: result.excluded, notes: [...notes, 'GRIDLOCK resolved no category, so every connected tool in the Mission Tool Map stays available.'] } };
  }
  const binding = await bindTools(result, reader);
  const categories: GridlockRouting['categories'] = binding.categories.map(entry => ({
    category: entry.category, priority: entry.priority, reasons: result.categories.find(item => item.category === entry.category)?.reasons ?? [],
    active: entry.active.length, planned: [...new Set(entry.planned.map(row => row.provider))],
  }));
  const bound = [...binding.categories];
  const add = async (wanted: AbstractMcpCategory[], priority: 'candidate' | 'coverage', reason: (category: AbstractMcpCategory) => string) => {
    if (!wanted.length) return;
    const rows = await reader.rowsForCategories(wanted);
    for (const category of wanted) {
      const inCategory = rows.filter(row => row.category === category);
      bound.push({ category, priority: 'secondary', active: inCategory.filter(active), planned: inCategory.filter(row => !row.renderable) });
      categories.push({ category, priority, reasons: [reason(category)], active: inCategory.filter(active).length, planned: [...new Set(inCategory.filter(row => !row.renderable).map(row => row.provider))] });
    }
  };
  await add(candidateCategories(result), 'candidate', category => `next by text evidence (${result.scores?.find(score => score.category === category)?.final ?? 0})`);
  const uncovered = binding.categories.filter(entry => !entry.active.length).map(entry => entry.category);
  const excluded = new Set(result.excluded.map(entry => entry.category));
  const cover = uncovered.length ? coverageCategories().filter(category => !excluded.has(category) && !bound.some(entry => entry.category === category)) : [];
  await add(cover, 'coverage', () => `covers ${uncovered.join(', ')}, which ${uncovered.length > 1 ? 'have' : 'has'} no connected server`);
  const seen = new Set<string>();
  const rows = bound.flatMap((entry, rank) => entry.active.filter(row => !seen.has(row.toolId) && seen.add(row.toolId)).map(row => planningRow(row, rank)));
  return { rows, gridlock: { status: binding.status, source, categories, excluded: result.excluded, notes } };
}

/** Owner-visible gaps: resolved categories whose servers are not connected. */
export function routingGaps(gridlock: GridlockRouting): string[] {
  return gridlock.categories.filter(entry => (entry.priority === 'primary' || entry.priority === 'secondary') && !entry.active).map(entry =>
    `GRIDLOCK resolved ${entry.category}, but no connected server serves it${entry.planned.length ? ` (planned: ${entry.planned.slice(0, 4).join(', ')})` : ''}.${gridlock.categories.some(item => item.priority === 'coverage') ? ' Open-source collection covers it until one is connected.' : ''}`);
}
