/**
 * Calibrates Layer 2's vector floor, ceiling and relative margin on a tuning benchmark only. The weights stay 0.5 / 0.3 /
 * 0.2 and the inference threshold 0.15. Prints the best settings by exact primary routing; the validation set is scored
 * separately with `pnpm gridlock:evaluate` after the chosen values are written to doctrinal-capabilities.json.
 *
 *   pnpm gridlock:calibrate tuning.jsonl
 */
import { readFileSync } from 'node:fs';
import spec from '../lib/tracegrid/gridlock/doctrinal-capabilities.json';
import { evaluate, type BenchmarkRow } from '../lib/tracegrid/gridlock/evaluation';
import { resolveIntake } from '../lib/tracegrid/gridlock/gateway';
import { mapProfiles } from '../lib/tracegrid/gridlock/planner';
import { snapshotToolMap } from '../lib/tracegrid/gridlock/simulation';

const path = process.argv[2];
if (!path) throw new Error('Pass the tuning benchmark (JSONL).');
const rows = readFileSync(path, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line) as BenchmarkRow);
const profiles = mapProfiles(snapshotToolMap());
const hybrid = (spec as unknown as { hybrid: { vectorFloor: number; vectorCeiling: number; relative: number } }).hybrid;
const results: { floor: number; ceiling: number; relative: number; exact: number; top: number; covered: number; extra: number }[] = [];
for (const floor of [0, 0.05, 0.1, 0.15, 0.2, 0.3]) {
  for (const ceiling of [0.5, 0.6, 0.8, 1]) {
    if (ceiling <= floor + 0.1) continue;
    for (const relative of [0.8, 0.9, 1]) {
      Object.assign(hybrid, { vectorFloor: floor, vectorCeiling: ceiling, relative });
      const { overall } = evaluate(rows, intake => resolveIntake(intake, { profiles }));
      results.push({ floor, ceiling, relative, exact: overall.exact / overall.rows, top: overall.top / overall.rows, covered: overall.covered / overall.rows, extra: overall.extra / overall.rows });
    }
  }
}
const percent = (value: number) => `${(100 * value).toFixed(1)}%`;
console.log('| floor | ceiling | relative | exact primary | first primary | expected bound | extra per intake |\n|---|---|---|---|---|---|---|');
for (const item of results.sort((left, right) => right.exact - left.exact || right.covered - left.covered).slice(0, 15)) {
  console.log(`| ${item.floor} | ${item.ceiling} | ${item.relative} | ${percent(item.exact)} | ${percent(item.top)} | ${percent(item.covered)} | ${item.extra.toFixed(2)} |`);
}
