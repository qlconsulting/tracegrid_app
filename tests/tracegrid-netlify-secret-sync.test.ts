import assert from 'node:assert/strict';
import { test } from 'node:test';
import { syncSecretsToNetlify, NETLIFY_SITE_ID } from '../scripts/sync-secrets-to-netlify.mjs';

const values: Record<string, string> = { RTRVR_API_KEY: 'rtrvr-secret-value', TAVILY_API_KEY: 'tavily-secret-value', CREATOR_INSIGHTS_API_KEY: 'creator-secret-value', MCP_TOKEN_VAULT_KEY: 'vault-secret-value', MULTILINE_API_KEY: 'first\nsecond', TEABLE_AI_API_KEY: 'ai-secret-value', TEABLE_AI_API_BASE_URL: 'https://app.teable.ai/api/v1/ai-proxy' };
const env = { ...values, TEABLE_API_URL: 'https://teable.test/', TEABLE_APP_TOKEN: 'app-token-value', TEABLE_APP_ID: 'appController', NETLIFY_ACCESS_TOKEN: 'netlify-token-value' };
const grants = ['RTRVR_API_KEY', 'TAVILY_API_KEY', 'CREATOR_INSIGHTS_API_KEY', 'MCP_TOKEN_VAULT_KEY', 'MULTILINE_API_KEY', 'UNSET_API_KEY', 'NETLIFY_ACCESS_TOKEN', 'TEABLE_INTERNAL_KEY'].map(alias => ({ alias, credentialType: 'secret' }));
function harness(existing: string[], status = 201) {
  const writes: { method: string; url: string; body: any }[] = [], lines: string[] = [];
  const fetch = async (input: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    const method = init.method ?? 'GET', url = String(input);
    if (url.startsWith('https://teable.test/')) { assert.equal(init.headers?.Authorization, 'Bearer app-token-value'); assert.equal(url, 'https://teable.test/api/credential/resource/app/appController'); return Response.json({ grants: [...grants, { alias: 'GOOGLE_SHEET', credentialType: 'connection' }] }); }
    assert(url.startsWith('https://api.netlify.com/api/v1/'), url); assert.equal(init.headers?.Authorization, 'Bearer netlify-token-value');
    if (method === 'GET' && url.endsWith(`/sites/${NETLIFY_SITE_ID}`)) return Response.json({ account_id: 'account-1' });
    if (method === 'GET') return Response.json(existing.map(key => ({ key })));
    writes.push({ method, url, body: init.body ? JSON.parse(init.body) : undefined });
    return new Response(null, { status: method === 'POST' && url.endsWith('/builds') ? 200 : status });
  };
  return { writes, lines, run: (options: object) => syncSecretsToNetlify({ env, fetch: fetch as never, log: line => lines.push(line), ...options }) };
}
const secretValues = [...Object.values(values), 'app-token-value', 'netlify-token-value'];

test('a dry run lists names only and writes nothing', async () => {
  const h = harness(['CREATOR_INSIGHTS_API_KEY', 'TEABLE_AI_API_KEY', 'TEABLE_AI_API_BASE_URL']);
  const summary = await h.run({});
  assert.deepEqual(summary.added, ['MCP_TOKEN_VAULT_KEY', 'RTRVR_API_KEY', 'TAVILY_API_KEY']);
  assert.deepEqual(summary.kept, ['CREATOR_INSIGHTS_API_KEY', 'TEABLE_AI_API_BASE_URL', 'TEABLE_AI_API_KEY']);
  assert.deepEqual(summary.missing, ['UNSET_API_KEY']); assert.deepEqual(summary.invalid, ['MULTILINE_API_KEY']);
  assert.equal(h.writes.length, 0); assert.match(h.lines[0], /^Would be added \(3\)/);
  for (const value of secretValues) assert(!h.lines.join('\n').includes(value));
});
test('applying adds missing secrets in every deploy context, keeps existing ones and never copies Teable or Netlify credentials', async () => {
  const h = harness(['CREATOR_INSIGHTS_API_KEY']);
  const summary = await h.run({ apply: true, redeploy: true });
  assert.deepEqual(summary.added, ['MCP_TOKEN_VAULT_KEY', 'RTRVR_API_KEY', 'TAVILY_API_KEY', 'TEABLE_AI_API_BASE_URL', 'TEABLE_AI_API_KEY']);
  const created = h.writes.filter(write => write.method === 'POST' && write.url.includes('/env?site_id='));
  assert.equal(created.length, 5);
  for (const { body } of created) { const [definition] = body; assert.equal(definition.is_secret, true); assert.deepEqual(definition.scopes, ['builds', 'functions', 'runtime']); assert.deepEqual(definition.values.map((item: { context: string }) => item.context), ['production', 'deploy-preview', 'branch-deploy']); assert.equal(definition.values[0].value, values[definition.key]); }
  const sent = JSON.stringify(h.writes);
  for (const forbidden of ['NETLIFY_ACCESS_TOKEN', 'TEABLE_INTERNAL_KEY', 'TEABLE_APP_TOKEN', 'app-token-value', 'netlify-token-value', 'creator-secret-value']) assert(!sent.includes(forbidden), forbidden);
  assert(h.writes.some(write => write.url.endsWith(`/sites/${NETLIFY_SITE_ID}/builds`)));
  for (const value of secretValues) assert(!h.lines.join('\n').includes(value));
});
test('overwrite replaces existing secrets; a failed write blocks the redeploy', async () => {
  const replaced = harness(['CREATOR_INSIGHTS_API_KEY'], 200);
  const summary = await replaced.run({ apply: true, overwrite: true });
  assert.deepEqual(summary.replaced, ['CREATOR_INSIGHTS_API_KEY']);
  const put = replaced.writes.find(write => write.method === 'PUT')!;
  assert(put.url.includes('/env/CREATOR_INSIGHTS_API_KEY?site_id=')); assert.equal(put.body.values[0].value, 'creator-secret-value');
  const failing = harness([], 403);
  const failed = await failing.run({ apply: true, redeploy: true });
  assert.equal(failed.failed.length, 6); assert(!failing.writes.some(write => write.url.endsWith('/builds'))); assert.match(failing.lines.join('\n'), /redeploy not started because some secrets failed/);
});
test('the sync refuses to run without the Teable app environment or a Netlify token', async () => {
  await assert.rejects(syncSecretsToNetlify({ env: { NETLIFY_ACCESS_TOKEN: 'x' }, fetch: (async () => { throw Error('No request may be made'); }) as never, log: () => {} }), /Teable injects the app environment/);
  await assert.rejects(syncSecretsToNetlify({ env: { TEABLE_API_URL: 'https://teable.test', TEABLE_APP_TOKEN: 'a', TEABLE_APP_ID: 'b' }, fetch: (async () => { throw Error('No request may be made'); }) as never, log: () => {} }), /NETLIFY_ACCESS_TOKEN/);
});
