/**
 * Runs GRIDLOCK's doctrinal routing simulation and prints the diagnostic matrix.
 *
 *   pnpm gridlock:simulate               the Mission Tool Map snapshot plus the simulation's proxy mock rows
 *   pnpm gridlock:simulate --no-proxies  the snapshot alone: the app's providers and the registry's planned servers
 *   pnpm gridlock:simulate --live        the live Teable table (needs TEABLE_API_URL and TEABLE_APP_TOKEN)
 */
import { memoryToolMap, type CategoryToolRow, type MissionToolMapReader } from '../lib/tracegrid/gridlock/binding';
import { abstractMcpCategories } from '../lib/tracegrid/gridlock/categories';
import { markdownMatrix, PROXY_KEYS, runSimulation, snapshotToolMap, type CaseOutcome } from '../lib/tracegrid/gridlock/simulation';

const TARGET = 0.9;
const activation = (outcomes: CaseOutcome[]) => {
  const count = (value: string) => outcomes.filter(outcome => !outcome.failures.length && outcome.binding.status === value).length;
  return { pass: count('PASS'), partial: count('PARTIAL'), fail: outcomes.length - count('PASS') - count('PARTIAL') };
};
const percent = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;

async function main() {
  const live = process.argv.includes('--live');
  const proxies = !live && !process.argv.includes('--no-proxies');
  let reader: MissionToolMapReader;
  let map: CategoryToolRow[];
  let source: string;
  if (live) {
    const { teableToolMapReader } = await import('../lib/tracegrid/tool-map');
    reader = teableToolMapReader;
    map = await reader.rowsForCategories(abstractMcpCategories);
    source = 'live Teable Mission Tool Map';
  } else {
    map = snapshotToolMap({ proxies });
    reader = memoryToolMap(map);
    source = `Mission Tool Map snapshot built from data/routing/app-providers.json and the MCP registry${proxies ? `, plus ${PROXY_KEYS.size} proxy mock rows from lib/tracegrid/gridlock/simulation-proxies.json` : ''}`;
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
  if (proxies) {
    const real = snapshotToolMap();
    const without = activation(await runSimulation(memoryToolMap(real), real));
    console.log(`\nWithout the proxy mock rows: ${without.pass} PASS, ${without.partial} PARTIAL, ${without.fail} FAIL. The proxies are simulation-only and never written to the table.`);
  }
  const met = routed / outcomes.length >= TARGET && active.pass / outcomes.length >= TARGET;
  console.log(`\nTarget (${percent(TARGET, 1)} of paths routed and fully activated): routing ${percent(routed, outcomes.length)}, activation ${percent(active.pass, outcomes.length)}: ${met ? 'met' : 'not met'}.`);
  if (routed !== outcomes.length) process.exitCode = 1;
}

void main();
