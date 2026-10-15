import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const assets = join(root, '.open-next/assets');
const dist = join(root, 'dist');
const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js');

// Next loads this with require(this.middlewareManifestPath). Wrangler turns that
// dynamic require into an esbuild helper that Workers reject at runtime.
const dynamicMiddlewareRequire = 'getMiddlewareManifest(){return this.minimalMode?null:require(this.middlewareManifestPath)}';

function inlineMiddlewareManifest() {
  const handlerPath = join(root, '.open-next/server-functions/default/handler.mjs');
  const manifestPaths = [
    join(root, '.open-next/server-functions/default/.next/server/middleware-manifest.json'),
    join(root, '.next/server/middleware-manifest.json'),
  ];
  const manifestPath = manifestPaths.find((candidate) => existsSync(candidate));
  if (!existsSync(handlerPath) || !manifestPath) {
    console.error('OpenNext bundle is missing the server handler or middleware-manifest.json.');
    process.exit(1);
  }
  const source = readFileSync(handlerPath, 'utf8');
  const manifest = JSON.stringify(JSON.parse(readFileSync(manifestPath, 'utf8')));
  const inlined = `getMiddlewareManifest(){return this.minimalMode?null:${manifest}}`;
  const occurrences = source.split(dynamicMiddlewareRequire).length - 1;
  if (occurrences === 1) {
    const patched = source.replace(dynamicMiddlewareRequire, inlined);
    if (patched.includes('require(this.middlewareManifestPath)')) {
      console.error('Middleware manifest require remained after the publish patch.');
      process.exit(1);
    }
    writeFileSync(handlerPath, patched);
    console.log('Inlined middleware-manifest.json into the OpenNext server handler.');
    return;
  }
  if (occurrences === 0 && source.includes(inlined)) {
    console.log('Middleware manifest require is already inlined.');
    return;
  }
  // OpenNext patches getMiddlewareManifest to return null, so Next 16's compiled server no longer contains this require. The Workers failure mode is that require, so its absence continues to the lock gate. Any remaining require still stops publication.
  if (occurrences === 0 && !source.includes('require(this.middlewareManifestPath)')) {
    console.log('OpenNext removed the dynamic middleware manifest require. Continuing to the governance lock gate.');
    return;
  }
  console.error(`Expected one dynamic middleware manifest require before publish, found ${occurrences}.`);
  process.exit(1);
}

inlineMiddlewareManifest();

// A lock failure stops publication. GitHub branch protection is unavailable on this private plan, so this is the gate that keeps an unlocked commit off the Worker.
function enforceGovernanceLocks() {
  console.log('Running governance lock tests and pnpm test:prompt-hardening-lock before Worker publish.');
  const lockTests = [
    'tests/tracegrid-axiom-optimize-lock.test.ts',
    'tests/tracegrid-command-tool-authority-lock.test.ts',
    'tests/tracegrid-intake-gates-lock.test.ts',
    'tests/tracegrid-gridicon-lock.test.ts',
    'tests/tracegrid-mission-tool-containment-lock.test.ts',
    'tests/tracegrid-split-ops-lock.test.ts',
    'tests/tracegrid-intake-context-lock.test.ts',
    'tests/tracegrid-intake-ingestion-lock.test.ts',
    'tests/tracegrid-mission-specification-lock.test.ts',
    'tests/tracegrid-report-standard-lock.test.ts',
    'tests/tracegrid-prompt-hardening-lock.test.ts',
    'tests/tracegrid-output-leak-guard.test.ts',
    'tests/tracegrid-usage-limits-lock.test.ts',
  ];
  const result = spawnSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', '--test', '--test-concurrency=1', ...lockTests], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  if (result.status !== 0) {
    console.error('Governance lock tests failed. The Worker was not published.');
    process.exit(1);
  }
}

enforceGovernanceLocks();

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
const pagesBranch = process.env.CF_PAGES_BRANCH ?? '';
const pagesProduction = process.env.CF_PAGES === '1' && pagesBranch === 'main';
if (pagesProduction && !deploy) {
  console.error('Cloudflare Pages production build is missing CLOUDFLARE_API_TOKEN, so the Worker was not published.');
  process.exit(1);
}
if (process.env.CF_PAGES === '1' && !deploy) {
  console.log(`Preview branch ${pagesBranch || '(unset)'} has no CLOUDFLARE_API_TOKEN. The Worker was not published. Pages output is the static assets in dist.`);
}
console.log(deploy
  ? 'Deployed the TraceGrid Worker. Pages output is the static assets in dist.'
  : 'Pages output directory is dist.');
