import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { modelFiles } from './gridlock-model.mjs';
import { projectRoot } from './restore-research-data.mjs';

const paths = [
  'data/fakenewscorpus/news_sample.csv',
  'data/idiap/golden_truth_dataset-bias.csv',
  'data/idiap/golden_truth_dataset-factual_reporting.csv',
  'data/idiap/mbfc.csv',
  'data/idiap/mbfc_raw.csv',
  'data/pheme/source-tweets.jsonl',
  'data/political-sentiment/political_social_media.csv',
  'data/rumoureval2019/stance_answer_dev.json',
  // GRIDLOCK's semantic model (scripts/gridlock-model.mjs fetches and splits it).
  ...modelFiles(),
];
const sha256 = value => createHash('sha256').update(value).digest('hex');
const files = paths.map(path => {
  const original = readFileSync(resolve(projectRoot, path));
  const compressed = brotliCompressSync(original, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
  const archive = `${path}.br.base64`;
  const encoded = Buffer.from(compressed.toString('base64') + '\n', 'ascii');
  writeFileSync(resolve(projectRoot, archive), encoded);
  return { path, archive, bytes: original.length, sha256: sha256(original), compressedBytes: compressed.length, archiveBytes: encoded.length, archiveSha256: sha256(encoded) };
});
writeFileSync(resolve(projectRoot, 'data/research-archives.json'), JSON.stringify({ version: 1, files }, null, 2) + '\n');
console.log(`Packed ${files.length} research inputs: ${files.reduce((sum, file) => sum + file.bytes, 0)} original bytes, ${files.reduce((sum, file) => sum + file.archiveBytes, 0)} compressed/text-encoded bytes.`);
