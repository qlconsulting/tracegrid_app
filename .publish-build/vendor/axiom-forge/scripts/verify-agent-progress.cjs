// Browser regression check. Uses an isolated browser session and blocks all API writes.
// Run: node scripts/verify-agent-progress.cjs (against the running Preview server).
const assert = require('node:assert/strict');
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/usr/local/lib/node_modules/playwright'));
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/local/bin/chromium',
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
    const errors = [];
    const blockedWrites = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', route => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) {
        blockedWrites.push(new URL(route.request().url()).pathname);
        return route.abort();
      }
      return route.continue();
    });
    await page.goto(process.env.PREVIEW_URL || 'http://127.0.0.1:3000');
    await page.getByRole('button', { name: /^Agent Generator/ }).click();

    async function check(current, completed = []) {
      const titles = ['Agent Identity', 'Mission Directive', 'Capability Stack', 'Reasoning Engine', 'Collaboration Model', 'Operational Doctrine', 'Review Assembly'];
      await page.getByRole('heading', { name: titles[current - 1], exact: true, level: 2 }).waitFor();
      await page.locator('[class*="z-[100]"]').first().waitFor({ state: 'hidden' });
      const expected = Array.from({ length: 7 }, (_, i) =>
        i + 1 === current ? 'current' : completed.includes(i + 1) ? 'completed' : 'upcoming');
      await page.waitForFunction(value =>
        JSON.stringify([...document.querySelectorAll('[data-step-status]')].map(e => e.dataset.stepStatus)) === JSON.stringify(value), expected);
      const nodes = page.locator('[data-step-status]');
      assert.equal(await nodes.count(), 7);
      assert.equal(await nodes.locator('[class*="shadow-"]').count(), 2, 'Only current node glows');
      assert.equal(await page.locator('[data-step-status][aria-current="step"]').count(), 1);
      const bars = await page.locator('[aria-label][aria-current], [aria-label^="Agent Identity:"], [aria-label^="Mission Directive:"], [aria-label^="Capability Stack:"], [aria-label^="Reasoning Engine:"], [aria-label^="Collaboration Model:"], [aria-label^="Operational Doctrine:"], [aria-label^="Review Assembly:"]').evaluateAll(els => els.map(e => e.getAttribute('aria-label').split(': ').pop()));
      assert.deepEqual(bars, expected, 'Progress bars and assembly panel agree');
    }
    async function next(current, completed) {
      await page.getByRole('button', { name: 'Next Phase', exact: true }).click();
      await check(current, completed);
    }
    async function selectFields(count) {
      for (let i = 0; i < count; i++) {
        const field = page.locator('select').nth(i);
        const value = await field.locator('option').evaluateAll(options => options.find(o => o.value && !o.disabled)?.value);
        assert(value, `Selectable option available for field ${i}`);
        await field.selectOption(value);
      }
    }

    await check(1);
    await next(1, []); // Incomplete identity must not mark any phase completed.
    await page.getByText('Please complete all required fields before proceeding:').waitFor();
    await selectFields(8);
    await next(2, [1]);
    console.log('PASS: initial defaults stay inactive; validation failure does not advance progress');

    await page.getByRole('heading', { name: 'Mission Directive', exact: true }).first().waitFor();
    await selectFields(5);
    await page.getByPlaceholder('Define the outcome this agent must help achieve...').fill('Review public information for a test specification.');
    await page.getByPlaceholder('Core mission objective...').fill('Produce a test research brief.');
    await next(3, [1, 2]);
    await page.getByRole('button', { name: 'Strategic Analysis', exact: true }).click();
    await next(4, [1, 2, 3]);
    await next(5, [1, 2, 3, 4]);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await check(4, [1, 2, 3]);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await check(3, [1, 2, 4]); // Previously completed reasoning is retained on Back.
    await page.getByRole('button', { name: 'Strategic Analysis', exact: true }).click();
    await next(3, [1, 2, 4]); // Removing a required value blocks progression.
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await check(2, [1, 4]); // Invalid capability is no longer labelled completed.
    await next(3, [1, 2, 4]);
    await page.getByRole('button', { name: 'Strategic Analysis', exact: true }).click();
    await next(4, [1, 2, 3]);
    await next(5, [1, 2, 3, 4]);
    await next(6, [1, 2, 3, 4, 5]);
    await next(7, [1, 2, 3, 4, 5, 6]);
    console.log('PASS: all seven phases, backward navigation, and invalidated completion remain accurate');

    await page.getByRole('button', { name: 'Analysis', exact: true }).click();
    await page.getByRole('button', { name: 'Generator', exact: true }).click();
    await check(7, [1, 2, 3, 4, 5, 6]);
    await page.getByRole('button', { name: 'Purge', exact: true }).click();
    await page.getByRole('button', { name: /Confirm Purge/i }).click();
    await page.getByRole('button', { name: /^Agent Generator/ }).click();
    await check(1);
    assert.equal(await page.locator('select').first().inputValue(), '');
    assert.deepEqual(errors, []);
    assert(!blockedWrites.some(path => /^\/api\/(ai|agents\/specifications)/.test(path)));
    console.log('PASS: progress survives navigation and resets on purge; no AI requests or runtime errors');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
