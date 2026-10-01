// Preview verification with real app-credit AI, explicitly opt in with AXIOM_LIVE_AI=1.
// Uses an isolated browser session; never creates a mission or edits saved mission data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const origin = process.env.PREVIEW_URL || 'http://127.0.0.1:3000';
const live = process.env.AXIOM_LIVE_AI === '1';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/local/bin/chromium' });
  const errors = [], missionRequests = [], aiCalls = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/login');
    await page.getByRole('button', { name: 'Developer bypass', exact: true }).click();
    await page.waitForURL(url => !url.pathname.startsWith('/login'));
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (/^\/api\/(missions|runtime|workspace|intelligence|conductor|agent-configuration)(\/|$)/.test(path)) {
        missionRequests.push(path);
        return route.abort();
      }
      if (path === '/api/ai' && !live) return route.abort();
      return route.continue();
    });
    await page.goto(origin + '/axiom-forge');
    const frame = page.frameLocator('iframe[title="Axiom Forge studio"]');
    const phase = async title => {
      await frame.getByRole('heading', { name: title, exact: true, level: 2 }).waitFor();
      await frame.locator('[class*="z-[100]"]').first().waitFor({ state: 'hidden' });
    };
    const next = async title => {
      await frame.getByRole('button', { name: 'Next Phase', exact: true }).click();
      await phase(title);
    };
    const selectFields = async count => {
      for (let i = 0; i < count; i++) {
        const select = frame.locator('select').nth(i);
        if (await select.isDisabled()) continue;
        const value = await select.locator('option').evaluateAll(options => options.find(option => option.value && !option.disabled)?.value);
        assert(value);
        await select.selectOption(value);
      }
    };
    const ai = async (button, action, keys) => {
      const waiting = page.waitForResponse(response => new URL(response.url()).pathname === '/api/ai', { timeout: 180000 });
      await frame.getByRole('button', { name: button, exact: true }).click();
      const response = await waiting;
      assert.equal(response.status(), 200, `Axiom Forge ${action} must use working AI, not fallback`);
      const result = await response.json();
      for (const key of keys) assert(result.data?.[key] !== undefined, `${action} includes ${key}`);
      aiCalls.push({ action, model: result.model, status: response.status(), fields: Object.keys(result.data) });
      console.log('PASS live AI:', action, response.status());
      return result.data;
    };
    const purge = async () => {
      await frame.getByRole('button', { name: 'Purge', exact: true }).click();
      await frame.getByRole('button', { name: /Confirm Purge/i }).click();
      await frame.getByRole('heading', { name: 'Select Generation Mode' }).waitFor();
    };

    const nav = page.getByRole('navigation', { name: 'TraceGrid' });
    assert.equal(await nav.getByRole('group', { name: 'Analyst Workspace' }).getByRole('link', { name: 'Axiom Forge' }).getAttribute('aria-current'), 'page');
    await frame.getByRole('heading', { name: 'Select Generation Mode' }).waitFor();
    assert(await frame.getByRole('img', { name: 'AxiomForge', exact: true }).evaluate(img => img.complete && img.naturalWidth === 1024));
    assert.equal(await frame.getByRole('button', { name: 'Generator', exact: true }).evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(139, 92, 246, 0.16)');
    await page.screenshot({ path: '/home/agent/workspace/outputs/axiom-standalone-desktop.png', animations: 'disabled' });

    await frame.getByRole('button', { name: /^Prompt Generator/ }).click();
    await phase('Foundational Intent');
    await next('Foundational Intent');
    await frame.getByText('Please complete all required fields before proceeding:').waitFor();
    assert.equal(await frame.getByRole('button', { name: /Auto.Generate/ }).count(), 0);
    await frame.getByPlaceholder('Analyze quarterly sales data and identify growth opportunities...').fill('Create an independent analyst prompt for reviewing public maritime reporting.');
    await selectFields(2);
    await frame.getByPlaceholder('Generate strategic recommendations for Q4 planning...').fill('Summarize three supplied public maritime reports without inventing facts.');
    await frame.getByPlaceholder('Executive briefing memo, action plan, analysis report...').fill('A concise sourced research memo with uncertainties.');
    await next('Execution Persona');
    if (live) await ai('Auto-Generate with Axiom Forge', 'section', ['perspective']);
    else {
      await selectFields(3);
      await frame.getByPlaceholder('Senior Policy Analyst, Product Strategist, Legal Advisor...').fill('Public research analyst');
      await frame.getByPlaceholder('Strategic Planning, Legal Compliance, Technical Architecture...').fill('Maritime research');
    }
    await next('Context & Scope');
    await frame.getByPlaceholder('This analysis supports Q4 strategic planning for a mid-market SaaS company...').fill('Independent analyst research using only supplied public reports. No mission execution.');
    await next('Recipient Logic');
    await selectFields(1);
    for (const title of ['Knowledge Base', 'Research Layer', 'Style & Constraints', 'Output Contract', 'Review Assembly']) await next(title);
    if (live) {
      const outputs = await ai('Synthesize with Axiom Forge', 'prompt-final', ['master', 'task', 'rubric']);
      for (const [label, key] of [['Master Prompt', 'master'], ['Task Prompt', 'task'], ['QC Rubric', 'rubric']]) {
        await frame.getByRole('button', { name: label, exact: true }).click();
        assert((await frame.locator('.whitespace-pre-wrap').last().innerText()).includes(outputs[key]));
      }
      await frame.getByRole('button', { name: 'Copy Output', exact: true }).click();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), outputs.rubric);
    }
    await purge();
    console.log('PASS prompt: nine phases, required foundation, outputs, and purge');

    await frame.getByRole('button', { name: /^Agent Generator/ }).click();
    await phase('Agent Identity');
    await selectFields(6);
    await frame.locator('select').nth(6).selectOption('Europe');
    assert.equal(await frame.locator('select').nth(7).inputValue(), '');
    await next('Mission Directive');
    await selectFields(5);
    await frame.getByPlaceholder('Define the outcome this agent must help achieve...').fill('Review public reporting across Europe for an independent analyst.');
    await frame.getByPlaceholder('Core mission objective...').fill('Produce concise sourced research summaries and identify uncertainty.');
    await next('Capability Stack');
    await frame.getByRole('button', { name: 'Strategic Analysis', exact: true }).click();
    for (const title of ['Reasoning Engine', 'Collaboration Model', 'Operational Doctrine', 'Review Assembly']) await next(title);
    assert.equal(await frame.locator('[data-step-status="completed"]').count(), 6);
    if (live) {
      const outputs = await ai('Forge with Axiom Forge', 'agent-final', ['system', 'doctrine', 'spec']);
      for (const [label, key] of [['Agent System Prompt', 'system'], ['Behavioral Doctrine', 'doctrine'], ['Agent Specification', 'spec']]) {
        await frame.getByRole('button', { name: label, exact: true }).click();
        assert((await frame.locator('.whitespace-pre-wrap').last().innerText()).includes(outputs[key]));
      }
      await frame.getByRole('button', { name: 'Copy Output', exact: true }).click();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), outputs.spec);
      await page.screenshot({ path: '/home/agent/workspace/outputs/axiom-agent-output-desktop.png', animations: 'disabled' });
    }
    console.log('PASS agent: seven phases, optional country, complete artifact tabs, and copy');

    await frame.getByRole('button', { name: 'Analysis', exact: true }).click();
    await frame.getByRole('heading', { name: 'Prompt Diagnostics', exact: true }).waitFor();
    await frame.getByPlaceholder('Paste your prompt draft here for framework assessment...').fill('Act as a public research analyst. Summarize only the supplied reports into a 200-word memo for an analyst. Cite each claim, flag uncertain statements, and do not invent evidence.');
    if (live) {
      await ai('Analyze with Axiom Forge', 'analysis', ['report', 'totalScore', 'gaps', 'rebuild']);
      await frame.getByText('Framework Layer Diagnostics', { exact: true }).waitFor();
    }
    await frame.getByRole('button', { name: 'Reverse Eng.', exact: true }).click();
    await frame.getByRole('heading', { name: 'Prompt Reverse Engineering', exact: true }).waitFor();
    await frame.getByPlaceholder('Paste raw prompt text here to extract its structural DNA...').fill('Act as a senior maritime research analyst. Compare three supplied public reports for a civilian analyst. Produce a sourced memo with findings and uncertainty. Use only supplied evidence.');
    if (live) {
      await ai('Infer with Axiom Forge', 'reverse', ['profile', 'breakdown', 'reconstruction', 'rebuilt']);
      await frame.getByRole('button', { name: 'Send to Generator', exact: true }).click();
      await phase('Foundational Intent');
      assert((await frame.getByPlaceholder('Generate strategic recommendations for Q4 planning...').inputValue()).length > 0);
    }
    await frame.getByRole('button', { name: 'Framework', exact: true }).click();
    assert((await frame.locator('main').innerText()).length > 1000);
    await page.screenshot({ path: '/home/agent/workspace/outputs/axiom-framework-desktop.png', animations: 'disabled' });
    console.log('PASS analysis, reverse engineering, reconstruction handoff, and framework');

    await frame.getByRole('button', { name: 'Generator', exact: true }).click();
    await purge();
    await page.setViewportSize({ width: 390, height: 844 });
    await frame.getByRole('button', { name: /^Agent Generator/ }).scrollIntoViewIfNeeded();
    await frame.getByRole('button', { name: /^Agent Generator/ }).click();
    await phase('Agent Identity');
    await selectFields(6);
    await frame.locator('select').nth(6).selectOption('Global/Multi-Regional');
    await next('Mission Directive');
    await page.screenshot({ path: '/home/agent/workspace/outputs/axiom-agent-mobile.png', animations: 'disabled' });
    assert(await frame.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth + 1));
    await purge();
    await page.screenshot({ path: '/home/agent/workspace/outputs/axiom-standalone-mobile.png', animations: 'disabled' });
    assert.deepEqual(errors, []);
    assert.deepEqual(missionRequests, []);
    assert.equal(aiCalls.length, live ? 5 : 0);
    fs.writeFileSync('/home/agent/workspace/outputs/axiom-standalone-browser-result.json', JSON.stringify({ live, aiCalls, errors, missionRequests, status: 'passed' }, null, 2));
    console.log('PASS mobile navigation, original logo, no mission requests, no runtime errors');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
