/* Real preview sign-in/logout; controlled mission reads/writes, no live mission mutations. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const origin = process.env.TRACEGRID_TEST_ORIGIN || 'http://127.0.0.1:3000';
const fixture = JSON.parse(fs.readFileSync(process.env.CANCELLATION_UI_FIXTURE || '/tmp/tracegrid-session-browser.json', 'utf8'));
const readiness = { ready: true, canConfigure: true, canExecute: true, dependencies: [] };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/local/bin/chromium', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage(); const errors = [], sessions = new Map(); let writes = 0;
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url());
    const cookie = await request.headerValue('cookie') || '';
    const key = cookie.match(/(?:^|;\s*)tracegrid_workspace_session=([^;]+)/)?.[1] || 'missing';
    if (!sessions.has(key)) sessions.set(key, { ...structuredClone(fixture.clearedWorkspace), revision: 0 });
    const workspace = sessions.get(key);
    const reply = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.pathname === '/api/beacon') return route.fulfill({ status: 204 });
    if (request.method() !== 'GET') {
      if (url.pathname === '/api/workspace' && request.method() === 'PATCH') {
        const body = request.postDataJSON(); assert.equal(body.revision, workspace.revision);
        writes++; Object.assign(workspace, body.patch, { revision: workspace.revision + 1 }); return reply(workspace);
      }
      return reply({ error: { message: 'Live mutations are blocked by the browser test.' } }, 503);
    }
    if (url.pathname === '/api/runtime') return reply({ readiness, registry: { ...fixture.finalRegistry, activeMissionId: null } });
    if (url.pathname === '/api/workspace') return reply(url.searchParams.get('view') === 'history' ? { archives: [], audits: [] } : workspace);
    if (url.pathname === '/api/missions') return reply(url.searchParams.has('runId') ? fixture.final : { ...fixture.history, capabilities: { ready: true, blockers: [] } });
    if (url.pathname === '/api/persistence') return reply({ mode: 'TEABLE_CLOUD', durability: 'durable', pending: [], cloudfilt: { message: '' } });
    return reply({});
  });
  const nonce = async () => (await context.cookies()).find(cookie => cookie.name === 'tracegrid_workspace_session')?.value;
  async function signIn() {
    await page.goto(origin + '/login?from=' + encodeURIComponent('/mission?run=' + fixture.final.run.id));
    await page.getByRole('button', { name: 'Developer bypass', exact: true }).click();
    await page.waitForURL(url => url.pathname === '/', { timeout: 60000 });
    await page.getByText('No mission selected. Start a new mission or choose a saved mission to reference.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('combobox', { name: 'Mission data view' }).inputValue(), 'active');
  }
  async function intake(expected = '') {
    await page.goto(origin + '/mission');
    const name = page.getByRole('textbox', { name: 'Mission Name', exact: true });
    await name.waitFor(); await page.getByRole('button', { name: 'Save Draft', exact: true }).waitFor();
    await page.waitForFunction(() => !document.querySelector('input[aria-label="Mission Name"]')?.disabled && !document.querySelector('fieldset')?.disabled);
    assert.equal(await name.inputValue(), expected); return name;
  }
  async function logout() {
    await page.getByRole('button', { name: 'Open user menu' }).first().click();
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await page.waitForURL(url => url.pathname === '/login');
    assert.equal(await nonce(), undefined);
    assert.equal((await context.cookies()).some(cookie => cookie.name === 'tracegrid_preview_session'), false);
  }
  try {
    await signIn(); const firstNonce = await nonce(); assert(firstNonce);
    await (await intake()).fill('Draft from first login');
    await page.getByRole('button', { name: 'Save Draft', exact: true }).click();
    await page.getByText('Draft saved to TraceGrid.', { exact: true }).waitFor();
    await intake('Draft from first login'); assert.equal(await nonce(), firstNonce);
    await page.getByRole('textbox', { name: 'Mission Name', exact: true }).fill('Unsaved first-login edit');
    assert(await page.evaluate(() => Object.keys(sessionStorage).some(key => key.startsWith('tracegrid-recoverable-workspace:'))));
    await logout(); await signIn(); const secondNonce = await nonce(); assert.notEqual(secondNonce, firstNonce);
    await intake(); assert.equal(await page.getByRole('region', { name: 'Local draft recovery' }).count(), 0);
    assert.equal(sessions.get(firstNonce).draft.name, 'Draft from first login');
    await page.getByRole('combobox', { name: 'Mission data view' }).selectOption(fixture.final.run.id);
    assert.equal(await page.getByRole('combobox', { name: 'Mission data view' }).inputValue(), fixture.final.run.id);
    assert.equal(await page.getByRole('textbox', { name: 'Mission Name', exact: true }).inputValue(), '');
    await page.goto(origin + '/mission?run=' + fixture.final.run.id);
    await page.getByRole('heading', { name: fixture.before.name, exact: true }).waitFor();
    await intake(); assert.equal(writes, 1);
    // Simulate an expired authentication cookie while retaining browser storage.
    await context.clearCookies({ name: 'tracegrid_preview_session' });
    await page.goto(origin + '/mission?run=' + fixture.final.run.id);
    await page.waitForURL(url => url.pathname === '/login');
    await signIn(); assert.notEqual(await nonce(), secondNonce); await intake();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.deepEqual(errors, []);
    const embeddedContext = await browser.newContext();
    await embeddedContext.route('**/__session-frame', route => route.fulfill({ contentType: 'text/html', body: '<iframe src="/login?from=%2Fmission%3Frun%3Dold" style="width:100%;height:900px"></iframe>' }));
    await embeddedContext.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/beacon') return route.fulfill({ status: 204 });
      const data = path === '/api/runtime' ? { readiness, registry: { ...fixture.finalRegistry, activeMissionId: null } } : path === '/api/workspace' ? fixture.clearedWorkspace : {};
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
    });
    const parent = await embeddedContext.newPage();
    await parent.goto(origin + '/__session-frame');
    const frameView = parent.frameLocator('iframe');
    await frameView.getByRole('button', { name: 'Developer bypass', exact: true }).click();
    await frameView.getByText('No mission selected. Start a new mission or choose a saved mission to reference.', { exact: true }).waitFor();
    const embeddedNonce = (await embeddedContext.cookies()).find(cookie => cookie.name === 'tracegrid_workspace_session_embedded');
    assert(embeddedNonce?.partitionKey); assert.equal(embeddedNonce.sameSite, 'None'); assert(embeddedNonce.httpOnly && embeddedNonce.secure);
    await frameView.getByRole('button', { name: 'Open user menu' }).first().click();
    await frameView.getByRole('button', { name: 'Log out', exact: true }).click();
    await frameView.getByRole('button', { name: 'Developer bypass', exact: true }).waitFor();
    assert.equal((await embeddedContext.cookies()).some(cookie => cookie.name === 'tracegrid_workspace_session_embedded' || cookie.name === 'tracegrid_preview_session_embedded'), false);
    await frameView.getByRole('button', { name: 'Developer bypass', exact: true }).click();
    await frameView.getByText('No mission selected. Start a new mission or choose a saved mission to reference.', { exact: true }).waitFor();
    assert.notEqual((await embeddedContext.cookies()).find(cookie => cookie.name === 'tracegrid_workspace_session_embedded')?.value, embeddedNonce.value);
    await embeddedContext.close();
    console.log('PASS: fresh sign-in ignores old mission URL; same-session reload retains draft; logout clears session cookies; relogin starts blank; old local recovery stays hidden; explicit history selection preserves blank workspace; expired sign-in starts blank; mobile layout fits; embedded sign-in/logout rotates partitioned sessions.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
