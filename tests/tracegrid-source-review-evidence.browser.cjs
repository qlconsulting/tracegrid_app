/* Real intake UI with saved reviews; no provider, database or mission execution. */
require('tsx/cjs');
const assert = require('node:assert/strict');
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('tsx')] }));
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const { exactQuote } = require('../lib/tracegrid/intake/prefill.ts');
const { sourceText } = require('./source-review-evidence-fixtures.ts');

(async () => {
  const html = await (await fetch('http://127.0.0.1:3000/login')).text();
  const styles = await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^"]*)?)"/g)].map(async match =>
    (await fetch(new URL(match[1].replaceAll('&amp;', '&'), 'http://127.0.0.1:3000'))).text()));
  const build = await esbuild.build({
    stdin: { contents: `
      import React, {useState} from 'react';
      import {createRoot} from 'react-dom/client';
      import {GroundedRequest} from './components/tracegrid/GroundedRequest';
      import {Context} from 'harness-workspace';
      import {reviewedSource, sourceCue, sourceText, noCues} from './tests/source-review-evidence-fixtures';
      import {governIngestion} from './lib/tracegrid/intake/ingestion-analysis';
      function App() {
        const [mission, set] = useState(reviewedSource);
        window.setScenario = scenario => {
          const next = reviewedSource(), review = next.intake.sourceReview;
          if (scenario === 'partial') { review.descriptors.when = null; review.descriptors.where = null; review.descriptors.why = null; }
          if (scenario === 'empty') review.descriptors = {...noCues};
          if (scenario === 'unmatched') review.descriptors.who = sourceCue('Invented carrier');
          if (scenario === 'legacy') delete review.analysis;
          if (scenario === 'stale') next.supportingMaterial = sourceText.replaceAll('Seattle', 'Portland');
          if (scenario === 'supported') review.analysis = governIngestion({source:sourceText, request:'', proposed:{domain:'ferry maintenance',domainQuote:'a report about ferry maintenance',findings:{...noCues,who:sourceCue('Seattle Transit'),what:sourceCue('ferry maintenance')}}});
          set(next);
        };
        return <Context.Provider value={{workspace:{draft:mission},updateDraft:()=>{throw Error('Display must not mutate intake')},ready:true}}>
          <main className="mx-auto max-w-5xl p-3"><GroundedRequest disabled pauseAutomatic onBusyChange={()=>{}} /></main>
        </Context.Provider>;
      }
      createRoot(document.getElementById('root')).render(<App/>);
    `, resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"test"', 'process.env': '{}' },
    plugins: [{ name: 'isolated-intake-display', setup(b) {
      b.onResolve({ filter: /harness-workspace|(?:^|\/)WorkspaceProvider$/ }, () => ({ path: 'workspace', namespace: 'harness' }));
      b.onLoad({ filter: /.*/, namespace: 'harness' }, () => ({ resolveDir: process.cwd(), loader: 'js', contents: `import{createContext,useContext}from'react';export const Context=createContext(null);export const useWorkspace=()=>useContext(Context);export const requestIntelligence=()=>{throw Error('Display must not generate')};` }));
    } }],
  });
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 } });
      const page = await context.newPage(), errors = [], unexpected = [];
      page.setDefaultTimeout(6000);
      page.on('pageerror', error => errors.push(error.message));
      await context.route('**/*', route => {
        if (route.request().url() === 'https://source-review.test/mission') return route.fulfill({ contentType: 'text/html', body: `<html><head><style>${styles.join('\n')}</style></head><body class="bg-slate-950 text-slate-300"><div id="root"></div></body></html>` });
        unexpected.push(route.request().url());
        return route.abort();
      });
      try {
        await page.goto('https://source-review.test/mission');
        await page.addScriptTag({ content: build.outputFiles[0].text });
        const panel = page.getByRole('region', { name: 'Source review evidence', exact: true });
        await panel.getByText('Source reviewed · 5 / 5 descriptors with source excerpts', { exact: true }).waitFor();
        assert.match(await panel.innerText(), /subject expertise: withheld/);
        assert.doesNotMatch(await panel.innerText(), /Quoted cues:|second independent passage|0 \/ 5/);
        await panel.getByText('Inspect source cues and excerpts', { exact: true }).click();
        assert.equal(await panel.locator('blockquote').count(), 5);
        for (const quote of await panel.locator('blockquote').allTextContents()) assert(exactQuote(sourceText, quote.slice(1, -1)));
        assert.equal(await panel.locator('dt').allTextContents().then(keys => keys.join(',')), 'Who,What,When,Where,Why');
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await panel.screenshot({ path: `/home/agent/workspace/outputs/source-review-evidence-${width}.png` });
        console.log('PASS', width, 'five source cues, withheld expertise, inspectable matched excerpts');
        for (const [scenario, count] of [['partial', 2], ['empty', 0], ['unmatched', 4], ['legacy', 5], ['supported', 5]]) {
          await page.evaluate(scenario => window.setScenario(scenario), scenario);
          await panel.getByText(`Source reviewed · ${count} / 5 descriptors with source excerpts`, { exact: true }).waitFor();
          if (scenario === 'legacy') await panel.getByText('Expertise status was not recorded for this source review.', { exact: true }).waitFor();
          if (scenario === 'supported') await panel.getByText(/subject expertise: ferry maintenance/).waitFor();
          if (scenario === 'unmatched') {
            await panel.getByRole('status').waitFor();
            assert.doesNotMatch(await panel.innerText(), /Invented carrier/);
          }
          assert.equal(await panel.locator('blockquote').count(), count);
          assert.doesNotMatch(await panel.innerText(), /Quoted cues:|second independent passage/);
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
          console.log('PASS', width, scenario, count);
        }
        await page.evaluate(() => window.setScenario('stale'));
        await panel.waitFor({ state: 'detached' });
        assert.deepEqual(errors, []);
        assert.deepEqual(unexpected, []);
        console.log('PASS', width, 'stale review hidden, no network calls or runtime errors');
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
