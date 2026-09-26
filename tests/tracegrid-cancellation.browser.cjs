/* Controlled browser regression: no live mission, AI, or provider writes. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('/usr/local/lib/node_modules/playwright');

const origin = process.env.TRACEGRID_TEST_ORIGIN || 'http://127.0.0.1:3000';
const fixture = JSON.parse(fs.readFileSync(process.env.CANCELLATION_UI_FIXTURE || '/tmp/tracegrid-cancellation-fixture.json', 'utf8'));
const runId = fixture.before.run.id;
const readiness = { ready: true, canConfigure: true, canExecute: true, dependencies: [] };
const results = [];

async function mount(browser, storageState, { mobile = false, mode = 'instant', path = `/mission?run=${runId}`, historical = false, remembered = false } = {}) {
  const context = await browser.newContext({ storageState, viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const state = { settled: historical, requested: remembered, writes: [], failWorkspace: false, draft: null };
  const pending = { ...fixture.before, execution: 'cancelling', cancellation: fixture.final.cancellation, canReconcile: false };
  await context.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (request.method() !== 'GET') {
      if (url.pathname === '/api/beacon') return route.fulfill({ status: 204 });
      state.writes.push({ path: url.pathname, body: request.postDataJSON() });
      if (url.pathname === '/api/missions' && request.postDataJSON().action === 'cancel') {
        if (mode === 'failure') return reply({ error: { message: 'Controlled cancellation save failure.' } }, 503);
        state.requested = true;
        if (mode === 'instant') state.settled = true;
        return reply(state.settled ? fixture.final : pending);
      }
      return reply({ error: { message: 'Unexpected test mutation blocked.' } }, 503);
    }
    if (url.pathname === '/api/missions') return reply(url.searchParams.has('runId') ? state.settled ? fixture.final : state.requested ? pending : fixture.before : { ...fixture.history, capabilities: { ready: true, blockers: [] } });
    if (url.pathname === '/api/workspace') {
      if (state.failWorkspace) return reply({ error: { message: 'Controlled workspace read failure.' } }, 503);
      if (url.searchParams.get('view') === 'history') return reply({ archives: [{ id: 'cancel-archive', missionId: runId, at: fixture.final.run.updatedAt, reason: 'Terminal mission persisted', workspace: fixture.workspace }], audits: [] });
      return reply(state.draft || (state.settled ? fixture.clearedWorkspace : fixture.workspace));
    }
    if (url.pathname === '/api/runtime') return reply({ readiness, registry: state.settled ? fixture.finalRegistry : fixture.registry });
    if (url.pathname === '/api/persistence') return reply({ mode: 'TEABLE_CLOUD', durability: 'durable', pending: [], cloudfilt: { message: '' } });
    return reply({});
  });
  if (remembered) await context.addInitScript(id => sessionStorage.setItem('tracegrid-cancellation-return', id), runId);
  await page.goto(origin + path);
  return { page, context, state, errors };
}

async function confirm(page) {
  await page.getByRole('button', { name: 'Cancel mission', exact: true }).click();
  await page.getByRole('alertdialog').waitFor();
  await page.getByRole('button', { name: 'Confirm cancellation', exact: true }).click();
}
async function blank(page) {
  await page.waitForURL(url => url.pathname === '/mission' && !url.searchParams.has('run'));
  const name = page.getByRole('textbox', { name: 'Mission Name', exact: true });
  await name.waitFor();
  await page.waitForFunction(() => !document.querySelector('input[aria-label="Mission Name"]')?.disabled && !document.querySelector('fieldset')?.disabled);
  assert.equal(await name.inputValue(), '');
  assert.equal(await page.getByRole('textbox', { name: 'Mission Description', exact: true }).inputValue(), '');
  assert.equal(await page.getByRole('combobox', { name: 'Priority Level' }).inputValue(), 'Low');
  assert.equal(await page.getByRole('slider', { name: 'Required Confidence Threshold' }).inputValue(), '80');
  for (const checkbox of await page.getByRole('region', { name: 'Mission settings', exact: true }).getByRole('checkbox').all()) assert.equal(await checkbox.isChecked(), false);
  assert.equal(await page.getByRole('button', { name: 'Cancel mission', exact: true }).count(), 0);
}
async function finish(test, name) {
  assert.deepEqual(test.errors, [], `${name}: client runtime errors`);
  results.push(name);
  await test.context.close();
  console.log(`PASS ${name}`);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/local/bin/chromium', headless: true });
  try {
    // Use the app's existing development-only sign-in; no auth bypass is added.
    const auth = await browser.newContext();
    const login = await auth.newPage();
    await login.goto(origin + '/login?from=/mission');
    await login.getByRole('button', { name: 'Developer bypass', exact: true }).click();
    await login.waitForURL(url => url.pathname === '/mission', { timeout: 60000 });
    const storageState = await auth.storageState();
    await auth.close();

    let t = await mount(browser, storageState);
    await t.page.getByRole('button', { name: 'Cancel mission', exact: true }).click();
    await t.page.getByRole('button', { name: 'Keep mission', exact: true }).click();
    assert.equal(t.state.writes.length, 0);
    assert.equal(new URL(t.page.url()).searchParams.get('run'), runId);
    await confirm(t.page);
    await blank(t.page);
    await t.page.getByRole('link', { name: 'View Admin → Mission history' }).click();
    const history = t.page.getByRole('region', { name: 'Mission history', exact: true });
    await history.waitFor();
    const saved = history.getByRole('link', { name: new RegExp(fixture.before.name) });
    assert.match(await saved.innerText(), /cancelled/);
    await saved.click();
    await t.page.getByRole('heading', { name: fixture.before.name, exact: true }).waitFor();
    assert.equal(new URL(t.page.url()).searchParams.get('run'), runId);
    assert.equal(await t.page.getByRole('button', { name: 'Cancel mission', exact: true }).count(), 0);
    assert.deepEqual(t.state.writes.map(item => item.body.action), ['cancel']);
    await finish(t, 'desktop cancellation opens blank intake and Admin history remains reviewable');

    t = await mount(browser, storageState, { mobile: true, path: '/planner' });
    await confirm(t.page);
    await blank(t.page);
    assert.equal(await t.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await finish(t, 'mobile Collection cancellation opens blank intake');

    t = await mount(browser, storageState, { mode: 'pending' });
    await confirm(t.page);
    await t.page.getByText('Cancellation is saved.', { exact: false }).waitFor();
    assert.equal(new URL(t.page.url()).searchParams.get('run'), runId);
    assert.equal(await t.page.getByRole('textbox', { name: 'Mission Name', exact: true }).count(), 0);
    t.state.settled = true;
    await blank(t.page);
    assert.deepEqual(t.state.writes.map(item => item.body.action), ['cancel']);
    await finish(t, 'in-flight cancellation waits for settlement then opens blank intake');

    t = await mount(browser, storageState, { historical: true, remembered: true });
    await blank(t.page);
    assert.equal(t.state.writes.length, 0);
    await finish(t, 'reloading a settled pending cancellation recovers the intake transition');

    t = await mount(browser, storageState, { mode: 'failure' });
    await confirm(t.page);
    await t.page.getByRole('alertdialog').getByRole('alert').waitFor();
    assert.equal(new URL(t.page.url()).searchParams.get('run'), runId);
    assert.equal(t.state.settled, false);
    await finish(t, 'failed cancellation preserves the active mission');

    t = await mount(browser, storageState, { historical: true });
    t.state.draft = { ...fixture.clearedWorkspace, draft: { ...fixture.clearedWorkspace.draft, name: 'Next mission draft' } };
    await t.page.getByRole('heading', { name: fixture.before.name, exact: true }).waitFor();
    assert.equal(new URL(t.page.url()).searchParams.get('run'), runId);
    await t.page.getByRole('button', { name: 'Mission intake', exact: true }).click();
    await t.page.reload();
    await t.page.waitForFunction(() => document.querySelector('input[aria-label="Mission Name"]')?.value === 'Next mission draft');
    assert.equal(await t.page.getByRole('textbox', { name: 'Mission Name', exact: true }).inputValue(), 'Next mission draft');
    assert.equal(t.state.writes.length, 0);
    await finish(t, 'opening cancelled history never resets a newer draft');

    t = await mount(browser, storageState);
    await t.page.getByRole('button', { name: 'Cancel mission', exact: true }).waitFor();
    t.state.failWorkspace = true;
    await confirm(t.page);
    await t.page.waitForURL(url => url.searchParams.get('cancelled') === '1');
    await t.page.getByText('Saved workspace is unavailable.', { exact: false }).waitFor();
    assert.equal(await t.page.getByRole('textbox', { name: 'Mission Name', exact: true }).isDisabled(), true);
    assert.equal(await t.page.getByRole('button', { name: 'Run mission', exact: true }).isDisabled(), true);
    assert.equal(await t.page.getByRole('status', { name: 'Mission cancelled', exact: true }).count(), 0);
    await finish(t, 'workspace read failure prevents an unverified new mission');

    console.log(JSON.stringify({ passed: results.length, scenarios: results }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
