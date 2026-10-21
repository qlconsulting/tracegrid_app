/* Controlled intake and optimizer UI, with native read-only Preview sign-in. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const fixture = JSON.parse(fs.readFileSync('/tmp/tracegrid-mission-submission.json', 'utf8'));
const origin = 'http://127.0.0.1:3000';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium' });
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 } });
      const page = await context.newPage();
      const errors = []; const saved = []; let starts = 0;
      page.on('pageerror', error => errors.push(error.message));
      let workspace = { ...structuredClone(fixture.initialWorkspace), draft: structuredClone(fixture.draft) };
      await context.route('**/api/**', async route => {
        const request = route.request(), url = new URL(request.url());
        const reply = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        if (url.pathname === '/api/beacon') return route.fulfill({ status: 204 });
        if (request.method() === 'GET') {
          if (url.pathname === '/api/workspace') return reply(url.searchParams.has('view') ? { archives: [], audits: [] } : workspace);
          if (url.pathname === '/api/runtime') return reply({ readiness: { ready: true, canConfigure: true, canExecute: true, dependencies: [] }, registry: { ...fixture.registry, connections: [{ kind: 'mcp', enabled: true, health: 'Connected', lastCheckedAt: '2026-09-27T00:00:00.000Z', providerId: 'rtrvr-mcp' }], activeMissionId: null, missions: [], conductorRuns: [], tasks: [] } });
          if (url.pathname === '/api/missions') return reply({ missions: [], capabilities: { ready: true, blockers: [] } });
          return reply({});
        }
        if (url.pathname === '/api/intake') {
          assert.equal(request.postDataJSON().operation, 'cues');
          return reply({ ...fixture.review, operation: 'cues', qualification: { ...fixture.review.qualification, ready: false, chatUpdates: undefined } });
        }
        if (url.pathname === '/api/workspace' && request.method() === 'PATCH') {
          const body = request.postDataJSON();
          saved.push(body.patch.draft);
          workspace = { ...workspace, ...body.patch, revision: workspace.revision + 1 };
          return reply(workspace);
        }
        if (url.pathname === '/api/missions') starts++;
        return reply({ error: 'Unexpected mutation blocked.' }, 503);
      });
      try {
        await page.goto(origin + '/login', { timeout: 60000 });
        await page.getByRole('button', { name: 'Developer bypass', exact: true }).click();
        await page.waitForURL(url => url.pathname === '/', { timeout: 60000 });
        await page.goto(origin + '/mission', { timeout: 60000 });
        const optimize = page.getByRole('button', { name: 'Axiom Forge optimize', exact: true });
        await page.waitForFunction(() => !document.querySelector('fieldset')?.disabled && document.querySelectorAll('[data-cue][data-detected="true"]').length === 5);
        await optimize.click();
        const panel = page.getByRole('region', { name: 'Axiom Forge optimization', exact: true });
        await panel.waitFor();
        assert.doesNotMatch(await panel.innerText(), /rtrvr|notte|Teable|schemaDigest|MCP/i);
        assert.match(await panel.innerText(), /Current mission brief/);
        assert.match(await panel.innerText(), /Planned agent work/);
        assert.match(await panel.innerText(), /Planning Agent and Mission Conductor/);
        await page.getByRole('button', { name: 'Save Draft', exact: true }).click();
        await page.waitForFunction(() => !document.querySelector('fieldset')?.disabled);
        assert.equal(saved.length, 1);
        assert.equal(saved[0].name, fixture.draft.name);
        assert.equal(saved[0].description, fixture.draft.description);
        assert.deepEqual(saved[0].intake.details, fixture.draft.intake.details);
        assert.equal(saved[0].intake.optimization.formula, 'axiom-forge-optimize/2');
        assert.match(saved[0].intake.optimization.brief, /rtrvr MCP/);
        const editedObjective='Assess ferry reliability in Portland and identify alternate routes for commuters.';
        await page.getByLabel('Mission Description',{exact:true}).fill(editedObjective);
        await panel.getByText(editedObjective,{exact:false}).waitFor();
        assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),editedObjective);
        await optimize.click();
        await page.getByRole('button', { name: 'Remove optimization', exact: true }).click();
        assert.equal(await panel.count(), 0);
        await page.getByRole('button', { name: 'Save Draft', exact: true }).click();
        await page.waitForFunction(() => !document.querySelector('fieldset')?.disabled);
        assert.equal(saved.length, 2);
        assert.equal(saved[1].intake.optimization, undefined);
        assert.equal(saved[1].description, editedObjective);
        assert.equal(starts, 0);
        assert.deepEqual(errors, []);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        console.log(`PASS ${width}px: optimize, save and remove preserve the mission, hide provider details, and never start collection.`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
