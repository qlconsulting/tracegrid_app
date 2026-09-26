import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliDecompressSync } from 'node:zlib';

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = value => createHash('sha256').update(value).digest('hex');
function projectFile(root, name) {
  if (typeof name !== 'string' || !/^data\/[A-Za-z0-9_./-]+$/.test(name) || name.split('/').includes('..')) throw new Error('Invalid research archive path.');
  const path = resolve(root, name), within = relative(resolve(root), path);
  if (isAbsolute(within) || within.startsWith('..')) throw new Error('Research archive path leaves the project.');
  return path;
}

/** Offline only. Restore missing inputs byte-for-byte; never overwrite edits. */
export function restoreResearchData(root = projectRoot) {
  const manifest = JSON.parse(readFileSync(resolve(root, 'data/research-archives.json'), 'utf8'));
  if (manifest.version !== 1 || !Array.isArray(manifest.files)) throw new Error('Unsupported research archive manifest.');
  const seen = new Set(); let restored = 0;
  for (const entry of manifest.files) {
    if (seen.has(entry.path) || entry.archive !== `${entry.path}.br.base64` || !/^[a-f0-9]{64}$/.test(entry.sha256) || !/^[a-f0-9]{64}$/.test(entry.archiveSha256) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || entry.bytes > 32 * 1024 * 1024) throw new Error('Invalid research archive manifest entry.');
    seen.add(entry.path);
    const target = projectFile(root, entry.path), archive = readFileSync(projectFile(root, entry.archive));
    if (sha256(archive) !== entry.archiveSha256) throw new Error(`Archive integrity check failed: ${entry.archive}`);
    const encoded = archive.toString('ascii').trim();
    if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) throw new Error(`Invalid archive encoding: ${entry.archive}`);
    const original = brotliDecompressSync(Buffer.from(encoded, 'base64'), { maxOutputLength: Math.max(entry.bytes, 1) });
    if (original.length !== entry.bytes || sha256(original) !== entry.sha256) throw new Error(`Dataset integrity check failed: ${entry.path}`);
    if (existsSync(target)) {
      if (sha256(readFileSync(target)) !== entry.sha256) throw new Error(`Local research edits preserved: ${entry.path} differs from its archive. Review and repack the data before building.`);
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    const temporary = `${target}.restore-${randomUUID()}`;
    try {
      writeFileSync(temporary, original, { flag: 'wx', mode: 0o644 });
      // Linking is atomic and refuses to overwrite a file created concurrently.
      linkSync(temporary, target);
      restored++;
    } finally { if (existsSync(temporary)) unlinkSync(temporary); }
  }
  // The platform may regenerate its scaffold .gitignore on a fresh sandbox.
  // Keep restored inputs out of the next source upload without changing any
  // existing ignore rules or excluding their tracked text archives.
  const ignoreFile = resolve(root, '.gitignore');
  const ignore = existsSync(ignoreFile) ? readFileSync(ignoreFile, 'utf8') : '';
  const rules = new Set(ignore.split(/\r?\n/));
  const missing = manifest.files.map(entry => `/${entry.path}`).filter(rule => !rules.has(rule));
  if (missing.length) appendFileSync(ignoreFile, `${ignore && !ignore.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`);
  return { verified: manifest.files.length, restored };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const result = restoreResearchData();
  console.log(`Research inputs verified: ${result.verified}; restored: ${result.restored}.`);
}
