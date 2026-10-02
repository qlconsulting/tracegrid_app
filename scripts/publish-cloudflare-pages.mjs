import { createRequire } from 'node:module';
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const assets = join(root, '.open-next/assets');
const bundleDir = join(root, '.open-next/pages-bundle');
const dist = join(root, 'dist');
const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js');

rmSync(bundleDir, { recursive: true, force: true });
rmSync(dist, { recursive: true, force: true });
mkdirSync(bundleDir, { recursive: true });

const bundled = spawnSync(process.execPath, [wrangler, 'deploy', '--config', 'wrangler.worker.toml', '--dry-run', '--outdir', bundleDir], {
  cwd: root,
  stdio: 'inherit',
});
if (bundled.status !== 0) process.exit(bundled.status ?? 1);

cpSync(assets, dist, { recursive: true });
const esbuild = createRequire(import.meta.resolve('wrangler/package.json')).resolve('esbuild/bin/esbuild');
const minified = spawnSync(esbuild, [join(bundleDir, 'worker.js'), '--minify', `--outfile=${join(dist, '_worker.js')}`, '--legal-comments=none', '--allow-overwrite'], {
  cwd: root,
  stdio: 'inherit',
});
if (minified.status !== 0) process.exit(minified.status ?? 1);
for (const name of readdirSync(bundleDir)) {
  if (name.endsWith('.wasm')) cpSync(join(bundleDir, name), join(dist, name));
}
console.log('Pages output directory is dist.');
