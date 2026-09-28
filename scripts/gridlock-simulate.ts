/**
 * Runs GRIDLOCK's doctrinal routing simulation and prints the diagnostic matrix.
 *
 *   pnpm gridlock:simulate                    the Mission Tool Map as the app's providers and the registry leave it
 *   pnpm gridlock:simulate --connect-catalog  also with the reviewed tools of catalog servers not connected yet
 *   pnpm gridlock:simulate --live             the live Teable table (needs TEABLE_API_URL and TEABLE_APP_TOKEN)
 */
import { memoryToolMap, type CategoryToolRow, type MissionToolMapReader } from '../lib/tracegrid/gridlock/binding';
import { abstractMcpCategories } from '../lib/tracegrid/gridlock/categories';
import { CATALOG_KEYS, markdownMatrix, runSimulation, snapshotToolMap, type CaseOutcome } from '../lib/tracegrid/gridlock/simulation';

const TARGET = 0.9;
const activation = (outcomes: CaseOutcome[]) => {
  const count = (value: string) => outcomes.filter(outcome => !outcome.failures.length && outcome.binding.status === value).length;
  return { pass: count('PASS'), partial: count('PARTIAL'), fail: outcomes.length - count('PASS') - count('PARTIAL') };
};
const percent = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;
const catalogServers = [...new Set([...CATALOG_KEYS].map(key => key.slice('provider_'.length).split(':')[0]))];

async function main() {
  const live = process.argv.includes('--live');
  const connectCatalog = !live && process.argv.includes('--connect-catalog');
  let reader: MissionToolMapReader;
  let map: CategoryToolRow[];
  let source: string;
  if (live) {
    const { teableToolMapReader } = await import('../lib/tracegrid/tool-map');
    reader = teableToolMapReader;
    map = await reader.rowsForCategories(abstractMcpCategories);
    source = 'live Teable Mission Tool Map';
  } else {
    map = snapshotToolMap({ connectCatalog });
    reader = memoryToolMap(map);
    source = `Mission Tool Map snapshot built from data/routing/app-providers.json and the MCP registry${connectCatalog ? `, with the reviewed tools of ${catalogServers.join(', ')} as if connected` : ''}`;
  }
  const outcomes = await runSimulation(reader, map);
  const routed = outcomes.filter(outcome => !outcome.failures.length).length;
  const active = activation(outcomes);
  console.log(`# GRIDLOCK doctrinal routing simulation\n\nSource: ${source} (${map.length} rows, ${map.filter(row => row.renderable).length} active).\n`);
  console.log(markdownMatrix(outcomes));
  console.log(`\nRouting: ${routed}/${outcomes.length} cases inferred the expected doctrinal capability and Abstract_MCP_Category and referenced rows in the Mission Tool Map.`);
  console.log(`Tool activation: ${active.pass} PASS (every category bound connected tools), ${active.partial} PARTIAL, ${active.fail} FAIL.`);
  for (const outcome of outcomes.filter(item => item.failures.length)) console.log(`- Case ${outcome.case.id}: ${outcome.failures.join('; ')}`);
  const gaps = [...new Set(outcomes.flatMap(outcome => outcome.binding.categories.filter(entry => !entry.active.length).map(entry => entry.category)))];
  if (gaps.length) console.log(`\nCategories with no connected server (planned rows only): ${gaps.join(', ')}.`);
  if (!live && !connectCatalog && catalogServers.length) {
    const projected = snapshotToolMap({ connectCatalog: true });
    const once = activation(await runSimulation(memoryToolMap(projected), projected));
    console.log(`\nOnce ${catalogServers.join(', ')} ${catalogServers.length > 1 ? 'are' : 'is'} connected: ${once.pass} PASS, ${once.partial} PARTIAL, ${once.fail} FAIL (--connect-catalog prints that matrix).`);
  }
  const met = routed / outcomes.length >= TARGET && active.pass / outcomes.length >= TARGET;
  console.log(`\nTarget (${percent(TARGET, 1)} of paths routed and fully activated): routing ${percent(routed, outcomes.length)}, activation ${percent(active.pass, outcomes.length)}: ${met ? 'met' : 'not met'}.`);
  if (routed !== outcomes.length) process.exitCode = 1;
}

void main();
