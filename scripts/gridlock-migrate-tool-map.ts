/**
 * Migrates the live Mission Tool Map: adds Abstract_MCP_Category, fills every row that has none from the taxonomy map,
 * then makes the field mandatory. Needs a Teable token with permission to create fields: TEABLE_APP_TOKEN, or TEABLE_TOKEN.
 * TEABLE_API_URL defaults to https://app.teable.ai.
 *
 *   pnpm gridlock:migrate-tool-map                    create, fill and require
 *   pnpm gridlock:migrate-tool-map --defer-required   create and fill; the first sync after deploying this code requires it
 *   pnpm gridlock:migrate-tool-map --recategorize     also replace categories already set in the table
 */
import { INDEX_STEP } from '../lib/tracegrid/gridlock/migration';

process.env.TEABLE_APP_TOKEN ||= process.env.TEABLE_TOKEN;
process.env.TEABLE_API_URL ||= 'https://app.teable.ai';

async function main() {
  const { migrateMissionToolMapCategories } = await import('../lib/tracegrid/tool-map');
  const result = await migrateMissionToolMapCategories({ deferRequired: process.argv.includes('--defer-required'), recategorize: process.argv.includes('--recategorize') });
  console.log(`Teable: ${new URL(process.env.TEABLE_API_URL!).host}`);
  console.log(`Abstract_MCP_Category ${result.field.created ? 'created' : 'already present'}. ${result.rows} rows: ${result.filled} filled, ${result.kept} kept as set in the table.`);
  console.log(`Categories: ${Object.entries(result.categories).map(([category, count]) => `${category} ${count}`).join(', ')}.`);
  console.log(result.required ? 'The field is mandatory.' : 'The field stays optional until the first Mission Tool Map sync after this code is deployed makes it mandatory.');
  console.log(`Next: ${INDEX_STEP}`);
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
