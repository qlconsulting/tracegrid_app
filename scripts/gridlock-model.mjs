// Maintainer tool: fetches the pinned all-MiniLM-L6-v2 files GRIDLOCK's semantic layer uses, verifies them and splits the
// model into parts small enough for the offline archives. `pnpm data:pack` then archives them; installs and builds restore
// them offline with `pnpm data:restore`.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { projectRoot } from './restore-research-data.mjs';

export const MODEL_DIRECTORY = 'data/models/all-MiniLM-L6-v2';
const REVISION = '751bff37182d3f1213fa05d7196b954e230abad9';
const FILES = {
  'onnx/model_quantized.onnx': 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1',
  'tokenizer.json': 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0',
  'tokenizer_config.json': '9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3',
};
const PART_BYTES = 4 * 1024 * 1024;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/** The model's archived files, in the order the loader joins the parts. */
export function modelFiles(root = projectRoot) {
  const directory = resolve(root, MODEL_DIRECTORY);
  if (!existsSync(directory)) return [];
  return readdirSync(directory).filter(name => !name.endsWith('.br.base64')).sort((left, right) => left.localeCompare(right, 'en', { numeric: true })).map(name => `${MODEL_DIRECTORY}/${name}`);
}

async function main() {
  const directory = resolve(projectRoot, MODEL_DIRECTORY);
  mkdirSync(directory, { recursive: true });
  for (const [file, expected] of Object.entries(FILES)) {
    const response = await fetch(`https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/${REVISION}/${file}`);
    if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (sha256(bytes) !== expected) throw new Error(`${file} does not match the pinned revision.`);
    const name = file.split('/').pop();
    if (!name.endsWith('.onnx')) { writeFileSync(join(directory, name), bytes); continue; }
    for (const old of readdirSync(directory).filter(entry => entry.startsWith(`${name}.part-`) && !entry.endsWith('.br.base64'))) rmSync(join(directory, old));
    for (let start = 0, part = 1; start < bytes.length; start += PART_BYTES, part += 1) writeFileSync(join(directory, `${name}.part-${part}`), bytes.subarray(start, start + PART_BYTES));
  }
  const joined = Buffer.concat(modelFiles().filter(path => path.includes('.onnx.part-')).map(path => readFileSync(resolve(projectRoot, path))));
  if (sha256(joined) !== FILES['onnx/model_quantized.onnx']) throw new Error('The model parts do not join back into the pinned model.');
  console.log(`Fetched and verified ${modelFiles().length} files in ${MODEL_DIRECTORY}. Run pnpm data:pack to archive them.`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(projectRoot, 'scripts/gridlock-model.mjs')) await main();
