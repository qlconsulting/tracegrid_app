/**
 * Runs GRIDLOCK's doctrinal routing simulation and prints the diagnostic matrix.
 *
 *   pnpm gridlock:simulate           against the Mission Tool Map as the sync writes it for the app's providers
 *   pnpm gridlock:simulate --live    against the live Teable table (needs TEABLE_API_URL and TEABLE_APP_TOKEN)
 */
import { memoryToolMap, type CategoryToolRow, type MissionToolMapReader } from '../lib/tracegrid/gridlock/binding';
import { abstractMcpCategories } from '../lib/tracegrid/gridlock/categories';
import { markdownMatrix, runSimulation, snapshotToolMap } from '../lib/tracegrid/gridlock/simulation';

async function main() {
  let reader: MissionToolMapReader;
  let map: CategoryToolRow[];
  let source: string;
  if (process.argv.includes('--live')) {
    const { teableToolMapReader } = await import('../lib/tracegrid/tool-map');
    reader = teableToolMapReader;
    map = await reader.rowsForCategories(abstractMcpCategories);
    source = 'live Teable Mission Tool Map';
  } else {
    map = snapshotToolMap();
    reader = memoryToolMap(map);
    source = 'Mission Tool Map snapshot built from data/routing/app-providers.json and the MCP registry';
  }
  const outcomes = await runSimulation(reader, map);
  const passed = outcomes.filter(outcome => !outcome.failures.length).length;
  const status = (value: string) => outcomes.filter(outcome => !outcome.failures.length && outcome.binding.status === value).length;
  console.log(`# GRIDLOCK doctrinal routing simulation\n\nSource: ${source} (${map.length} rows, ${map.filter(row => row.renderable).length} active).\n`);
  console.log(markdownMatrix(outcomes));
  console.log(`\nRouting: ${passed}/${outcomes.length} cases inferred the expected doctrinal capability and Abstract_MCP_Category and referenced rows in the Mission Tool Map.`);
  console.log(`Tool activation: ${status('PASS')} PASS (every category bound connected tools), ${status('PARTIAL')} PARTIAL, ${status('FAIL')} FAIL (the only category has no connected server).`);
  for (const outcome of outcomes.filter(item => item.failures.length)) console.log(`- Case ${outcome.case.id}: ${outcome.failures.join('; ')}`);
  const gaps = [...new Set(outcomes.flatMap(outcome => outcome.binding.categories.filter(entry => !entry.active.length).map(entry => entry.category)))];
  if (gaps.length) console.log(`\nCategories with no connected server yet (planned rows only): ${gaps.join(', ')}.`);
  if (passed !== outcomes.length) process.exitCode = 1;
}

void main();
