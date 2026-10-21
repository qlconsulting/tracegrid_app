import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, linkSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliDecompressSync } from 'node:zlib';

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const sourceArchivePaths = Object.freeze([
  'src/mission_router/lexicon/english-words.txt.gz',
  'vendor/writing-studio-original.tar.gz',
]);
const sha256 = value => createHash('sha256').update(value).digest('hex');
function projectFile(root, name) {
  const source = typeof name === 'string' && sourceArchivePaths.includes(name.replace(/\.(?:br\.)?base64$/, ''));
  if (typeof name !== 'string' || (!/^data\/[A-Za-z0-9_./-]+$/.test(name) && !source) || name.split('/').includes('..')) throw new Error('Invalid research archive path.');
  const path = resolve(root, name), within = relative(resolve(root), path);
  if (isAbsolute(within) || within.startsWith('..')) throw new Error('Research archive path leaves the project.');
  return path;
}

function readManifest(root) {
  const manifest = JSON.parse(readFileSync(resolve(root, 'data/research-archives.json'), 'utf8'));
  if (manifest.version !== 1 || !Array.isArray(manifest.files)) throw new Error('Unsupported research archive manifest.');
  return manifest;
}

function decodeArchive(root, entry) {
  const uncompressed = entry.compression === 'none';
  if ((entry.compression !== undefined && !uncompressed) || entry.archive !== `${entry.path}${uncompressed ? '.base64' : '.br.base64'}` || !/^[a-f0-9]{64}$/.test(entry.sha256) || !/^[a-f0-9]{64}$/.test(entry.archiveSha256) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || entry.bytes > 32 * 1024 * 1024) throw new Error('Invalid research archive manifest entry.');
  projectFile(root, entry.path);
  const archive = readFileSync(projectFile(root, entry.archive));
  if (sha256(archive) !== entry.archiveSha256) throw new Error(`Archive integrity check failed: ${entry.archive}`);
  const encoded = archive.toString('utf8').trim();
  if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) throw new Error(`Invalid archive encoding: ${entry.archive}`);
  const decoded = Buffer.from(encoded, 'base64');
  const original = uncompressed ? decoded : brotliDecompressSync(decoded, { maxOutputLength: Math.max(entry.bytes, 1) });
  if (original.length !== entry.bytes || sha256(original) !== entry.sha256) throw new Error(`Dataset integrity check failed: ${entry.path}`);
  return original;
}

/** Read a verified original directly, including in a checkout with no restored binary files. */
export function readArchivedInput(path, root = projectRoot) {
  const entries = readManifest(root).files.filter(entry => entry.path === path);
  if (entries.length !== 1) throw new Error(`Expected one archive for ${path}.`);
  return decodeArchive(root, entries[0]);
}

/** Offline only. Restore missing inputs and exact UTF-8 damage to the two source archives; preserve all other edits. */
export function restoreResearchData(root = projectRoot) {
  const manifest = readManifest(root);
  const seen = new Set(); let restored = 0, repaired = 0;
  for (const entry of manifest.files) {
    if (seen.has(entry.path)) throw new Error('Invalid research archive manifest entry.');
    seen.add(entry.path);
    const target = projectFile(root, entry.path), original = decodeArchive(root, entry);
    let damaged;
    if (existsSync(target)) {
      const current = readFileSync(target);
      if (sha256(current) === entry.sha256) continue;
      if (!sourceArchivePaths.includes(entry.path) || !current.equals(Buffer.from(original.toString('utf8'), 'utf8'))) throw new Error(`Local research edits preserved: ${entry.path} differs from its archive. Review and repack the data before building.`);
      damaged = current;
    }
    mkdirSync(dirname(target), { recursive: true });
    const temporary = `${target}.restore-${randomUUID()}`;
    try {
      writeFileSync(temporary, original, { flag: 'wx', mode: 0o644 });
      if (damaged) {
        if (!readFileSync(target).equals(damaged)) throw new Error(`Local research edits preserved: ${entry.path} changed during restoration.`);
        renameSync(temporary, target);
        repaired++;
      } else {
        // Linking is atomic and refuses to overwrite a file created concurrently.
        linkSync(temporary, target);
        restored++;
      }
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
  return { verified: manifest.files.length, restored, ...(repaired ? { repaired } : {}) };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const result = restoreResearchData();
  console.log(`Research inputs verified: ${result.verified}; restored: ${result.restored}; repaired: ${result.repaired ?? 0}.`);
}
