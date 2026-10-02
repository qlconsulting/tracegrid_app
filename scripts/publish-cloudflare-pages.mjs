import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const assets = join(root, '.open-next/assets');
const dist = join(root, 'dist');
const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js');

// Pages injects the token. Local builds can use the same API key name.
if (!process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_API_KEY) {
  process.env.CLOUDFLARE_API_TOKEN = process.env.CLOUDFLARE_API_KEY;
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(assets, dist, { recursive: true });

const deploy = Boolean(process.env.CLOUDFLARE_API_TOKEN);
const args = [wrangler, 'deploy', '--config', 'wrangler.worker.toml'];
if (!deploy) args.push('--dry-run', '--outdir', join(root, '.open-next/pages-bundle'));
const published = spawnSync(process.execPath, args, {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
if (published.status !== 0) process.exit(published.status ?? 1);
if (process.env.CF_PAGES === '1' && !deploy) {
  console.error('Cloudflare Pages build is missing CLOUDFLARE_API_TOKEN, so the Worker was not published.');
  process.exit(1);
}
console.log(deploy
  ? 'Deployed the TraceGrid Worker. Pages output is the static assets in dist.'
  : 'Pages output directory is dist.');
