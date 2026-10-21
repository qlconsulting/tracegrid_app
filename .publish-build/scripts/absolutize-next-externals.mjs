import { lstatSync, readdirSync, readlinkSync, symlinkSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Next writes relative symlinks for external packages. OpenNext copies them deeper, so those links must be absolute. */
function absolutize(directory) {
  let names;
  try { names = readdirSync(directory); } catch { return; }
  for (const name of names) {
    const path = join(directory, name);
    let stat;
    try { stat = lstatSync(path); } catch { continue; }
    if (!stat.isSymbolicLink()) continue;
    const target = resolve(directory, readlinkSync(path));
    unlinkSync(path);
    symlinkSync(target, path);
  }
}

const root = process.cwd();
absolutize(join(root, '.next/node_modules'));
absolutize(join(root, '.next/standalone/.next/node_modules'));
