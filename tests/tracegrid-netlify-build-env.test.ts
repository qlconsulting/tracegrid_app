import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { secretsHiddenFromBuild } from '../scripts/netlify-build-env.mjs';

test('the build hides provider secrets and keeps the TraceGrid connection settings', () => {
  const hidden = secretsHiddenFromBuild({
    TEABLE_APP_TOKEN: 'keep', TEABLE_AI_API_KEY: 'keep', NEXT_PUBLIC_AUTH_PROVIDERS: 'keep', NODE_ENV: 'production', PATH: '/usr/bin',
    RTRVR_API_KEY: 'hide', GOOGLE_FACT_CHECK_API_KEY: 'hide', MCP_TOKEN_VAULT_KEY: 'hide', AXIOMFORGE_URL: 'hide', BLITZREELS_MCP_ACCESS_TOKEN: 'hide',
    SOME_FEATURE_FLAG: 'keep-unrelated',
  });
  assert.deepEqual(hidden, ['AXIOMFORGE_URL', 'BLITZREELS_MCP_ACCESS_TOKEN', 'GOOGLE_FACT_CHECK_API_KEY', 'MCP_TOKEN_VAULT_KEY', 'RTRVR_API_KEY']);
});

test('sourcing the build setup removes a provider secret from the same shell and still runs the worker build', () => {
  const build = JSON.parse(readFileSync('package.json', 'utf8')).scripts['build:next'] as string;
  assert.match(build, /scripts\/build-mission-worker\.mjs/);
  const output = execFileSync('sh', ['-c', '. ./scripts/netlify-build-env.sh; printf "secret:%s token:%s\\n" "${RTRVR_API_KEY-gone}" "${TEABLE_APP_TOKEN-gone}"'], {
    env: { ...process.env, RTRVR_API_KEY: 'should-not-remain', TEABLE_APP_TOKEN: 'kept-token' },
    encoding: 'utf8',
  });
  assert.match(output, /secret:gone token:kept-token/);
  assert.doesNotMatch(output, /should-not-remain/);
});
