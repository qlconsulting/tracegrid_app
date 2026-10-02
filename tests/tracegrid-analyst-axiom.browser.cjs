// Exercises the standalone Analyst Workspace Axiom Forge studio in an isolated browser session.
// Every generator runs on the original local engines: no AI request, mission or saved workspace change is allowed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const origin = process.env.PREVIEW_URL || 'http://127.0.0.1:3000';
const outputs = process.env.AXIOM_OUTPUT_DIR || '/tmp/axiom-standalone';

(async () => {
  fs.mkdirSync(outputs, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/local/bin/chromium' });
  const errors = [], missionRequests = [], aiRequests = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/login');
    await page.getByRole('button', { name: 'Developer bypass', exact: true }).click();
    await page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: 60000 });
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/ai' || path.startsWith('/api/ai/')) { aiRequests.push(path); return route.abort(); }
      if (/^\/api\/(missions|runtime|workspace|intelligence|conductor|agent-configuration)(\/|$)/.test(path)) { missionRequests.push(path); return route.abort(); }
      return route.continue();
    });
    await page.goto(origin + '/axiom-forge');
    const frame = page.frameLocator('iframe[title="Axiom Forge studio"]');
    const phase = async title => {
      await frame.getByRole('heading', { name: title, exact: true, level: 2 }).waitFor();
      await frame.locator('[class*="z-[100]"]').first().waitFor({ state: 'hidden' });
    };
    const progress = async (completed, current) => {
      const assembly = frame.getByRole('list', { name: 'Agent assembly progress' });
      const nodes = assembly.getByRole('listitem');
      assert.equal(await nodes.count(), 6);
      for (let index = 0; index < 6; index++) {
        const node = nodes.nth(index), done = index < completed;
        assert.equal(await node.getAttribute('data-complete'), String(done), `phase ${index + 1} completion`);
        assert.equal(await node.getAttribute('aria-current'), current === index + 1 ? 'step' : null);
        assert.equal(await node.locator('h4').evaluate(element => element.classList.contains('text-axiom-gold')), done, `only completed phase ${index + 1} lights up`);
      }
      await frame.getByText(new RegExp(`Phase ${String(current).padStart(2, '0')} · .* · ${completed}/6 complete`)).waitFor();
    };
    const phaseScroller = () => frame.locator('[data-axiom-phase-scroll]');
    const scrollToEnd = () => phaseScroller().evaluate(element => { element.scrollTop = element.scrollHeight; });
    const expectPhaseTop = async () => assert.equal(await phaseScroller().evaluate(element => element.scrollTop), 0, 'the phase opens at the top');
    const next = async title => {
      const previousTitle = await frame.locator('h2').first().innerText();
      await scrollToEnd();
      await frame.getByRole('button', { name: 'Next Phase', exact: true }).click();
      await phase(title);
      if (title !== previousTitle) await expectPhaseTop();
    };
    const back = async title => {
      await scrollToEnd();
      await frame.getByRole('button', { name: 'Back', exact: true }).click();
      await phase(title); await expectPhaseTop();
    };
    const autoGenerate = async () => {
      const button = frame.getByRole('button', { name: /Auto-Generate This Section/ });
      await button.click();
      await frame.getByText(/Section Generated|Generated/).first().waitFor({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1700);
    };
    const select = async (index, label) => {
      const field = frame.locator('select').nth(index);
      if (label) return field.selectOption({ label });
      const value = await field.locator('option').evaluateAll(options => options.find(option => option.value && !option.disabled)?.value);
      assert(value, `select ${index} has a value`);
      await field.selectOption(value);
    };
    const output = () => frame.locator('.whitespace-pre-wrap').last().innerText();
    // The original copy handler does not await the clipboard write.
    const copied = async () => {
      const before = await page.evaluate(() => navigator.clipboard.readText());
      await frame.getByRole('button', { name: 'Copy Output', exact: true }).click();
      for (let wait = 0; wait < 30; wait++) {
        const text = await page.evaluate(() => navigator.clipboard.readText());
        if (text !== before) return text;
        await page.waitForTimeout(100);
      }
      return page.evaluate(() => navigator.clipboard.readText());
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

    await frame.getByRole('button', { name: /^Prompt Generator/ }).click();
    await phase('Foundational Intent');
    await next('Foundational Intent');
    await frame.getByText('Please complete all required fields before proceeding:').waitFor();
    assert.equal(await frame.getByRole('button', { name: /Auto-Generate/ }).count(), 0);
    await frame.getByPlaceholder('Analyze quarterly sales data and identify growth opportunities...').fill('Create an independent analyst prompt for reviewing public maritime reporting.');
    await select(0); await select(1);
    await frame.getByPlaceholder('Generate strategic recommendations for Q4 planning...').fill('Summarize three supplied public maritime reports without inventing facts.');
    await frame.getByPlaceholder('Executive briefing memo, action plan, analysis report...').fill('A concise sourced research memo with uncertainties.');
    await next('Execution Persona');
    await autoGenerate();
    assert((await frame.getByPlaceholder('Senior Policy Analyst, Product Strategist, Legal Advisor...').inputValue()).length > 0, 'persona is filled locally');
    for (const [title, generate] of [['Context & Scope', true], ['Recipient Logic', true], ['Knowledge Base', true], ['Research Layer', false], ['Style & Constraints', true], ['Output Contract', true]]) {
      await next(title);
      if (generate) await autoGenerate();
    }
    await next('Review Assembly');
    await frame.getByRole('button', { name: 'Synthesize Prompt', exact: true }).click();
    await frame.getByRole('button', { name: 'Master Prompt', exact: true }).waitFor({ timeout: 15000 });
    assert.match(await output(), /^\[SYSTEM MANDATE\]/);
    for (const label of ['Task Prompt', 'QC Rubric']) {
      await frame.getByRole('button', { name: label, exact: true }).click();
      assert((await output()).length > 200, `${label} is generated`);
    }
    assert.equal(await copied(), await output());
    await page.screenshot({ path: `${outputs}/axiom-prompt-output.png`, animations: 'disabled' });
    await purge();
    console.log('PASS prompt: local section auto-generation and the original master, task and rubric templates');

    await frame.getByRole('button', { name: /^Agent Generator/ }).click();
    await phase('Agent Identity');
    await progress(0, 1);
    await page.screenshot({ path: `${outputs}/axiom-agent-assembly-start.png`, animations: 'disabled' });
    await select(0, 'Policy Advisor'); await select(1, 'Entry Level'); await select(2, 'Strategic Planning & Operations');
    for (const index of [3, 4, 5]) await select(index);
    await progress(0, 1);
    await next('Agent Identity');
    await frame.getByText('Please complete all required fields before proceeding:').waitFor();
    await progress(0, 1);
    const country = frame.getByRole('combobox', { name: 'Country (Optional)', exact: true });
    assert.equal(await country.getAttribute('required'), null);
    assert.equal(await country.locator('..').getByText('Required', { exact: true }).count(), 0);
    await select(6, 'Global / Multi-Regional');
    assert.equal(await country.inputValue(), '');
    await frame.getByText(/Global \/ multi-regional expertise; no single-country specialization/).waitFor();
    await next('Mission Directive');
    await progress(1, 2);
    await autoGenerate();
    assert((await frame.locator('textarea').first().inputValue()).length > 0, 'Global auto-generation works without a country');
    await back('Agent Identity');
    await select(6, 'Europe');
    assert.equal(await country.inputValue(), '');
    await frame.getByText(/Regional expertise: Europe/).waitFor();
    await page.screenshot({ path: `${outputs}/axiom-country-optional-region.png`, animations: 'disabled' });
    await next('Mission Directive');
    await progress(1, 2);
    await autoGenerate();
    await back('Agent Identity');
    await country.selectOption('Germany');
    await frame.getByText(/Country-specific expertise: Germany \(Europe\)/).waitFor();
    await select(6, 'North America');
    await page.waitForTimeout(100);
    assert.equal(await country.inputValue(), '', 'changing region clears an incompatible country');
    await select(7, 'United States');
    await progress(0, 1);
    await next('Mission Directive');
    await progress(1, 2);
    await page.screenshot({ path: `${outputs}/axiom-next-phase-top.png`, animations: 'disabled' });
    await back('Agent Identity');
    await progress(1, 1);
    await frame.locator('select').nth(0).selectOption('');
    await progress(0, 1);
    await next('Agent Identity');
    await progress(0, 1);
    await select(0, 'Policy Advisor');
    await next('Mission Directive');
    await progress(1, 2);
    for (const [index, title] of ['Capability Stack', 'Reasoning Engine', 'Collaboration Model', 'Operational Doctrine'].entries()) {
      await autoGenerate();
      await progress(index + 1, index + 2);
      await next(title);
      await progress(index + 2, index + 3);
      if (title === 'Reasoning Engine') {
        await frame.getByRole('button', { name: 'Framework', exact: true }).click();
        await frame.getByRole('button', { name: 'Generator', exact: true }).click();
        await phase('Reasoning Engine');
        await progress(3, 4);
        await back('Capability Stack'); await progress(3, 3);
        await back('Mission Directive'); await progress(3, 2);
        await autoGenerate(); await progress(1, 2);
        await page.screenshot({ path: `${outputs}/axiom-agent-assembly-edited.png`, animations: 'disabled' });
        await next('Capability Stack'); await progress(2, 3);
        await next('Reasoning Engine'); await progress(3, 4);
      }
    }
    await autoGenerate();
    await progress(5, 6);
    await next('Review Assembly');
    await progress(6, 7);
    const review = await frame.locator('main').innerText();
    for (const value of ['Flag explicitly, request clarification, document assumptions with source grounding per U.S. Federal Policy Standards', 'Very Low', 'Immediate escalation for sensitive issues per U.S. Federal Policy Standards; notify and recommend for standard issues', 'State explicitly with source grounding']) {
      assert(review.includes(value), `review shows ${value}`);
    }
    await page.screenshot({ path: `${outputs}/axiom-agent-review.png`, animations: 'disabled' });
    await frame.getByRole('button', { name: 'Initiate Intelligence Forge', exact: true }).click();
    await frame.getByRole('button', { name: 'Agent System Prompt', exact: true }).waitFor({ timeout: 15000 });
    assert.match(await output(), /^\[AGENT SYSTEM ARCHITECTURE\]\n\n\[LAYER 1: CORE IDENTITY\]\nAgent Role: Policy Advisor\nExpertise Level: Entry Level\n/);
    assert.match(await output(), /Geographic Expertise: Country-specific expertise: United States \(North America\)/);
    await page.screenshot({ path: `${outputs}/axiom-agent-system-prompt.png`, animations: 'disabled' });
    await frame.getByRole('button', { name: 'Behavioral Doctrine', exact: true }).click();
    assert.match(await output(), /^\[AGENT BEHAVIORAL DOCTRINE\]\n\n\[SECTION 1: IDENTITY ANCHORING\]/);
    assert.match(await output(), /Geographic Expertise: Country-specific expertise: United States \(North America\)/);
    await page.screenshot({ path: `${outputs}/axiom-agent-doctrine.png`, animations: 'disabled' });
    await frame.getByRole('button', { name: 'Agent Specification', exact: true }).click();
    assert.match(await output(), /^\[AGENT SPECIFICATION SUMMARY\]\n\n\[PROFILE\]\nAgent Type: Policy Advisor\n/);
    assert.match(await output(), /Geographic Expertise: Country-specific expertise: United States \(North America\)/);
    await page.screenshot({ path: `${outputs}/axiom-agent-specification.png`, animations: 'disabled' });
    assert.match(await copied(), /^\[AGENT SPECIFICATION SUMMARY\]/);
    console.log('PASS agent: optional Global/regional country, selected-country expertise, phase scroll resets, completion tracking and generated outputs');

    await frame.getByRole('button', { name: 'Analysis', exact: true }).click();
    await frame.getByRole('heading', { name: 'Prompt Diagnostics', exact: true }).waitFor();
    await frame.getByPlaceholder('Paste your prompt draft here for framework assessment...').fill('Act as a public research analyst. Summarize only the supplied reports into a 200-word memo for an analyst. Cite each claim, flag uncertain statements, and do not invent evidence.');
    await frame.getByRole('button', { name: 'Initiate Analysis', exact: true }).click();
    await frame.getByText('Framework Layer Diagnostics', { exact: true }).waitFor({ timeout: 15000 });
    await frame.getByRole('button', { name: 'Reverse Eng.', exact: true }).click();
    await frame.getByRole('heading', { name: 'Prompt Reverse Engineering', exact: true }).waitFor();
    await frame.getByPlaceholder('Paste raw prompt text here to extract its structural DNA...').fill('Act as a senior maritime research analyst. Compare three supplied public reports for a civilian analyst. Produce a sourced memo with findings and uncertainty. Use only supplied evidence.');
    await frame.getByRole('button', { name: 'Infer Prompt Structure', exact: true }).click();
    await frame.getByRole('button', { name: 'Send to Generator', exact: true }).click({ timeout: 15000 });
    await phase('Foundational Intent');
    assert((await frame.getByPlaceholder('Generate strategic recommendations for Q4 planning...').inputValue()).length > 0);
    await frame.getByRole('button', { name: 'Framework', exact: true }).click();
    assert((await frame.locator('main').innerText()).length > 1000);
    console.log('PASS local analysis, reverse engineering, reconstruction handoff and framework');

    await frame.getByRole('button', { name: 'Generator', exact: true }).click();
    await purge();
    await page.setViewportSize({ width: 390, height: 844 });
    await frame.getByRole('button', { name: /^Agent Generator/ }).scrollIntoViewIfNeeded();
    await frame.getByRole('button', { name: /^Agent Generator/ }).click();
    await phase('Agent Identity');
    await progress(0, 1);
    assert(await frame.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth + 1));
    await purge();
    assert.deepEqual(errors, []);
    assert.deepEqual(missionRequests, []);
    assert.deepEqual(aiRequests, []);
    fs.writeFileSync(`${outputs}/axiom-standalone-browser-result.json`, JSON.stringify({ aiRequests, errors, missionRequests, status: 'passed' }, null, 2));
    console.log('PASS mobile layout, no AI requests, no mission requests, no runtime errors');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
