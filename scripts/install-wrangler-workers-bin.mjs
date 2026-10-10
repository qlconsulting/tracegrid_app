import { chmodSync, existsSync, readFileSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MARKER = 'tracegrid-wrangler-wrapper';

const wrapper = `#!/usr/bin/env node
// ${MARKER}
const { spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { dirname, join } = require('node:path');

function findRoot(start) {
  let dir = start;
  while (dir !== dirname(dir)) {
    if (existsSync(join(dir, 'scripts/wrangler-workers-bin.mjs'))) return dir;
    dir = dirname(dir);
  }
  return start;
}

const root = findRoot(__dirname);
const result = spawnSync(process.execPath, [join(root, 'scripts/wrangler-workers-bin.mjs'), ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
process.exit(result.status ?? 1);
`;

/**
 * Workers Builds and Pages both run node_modules/wrangler/bin/wrangler.js.
 * Move the real file aside once, then leave a JavaScript wrapper in its place.
 */
export function installWranglerWorkersBin(root) {
  const entry = join(root, 'node_modules/wrangler/bin/wrangler.js');
  const original = join(root, 'node_modules/wrangler/bin/wrangler.original.js');
  if (!existsSync(entry) && !existsSync(original)) return false;
  if (!existsSync(original)) renameSync(entry, original);
  else if (existsSync(entry) && !readFileSync(entry, 'utf8').includes(MARKER)) renameSync(entry, original);
  writeFileSync(entry, wrapper, { mode: 0o755 });
  chmodSync(entry, 0o755);
  // npm hardlinks .bin/wrangler to wrangler.js before postinstall. Unlink that
  // link so npx does not keep running the original file.
  const binDir = join(root, 'node_modules/.bin');
  const bin = join(binDir, 'wrangler');
  if (existsSync(binDir)) {
    if (existsSync(bin)) unlinkSync(bin);
    try {
      symlinkSync(join('..', 'wrangler', 'bin', 'wrangler.js'), bin);
    } catch {
      writeFileSync(bin, '#!/usr/bin/env node\nrequire("../wrangler/bin/wrangler.js");\n', { mode: 0o755 });
    }
    chmodSync(bin, 0o755);
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  installWranglerWorkersBin(join(dirname(fileURLToPath(import.meta.url)), '..'));
}
