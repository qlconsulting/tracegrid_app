/**
 * Scores GRIDLOCK's category routing on routing benchmarks. Each label's category comes from its registry domain.
 * Layer 2 reads the Mission Tool Map snapshot the simulation uses; --doctrine-only leaves it out.
 *
 *   pnpm gridlock:evaluate                         the committed validation set (data/routing/eval/gold-simulated.jsonl)
 *   pnpm gridlock:evaluate tuning.jsonl ...        other sets, e.g. the tuning set from `missions(3000, 555)`
 */
import { readFileSync } from 'node:fs';
import { evaluate, scoreTable, type BenchmarkRow } from '../lib/tracegrid/gridlock/evaluation';
import { resolveIntake } from '../lib/tracegrid/gridlock/gateway';
import { mapProfiles } from '../lib/tracegrid/gridlock/planner';
import { snapshotToolMap } from '../lib/tracegrid/gridlock/simulation';

const profiles = process.argv.includes('--doctrine-only') ? undefined : mapProfiles(snapshotToolMap());
const paths = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
for (const path of paths.length ? paths : ['data/routing/eval/gold-simulated.jsonl']) {
  const rows = readFileSync(path, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line) as BenchmarkRow);
  console.log(`${scoreTable(`${path} (${rows.length} intakes${profiles ? '' : ', doctrine only'})`, evaluate(rows, intake => resolveIntake(intake, { profiles })))}\n`);
}
