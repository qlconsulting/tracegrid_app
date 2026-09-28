import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import anchorData from '../lib/tracegrid/gridlock/semantic-anchors.json';
import heldout from '../data/routing/eval/heldout-paraphrases.json';
import { abstractMcpCategories } from '../lib/tracegrid/gridlock/categories';
import { resolveIntake, semanticAnchors } from '../lib/tracegrid/gridlock/gateway';
import { cosine, SEMANTIC_MODEL, semanticEmbedder, semanticFailure, semanticLookup } from '../lib/tracegrid/gridlock/semantic';

const intake = (raw_text_prompt: string) => ({ raw_text_prompt, ui_feature_scopes: [], ui_collection_focus: [] });

test('the pinned all-MiniLM-L6-v2 model restores from the offline archives and embeds each text the same way every time', async () => {
  const manifest = JSON.parse(readFileSync('data/research-archives.json', 'utf8')) as { files: { path: string; sha256: string }[] };
  const parts = manifest.files.filter(file => file.path.startsWith('data/models/all-MiniLM-L6-v2/model_quantized.onnx.part-'))
    .sort((left, right) => Number(left.path.split('-').pop()) - Number(right.path.split('-').pop()));
  assert.ok(parts.length > 1, 'the model ships in parts');
  assert.equal(createHash('sha256').update(Buffer.concat(parts.map(part => readFileSync(part.path)))).digest('hex'), SEMANTIC_MODEL.files['model_quantized.onnx']);
  for (const name of ['tokenizer.json', 'tokenizer_config.json'] as const) {
    assert.equal(manifest.files.find(file => file.path === `data/models/all-MiniLM-L6-v2/${name}`)?.sha256, SEMANTIC_MODEL.files[name]);
  }
  const embedder = await semanticEmbedder();
  assert.ok(embedder, semanticFailure());
  const [alone] = await embedder.embed(['gdp growth']);
  const [beside] = await embedder.embed(['gdp growth', 'A much longer sentence about something else entirely, to change the batch.']);
  assert.deepEqual([...alone], [...beside], 'a text embeds identically whatever is embedded beside it');
  assert.ok(Math.abs(cosine(alone, alone) - 1) < 1e-5, 'unit length');
  const [eating, bread] = await embedder.embed(['A man is eating food.', 'A man is eating a piece of bread.']);
  assert.ok(cosine(eating, bread) > 0.72 && cosine(eating, bread) < 0.79, 'matches the reference model on its model-card pair (about 0.755)');
});

test('the anchor space is the owner\'s phrasings and the routing capability vocabulary, covering every category and no held-out paraphrase', () => {
  const anchors = semanticAnchors();
  for (const [category, phrases] of Object.entries(anchorData.anchors)) {
    for (const phrase of phrases) assert.ok(anchors.some(anchor => anchor.category === category && anchor.text === phrase), `${category}: ${phrase}`);
  }
  assert.deepEqual([...new Set(anchors.map(anchor => anchor.category))].sort(), [...abstractMcpCategories].sort());
  const held = new Set(Object.values((heldout as unknown as { paraphrases: Record<string, string[]> }).paraphrases).flat().map(text => text.toLowerCase()));
  assert.equal(anchors.filter(anchor => held.has(anchor.text.toLowerCase())).length, 0);
});

test('Layer 2 reads everyday phrasings through the local model, where word matching found nothing', async () => {
  const cases: [string, string][] = [
    ['What does GDP growth look like for the region next quarter?', 'FINANCIAL_MARKETS'],
    ['Asset trade drops across the regional exchanges this week.', 'FINANCIAL_MARKETS'],
    ['Bot farms and trolls are pushing fake news about the election.', 'INFORMATION_INTEGRITY'],
    ['Check keyword rankings and backlinks for the company website.', 'CORPORATE_REGISTRY'],
    ['Who is their spokesperson and how can we reach them?', 'PEOPLE_SOURCING'],
    ['Any unrest or coup rumors near the border?', 'GEOPOLITICAL_RISK'],
    ['Pull narcotics distribution and gang movement reports for the county.', 'CRIME_PUBLIC_SAFETY'],
    ['Find the 1998 edition of the memoir and its ISBN.', 'BOOKS_WIKI'],
    ['Transcribe the podcast episode and pull quotes.', 'MEDIA_EXTRACTION'],
  ];
  const semantic = await semanticLookup(cases.map(([text]) => text));
  assert.ok(semantic, semanticFailure());
  for (const [text, category] of cases) {
    const result = resolveIntake(intake(text), { semantic });
    assert.deepEqual(result.categories.filter(entry => entry.priority === 'primary').map(entry => entry.category), [category], text);
    for (const score of result.scores ?? []) assert.ok(Math.abs(score.final - (0.5 * score.vector + 0.3 * score.lexicon + 0.2 * score.ui)) < 0.002, `${text}: ${score.category}`);
  }
  assert.deepEqual(resolveIntake(intake(cases[0][0])).categories, [], 'the lexical fallback alone does not know "GDP growth"');
  const negated = await semanticLookup(['Map the shell company directors, but do not pull any market or financial data.']);
  const result = resolveIntake(intake('Map the shell company directors, but do not pull any market or financial data.'), { semantic: negated });
  assert.equal(result.categories.some(entry => entry.category === 'FINANCIAL_MARKETS'), false, 'negated words never reach the model');
});

test('without the model files, routing falls back to lexical similarity and records why', () => {
  const empty = mkdtempSync(join(tmpdir(), 'gridlock-model-'));
  try {
    const script = [
      // An ES-module import of a CommonJS-compiled TypeScript file puts its exports under default.
      "const load = async path => { const module = await import(path); return module.default ?? module; };",
      "const { semanticLookup, semanticFailure } = await load('./lib/tracegrid/gridlock/semantic.ts');",
      "const { routeMission } = await load('./lib/tracegrid/gridlock/planner.ts');",
      "const { memoryToolMap } = await load('./lib/tracegrid/gridlock/binding.ts');",
      "const lookup = await semanticLookup(['gdp growth']);",
      "const routed = await routeMission({ raw_text_prompt: 'Build a pattern of life on the cartel cell.', ui_feature_scopes: [], ui_collection_focus: [] }, [], memoryToolMap([]), 'test');",
      "console.log(JSON.stringify({ lookup: lookup === undefined, failure: semanticFailure(), notes: routed.gridlock.notes }));",
    ].join('\n');
    const run = spawnSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', '--input-type=module', '-e', script], { env: { ...process.env, GRIDLOCK_MODEL_DIR: empty }, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const output = JSON.parse(run.stdout.trim().split('\n').pop()!) as { lookup: boolean; failure: string; notes: string[] };
    assert.equal(output.lookup, true);
    assert.match(output.failure, /ENOENT|no such file/);
    assert.ok(output.notes.some(note => /semantic model was unavailable .* so Layer 2 used lexical similarity/.test(note)), output.notes.join(' | '));
  } finally { rmSync(empty, { recursive: true, force: true }); }
});
