#!/usr/bin/env node
// Copies the secrets Teable grants this app into the Netlify site's environment, server to server.
// Teable injects granted secrets only where it runs the app, so run this in the app's Teable preview sandbox:
//   node scripts/sync-secrets-to-netlify.mjs                        names only: what would be added
//   node scripts/sync-secrets-to-netlify.mjs --apply --redeploy     add missing secrets, then redeploy production
//   add --overwrite to also replace secrets Netlify already has (after rotating a key in Teable)
// Values are sent only to api.netlify.com and are never printed.
import { pathToFileURL } from 'node:url';

export const NETLIFY_SITE_ID = 'e8e3fff3-1a3e-4d49-bed4-792a78266442';
const TRACEGRID_APP_ID = 'appbZgHbvZ5bQ0pmIeb';
const CONTEXTS = ['production', 'deploy-preview', 'branch-deploy'];
// Runtime and functions only. Provider secrets are not needed to build the app, and injecting
// them into the build environment made the production build exit before it could publish.
const SCOPES = ['functions', 'runtime'];
// Teable injects AI access separately from granted secrets.
const PLATFORM_VARIABLES = ['TEABLE_AI_API_KEY', 'TEABLE_AI_API_BASE_URL'];
// Netlify keeps its own Teable connection settings, and the Netlify token stays in Teable.
const NEVER_COPIED = /^(TEABLE_|NETLIFY_|NEXT_|NODE_|VERCEL_|AWS_)/;

async function read(response, what) {
  const settled = await response;
  if (!settled.ok) throw new Error(`${what} failed (HTTP ${settled.status}).`);
  return settled.json();
}

export async function syncSecretsToNetlify({ env = process.env, fetch = globalThis.fetch, log = console.log, apply = false, overwrite = false, redeploy = false } = {}) {
  const teable = env.TEABLE_API_URL?.replace(/\/$/, ''), appToken = env.TEABLE_APP_TOKEN, appId = env.TEABLE_APP_ID || TRACEGRID_APP_ID, netlifyToken = env.NETLIFY_ACCESS_TOKEN;
  const site = env.NETLIFY_SITE_ID || NETLIFY_SITE_ID;
  if (!teable || !appToken) throw new Error('Run this where Teable injects the app environment: TEABLE_API_URL and TEABLE_APP_TOKEN are required.');
  if (!netlifyToken) throw new Error('NETLIFY_ACCESS_TOKEN is not available in this environment. Grant it to the app in Teable first.');
  const { grants } = await read(fetch(`${teable}/api/credential/resource/app/${appId}`, { headers: { Authorization: `Bearer ${appToken}` }, cache: 'no-store' }), 'Reading the granted secret names');
  const granted = grants.filter(grant => grant.credentialType === 'secret').map(grant => grant.alias).filter(alias => !NEVER_COPIED.test(alias));
  const aliases = [...new Set([...granted, ...PLATFORM_VARIABLES])].sort();
  const netlify = (method, path, body) => fetch(`https://api.netlify.com/api/v1${path}`, { method, headers: { Authorization: `Bearer ${netlifyToken}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const { account_id: account } = await read(netlify('GET', `/sites/${site}`), 'Reading the Netlify site');
  const existing = new Set((await read(netlify('GET', `/accounts/${account}/env?site_id=${site}`), 'Listing Netlify variables')).map(variable => variable.key));
  const summary = { added: [], replaced: [], kept: [], missing: [], invalid: [], failed: [] };
  for (const alias of aliases) {
    const value = env[alias];
    if (!value?.trim()) { summary.missing.push(alias); continue; }
    if (/[\r\n]/.test(value)) { summary.invalid.push(alias); continue; }
    const present = existing.has(alias);
    if (present && !overwrite) { summary.kept.push(alias); continue; }
    const outcome = present ? summary.replaced : summary.added;
    if (!apply) { outcome.push(alias); continue; }
    const definition = { key: alias, scopes: SCOPES, is_secret: true, values: CONTEXTS.map(context => ({ context, value })) };
    const response = present
      ? await netlify('PUT', `/accounts/${account}/env/${encodeURIComponent(alias)}?site_id=${site}`, definition)
      : await netlify('POST', `/accounts/${account}/env?site_id=${site}`, [definition]);
    if (response.ok) outcome.push(alias); else summary.failed.push(`${alias} (HTTP ${response.status})`);
  }
  const verb = apply ? '' : 'Would be ';
  log(`${verb}added (${summary.added.length}): ${summary.added.join(', ') || 'none'}`);
  log(`${verb}replaced (${summary.replaced.length}): ${summary.replaced.join(', ') || 'none'}`);
  log(`Kept as Netlify already has them (${summary.kept.length}): ${summary.kept.join(', ') || 'none'}`);
  if (summary.missing.length) log(`Granted but not present in this environment (${summary.missing.length}): ${summary.missing.join(', ')}`);
  if (summary.invalid.length) log(`Skipped because the value spans lines (${summary.invalid.length}): ${summary.invalid.join(', ')}`);
  if (summary.failed.length) log(`Failed (${summary.failed.length}): ${summary.failed.join(', ')}`);
  if (apply && redeploy) {
    if (summary.failed.length) log('Production redeploy not started because some secrets failed.');
    else { const build = await netlify('POST', `/sites/${site}/builds`, {}); log(build.ok ? 'Production redeploy started.' : `Production redeploy not started (HTTP ${build.status}).`); }
  }
  return summary;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const flags = new Set(process.argv.slice(2));
  syncSecretsToNetlify({ apply: flags.has('--apply'), overwrite: flags.has('--overwrite'), redeploy: flags.has('--redeploy') })
    .then(summary => { if (summary.failed.length) process.exitCode = 1; })
    .catch(error => { console.error(error instanceof Error ? error.message : 'Secret sync failed.'); process.exitCode = 1; });
}
