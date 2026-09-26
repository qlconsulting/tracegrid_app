/* Real preview authentication and proxy; controlled mission APIs. No live collection or mission writes. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const origin = process.env.TRACEGRID_TEST_ORIGIN || 'http://127.0.0.1:3000';
const fixture = JSON.parse(fs.readFileSync(process.env.MISSION_SUBMISSION_FIXTURE || '/tmp/tracegrid-mission-submission.json', 'utf8'));
const html = '<!DOCTYPE html><html><body>Controlled upstream error</body></html>';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/local/bin/chromium', headless: true });
  try {
    const unauthenticated = await browser.newContext();
    for (const cookie of ['', 'app_session=invalid.expired.token']) {
      for (const path of ['/api/intake', '/api/missions', '/api/workspace']) {
        for (const method of ['GET', 'POST']) {
          const response = await unauthenticated.request.fetch(`${origin}${path}`, { method, headers: { Cookie: cookie }, data: method === 'POST' ? {} : undefined, maxRedirects: 0 });
          assert.equal(response.status(), 401, `${method} ${path}`);
          assert.match(response.headers()['content-type'], /application\/json/);
          assert.equal(response.headers().location, undefined);
          assert.equal((await response.json()).error.code, 'authentication_required');
          assert.match(response.headers()['cache-control'], /no-store/);
        }
      }
    }
    const navigation = await unauthenticated.request.get(`${origin}/mission`, { maxRedirects: 0 });
    assert.equal(navigation.status(), 307); assert.match(navigation.headers().location, /\/login\?/);
    const machine = await unauthenticated.request.post(`${origin}/api/conductor`, { data: {}, maxRedirects: 0 });
    assert.notEqual(machine.headers().location?.includes('/login'), true);
    const callback = await unauthenticated.request.get(`${origin}/auth/google/callback?popup=1`);
    assert.equal(callback.status(), 200); assert.match(callback.headers()['content-type'], /text\/html/);
    await unauthenticated.close();
    console.log('PASS: missing and invalid sessions return JSON for API GET/POST; page redirects, OAuth popup and machine authentication remain separate.');

    for (const mode of ['expired', 'html-review', 'html-save', 'html-start', 'success']) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const page = await context.newPage(); const errors = [], starts = [], reviews = []; let saves = 0, allowExpired = false;
      page.on('pageerror', error => errors.push(error.message));
      let workspace = { ...structuredClone(fixture.initialWorkspace), draft: structuredClone(fixture.draft) };
      await context.route('**/api/**', async route => {
        const request = route.request(), url = new URL(request.url());
        const reply = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
        const bad = () => route.fulfill({ status: 504, contentType: 'text/html', body: html });
        if (url.pathname === '/api/beacon') return route.fulfill({ status: 204 });
        if (request.method() === 'GET') {
          if (url.pathname === '/api/workspace') return reply(url.searchParams.has('view') ? { archives: [], audits: [] } : workspace);
          if (url.pathname === '/api/runtime') return reply({ readiness: { ready: true, canConfigure: true, canExecute: true, dependencies: [] }, registry: { ...fixture.registry, activeMissionId: workspace.activeMissionId, missions: [], conductorRuns: [], tasks: [] } });
          if (url.pathname === '/api/missions') return reply(url.searchParams.has('runId') ? { ...fixture.started, execution: 'plan-review' } : { missions: [], capabilities: { ready: true, blockers: [] } });
          return reply({});
        }
        if (url.pathname === '/api/intake') {
          if (allowExpired) return route.continue(); // Real proxy must reject before any service writes.
          const body = request.postDataJSON();
          assert(['cues', 'review'].includes(body.operation), 'No optional prompt or collection should run.');
          if (body.operation === 'cues') return reply({ ...fixture.review, operation: 'cues', qualification: { ...fixture.review.qualification, ready: false, chatUpdates: undefined } });
          reviews.push(body);
          return mode === 'html-review' ? bad() : reply(fixture.review);
        }
        if (url.pathname === '/api/workspace' && request.method() === 'PATCH') {
          saves++; const body = request.postDataJSON();
          assert.equal(body.revision, workspace.revision);
          if (mode === 'html-save') return bad();
          workspace = { ...workspace, ...body.patch, revision: workspace.revision + 1 }; return reply(workspace);
        }
        if (url.pathname === '/api/missions') {
          const body = request.postDataJSON();
          assert.equal(body.action, 'start', 'The fixture must stop before executing any mission step.');
          starts.push(body);
          if (mode === 'html-start' && starts.length === 1) return bad();
          workspace = { ...workspace, activeMissionId: fixture.started.run.id };
          return reply({ ...fixture.started, execution: 'plan-review' });
        }
        return reply({ error: 'Unexpected mutation blocked by browser test.' }, 503);
      });
      try {
        await page.goto(`${origin}/login`);
        await page.getByRole('button', { name: 'Developer bypass', exact: true }).click();
        await page.waitForURL(url => url.pathname === '/', { timeout: 60000 });
        await page.goto(`${origin}/mission`);
        await page.waitForFunction(() => !document.querySelector('fieldset')?.disabled && document.querySelectorAll('[data-cue][data-detected="true"]').length === 5);
        const name = page.getByRole('textbox', { name: 'Mission Name', exact: true });
        assert.equal(await name.inputValue(), fixture.draft.name);
        if (mode === 'expired') { await context.clearCookies({ name: 'tracegrid_preview_session' }); allowExpired = true; }
        await page.getByRole('button', { name: 'Run mission', exact: true }).click();
        if (mode === 'success') {
          await page.getByRole('heading', { name: fixture.draft.name, exact: true }).waitFor();
          assert.equal(starts.length, 1); assert.equal(saves, 1); assert.equal(reviews.length, 1);
          assert.equal(starts[0].mission.intake.qualification.count, 5);
          assert.equal(starts[0].mission.intake.axiomEnabled, false);
          console.log('PASS: a five-W mission completes review, saves, and submits once without requesting an AxiomForge prompt.');
        } else {
          await page.locator('#mission-readiness [role="alert"]').filter({ hasText: mode === 'expired' ? 'sign-in has expired' : 'time limit' }).waitFor();
          assert.equal(await name.inputValue(), fixture.draft.name);
          assert.equal(await page.locator('[data-cue][data-detected="true"]').count(), 5);
          assert.doesNotMatch(await page.locator('body').innerText(), /Unexpected token|DOCTYPE|not valid JSON/);
          if (mode === 'expired') {
            const recovery = page.locator('section[aria-label="Local draft recovery"]');
            await recovery.getByRole('link', { name: 'Sign in again' }).waitFor();
            const download = page.waitForEvent('download'); await recovery.getByRole('button', { name: 'Download local draft' }).click();
            const file = await download; const saved = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
            assert.equal(saved.draft.name, fixture.draft.name); assert.deepEqual(saved.draft.intake.details, fixture.draft.intake.details);
            await recovery.getByRole('button', { name: 'Dismiss recovery notice' }).click();
            assert.equal(await page.locator('section[aria-label="Local draft recovery"]').count(), 0);
            assert.equal(starts.length, 0); assert.equal(saves, 0);
          } else if (mode === 'html-start') {
            assert.equal(starts.length, 1); assert.equal(saves, 1);
            await page.getByRole('button', { name: 'Check original submission', exact: true }).click();
            await page.getByRole('heading', { name: fixture.draft.name, exact: true }).waitFor();
            assert.equal(starts.length, 2); assert.deepEqual(starts[0], starts[1]); assert.equal(saves, 1); assert.equal(reviews.length, 1);
          } else assert.equal(starts.length, 0);
          console.log(`PASS: ${mode} gives an actionable error, retains all five details, and does not create an additional submission.`);
        }
        assert.deepEqual(errors, []);
      } catch (error) {
        console.error(JSON.stringify({ mode, saves, reviewCount: reviews.length, startCount: starts.length, readiness: await page.locator('#mission-readiness').textContent().catch(() => ''), alerts: await page.getByRole('alert').allTextContents() }));
        throw error;
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
