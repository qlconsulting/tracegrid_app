import { chmodSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'node_modules/wrangler/bin/wrangler.js');
if (!existsSync(target)) process.exit(0);
const bin = join(root, 'node_modules/.bin/wrangler');
writeFileSync(bin, `#!/bin/sh
cd "$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)"
exec node "./scripts/wrangler-workers-bin.mjs" "$@"
`, { mode: 0o755 });
chmodSync(bin, 0o755);
