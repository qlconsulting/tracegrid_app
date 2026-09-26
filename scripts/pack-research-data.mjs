import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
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
];
const sha256 = value => createHash('sha256').update(value).digest('hex');
const files = paths.map(path => {
  const original = readFileSync(resolve(projectRoot, path));
  const compressed = brotliCompressSync(original, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
  const archive = `${path}.br`;
  writeFileSync(resolve(projectRoot, archive), compressed);
  return { path, archive, bytes: original.length, sha256: sha256(original), archiveBytes: compressed.length, archiveSha256: sha256(compressed) };
});
writeFileSync(resolve(projectRoot, 'data/research-archives.json'), JSON.stringify({ version: 1, files }, null, 2) + '\n');
console.log(`Packed ${files.length} research inputs: ${files.reduce((sum, file) => sum + file.bytes, 0)} original bytes, ${files.reduce((sum, file) => sum + file.archiveBytes, 0)} compressed bytes.`);
