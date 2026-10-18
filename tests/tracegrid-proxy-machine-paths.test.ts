import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { NextRequest, NextResponse } from 'next/server';
import { MISSION_RUNNER_PATH } from '../lib/tracegrid/conductor/runner-auth';
import { TEABLE_BUDGET_PATH } from '../lib/tracegrid/intelligence/teable-budget-auth';
import { REPORT_DELIVERY_PATH } from '../lib/tracegrid/report-delivery/runner-auth';
import { DEVELOPMENT_SIGN_IN_EMAIL, developmentSignInAllowed } from '../lib/tracegrid/development-sign-in';

type Proxy = (request: NextRequest) => Promise<Response>;

/** Runs the actual proxy. Session options are unset unless a test is checking an authenticated request. */
function loadProxy(options?: { sessionEmail?: string; previewEmail?: string }): Proxy {
  const exports: { proxy?: Proxy } = {};
  const compiled = ts.transpileModule(readFileSync('proxy.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const modules: Record<string, unknown> = {
    'next/server': { NextResponse },
    './lib/auth': {
      verifyJWT: async () => options?.sessionEmail ? { email: options.sessionEmail, sub: 'recPreviewAdmin12345' } : null,
      validateSessionToken: async () => { throw new Error('no session'); },
    },
    './lib/public-url': { publicUrl: (request: NextRequest, path: string) => new URL(path, request.url) },
    './lib/tracegrid/mcp-oauth-providers': { mcpOAuthSignInReturn: (path: string) => path },
    './lib/tracegrid/api-response': { SESSION_REQUIRED_MESSAGE: 'Sign in again.' },
    './lib/tracegrid/development-sign-in': { developmentSignInAllowed },
    './lib/tracegrid/preview-session': {
      PREVIEW_SESSION_COOKIE: 'preview',
      PREVIEW_SESSION_EMBEDDED_COOKIE: 'preview_embedded',
      readPreviewSessionToken: async () => options?.previewEmail ? { id: 'recPreviewAdmin12345', email: options.previewEmail, profile: { name: 'Quintin', provider: 'developer-preview' } } : null,
    },
    './lib/tracegrid/runtime/listed-user': {
      findEnabledListedUser: async (email: string) => email.trim().toLowerCase() === 'quintin@tracegrid.ai' ? { id: 'recPreviewAdmin12345', email: 'quintin@tracegrid.ai', role: 'Administrator' } : null,
      sessionMatchesListedUser: (id: string, email: string, listed: { id: string; email: string } | null) => Boolean(listed && listed.id === id && email.trim().toLowerCase() === listed.email),
    },
    './lib/tracegrid/conductor/runner-auth': { MISSION_RUNNER_PATH },
    './lib/tracegrid/intelligence/teable-budget-auth': { TEABLE_BUDGET_PATH },
    './lib/tracegrid/report-delivery/runner-auth': { REPORT_DELIVERY_PATH },
  };
  runInNewContext(compiled, { exports, URL, process: { env: { NEXT_PUBLIC_AUTH_PROVIDERS: 'email-otp,google' } }, require: (name: string) => {
    if (name in modules) return modules[name];
    throw new Error(`Unexpected proxy dependency: ${name}`);
  } });
  assert(exports.proxy);
  return exports.proxy;
}

const passes = (response: Response) => response.headers.get('x-middleware-next') === '1';

test('signed machine endpoints reach their own signature check without a browser session', async () => {
  const proxy = loadProxy();
  for (const path of [MISSION_RUNNER_PATH, TEABLE_BUDGET_PATH, REPORT_DELIVERY_PATH]) {
    assert.equal(passes(await proxy(new NextRequest(`https://tracegrid.example${path}`, { method: 'POST' }))), true, path);
  }
});

test('every other API path needs a session, including paths that contain a dot', async () => {
  const proxy = loadProxy();
  for (const path of ['/api/missions/other.json', '/api/teable-budget.json', '/api/teable-budget/extra', '/api/runtime', '/api/report-deliveries', '/api/report-deliveries/other.json']) {
    const response = await proxy(new NextRequest(`https://tracegrid.example${path}`, { method: 'POST' }));
    assert.equal(response.status, 401, path);
    assert.equal((await response.json()).error.code, 'authentication_required', path);
  }
});

test('static files still load and pages still redirect to sign-in', async () => {
  const proxy = loadProxy();
  assert.equal(passes(await proxy(new NextRequest('https://tracegrid.example/logo.png'))), true);
  const page = await proxy(new NextRequest('https://tracegrid.example/dashboard'));
  assert.equal(page.status, 307);
  assert.equal(new URL(page.headers.get('location')!).pathname, '/login');
});

test('an existing session or developer preview is accepted only for the temporary allowlist', async () => {
  const allowed = loadProxy({ sessionEmail: DEVELOPMENT_SIGN_IN_EMAIL });
  assert.equal(passes(await allowed(new NextRequest('https://tracegrid.example/dashboard', { headers: { cookie: 'app_session=token' } }))), true);
  for (const email of ['quintin@tracegrid.com', 'quintin@qlconsulting.com', 'quintin@leveragelab.ai', 'casey@example.com']) {
    const refused = loadProxy({ sessionEmail: email });
    const response = await refused(new NextRequest('https://tracegrid.example/dashboard', { headers: { cookie: 'app_session=token' } }));
    assert.equal(response.status, 307, email);
  }
  const preview = loadProxy({ previewEmail: DEVELOPMENT_SIGN_IN_EMAIL });
  assert.equal(passes(await preview(new NextRequest('https://tracegrid.example/dashboard', { headers: { cookie: 'preview=token' } }))), true);
  const otherPreview = loadProxy({ previewEmail: 'quintin@qlconsulting.com' });
  assert.equal((await otherPreview(new NextRequest('https://tracegrid.example/dashboard', { headers: { cookie: 'preview=token' } }))).status, 307);
});

test('anyone can reach document verification, and only at its exact paths', async () => {
  const proxy = loadProxy();
  assert.equal(passes(await proxy(new NextRequest('https://tracegrid.example/verify'))), true);
  assert.equal(passes(await proxy(new NextRequest('https://tracegrid.example/api/reports/verify', { method: 'POST' }))), true);
  assert.equal((await proxy(new NextRequest('https://tracegrid.example/api/reports/verify-batch', { method: 'POST' }))).status, 401);
  assert.equal((await proxy(new NextRequest('https://tracegrid.example/verify-access'))).status, 307);
});
