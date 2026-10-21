/**
 * Migrates the live Mission Tool Map: adds Abstract_MCP_Category, Source_Scope and Source_Reach, removes later copies of a
 * key, inserts each native tool row the table lacks, fills every row that has no category or no Source Scope, makes the
 * category NOT NULL, then re-reads the table to confirm it. Needs a Teable token with permission to create fields:
 * TEABLE_APP_TOKEN, or TEABLE_TOKEN. TEABLE_API_URL defaults to https://app.teable.ai.
 *
 *   pnpm gridlock:migrate-tool-map                    create, fill and require (run once this code is deployed)
 *   pnpm gridlock:migrate-tool-map --defer-required   create and fill only, while an older deployment still writes rows
 *   pnpm gridlock:migrate-tool-map --recategorize     also replace categories already set in the table
 *   pnpm gridlock:migrate-tool-map --remap-sources    also replace Source Scope values already set in the table
 *   pnpm gridlock:migrate-tool-map --sync             then rewrite every row from the runtime journal's current connections
 */
import { INDEX_STEP } from '../lib/tracegrid/gridlock/migration';
import { SOURCE_LABELS } from '../lib/tracegrid/gridlock/source-scope';
import type { SourceId } from '../lib/tracegrid/source-governance';

process.env.TEABLE_APP_TOKEN ||= process.env.TEABLE_TOKEN;
process.env.TEABLE_API_URL ||= 'https://app.teable.ai';

async function main() {
  const { migrateMissionToolMapCategories, syncMissionToolMap, toolMapCategoryReadiness } = await import('../lib/tracegrid/tool-map');
  const deferRequired = process.argv.includes('--defer-required');
  const result = await migrateMissionToolMapCategories({ deferRequired, recategorize: process.argv.includes('--recategorize'), remapSources: process.argv.includes('--remap-sources') });
  console.log(`Teable: ${new URL(process.env.TEABLE_API_URL!).host}`);
  console.log(`Abstract_MCP_Category ${result.field.created ? 'created' : 'already present'}. Source_Scope and Source_Reach ${result.sources.field.created ? 'created' : 'already present'}. Native rows inserted: ${result.seeded.join(', ') || 'none, all present'}.`);
  console.log(`${result.duplicates} repeated rows removed. ${result.rows} rows: categories ${result.filled} filled, ${result.kept} kept; Source Scope ${result.sources.filled} filled, ${result.sources.kept} kept.`);
  console.log(`Categories: ${Object.entries(result.categories).map(([category, count]) => `${category} ${count}`).join(', ')}.`);
  if (process.argv.includes('--sync')) {
    const { sqlQuery } = await import('../lib/teable');
    const { TRACEGRID_BASE_ID } = await import('../lib/tracegrid/access-policy');
    const { createJournalRecords } = await import('../lib/tracegrid/runtime/journal-records');
    const journal = createJournalRecords({ query: sql => sqlQuery(TRACEGRID_BASE_ID, sql), create: async () => { throw new Error('The migration reads the runtime journal and never writes it.'); } });
    const head = JSON.parse(await journal.head()) as { version?: number; state: Parameters<typeof syncMissionToolMap>[0] };
    const rows = await syncMissionToolMap(head.state, { requireCategory: !deferRequired });
    console.log(`Synced ${rows.length} rows from runtime journal revision ${head.version ?? 'unknown'}: ${rows.filter(row => row.renderable).length} renderable, ${rows.filter(row => row.sourceScope?.length).length} collecting a Source Scope input.`);
  }
  const readiness = await toolMapCategoryReadiness();
  const inputs = Object.entries(readiness.sources.inputs) as [SourceId, number][];
  console.log(`Source Scope: ${inputs.map(([source, count]) => `${SOURCE_LABELS[source]} ${count}`).join(', ') || 'no row lists an input yet'}.`);
  if (!readiness.ready || readiness.field.required !== result.required) {
    for (const problem of readiness.problems) console.error(`- ${problem}`);
    if (readiness.field.required !== result.required) console.error(`- The field is ${readiness.field.required ? 'NOT NULL' : 'still optional'}.`);
    process.exitCode = 1;
    return;
  }
  console.log(readiness.field.required
    ? `Confirmed: every row has a category and Abstract_MCP_Category is NOT NULL.`
    : 'Confirmed: every row has a category. The field stays optional until the first Mission Tool Map sync after this code is deployed makes it NOT NULL.');
  console.log(`Next: ${INDEX_STEP}`);
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
