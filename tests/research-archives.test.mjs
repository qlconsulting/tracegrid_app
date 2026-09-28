import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { projectRoot, restoreResearchData } from '../scripts/restore-research-data.mjs';

const manifest = JSON.parse(readFileSync(join(projectRoot, 'data/research-archives.json'), 'utf8'));
function isolated() {
  const root = mkdtempSync(join(tmpdir(), 'tracegrid-research-'));
  mkdirSync(join(root, 'data'));
  cpSync(join(projectRoot, 'data/research-archives.json'), join(root, 'data/research-archives.json'));
  for (const file of manifest.files) {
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

test('the manifest cannot restore a file outside the research directory', () => {
  const root = isolated();
  try {
    const changed = structuredClone(manifest);
    changed.files[0].path = 'data/../outside.txt'; changed.files[0].archive = 'data/../outside.txt.br.base64';
    writeFileSync(join(root, 'data/research-archives.json'), JSON.stringify(changed));
    assert.throws(() => restoreResearchData(root), /Invalid research archive path/);
    assert.equal(existsSync(join(root, 'outside.txt')), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
