import 'server-only';
import { readSourceReference, referenceForMission, referenceSlice, activeReferenceCategories } from './command-source-reference';
import type { SourceReference } from './command-source-catalog';
import { cachedReferenceRead } from './reference-cache';

const savedReference = cachedReferenceRead(readSourceReference);

export type MissionSourceScope = {
  phase: string;
  missionText: string;
  objective?: string;
  task: string;
  sourceScope?: { mode?: string; sources?: readonly string[] } | null;
};

const phases = new Set(['plan', 'plan-review', 'arguments', 'validate', 'consolidate', 'analyze', 'report']);

export type MissionSourceReference = Pick<SourceReference, 'key' | 'command' | 'country' | 'category' | 'side' | 'name' | 'url' | 'note'> & {
  scrubStatus: string;
  lastScrub: string;
  use: string;
};

const use = 'Open directory of known public outlets and official pages for the named country and the U.S. equivalents. It is not the Rival Ads monitor list. Search the relevant category, including outlets beyond this short lead list. A row is a lead until the page is collected and reviewed. Newly uncovered public outlets should be collected so they can be added.';

export async function missionSourceReference(scope: MissionSourceScope, readRows: typeof readSourceReference = savedReference): Promise<{ sourceReference?: MissionSourceReference[]; sourceReferenceStatus?: 'available' | 'catalog' }> {
  if (!phases.has(scope.phase)) return {};
  const text = `${scope.missionText}\n${scope.objective ?? ''}\n${scope.task}`;
  const wanted = referenceSlice(referenceForMission(text, activeReferenceCategories(scope.sourceScope)));
  if (!wanted.length) return {};
  try {
    const saved = await readRows();
    const byKey = new Map(saved.map(row => [row.key, row]));
    return {
      sourceReferenceStatus: 'available',
      sourceReference: wanted.map(item => {
        const row = byKey.get(item.key);
        return { key: item.key, command: item.command, country: item.country, category: item.category, side: item.side, name: item.name, url: item.url, note: item.note, scrubStatus: row?.scrubStatus || 'unchecked', lastScrub: row?.lastScrub || '', use };
      }),
    };
  } catch {
    return {
      sourceReferenceStatus: 'catalog',
      sourceReference: wanted.map(item => ({ key: item.key, command: item.command, country: item.country, category: item.category, side: item.side, name: item.name, url: item.url, note: item.note, scrubStatus: 'unchecked', lastScrub: '', use })),
    };
  }
}
