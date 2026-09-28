/**
 * Calibrates Layer 2 on a tuning benchmark only. The weights stay 0.5 / 0.3 / 0.2 and the inference threshold 0.15.
 * First the semantic floor, ceiling and relative margin by exact primary routing, then the planner's candidate count and
 * threshold by how often the expected category is bound, among settings binding at most 4.5 categories per intake. The
 * validation set is scored separately with `pnpm gridlock:evaluate` after the chosen values are written to
 * doctrinal-capabilities.json. --lexical calibrates the lexical fallback instead.
 *
 *   pnpm gridlock:calibrate tuning.jsonl
 */
import { readFileSync } from 'node:fs';
import spec from '../lib/tracegrid/gridlock/doctrinal-capabilities.json';
import { benchmarkIntake, evaluate, withEmbeddingCache, type BenchmarkRow } from '../lib/tracegrid/gridlock/evaluation';
import { candidateCategories, resolveIntake, type GatewayResult } from '../lib/tracegrid/gridlock/gateway';
import { mapProfiles } from '../lib/tracegrid/gridlock/planner';
import { semanticLookup } from '../lib/tracegrid/gridlock/semantic';
import { snapshotToolMap } from '../lib/tracegrid/gridlock/simulation';

const path = process.argv.slice(2).find(arg => !arg.startsWith('--'));
if (!path) throw new Error('Pass the tuning benchmark (JSONL).');
const lexical = process.argv.includes('--lexical');
type Scale = { vectorFloor: number; vectorCeiling: number; relative: number };
const settings = spec as unknown as { hybrid: Scale; semantic: Scale; candidates: { count: number; minimumText: number } };
const scale = lexical ? settings.hybrid : settings.semantic;
const percent = (value: number) => `${(100 * value).toFixed(1)}%`;

void withEmbeddingCache('.cache/gridlock/embeddings.tsv', async () => {
  const rows = readFileSync(path, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line) as BenchmarkRow);
  const profiles = mapProfiles(snapshotToolMap());
  const semantic = lexical ? undefined : await semanticLookup(rows.map(row => benchmarkIntake(row).raw_text_prompt));
  if (!lexical && !semantic) throw new Error('The semantic model is unavailable. Run pnpm gridlock:model first.');
  const resolve = (intake: Parameters<typeof resolveIntake>[0]) => resolveIntake(intake, { profiles, semantic });
  const withCandidates = (result: GatewayResult): GatewayResult => ({ ...result, categories: [...result.categories, ...candidateCategories(result).map(category => ({ category, priority: 'secondary' as const, reasons: [], capabilities: [] }))] });

  const results: (Scale & { exact: number; top: number; covered: number; extra: number })[] = [];
  const floors = lexical ? [0, 0.05, 0.1, 0.15, 0.2] : [0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45];
  const ceilings = lexical ? [0.5, 0.6, 0.8, 1] : [0.5, 0.55, 0.6, 0.7, 0.8, 0.9];
  for (const vectorFloor of floors) for (const vectorCeiling of ceilings) {
    if (vectorCeiling <= vectorFloor + 0.1) continue;
    for (const relative of [0.8, 0.9, 1]) {
      Object.assign(scale, { vectorFloor, vectorCeiling, relative });
      const { overall } = evaluate(rows, resolve);
      results.push({ vectorFloor, vectorCeiling, relative, exact: overall.exact / overall.rows, top: overall.top / overall.rows, covered: overall.covered / overall.rows, extra: overall.extra / overall.rows });
    }
  }
  results.sort((left, right) => right.exact - left.exact || right.covered - left.covered);
  console.log('| floor | ceiling | relative | exact primary | first primary | expected bound | extra per intake |\n|---|---|---|---|---|---|---|');
  for (const item of results.slice(0, 10)) console.log(`| ${item.vectorFloor} | ${item.vectorCeiling} | ${item.relative} | ${percent(item.exact)} | ${percent(item.top)} | ${percent(item.covered)} | ${item.extra.toFixed(2)} |`);

  const best = results[0];
  Object.assign(scale, { vectorFloor: best.vectorFloor, vectorCeiling: best.vectorCeiling, relative: best.relative });
  console.log(`\nPlanner candidates at floor ${best.vectorFloor}, ceiling ${best.vectorCeiling}, relative ${best.relative}:\n\n| count | minimum text | expected bound | categories per intake |\n|---|---|---|---|`);
  const planner: { count: number; minimumText: number; covered: number; size: number }[] = [];
  for (const count of [1, 2, 3, 4]) for (const minimumText of [0.02, 0.05, 0.08, 0.1, 0.15]) {
    Object.assign(settings.candidates, { count, minimumText });
    const { overall } = evaluate(rows, intake => withCandidates(resolve(intake)));
    const size = rows.reduce((sum, row) => sum + withCandidates(resolve(benchmarkIntake(row))).categories.length, 0) / rows.length;
    planner.push({ count, minimumText, covered: overall.covered / overall.rows, size });
  }
  for (const item of planner.filter(entry => entry.size <= 4.5).sort((left, right) => right.covered - left.covered).slice(0, 8)) {
    console.log(`| ${item.count} | ${item.minimumText} | ${percent(item.covered)} | ${item.size.toFixed(2)} |`);
  }
});
