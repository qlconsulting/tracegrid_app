import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AUTHORIZED_EMAIL } from '../lib/tracegrid/access-policy';
import { DEVELOPMENT_SIGN_IN_EMAIL, developmentSignInAllowed } from '../lib/tracegrid/development-sign-in';
import { checkOAuthAccount, OAUTH_ERROR_MESSAGES } from '../lib/tracegrid/oauth-policy';
import type { Identity } from '../lib/tracegrid/runtime/contracts';

const REFUSED = ['quintin@tracegrid.com', 'quintin@qlconsulting.com', 'quintin@leveragelab.ai', 'casey@example.com', ''];

function body(source: string, name: string): string {
  const start = source.indexOf(`function ${name}`);
  assert.notEqual(start, -1, name);
  const nexts = ['\nfunction ', '\nexport ', '\nasync function ', '\nexport async function ']
    .map(marker => source.indexOf(marker, start + name.length))
    .filter(index => index > start);
  return source.slice(start, nexts.length ? Math.min(...nexts) : source.length);
}

test('the temporary allowlist is only the governed administrator address', () => {
  assert.equal(DEVELOPMENT_SIGN_IN_EMAIL, 'quintin@tracegrid.ai');
  assert.equal(DEVELOPMENT_SIGN_IN_EMAIL, AUTHORIZED_EMAIL);
  assert.equal(developmentSignInAllowed(' Quintin@TraceGrid.ai '), true);
  for (const email of REFUSED) assert.equal(developmentSignInAllowed(email), false, email);
});

test('Google and OAuth accept only the temporary allowlist', async () => {
  const allowed: Identity = { subject: 'recOriginalOwner', email: DEVELOPMENT_SIGN_IN_EMAIL, role: 'administrator' };
  let cleared = 0;
  assert.deepEqual(await checkOAuthAccount({
    authenticate: async () => allowed,
    readUser: async () => ({ email: allowed.email }),
    clearSession: async () => { cleared++; },
  }), { success: true });
  assert.equal(cleared, 0);
  for (const email of REFUSED.filter(Boolean)) {
    cleared = 0;
    const actor: Identity = { ...allowed, email, role: 'user' };
    const result = await checkOAuthAccount({
      authenticate: async () => actor,
      readUser: async () => ({ email }),
      clearSession: async () => { cleared++; },
    });
    assert.deepEqual(result, { success: false, code: 'oauth_account_mismatch', error: OAUTH_ERROR_MESSAGES.oauth_account_mismatch });
    assert.equal(cleared, 1, email);
  }
});

test('the login form source does not prefill an email', () => {
  const form = readFileSync('app/login/login-form.tsx', 'utf8');
  const page = readFileSync('app/login/page.tsx', 'utf8');
  assert.doesNotMatch(form, /quintin@/i);
  assert.doesNotMatch(page, /quintin@/i);
  assert.match(form, /useState\(\s*""\s*\)/);
  assert.doesNotMatch(form, /defaultValue\s*=/);
});

test('email codes, OAuth exchange, popup relay, developer bypass, and request sessions call the temporary gate', () => {
  const auth = readFileSync('lib/auth.ts', 'utf8');
  const actions = readFileSync('app/login/actions.ts', 'utf8');
  const policy = readFileSync('lib/tracegrid/oauth-policy.ts', 'utf8');
  const proxy = readFileSync('proxy.ts', 'utf8');
  assert.match(body(auth, 'verifyCode'), /developmentSignInAllowed/);
  assert.match(body(auth, 'listedSession'), /developmentSignInAllowed/);
  assert.match(body(auth, 'exchangeOAuthCode'), /listedSession/);
  assert.match(body(auth, 'setSessionFromToken'), /listedSession/);
  assert.match(body(auth, 'startDeveloperPreviewSession'), /developmentSignInAllowed/);
  assert.match(body(auth, 'getSession'), /developmentSignInAllowed/);
  assert.match(body(actions, 'sendCodeAction'), /developmentSignInAllowed/);
  assert.match(body(actions, 'verifyCodeAction'), /developmentSignInAllowed/);
  assert.match(body(policy, 'checkOAuthAccount'), /developmentSignInAllowed/);
  assert.match(body(proxy, 'proxy'), /developmentSignInAllowed/);
});
