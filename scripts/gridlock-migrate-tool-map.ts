/**
 * Migrates the live Mission Tool Map: adds Abstract_MCP_Category, inserts each native tool row the table lacks, fills every
 * row that has no category from the taxonomy map, makes the field NOT NULL, then re-reads the table to confirm it. Needs a
 * Teable token with permission to create fields: TEABLE_APP_TOKEN, or TEABLE_TOKEN. TEABLE_API_URL defaults to
 * https://app.teable.ai.
 *
 *   pnpm gridlock:migrate-tool-map                    create, fill and require (run once this code is deployed)
 *   pnpm gridlock:migrate-tool-map --defer-required   create and fill only, while an older deployment still writes rows
 *   pnpm gridlock:migrate-tool-map --recategorize     also replace categories already set in the table
 */
import { INDEX_STEP } from '../lib/tracegrid/gridlock/migration';

process.env.TEABLE_APP_TOKEN ||= process.env.TEABLE_TOKEN;
process.env.TEABLE_API_URL ||= 'https://app.teable.ai';

async function main() {
  const { migrateMissionToolMapCategories, toolMapCategoryReadiness } = await import('../lib/tracegrid/tool-map');
  const deferRequired = process.argv.includes('--defer-required');
  const result = await migrateMissionToolMapCategories({ deferRequired, recategorize: process.argv.includes('--recategorize') });
  console.log(`Teable: ${new URL(process.env.TEABLE_API_URL!).host}`);
  console.log(`Abstract_MCP_Category ${result.field.created ? 'created' : 'already present'}. Native rows inserted: ${result.seeded.join(', ') || 'none, all present'}.`);
  console.log(`${result.rows} rows: ${result.filled} filled, ${result.kept} kept as set in the table.`);
  console.log(`Categories: ${Object.entries(result.categories).map(([category, count]) => `${category} ${count}`).join(', ')}.`);
  const readiness = await toolMapCategoryReadiness();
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
