import 'server-only';
import { foundationPackage } from './foundation';

const SHINGLE = 8;

/** Case-, whitespace- and punctuation-insensitive token stream (NFKC). */
function normalize(value: string): string[] {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function shingles(tokens: string[], size = SHINGLE): string[] {
  if (tokens.length < size) return [];
  const out: string[] = [];
  for (let index = 0; index + size <= tokens.length; index += 1) out.push(tokens.slice(index, index + size).join(' '));
  return out;
}

// The foundation is locked and immutable per version, so its shingle set is cached.
const foundationShingleCache = new Map<string, Set<string>>();

/**
 * Server-only. The protected corpus whose verbatim/near-verbatim reuse in model output is a leak:
 * the locked Mission Conductor foundation (system prompt, doctrine, specification) and the Axiom
 * Forge methodology RAG. Pass `extra` (execution-governance or resolved skill text) at call sites
 * that place those in the model context, so they are protected on the same basis.
 */
export function protectedFoundationShingles(version = '1', extra: readonly string[] = []): Set<string> {
  let base = foundationShingleCache.get(version);
  if (!base) {
    base = new Set<string>();
    for (const document of foundationPackage(version).documents) {
      for (const shingle of shingles(normalize(document.text))) base.add(shingle);
    }
    foundationShingleCache.set(version, base);
  }
  if (extra.length === 0) return base;
  const merged = new Set(base);
  for (const text of extra) for (const shingle of shingles(normalize(text))) merged.add(shingle);
  return merged;
}

/** The matched protected phrase, or null. Canaries are exact phrases matched after normalization. */
export function findFoundationLeak(output: string, protectedShingles: Set<string>, canaries: readonly string[] = []): string | null {
  const tokens = normalize(output);
  for (const shingle of shingles(tokens)) if (protectedShingles.has(shingle)) return shingle;
  if (canaries.length) {
    const joined = tokens.join(' ');
    for (const canary of canaries) {
      const needle = normalize(canary).join(' ');
      if (needle && joined.includes(needle)) return needle;
    }
  }
  return null;
}

export class FoundationLeakError extends Error {
  constructor() {
    super('The generated output reproduced protected TraceGrid instructions and was withheld.');
    this.name = 'FoundationLeakError';
  }
}

/** Throws FoundationLeakError if any string in `value` (walked recursively) reproduces protected text. */
export function assertNoFoundationLeak(value: unknown, protectedShingles: Set<string>, canaries: readonly string[] = []): void {
  const walk = (node: unknown): void => {
    if (typeof node === 'string') {
      if (findFoundationLeak(node, protectedShingles, canaries)) throw new FoundationLeakError();
      return;
    }
    if (Array.isArray(node)) { for (const item of node) walk(item); return; }
    if (node && typeof node === 'object') { for (const item of Object.values(node)) walk(item); }
  };
  walk(value);
}
