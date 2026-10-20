import { COMBATANT_MEDIA } from '@/lib/tracegrid/combatant-media';
import { buildCocomTree } from '@/lib/tracegrid/narrative-analysis/theaters';
import { NarrativeAnalysisWorkspace } from './NarrativeAnalysisWorkspace';

export const dynamic = 'force-dynamic';

// Stable reference timestamp for representative date math, resolved once at module
// load so server render and client hydration agree. Live ingestion supplies real
// dates at the integration point.
const AS_OF = Date.now();

// Narrative Analysis — the Analyst Workspace engine that took over the nav slot
// and layout real estate previously held by the Writing Studio link. The server
// derives the COCOM → country → outlet tree from the approved monitored outlets
// and hands it, with a stable `asOf` timestamp, to the client workspace. No
// mission/workspace state is mounted here; the tool is self-contained.
export default function NarrativeAnalysisPage() {
  const cocoms = buildCocomTree(COMBATANT_MEDIA);
  return <NarrativeAnalysisWorkspace cocoms={cocoms} asOf={AS_OF} />;
}
