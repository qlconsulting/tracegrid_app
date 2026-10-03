import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createNocodebackendClient } from '../lib/tracegrid/runtime/nocodebackend';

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

test('the NoCodeBackend client asks for manual redirects and treats a redirect as a failure', async () => {
  const seen: RequestInit[] = [];
  const client = createNocodebackendClient(
    { instance: '777726_tracegrid_1', dataUrl: 'https://data.tracegrid.ai', secret: 'test-secret' },
    { fetch: (async (_url: string | URL | Request, init?: RequestInit) => { seen.push(init ?? {}); return new Response(null, { status: 302, headers: { location: 'https://elsewhere.example/' } }); }) as typeof fetch },
  );
  const read = await client.readRows('runtime_journal', { record_key: 'runtime:1' });
  assert.equal(read.ok, false);
  assert.equal(seen[0]?.redirect, 'manual');
  const written = await client.insert('runtime_journal', { record_key: 'runtime:1' });
  assert.equal(written.ok, false);
  assert.equal(seen.every(init => init.redirect === 'manual'), true);
});
