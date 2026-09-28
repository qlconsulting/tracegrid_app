import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AbstractMcpCategory } from './categories';
import { semanticAnchors, semanticUnits, type GatewayOptions, type SemanticMatch } from './gateway';

/**
 * all-MiniLM-L6-v2 (sentence-transformers), as the int8 ONNX export pinned below. It runs in this process on the WASM
 * build of ONNX Runtime with one thread, so no mission text leaves the server and the same text always embeds the same
 * way on every machine. The files ship as offline archives in data/models (restored by `pnpm data:restore` at install
 * and build) and are checked against these hashes; the model is stored in parts to keep each archive small.
 */
export const SEMANTIC_MODEL = {
  name: 'sentence-transformers/all-MiniLM-L6-v2',
  repository: 'Xenova/all-MiniLM-L6-v2',
  revision: '751bff37182d3f1213fa05d7196b954e230abad9',
  files: {
    'model_quantized.onnx': 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1',
    'tokenizer.json': 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0',
    'tokenizer_config.json': '9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3',
  },
  maxTokens: 256,
  dimensions: 384,
  directory: 'data/models/all-MiniLM-L6-v2',
} as const;

// Joined at runtime so the server build copies only the files next.config.mjs lists, not the archives beside them.
export const modelDirectory = () => process.env.GRIDLOCK_MODEL_DIR ?? join(process.cwd(), ...SEMANTIC_MODEL.directory.split('/'));

export type Embedder = { embed(texts: readonly string[]): Promise<Float32Array[]> };

// One text per run: the int8 model quantizes activations over the whole batch, so a batched text's vector would depend on
// the other texts beside it.
const BATCH = 1;
const ONE = BigInt(1);
let loading: Promise<Embedder | undefined> | undefined;
let failure = '';

/** The shared embedder, loaded once per process. Undefined when the model files or runtime are unavailable. */
export function semanticEmbedder(): Promise<Embedder | undefined> {
  loading ??= load().catch(error => { failure = error instanceof Error ? error.message : String(error); return undefined; });
  return loading;
}

/** Why the embedder could not load, for the routing notes. */
export const semanticFailure = () => failure;

async function verified(name: keyof typeof SEMANTIC_MODEL.files): Promise<Buffer> {
  const directory = modelDirectory();
  const parts = name.endsWith('.onnx') ? (await readdir(directory)).filter(entry => entry.startsWith(`${name}.part-`) && !entry.endsWith('.br.base64'))
    .sort((left, right) => Number(left.split('-').pop()) - Number(right.split('-').pop())) : [];
  const bytes = parts.length ? Buffer.concat(await Promise.all(parts.map(part => readFile(join(directory, part))))) : await readFile(join(directory, name));
  const expected = SEMANTIC_MODEL.files[name];
  if (expected && createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error(`${name} does not match the pinned ${SEMANTIC_MODEL.name} revision.`);
  return bytes;
}

async function load(): Promise<Embedder> {
  const [{ Tokenizer }, ort, model, tokenizerJson, tokenizerConfig] = await Promise.all([
    import('@huggingface/tokenizers'), import('onnxruntime-web'), verified('model_quantized.onnx'), verified('tokenizer.json'), verified('tokenizer_config.json'),
  ]);
  ort.env.wasm.numThreads = 1;
  const tokenizer = new Tokenizer(JSON.parse(tokenizerJson.toString('utf8')), JSON.parse(tokenizerConfig.toString('utf8')));
  const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
  const separator = tokenizer.token_to_id('[SEP]') ?? 102;
  let queue = Promise.resolve();

  async function batch(texts: readonly string[]): Promise<Float32Array[]> {
    const encoded = texts.map(text => {
      const encoding = tokenizer.encode(text, { add_special_tokens: true, return_token_type_ids: true });
      const ids = encoding.ids.length > SEMANTIC_MODEL.maxTokens ? [...encoding.ids.slice(0, SEMANTIC_MODEL.maxTokens - 1), separator] : encoding.ids;
      return { ids, types: encoding.token_type_ids.slice(0, ids.length) };
    });
    const width = Math.max(...encoded.map(item => item.ids.length));
    const ids = new BigInt64Array(texts.length * width), mask = new BigInt64Array(texts.length * width), types = new BigInt64Array(texts.length * width);
    encoded.forEach((item, row) => item.ids.forEach((id, column) => {
      ids[row * width + column] = BigInt(id); mask[row * width + column] = ONE; types[row * width + column] = BigInt(item.types[column] ?? 0);
    }));
    const shape = [texts.length, width];
    const output = await session.run({ input_ids: new ort.Tensor('int64', ids, shape), attention_mask: new ort.Tensor('int64', mask, shape), token_type_ids: new ort.Tensor('int64', types, shape) });
    const hidden = (output.last_hidden_state ?? Object.values(output)[0]).data as Float32Array;
    const size = SEMANTIC_MODEL.dimensions;
    // Mean pooling over real tokens, then unit length, as sentence-transformers does for this model.
    return encoded.map((item, row) => {
      const vector = new Float32Array(size);
      for (let token = 0; token < item.ids.length; token += 1) {
        const offset = (row * width + token) * size;
        for (let dimension = 0; dimension < size; dimension += 1) vector[dimension] += hidden[offset + dimension];
      }
      let norm = 0;
      for (let dimension = 0; dimension < size; dimension += 1) { vector[dimension] /= item.ids.length; norm += vector[dimension] ** 2; }
      norm = Math.sqrt(norm) || 1;
      for (let dimension = 0; dimension < size; dimension += 1) vector[dimension] /= norm;
      return vector;
    });
  }

  return {
    // Runs are queued: the WASM session is single-threaded and each run allocates its own buffers.
    embed(texts) {
      const run = queue.then(async () => {
        const vectors: Float32Array[] = [];
        for (let start = 0; start < texts.length; start += BATCH) vectors.push(...await batch(texts.slice(start, start + BATCH)));
        return vectors;
      });
      queue = run.then(() => undefined, () => undefined);
      return run;
    },
  };
}

export function cosine(left: Float32Array, right: Float32Array): number {
  let dot = 0;
  for (let index = 0; index < left.length; index += 1) dot += left[index] * right[index];
  return dot;
}

// Anchors and recent intake clauses. Embeddings are deterministic, so an evicted text is simply embedded again.
const vectors = new Map<string, Float32Array>();
const CACHE_LIMIT = 20000;

/** The process's embedding cache, so scripts can keep it between runs. */
export const vectorCache = () => vectors;

async function embedAll(embedder: Embedder, texts: readonly string[]): Promise<Float32Array[]> {
  const missing = [...new Set(texts.filter(text => !vectors.has(text)))];
  if (missing.length) {
    const embedded = await embedder.embed(missing);
    missing.forEach((text, index) => vectors.set(text, embedded[index]));
  }
  const found = texts.map(text => vectors.get(text)!);
  if (vectors.size > CACHE_LIMIT) for (const key of [...vectors.keys()].slice(0, vectors.size - CACHE_LIMIT / 2)) vectors.delete(key);
  return found;
}

/**
 * Layer 2's semantic similarities for each text: the best cosine between any of its clauses and each category's anchors
 * (the owner's phrasings and the routing capability vocabulary). Undefined when the model is unavailable, in which case
 * the gateway uses its lexical vector space over the doctrine and the Mission Tool Map's texts.
 */
export async function semanticLookup(texts: readonly string[]): Promise<GatewayOptions['semantic']> {
  const embedder = await semanticEmbedder();
  if (!embedder) return undefined;
  const anchors = semanticAnchors();
  const anchorVectors = await embedAll(embedder, anchors.map(anchor => anchor.text));
  const results = new Map<string, Map<AbstractMcpCategory, SemanticMatch>>();
  for (const text of new Set(texts)) {
    const best = new Map<AbstractMcpCategory, SemanticMatch>();
    for (const unit of await embedAll(embedder, semanticUnits(text))) {
      anchors.forEach((anchor, index) => {
        const score = cosine(unit, anchorVectors[index]);
        if (score > (best.get(anchor.category)?.score ?? -Infinity)) best.set(anchor.category, { score, text: anchor.text });
      });
    }
    results.set(text, best);
  }
  return text => results.get(text);
}
