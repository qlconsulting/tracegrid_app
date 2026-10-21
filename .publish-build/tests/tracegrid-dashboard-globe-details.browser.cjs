/* Real map, point-click handler, popup, modal and mission profile; only WebGL painting is substituted. */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('tsx')] }));
const { chromium } = require('/usr/local/lib/node_modules/playwright');

(async () => {
  const snapshot = JSON.parse(execFileSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', '--input-type=module', '-e', `import{globeSourceSnapshot}from'./tests/dashboard-globe-fixtures.ts';console.log(JSON.stringify(globeSourceSnapshot()));`], { encoding: 'utf8' }));
  const html = await (await fetch('http://127.0.0.1:3000/login')).text();
  const styles = await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^"]*)?)"/g)].map(async match => (await fetch(new URL(match[1].replaceAll('&amp;', '&'), 'http://127.0.0.1:3000'))).text()));
  const build = await esbuild.build({
    stdin: { contents: `
      import React,{useState}from'react';import{createRoot}from'react-dom/client';
      import IntelligenceMap from'./components/tracegrid/dashboard/components/IntelligenceMap';
      import MissionProfile from'./components/tracegrid/dashboard/components/MissionProfile';
      import{dashboardStyles}from'./components/tracegrid/dashboard/styles';
      function App(){const[data,setData]=useState(null);window.setData=setData;const connection=data?'connected':'idle';return <main className={'app-shell @container '+dashboardStyles}>
        <div className="mx-auto max-w-[1500px] p-4"><MissionProfile mission={data?.mission} connection={connection}/>
        <IntelligenceMap key={data?.mission?.id??'empty'} signals={data?.mapSignals??[]} zones={data?.mapZones??[]} revision={data?.revision??null} region={data?.mission?.region} connection={connection}/></div>
      </main>;}createRoot(document.getElementById('root')).render(<App/>);
    `, resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"test"', 'process.env': '{}' },
    plugins: [{ name: 'isolated-globe-drawing', setup(b) {
      b.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'harness' }));
      b.onResolve({ filter: /\/GlobeCanvas$|^\.\/GlobeCanvas$/ }, () => ({ path: 'globe', namespace: 'harness' }));
      b.onLoad({ filter: /.*/, namespace: 'harness' }, a => ({ loader: 'jsx', resolveDir: process.cwd(), contents: a.path === 'link'
        ? `export default function Link({children,prefetch,...props}){return <a {...props}>{children}</a>}`
        : `export default function GlobeCanvas({pointsData,onPointClick}){return <div aria-label="Isolated globe points" className="absolute left-5 top-44 z-[3] flex gap-3">{pointsData.map(p=><button key={p.id} aria-label={'Evidence point '+p.id} onClick={()=>onPointClick(p)} className="h-4 w-4 rounded-full bg-violet-400"/>)}</div>}`,
      }));
    } }],
  });
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 } });
      const page = await context.newPage(), errors = [], mutations = [], destinations = [];
      page.setDefaultTimeout(8000);
      page.on('pageerror', error => errors.push(error.message));
      await context.route('**/*', route => {
        const request = route.request();
        if (request.method() !== 'GET') { mutations.push(request.method()); return route.abort(); }
        if (request.url() === 'https://dashboard-globe.test/') return route.fulfill({ contentType: 'text/html', body: `<html><head><style>${styles.join('\n')}</style></head><body><div id="root"></div></body></html>` });
        destinations.push(request.url());
        return route.fulfill({ contentType: 'text/html', body: '<p>Isolated external source page</p>' });
      });
      try {
        await page.goto('https://dashboard-globe.test/');
        await page.addScriptTag({ content: build.outputFiles[0].text });
        await page.getByText('NO ACTIVE MISSION', { exact: true }).waitFor();
        assert.equal(await page.getByRole('button', { name: /^Evidence point / }).count(), 0);
        assert.match(await page.locator('.mission-meta').first().innerText(), /Run Date & Time Range\n--/);
        await page.evaluate(data => window.setData(data), snapshot);
        await page.getByText(snapshot.mission.timeRange, { exact: true }).waitFor();
        await page.getByRole('button', { name: 'Expand map', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Expanded intelligence globe' });
        await dialog.waitFor();
        await dialog.getByRole('button', { name: 'Evidence point ev-current', exact: true }).click();
        const cluster = page.getByRole('complementary', { name: 'Selected source cluster' });
        await cluster.waitFor();
        assert.equal(await cluster.getByRole('link').count(), 4);
        assert.match(await cluster.locator('.cluster-bar-row').filter({ hasText: 'Social Platforms' }).innerText(), /25%/);
        assert.match(await cluster.locator('.cluster-bar-row').filter({ hasText: 'Media Sources' }).innerText(), /75%/);
        for (const anchor of await cluster.getByRole('link').all()) {
          assert.equal(await anchor.getAttribute('target'), '_blank');
          assert.equal(await anchor.getAttribute('rel'), 'noopener noreferrer');
        }
        const first = cluster.getByRole('link').first();
        const expected = await first.getAttribute('href');
        const [popup] = await Promise.all([page.waitForEvent('popup'), first.click()]);
        await popup.waitForLoadState();
        assert.equal(popup.url(), expected);
        assert.equal(await popup.evaluate(() => window.opener === null), true);
        await popup.close();
        // Links participate in modal keyboard order, including the last Evidence link.
        const lastControl = dialog.locator('button:not([disabled]), a[href], [tabindex="0"]').last();
        await lastControl.focus();
        await page.keyboard.press('Tab');
        assert.equal(await dialog.getByRole('button', { name: 'Close', exact: true }).evaluate(node => document.activeElement === node), true);
        await page.keyboard.press('Shift+Tab');
        assert.equal(await lastControl.evaluate(node => document.activeElement === node), true);
        const bounds = await cluster.boundingBox();
        assert(bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
        assert(bounds.y + bounds.height <= 1000);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await cluster.screenshot({ path: `/home/agent/workspace/outputs/globe-source-popup-${width}.png` });
        await cluster.getByRole('button', { name: 'Close cluster details' }).click();
        await dialog.getByRole('button', { name: 'Social Platforms', exact: true }).click();
        assert.equal(await dialog.getByRole('button', { name: /^Evidence point / }).count(), 1);
        await dialog.getByRole('button', { name: 'Evidence point ev-current', exact: true }).click();
        assert.equal(await cluster.getByRole('link').count(), 1);
        assert.match(await cluster.locator('.cluster-bar-row').filter({ hasText: 'Social Platforms' }).innerText(), /100%/);
        await cluster.getByRole('button', { name: 'Close cluster details' }).click();
        await dialog.getByRole('button', { name: 'All Sources', exact: true }).click();
        await dialog.getByRole('button', { name: 'Media Sources', exact: true }).click();
        assert.equal(await dialog.getByRole('button', { name: /^Evidence point / }).count(), 3);
        await dialog.getByRole('button', { name: 'Evidence point ev-current:1', exact: true }).click();
        assert.equal(await cluster.getByRole('link').count(), 3);
        assert.match(await cluster.locator('.cluster-bar-row').filter({ hasText: 'Media Sources' }).innerText(), /100%/);
        // A confirmed revision that removes the selected point must remove its old popup and URLs.
        const changed = structuredClone(snapshot); changed.revision = 2; changed.mapSignals = []; changed.mapZones = [];
        await page.evaluate(data => window.setData(data), changed);
        await cluster.waitFor({ state: 'detached' });
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        await page.locator('.mission-profile').screenshot({ path: `/home/agent/workspace/outputs/globe-run-range-${width}.png` });
        await page.evaluate(() => window.setData(null));
        await page.getByText('NO ACTIVE MISSION', { exact: true }).waitFor();
        assert.equal(await page.getByRole('button', { name: /^Evidence point / }).count(), 0);
        assert.doesNotMatch(await page.locator('.mission-profile').innerText(), /2026-09-29/);
        assert.deepEqual(errors, []); assert.deepEqual(mutations, []);
        assert.deepEqual(destinations, [expected], 'Only the explicit source-link click may navigate');
        console.log(`PASS ${width}px: recorded range, cluster source links, new-tab navigation, categories and filters, keyboard access, scroll bounds, stale selection and blank-session isolation; zero mutations`);
      } catch (error) {
        console.error(JSON.stringify({ width, errors, body: (await page.locator('body').innerText()).slice(0, 6000) }));
        throw error;
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
