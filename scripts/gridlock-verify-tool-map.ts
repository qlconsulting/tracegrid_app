/**
 * Read-only deployment check of the live Mission Tool Map's Abstract_MCP_Category field. Needs a Teable token that may read
 * the table: TEABLE_APP_TOKEN, or TEABLE_TOKEN. TEABLE_API_URL defaults to https://app.teable.ai.
 *
 *   pnpm gridlock:verify-tool-map
 */
process.env.TEABLE_APP_TOKEN ||= process.env.TEABLE_TOKEN;
process.env.TEABLE_API_URL ||= 'https://app.teable.ai';

async function main() {
  const { toolMapCategoryReadiness } = await import('../lib/tracegrid/tool-map');
  const readiness = await toolMapCategoryReadiness();
  const { field } = readiness;
  console.log(`Abstract_MCP_Category: ${field.present ? `${field.id}, ${field.type}, ${field.choices.length} choices, new options ${field.preventAutoNewOptions ? 'refused' : 'allowed'}, ${field.required ? 'NOT NULL' : 'optional'}` : 'missing'}.`);
  console.log(`Rows: ${readiness.rows}, ${readiness.missing} without a category. ${Object.entries(readiness.categories).map(([category, count]) => `${category} ${count}`).join(', ')}.`);
  if (!readiness.ready) {
    for (const problem of readiness.problems) console.log(`- ${problem}`);
    process.exitCode = 1;
    return;
  }
  console.log(field.required
    ? 'Ready: the field is already NOT NULL.'
    : 'Ready: every row has a category, so the first Mission Tool Map sync after deployment can make the field NOT NULL.');
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
