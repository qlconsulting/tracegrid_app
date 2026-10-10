#!/usr/bin/env node
/**
 * Workers Builds runs `npx wrangler deploy`, `npx wrangler versions upload`, or
 * `npx wrangler preview` with no config path. The Pages file wrangler.toml has
 * no Worker entry. This wrapper points those commands at wrangler.worker.toml.
 * Pages commands are left unchanged. The publish script calls wrangler.js directly.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const VALUE_FLAGS = new Set(['--config', '-c', '--outdir', '--name', '--cwd', '--env', '--assets']);

export function prepareWranglerArgs(argv) {
  const args = [...argv];
  const hasConfig = args.some(arg => arg === '--config' || arg === '-c' || arg.startsWith('--config=') || arg.startsWith('-c='));
  const positional = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--') break;
    if (arg.startsWith('-')) {
      if (VALUE_FLAGS.has(arg)) index += 1;
      continue;
    }
    positional.push(arg);
  }
  const [command, sub] = positional;
  const workerCommand = command === 'deploy' || command === 'preview' || (command === 'versions' && (sub === 'upload' || sub === 'deploy'));
  if (workerCommand && !hasConfig) args.unshift('--config', 'wrangler.worker.toml');
  return { args, workerCommand };
}

function workersBuildRequested() {
  const value = process.env.WORKERS_CI;
  return value != null && value !== '' && value !== '0' && value !== 'false';
}

function main() {
  const { args, workerCommand } = prepareWranglerArgs(process.argv.slice(2));
  const entry = join(root, '.open-next/worker.js');
  if (workerCommand && workersBuildRequested() && process.env.TRACEGRID_WRANGLER_INNER !== '1' && !existsSync(entry)) {
    const built = spawnSync(process.execPath, [join(root, 'node_modules/@opennextjs/cloudflare/dist/cli/index.js'), 'build'], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, TRACEGRID_WRANGLER_INNER: '1' },
    });
    if (built.status !== 0) process.exit(built.status ?? 1);
  }
  const original = join(root, 'node_modules/wrangler/bin/wrangler.original.js');
  const wrangler = existsSync(original) ? original : join(root, 'node_modules/wrangler/bin/wrangler.js');
  const ran = spawnSync(process.execPath, [wrangler, ...args], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, TRACEGRID_WRANGLER_INNER: '1' },
  });
  process.exit(ran.status ?? 1);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
