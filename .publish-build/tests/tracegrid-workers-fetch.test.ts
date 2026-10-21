import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
/** Cloudflare Workers reject fetch's `redirect: 'error'` before sending anything, so server code asks for 'manual' and treats a redirect as a failure. */
function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap(name => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|js|mjs)$/.test(name) ? [path.replaceAll('\\', '/')] : [];
  });
}

test('no server code asks fetch for redirect: error, which Cloudflare Workers reject', () => {
  const offenders = ['lib', 'app', 'workers'].flatMap(sourceFiles).filter(file => /redirect\s*:[^,}\n]*['"]error['"]/.test(readFileSync(file, 'utf8')));
  assert.deepEqual(offenders, []);
});

test('vendored Writing Studio requests go through studioFetch, which asks for manual redirects', () => {
  for (const file of sourceFiles('vendor/writing-studio/lib').filter(path => /redirect:\s*["']error["']/.test(readFileSync(path, 'utf8')))) {
    assert.match(readFileSync(file, 'utf8'), /^import \{ studioFetch as fetch \} from "@\/lib\/tracegrid\/writing-studio\/transport";/, file);
  }
  assert.match(readFileSync('lib/tracegrid/writing-studio/transport.ts', 'utf8'), /\n\s+redirect: 'manual',\n/);
});
