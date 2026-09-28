/**
 * Migrates the live Mission Tool Map: adds Abstract_MCP_Category, backfills every row from the taxonomy map, then makes the
 * field mandatory. Needs TEABLE_API_URL, TEABLE_APP_TOKEN and TEABLE_BASE_ID with permission to create fields.
 *
 *   pnpm gridlock:migrate-tool-map
 */
import { INDEX_STEP } from '../lib/tracegrid/gridlock/migration';
import { migrateMissionToolMapCategories } from '../lib/tracegrid/tool-map';

async function main() {
  const { field, updated, required } = await migrateMissionToolMapCategories();
  console.log(`Abstract_MCP_Category ${field.created ? 'created' : 'already present'}; ${updated} rows backfilled; mandatory: ${required}.`);
  console.log(`Next: ${INDEX_STEP}`);
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
