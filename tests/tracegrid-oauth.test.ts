import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AUTHORIZED_EMAIL } from '../lib/tracegrid/access-policy';
import { checkOAuthAccount, googleAccountHint, OAUTH_ERROR_MESSAGES } from '../lib/tracegrid/oauth-policy';
import type { Identity } from '../lib/tracegrid/runtime/contracts';

const administrator: Identity = { subject: 'recOriginalOwner', email: AUTHORIZED_EMAIL, role: 'administrator', workspaceSessionId: 'fresh-session' };

function session(actor: Identity | null, email: string | null) {
  let cleared = 0; let userReads = 0;
  return {
    dependencies: {
      authenticate: async () => actor,
      readUser: async () => { userReads++; return email === null ? null : { email }; },
      clearSession: async () => { cleared++; },
    },
    get cleared() { return cleared; }, get userReads() { return userReads; },
  };
}

test('Google receives the authorized address without changing native state, callback or PKCE', () => {
  const input = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  for (const [key, value] of Object.entries({ state: 'opaque native state /+?&', redirect_uri: 'https://auth.example.test/callback', code_challenge: 'unchanged-challenge', code_challenge_method: 'S256', scope: 'email profile', prompt: 'consent select_account', login_hint: 'stale@example.test' })) input.searchParams.set(key, value);
  const output = new URL(googleAccountHint(input.toString()));
  assert.equal(output.searchParams.get('login_hint'), AUTHORIZED_EMAIL);
  assert.deepEqual(output.searchParams.getAll('login_hint'), [AUTHORIZED_EMAIL]);
  assert.equal(output.searchParams.get('prompt'), 'consent select_account');
  for (const key of ['state', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'scope']) assert.equal(output.searchParams.get(key), input.searchParams.get(key));
});

test('Google hints the entered customer email without granting it access', () => {
  const output = new URL(googleAccountHint('https://accounts.google.com/o/oauth2/v2/auth?state=unchanged', ' Casey@Example.com '));
  assert.equal(output.searchParams.get('login_hint'), 'casey@example.com');
  assert.equal(output.searchParams.get('state'), 'unchanged');
  assert.equal(output.searchParams.get('prompt'), 'select_account');
});

test('a verified listed customer cannot complete Google sign-in during temporary development governance', async () => {
  const current = session({ ...administrator, subject: 'recListedCustomer', email: 'casey@example.com', role: 'user' }, 'casey@example.com');
  const result = await checkOAuthAccount(current.dependencies);
  assert.deepEqual(result, { success: false, code: 'oauth_account_mismatch', error: OAUTH_ERROR_MESSAGES.oauth_account_mismatch });
  assert.equal(current.cleared, 1);
});

test('an unchosen administrator record cannot complete sign-in', async () => {
  const current = session({ ...administrator, email: 'another@example.test' }, 'another@example.test');
  assert.equal((await checkOAuthAccount(current.dependencies)).success, false);
  assert.equal(current.cleared, 1);
});

test('interactive sign-in replaces a silent prompt and leaves broker URLs intact', () => {
  const hinted = new URL(googleAccountHint('https://accounts.google.com/o/oauth2/v2/auth?prompt=none'));
  assert.equal(hinted.searchParams.get('prompt'), 'select_account');
  const broker = 'https://auth.example.test/google?state=preserve%20exactly';
  assert.equal(googleAccountHint(broker), broker);
});

test('a verified enabled administrator completes sign-in without clearing its new workspace session', async () => {
  const current = session(administrator, AUTHORIZED_EMAIL);
  assert.deepEqual(await checkOAuthAccount(current.dependencies), { success: true });
  assert.equal(current.cleared, 0); assert.equal(current.userReads, 0);
});

for (const email of ['quintin@leveragelab.ai', 'support@tracegrid.ai', 'another@example.test']) {
  test(`a native token for ${email} is rejected with an account-selection explanation`, async () => {
    const current = session(null, email);
    const result = await checkOAuthAccount(current.dependencies);
    assert.deepEqual(result, { success: false, code: 'oauth_account_mismatch', error: OAUTH_ERROR_MESSAGES.oauth_account_mismatch });
    assert.equal(current.cleared, 1);
  });
}

test('email alone does not authorize a disabled, missing, or non-administrator record', async () => {
  for (const actor of [null, { ...administrator, role: 'worker' as const }]) {
    const current = session(actor, AUTHORIZED_EMAIL);
    const result = await checkOAuthAccount(current.dependencies);
    assert.equal(result.success, false);
    if (!result.success) assert.equal(result.code, 'oauth_access_denied');
    assert.equal(current.cleared, 1);
  }
});

test('an unconfirmed or expired native session cannot be reported as successful', async () => {
  const current = session(null, null);
  const result = await checkOAuthAccount(current.dependencies);
  assert.equal(result.success, false);
  if (!result.success) assert.equal(result.code, 'oauth_session_invalid');
  assert.equal(current.cleared, 1);
});

test('a failed permission lookup clears the pending session and gives a retry message', async () => {
  const current = session(null, AUTHORIZED_EMAIL);
  current.dependencies.authenticate = async () => { throw new Error('private upstream detail'); };
  const result = await checkOAuthAccount(current.dependencies);
  assert.deepEqual(result, { success: false, code: 'oauth_session_invalid', error: OAUTH_ERROR_MESSAGES.oauth_session_invalid });
  assert.equal(current.cleared, 1);
  assert(!JSON.stringify(result).includes('private upstream detail'));
});

test('failure to clear a rejected session never returns a successful sign-in', async () => {
  const current = session(null, AUTHORIZED_EMAIL);
  current.dependencies.clearSession = async () => { throw new Error('Cannot update cookies'); };
  await assert.rejects(() => checkOAuthAccount(current.dependencies), /Cannot update cookies/);
});
