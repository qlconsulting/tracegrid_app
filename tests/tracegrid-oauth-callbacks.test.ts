import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { NextRequest, NextResponse } from 'next/server';
import { DIRECTORY_ACCESS_DENIED } from '../lib/tracegrid/runtime/listed-user';

type Provider = 'google' | 'teable';
/** Execute the actual route body with controlled native exchange/account services.
 * This exercises callback branching without submitting real OAuth credentials. */
function callback(provider: Provider, options: { exchangeFails?: boolean; rejectedAccount?: boolean; directoryDenied?: boolean } = {}) {
  const calls: string[] = [];
  const exports: { GET?: (request: NextRequest) => Promise<Response> } = {};
  const source = readFileSync(`app/auth/${provider}/callback/route.ts`, 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(compiled, { exports, require: (name: string) => {
    if (name === 'next/server') return { NextResponse };
    if (name === '@/lib/public-url') return { publicUrl: (request: NextRequest, path: string) => new URL(path, request.url) };
    if (name === '@/lib/tracegrid/runtime/listed-user') return { DIRECTORY_ACCESS_DENIED };
    if (name === '@/lib/auth') return { exchangeOAuthCode: async (code: string) => { calls.push(`exchange:${code}`); return options.directoryDenied ? { success: false, error: DIRECTORY_ACCESS_DENIED } : options.exchangeFails ? { success: false, error: 'The sign-in code expired.' } : { success: true }; } };
    if (name === '@/lib/tracegrid/oauth-account') return { confirmOAuthAccount: async () => { calls.push('confirm-account'); return options.rejectedAccount ? { success: false, code: 'oauth_account_mismatch', error: 'Choose the authorized account.' } : { success: true }; } };
    throw Error(`Unexpected callback dependency: ${name}`);
  } });
  assert(exports.GET);
  return { calls, request: (query: string) => exports.GET!(new NextRequest(`https://tracegrid.example/auth/${provider}/callback${query}`)) };
}

for (const provider of ['google', 'teable'] as const) {
  test(`${provider} native callback ignores historical mission and foreign redirects after sign-in`, async () => {
    for (const from of ['/mission?runId=historical', '/admin?tab=history', '//outside.example', 'https://outside.example']) {
      const route = callback(provider);
      const response = await route.request(`?code=one-time-code&from=${encodeURIComponent(from)}`);
      assert.equal(response.status, 307);
      assert.equal(response.headers.get('location'), 'https://tracegrid.example/');
      assert.deepEqual(route.calls, provider === 'google' ? ['exchange:one-time-code', 'confirm-account'] : ['exchange:one-time-code']);
    }
  });
  test(`${provider} refuses unlisted accounts without forwarding provider details`, async () => {
    const route = callback(provider, { directoryDenied: true });
    const response = await route.request('?code=unlisted');
    assert.equal(response.headers.get('location'), 'https://tracegrid.example/login?error=access_denied');
    assert.deepEqual(route.calls, ['exchange:unlisted']);
  });
  test(`${provider} native callback preserves missing-code, failed-exchange and popup behavior`, async () => {
    const missing = callback(provider);
    const response = await missing.request('');
    assert.equal(new URL(response.headers.get('location')!).searchParams.get('error'), `${provider}_failed`);
    assert.deepEqual(missing.calls, []);
    const failed = callback(provider, { exchangeFails: true });
    const failure = new URL((await failed.request('?code=expired')).headers.get('location')!);
    assert.equal(failure.pathname, '/login');
    assert.equal(failure.searchParams.get('message'), 'The sign-in code expired.');
    assert.deepEqual(failed.calls, ['exchange:expired']);
    const popup = callback(provider);
    const closed = await popup.request('?popup=1&code=do-not-exchange-here');
    assert.equal(closed.status, 200); assert.match(await closed.text(), /window\.close/); assert.deepEqual(popup.calls, []);
  });
}
test('Google completion rejects a mismatched native account before entering a workspace', async () => {
  const route = callback('google', { rejectedAccount: true });
  const response = await route.request('?code=wrong-account&from=%2Fmission');
  assert.equal(response.headers.get('location'), 'https://tracegrid.example/login?error=oauth_account_mismatch');
  assert.deepEqual(route.calls, ['exchange:wrong-account', 'confirm-account']);
});
