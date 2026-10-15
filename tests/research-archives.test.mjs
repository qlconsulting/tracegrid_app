import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { projectRoot, readArchivedInput, restoreResearchData, sourceArchivePaths } from '../scripts/restore-research-data.mjs';

const manifest = JSON.parse(readFileSync(join(projectRoot, 'data/research-archives.json'), 'utf8'));
function isolated(sourceOnly = false) {
  const root = mkdtempSync(join(tmpdir(), 'tracegrid-research-'));
  mkdirSync(join(root, 'data'));
  const selected = sourceOnly ? { ...manifest, files: manifest.files.filter(file => sourceArchivePaths.includes(file.path)) } : manifest;
  writeFileSync(join(root, 'data/research-archives.json'), JSON.stringify(selected));
  for (const file of selected.files) {
    const target = join(root, file.archive); mkdirSync(dirname(target), { recursive: true });
    cpSync(join(projectRoot, file.archive), target);
  }
  return root;
}

test('a clean checkout restores every archived input exactly and a second restore changes nothing', () => {
  const root = isolated();
  try {
    assert.deepEqual(restoreResearchData(root), { verified: manifest.files.length, restored: manifest.files.length });
    for (const file of manifest.files) {
      const original = readFileSync(join(root, file.path));
      assert.equal(original.length, file.bytes);
      assert.equal(createHash('sha256').update(original).digest('hex'), file.sha256);
    }
    const ignore = readFileSync(join(root, '.gitignore'), 'utf8');
    for (const file of manifest.files) assert(ignore.split('\n').includes(`/${file.path}`));
    assert(!ignore.includes('.br.base64'));
    assert.deepEqual(restoreResearchData(root), { verified: manifest.files.length, restored: 0 });
    assert.equal(readFileSync(join(root, '.gitignore'), 'utf8'), ignore);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('restoration retains existing ignore rules when a sandbox regenerates its scaffold', () => {
  const root = isolated();
  try {
    writeFileSync(join(root, '.gitignore'), 'node_modules\n.env*');
    restoreResearchData(root);
    const ignore = readFileSync(join(root, '.gitignore'), 'utf8');
    assert(ignore.startsWith('node_modules\n.env*\n'));
    for (const file of manifest.files) assert(ignore.split('\n').includes(`/${file.path}`));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('restoration refuses to overwrite local dataset edits', () => {
  const root = isolated(); const target = join(root, manifest.files[0].path);
  try {
    writeFileSync(target, 'local research edits');
    assert.throws(() => restoreResearchData(root), /Local research edits preserved/);
    assert.equal(readFileSync(target, 'utf8'), 'local research edits');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a damaged archive fails before its original is written', () => {
  const root = isolated();
  try {
    const file = manifest.files[0], target = join(root, file.archive), content = readFileSync(target);
    content[0] ^= 1; writeFileSync(target, content);
    assert.throws(() => restoreResearchData(root), /Archive integrity check failed/);
    assert.equal(existsSync(join(root, file.path)), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the manifest cannot restore a file outside the approved input paths', () => {
  const root = isolated();
  try {
    const changed = structuredClone(manifest);
    changed.files[0].path = 'data/../outside.txt'; changed.files[0].archive = 'data/../outside.txt.br.base64';
    writeFileSync(join(root, 'data/research-archives.json'), JSON.stringify(changed));
    assert.throws(() => restoreResearchData(root), /Invalid research archive path/);
    assert.equal(existsSync(join(root, 'outside.txt')), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('both original gzip archives survive JSON and UTF-8 source round trips without binary checkout files', () => {
  const root = isolated(true);
  const expected = {
    'src/mission_router/lexicon/english-words.txt.gz': '2af26282d9f8c133d455ead24d3f9f1cc15fc365c46dbf16b82f27cd56f8e12c',
    'vendor/writing-studio-original.tar.gz': '6b670af8d4f1ac0fa984b6681cdf64840d568fcff94362c7de54ac2a539c4bec',
  };
  try {
    for (const path of sourceArchivePaths) {
      assert.equal(existsSync(join(root, path)), false);
      const archivedPath = join(root, `${path}.base64`), encoded = readFileSync(archivedPath);
      const transported = Buffer.from(JSON.parse(JSON.stringify({ content: encoded.toString('utf8') })).content, 'utf8');
      assert.deepEqual(transported, encoded);
      writeFileSync(archivedPath, transported);
      const original = readArchivedInput(path, root);
      assert.equal(createHash('sha256').update(original).digest('hex'), expected[path]);
      assert(gunzipSync(original).length > original.length);
      assert.equal(existsSync(join(root, path)), false, 'Reading an archive must not require restoring files.');
    }
    assert.deepEqual(restoreResearchData(root), { verified: 2, restored: 2 });
    assert.deepEqual(restoreResearchData(root), { verified: 2, restored: 0 });
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('only the exact known UTF-8 damage to source gzip files is repaired', () => {
  const root = isolated(true);
  try {
    for (const path of sourceArchivePaths) {
      const target = join(root, path);
      const original = readArchivedInput(path, root);
      writeFileSync(target, Buffer.from(original.toString('utf8'), 'utf8'));
      assert.throws(() => gunzipSync(readFileSync(target)));
    }
    assert.deepEqual(restoreResearchData(root), { verified: 2, restored: 0, repaired: 2 });
    for (const path of sourceArchivePaths) assert.deepEqual(readFileSync(join(root, path)), readArchivedInput(path, root));
    const changed = join(root, sourceArchivePaths[0]);
    const edit = Buffer.concat([readFileSync(changed), Buffer.from('local edit')]);
    writeFileSync(changed, edit);
    assert.throws(() => restoreResearchData(root), /Local research edits preserved/);
    assert.deepEqual(readFileSync(changed), edit);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a corrupted source encoding fails without repairing or replacing its local original', () => {
  const root = isolated(true);
  try {
    const path = sourceArchivePaths[0], archive = join(root, `${path}.base64`);
    const original = readArchivedInput(path, root);
    const damaged = Buffer.from(original.toString('utf8'), 'utf8');
    writeFileSync(join(root, path), damaged);
    const encoded = readFileSync(archive); encoded[10] = encoded[10] === 65 ? 66 : 65;
    writeFileSync(archive, encoded);
    assert.throws(() => readArchivedInput(path, root), /Archive integrity check failed/);
    assert.throws(() => restoreResearchData(root), /Archive integrity check failed/);
    assert.deepEqual(readFileSync(join(root, path)), damaged);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('allowing the two source archives does not permit restoring application code', () => {
  const root = isolated(true);
  try {
    const changed = JSON.parse(readFileSync(join(root, 'data/research-archives.json'), 'utf8'));
    changed.files[0].path = 'src/mission_router/lexicon/learning.py';
    changed.files[0].archive = `${changed.files[0].path}.base64`;
    writeFileSync(join(root, 'data/research-archives.json'), JSON.stringify(changed));
    assert.throws(() => restoreResearchData(root), /Invalid research archive path/);
    assert.equal(existsSync(join(root, changed.files[0].path)), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the Writing Studio archive retains every recorded original source checksum', () => {
  const root = mkdtempSync(join(tmpdir(), 'tracegrid-original-studio-'));
  try {
    execFileSync('tar', ['-xzf', '-', '-C', root], { input: readArchivedInput('vendor/writing-studio-original.tar.gz') });
    const source = JSON.parse(readFileSync(join(projectRoot, 'vendor/writing-studio-source.json'), 'utf8'));
    assert(source.files.length > 100);
    for (const file of source.files) {
      assert.equal(createHash('sha256').update(readFileSync(join(root, file.path))).digest('hex'), file.sourceSha256, file.path);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
