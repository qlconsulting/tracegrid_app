/* Actual WebGL globe and UI, isolated source fixtures; no live providers or mission writes. */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('tsx')] }));
const { chromium } = require('/usr/local/lib/node_modules/playwright');

(async () => {
  const snapshot = JSON.parse(execFileSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', '--input-type=module', '-e', `import{globeSourceSnapshot}from'./tests/dashboard-globe-fixtures.ts';import{clusterGlobePoints}from'./lib/tracegrid/dashboard/globe-plot.ts';const data=globeSourceSnapshot();const places=[[24,45],[24,45],[24,45],[24,45],[38,-20],[50,10],[-10,30]];data.mapSignals=data.mapSignals.map((p,i)=>({...p,lat:places[i][0],lng:places[i][1]}));data.mapZones=clusterGlobePoints(data.mapSignals);console.log(JSON.stringify(data));`], { encoding: 'utf8' }));
  const html = await (await fetch('http://127.0.0.1:3000/login')).text();
  const styles = await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^"]*)?)"/g)].map(async match => (await fetch(new URL(match[1].replaceAll('&amp;', '&'), 'http://127.0.0.1:3000'))).text()));
  const build = await esbuild.build({
    stdin: { contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';import IntelligenceMap from'./components/tracegrid/dashboard/components/IntelligenceMap';import{dashboardStyles}from'./components/tracegrid/dashboard/styles';import{clusterGlobePoints}from'./lib/tracegrid/dashboard/globe-plot';function App(){const[data,set]=useState(null);window.loadSignals=set;window.addSignal=()=>set(d=>{const p={...d.mapSignals[4],id:'new-signal',lat:38,lng:-20,timestamp:'2026-10-14T19:40:00Z',source:'New official source',label:'Newly collected source signal'};const points=[...d.mapSignals,p];return {...d,revision:d.revision+1,mapSignals:points,mapZones:clusterGlobePoints(points)}});return <main className={'app-shell @container '+dashboardStyles}><div className="p-3"><IntelligenceMap key={data?.mission?.id??'empty'} signals={data?.mapSignals??[]} zones={data?.mapZones??[]} revision={data?.revision??null} connection={data?'connected':'idle'}/></div></main>}createRoot(document.getElementById('root')).render(<App/>);`, resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"test"', 'process.env': '{}' },
    plugins: [{ name: 'isolated-globe-host', setup(b) {
      b.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'harness' }));
      b.onLoad({ filter: /.*/, namespace: 'harness' }, () => ({ loader: 'jsx', resolveDir: process.cwd(), contents: `export default function Link({children,prefetch,...props}){return <a {...props}>{children}</a>}` }));
      b.onLoad({ filter: /\/GlobeCanvas\.jsx$/ }, args => ({ loader: 'jsx', resolveDir: process.cwd() + '/components/tracegrid/dashboard/components', contents: readFileSync(args.path, 'utf8').replace('ref={globeRef}', 'ref={instance=>{globeRef.current=instance;window.renderedGlobe=instance}}') }));
    } }],
  });
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const [width, reducedMotion] of [[1440, 'no-preference'], [390, 'reduce']]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion });
      const page = await context.newPage(), errors = [], unexpected = [];
      page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message));
      await context.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (request.method() !== 'GET') { unexpected.push(request.method() + ' ' + url.pathname); return route.abort(); }
        if (url.origin === 'https://globe-ui.test' && url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<html><head><style>${styles.join('\n')}</style></head><body><div id="root"></div></body></html>` });
        if (url.origin === 'https://globe-ui.test' && ['/tracegrid-dashboard/earth-night.jpg', '/tracegrid-dashboard/earth-topology.png'].includes(url.pathname)) return route.fulfill({ contentType: url.pathname.endsWith('jpg') ? 'image/jpeg' : 'image/png', body: readFileSync(process.cwd() + '/public' + url.pathname) });
        unexpected.push(url.origin + url.pathname); return route.abort();
      });
      try {
        await page.goto('https://globe-ui.test/'); await page.addScriptTag({ content: build.outputFiles[0].text });
        const feed = page.getByRole('complementary', { name: 'Live source signals' });
        await feed.getByText('0 received', { exact: true }).waitFor();
        assert.equal(await feed.locator('li').count(), 0);
        await page.evaluate(data => window.loadSignals(data), snapshot);
        await feed.getByText('7 received', { exact: true }).waitFor();
        await page.getByRole('button', { name: 'Expand map', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Expanded intelligence globe' });
        await page.waitForFunction(() => window.renderedGlobe && document.querySelectorAll('[data-signal-marker="signal"]').length === 7);
        await page.waitForTimeout(1800);
        const legend = dialog.getByRole('region', { name: 'Source type legend' });
        for (const label of ['Social Platforms', 'Media Sources', 'Official Releases', 'Research & Analytics', 'Other / Unclassified']) await legend.getByText(label, { exact: true }).waitFor();
        assert.equal(await dialog.locator('[data-signal-marker="hotspot"]').count(), 1);
        assert.equal(await dialog.locator('[data-signal-marker="hotspot"]').textContent(), '4');
        const pulse = dialog.locator('[data-signal-pulse]').first();
        assert.equal(await pulse.evaluate(node => getComputedStyle(node).animationName), reducedMotion === 'reduce' ? 'none' : 'pulse');
        assert.equal(await pulse.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(34, 211, 238)');
        const dimensions = await dialog.locator('.globe-stage').boundingBox(), rail = await feed.boundingBox();
        if (width > 850) { assert(rail.x >= dimensions.x + dimensions.width - 1); assert(rail.y < 10); }
        else assert(rail.y >= dimensions.y + dimensions.height - 1);
        const camera = await page.evaluate(() => window.renderedGlobe.pointOfView());
        await page.screenshot({ path: `/home/agent/workspace/outputs/globe-ui-${width}.png`, fullPage: true });
        await page.evaluate(() => window.addSignal());
        await feed.getByText('8 received', { exact: true }).waitFor();
        assert.equal(await feed.locator('li').first().getAttribute('data-signal-id'), 'new-signal');
        await page.waitForFunction(() => document.querySelectorAll('[data-signal-marker="signal"]').length === 8);
        assert.equal(await dialog.locator('[data-signal-marker="hotspot"]').count(), 2);
        assert.deepEqual(await page.evaluate(() => window.renderedGlobe.pointOfView()), camera, 'Incoming signals must not move the globe');
        await feed.locator('li').first().getByRole('button', { name: 'Inspect cluster' }).click();
        const details = page.getByRole('complementary', { name: 'Selected source cluster' });
        await details.waitFor(); assert.equal(await details.getByRole('link').count(), 1);
        await details.getByRole('button', { name: 'Close cluster details' }).click();
        await dialog.getByRole('button', { name: 'Social Platforms', exact: true }).click();
        await feed.getByText('1 received', { exact: true }).waitFor();
        assert.equal(await feed.locator('li').count(), 1);
        await page.waitForFunction(() => document.querySelectorAll('[data-signal-marker="signal"]').length === 1);
        assert.equal(await dialog.locator('[data-signal-marker="hotspot"]').count(), 0);
        await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'detached' });
        await page.evaluate(() => window.loadSignals(null));
        await feed.getByText('0 received', { exact: true }).waitFor();
        assert.equal(await feed.locator('li').count(), 0);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
        console.log(`PASS ${width}px / ${reducedMotion}: real WebGL, source-colored markers, category legend, counted hotspot rings, live arrival, fixed camera, direct links, filters, responsive feed and empty-session reset; no outbound requests`);
      } catch (error) {
        await page.screenshot({ path: `/home/agent/workspace/outputs/globe-ui-failure-${width}.png`, fullPage: true });
        console.error(JSON.stringify({ width, reducedMotion, errors, unexpected, body: (await page.locator('body').innerText()).slice(0, 7000) })); throw error;
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
