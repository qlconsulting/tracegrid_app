// Geographic scope regression checks: local outputs plus isolated UI navigation.
// Blocks API writes; never runs paid generation or changes saved data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require('/usr/local/lib/node_modules/playwright')); }
const root = path.resolve(__dirname, '..');
const cache = new Map();
function load(relative) {
  const file = path.resolve(root, relative);
  if (cache.has(file)) return cache.get(file).exports;
  const mod = { exports: {} };
  cache.set(file, mod);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    module: mod, exports: mod.exports,
    require(name) {
      assert(name.startsWith('.'));
      return load(path.resolve(path.dirname(file), name + '.js'));
    },
  });
  return mod.exports;
}
const { agentInitialState, regions } = load('app/axiom/store/agentState.js');
const { validateStep, hasFoundationalInputs } = load('app/axiom/utils/validation.js');
const { generatePrompts } = load('app/axiom/utils/engine.js');

(async () => {
  for (const [geography, expected] of [
    [{ region: 'Global/Multi-Regional', country: '' }, 'Global expertise across all regions and countries'],
    [{ region: 'Global/Multi-Regional', country: 'Global' }, 'Global expertise across all regions and countries'],
    [{ region: 'Europe', country: '' }, 'Region-wide expertise across all of Europe'],
    [{ region: 'Europe' }, 'Region-wide expertise across all of Europe'],
    [{ region: 'Europe', country: 'Germany' }, 'Country-specific expertise: Germany within Europe'],
  ]) {
    const state = structuredClone(agentInitialState);
    state.identity = {
      role: 'Intelligence Analyst', seniority: 'Senior', domain: 'National Security Intelligence',
      operationalAuthority: 'Title 50', targetAudience: 'Intelligence Community',
      operationalContext: 'Intelligence Analysis', ...geography,
    };
    assert(validateStep(1, state, 'agent').isValid);
    assert(hasFoundationalInputs(state, 'agent'));
    for (const artifact of Object.values(generatePrompts(state, 'agent'))) assert(artifact.includes(expected));
    state.identity.region = '';
    assert(!validateStep(1, state, 'agent').isValid, 'Region remains required');
    assert(!hasFoundationalInputs(state, 'agent'));
  }
  console.log('PASS: optional country passes both validation gates; all local artifacts retain geographic scope');

  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/local/bin/chromium', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
    const errors = [];
    const generationRequests = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/**', route => {
      if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.continue();
      if (/\/api\/(ai|agents\/specifications)/.test(route.request().url())) generationRequests.push('unexpected AI call');
      return route.abort();
    });
    await page.goto(process.env.PREVIEW_URL || 'http://127.0.0.1:3000');
    await page.getByRole('button', { name: /^Agent Generator/ }).click();
    async function phase(title) {
      await page.getByRole('heading', { name: title, exact: true, level: 2 }).waitFor();
      await page.locator('[class*="z-[100]"]').first().waitFor({ state: 'hidden' });
    }
    await phase('Agent Identity');
    for (let i = 0; i < 6; i++) {
      const select = page.locator('select').nth(i);
      const value = await select.locator('option').evaluateAll(items => items.find(o => o.value)?.value);
      await select.selectOption(value);
    }
    const region = page.locator('select').nth(6);
    const country = page.locator('select').nth(7);
    assert(await country.isDisabled());
    assert((await country.locator('..').innerText()).includes('OPTIONAL'));
    assert(!(await country.locator('..').innerText()).includes('REQUIRED'));
    await page.getByRole('button', { name: 'Next Phase', exact: true }).click();
    await page.getByText('Please complete all required fields before proceeding:').waitFor();
    await phase('Agent Identity');

    async function advanceAndBack() {
      await page.getByRole('button', { name: 'Next Phase', exact: true }).click();
      await phase('Mission Directive');
      assert.equal(await page.locator('[data-step-status="completed"]').count(), 1);
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await phase('Agent Identity');
    }
    for (const option of regions.filter(r => r.value)) {
      await region.selectOption(option.value);
      assert.equal(await country.inputValue(), '');
      const label = await country.locator('option:checked').innerText();
      assert(label.includes(option.value === 'Global/Multi-Regional' ? 'Global / No Specific Country' : 'Entire Region / No Specific Country'));
      await advanceAndBack();
      assert.equal(await region.inputValue(), option.value);
      assert.equal(await country.inputValue(), '');
    }
    console.log('PASS: every region, including Global, advances without a country and survives Back');

    await region.selectOption('Europe');
    await country.selectOption('Germany');
    await advanceAndBack();
    assert.equal(await country.inputValue(), 'Germany');
    await country.selectOption('');
    await advanceAndBack();
    assert.equal(await country.inputValue(), '');
    await country.selectOption('Germany');
    await region.selectOption('Asia-Pacific');
    assert.equal(await country.inputValue(), '', 'Region changes clear the prior country');
    await advanceAndBack();
    await region.selectOption('Global/Multi-Regional');
    await advanceAndBack();
    assert.deepEqual(errors, []);
    assert.deepEqual(generationRequests, []);
    console.log('PASS: specific country, clearing country, changing regions, and Global remain consistent; no AI calls');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
