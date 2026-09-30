import type { SourceId } from '../source-governance';
import type { AbstractMcpCategory } from './categories';
import type { GatewayResult } from './gateway';
import type { SourceReach } from './source-scope';

/**
 * A Mission Tool Map row as GRIDLOCK sees it: a tool, its category, and the Source Scope inputs it collects. Renderable
 * rows are connected and usable.
 */
export type CategoryToolRow = {
  key: string; toolId: string; name: string; provider: string; category: AbstractMcpCategory; renderable: boolean; agentIds: string[]; capability?: string;
  sources?: SourceId[]; reach?: SourceReach;
};

/** Reads the Mission Tool Map by category. GRIDLOCK finds tools only this way, so servers can change without a code edit. */
export interface MissionToolMapReader {
  rowsForCategories(categories: readonly AbstractMcpCategory[]): Promise<CategoryToolRow[]>;
}

export type CategoryBinding = {
  category: AbstractMcpCategory; priority: 'primary' | 'secondary'; active: CategoryToolRow[]; planned: CategoryToolRow[];
};
export type ToolBinding = {
  categories: CategoryBinding[];
  toolIds: string[];
  /** PASS: every category has a connected tool. PARTIAL: some only have planned servers. FAIL: nothing usable was found. */
  status: 'PASS' | 'PARTIAL' | 'FAIL';
};

// Account and health tools stay bound but are listed after the tools that collect.
const HOUSEKEEPING = /(^|[_:\s-])(health|ping|abort|cancel|delete|remove|account|billing|usage|credit|quota|status|feedback|login|logout)/i;
export const housekeeping = (name: string) => HOUSEKEEPING.test(name);
const byUsefulness = (left: CategoryToolRow, right: CategoryToolRow) =>
  Number(housekeeping(left.key)) - Number(housekeeping(right.key)) || left.key.localeCompare(right.key);

export async function bindTools(result: GatewayResult, reader: MissionToolMapReader): Promise<ToolBinding> {
  const wanted = result.categories.map(item => item.category);
  if (!wanted.length) return { categories: [], toolIds: [], status: 'FAIL' };
  const rows = await reader.rowsForCategories(wanted);
  const categories = result.categories.map(item => {
    const inCategory = rows.filter(row => row.category === item.category).sort(byUsefulness);
    return { category: item.category, priority: item.priority, active: inCategory.filter(row => row.renderable && row.agentIds.length), planned: inCategory.filter(row => !row.renderable) };
  });
  const toolIds = [...new Set(categories.flatMap(item => item.active.map(row => row.toolId)))];
  const everyActive = categories.every(item => item.active.length);
  const everyListed = categories.every(item => item.active.length || item.planned.length);
  return { categories, toolIds, status: everyActive ? 'PASS' : toolIds.length && everyListed ? 'PARTIAL' : 'FAIL' };
}

/** An in-memory Mission Tool Map, for tests and for runs without Teable. */
export function memoryToolMap(rows: CategoryToolRow[]): MissionToolMapReader {
  return { rowsForCategories: async categories => rows.filter(row => categories.includes(row.category)) };
}
