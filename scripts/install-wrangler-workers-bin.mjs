import { chmodSync, existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const wrapper = `#!/bin/sh
cd "$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)"
exec node "./scripts/wrangler-workers-bin.mjs" "$@"
`;

/** Replace node_modules/.bin/wrangler with a new file. Unlink first so a symlink or hard link cannot rewrite wrangler.js. */
export function installWranglerWorkersBin(root) {
  const target = join(root, 'node_modules/wrangler/bin/wrangler.js');
  if (!existsSync(target)) return false;
  const bin = join(root, 'node_modules/.bin/wrangler');
  if (existsSync(bin)) unlinkSync(bin);
  writeFileSync(bin, wrapper, { mode: 0o755 });
  chmodSync(bin, 0o755);
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  installWranglerWorkersBin(join(dirname(fileURLToPath(import.meta.url)), '..'));
}
