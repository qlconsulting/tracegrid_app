/**
 * Scores GRIDLOCK's category routing on routing benchmarks. Each label's category comes from its registry domain.
 * Layer 2 uses the local all-MiniLM-L6-v2 model against the Mission Tool Map snapshot the simulation uses;
 * --lexical scores with the lexical vector space instead and --doctrine-only leaves the map's texts out.
 *
 *   pnpm gridlock:evaluate                         the committed validation set (data/routing/eval/gold-simulated.jsonl)
 *   pnpm gridlock:evaluate tuning.jsonl ...        other sets, e.g. the tuning set from `missions(3000, 555)`
 */
import { readFileSync } from 'node:fs';
import { benchmarkIntake, evaluate, scoreTable, withEmbeddingCache, type BenchmarkRow } from '../lib/tracegrid/gridlock/evaluation';
import { candidateCategories, resolveIntake } from '../lib/tracegrid/gridlock/gateway';
import { mapProfiles } from '../lib/tracegrid/gridlock/planner';
import { semanticLookup } from '../lib/tracegrid/gridlock/semantic';
import { snapshotToolMap } from '../lib/tracegrid/gridlock/simulation';

const lexical = process.argv.includes('--lexical');
const profiles = process.argv.includes('--doctrine-only') ? undefined : mapProfiles(snapshotToolMap());
const paths = process.argv.slice(2).filter(arg => !arg.startsWith('--'));

void withEmbeddingCache('.cache/gridlock/embeddings.tsv', async () => {
  for (const path of paths.length ? paths : ['data/routing/eval/gold-simulated.jsonl']) {
    const rows = readFileSync(path, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line) as BenchmarkRow);
    const semantic = lexical ? undefined : await semanticLookup(rows.map(row => benchmarkIntake(row).raw_text_prompt));
    if (!lexical && !semantic) throw new Error('The semantic model is unavailable. Run pnpm gridlock:model first.');
    const resolve = (intake: Parameters<typeof resolveIntake>[0]) => resolveIntake(intake, { profiles, semantic });
    const label = `${path} (${rows.length} intakes, ${semantic ? 'all-MiniLM-L6-v2' : 'lexical vectors'}${profiles ? '' : ', doctrine only'})`;
    console.log(`${scoreTable(label, evaluate(rows, resolve))}\n`);
    const planner = evaluate(rows, intake => { const result = resolve(intake); return { ...result, categories: [...result.categories, ...candidateCategories(result).map(category => ({ category, priority: 'secondary' as const, reasons: [], capabilities: [] }))] }; });
    console.log(`Planner binding with candidates: expected category bound ${(100 * planner.overall.covered / planner.overall.rows).toFixed(1)}%, ${(planner.overall.extra / planner.overall.rows).toFixed(2)} extra categories per intake.\n`);
  }
});
