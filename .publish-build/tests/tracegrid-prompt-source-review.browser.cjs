/* node --conditions=react-server tests/tracegrid-prompt-source-review.browser.cjs
 * Prompt Improvement requested while the attached source is still being reviewed. The real request workspace runs against an
 * isolated intake service and journal with controlled replies: no provider, database, external source or mission execution. */
require('tsx/cjs');
const assert = require('node:assert/strict');
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('tsx')] }));
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const { planEnvironment, owner } = require('./plan-review-fixtures.ts');
const { createIntakeService } = require('../lib/tracegrid/intake/service.ts');
const { createIntakeHandler } = require('../lib/tracegrid/intake/handler.ts');
const { groundQualification } = require('../lib/tracegrid/intake/qualification.ts');
const { sourceKey } = require('../lib/tracegrid/intake/prefill.ts');

const sourceText = 'Seattle Transit reports ferry maintenance in Seattle. Passengers should review alternate service arrangements.';
const message = 'Assess ferry maintenance for Seattle Transit in Seattle to plan alternate routes.';
const answer = 'I can plan this around Seattle Transit ferry maintenance.';
const chatName = 'Seattle ferry assessment';
const generated = { master:'Assess the Seattle Transit ferry maintenance in Seattle and the alternate routes passengers need, distinguishing reported claims from verified findings.', task:'Assess ferry maintenance and alternate routes.', rubric:'Ground every finding and retain the human objective.', model:'controlled', generatedAt:new Date().toISOString() };
const gate = () => { let open; const wait = new Promise(resolve => { open = resolve; }); return { wait, open }; };

(async () => {
  const build = await esbuild.build({
    stdin: { contents: `
      import React, {useState, useCallback} from 'react';
      import {createRoot} from 'react-dom/client';
      import {GroundedRequest} from './components/tracegrid/GroundedRequest';
      import {Context} from 'harness-workspace';
      import {emptyMission} from './lib/tracegrid/intelligence-types';
      import {humanDraftEdit} from './lib/tracegrid/intake/prefill';
      function App() {
        const [workspace, set] = useState({revision:0, draft:structuredClone(emptyMission), activeMissionId:null});
        const updateDraft = useCallback((input, origin) => set(w => {
          const next = typeof input === 'function' ? input(w.draft) : input;
          return {...w, draft:origin === 'system' ? next : humanDraftEdit(w.draft, next)};
        }), []);
        const busy = useCallback(() => {}, []);
        window.currentWorkspace = workspace;
        return <Context.Provider value={{workspace, updateDraft, ready:true}}><main><GroundedRequest onBusyChange={busy}/></main></Context.Provider>;
      }
      createRoot(document.getElementById('root')).render(<App/>);
    `, resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"test"', 'process.env': '{}' },
    plugins: [{ name: 'isolated-intake', setup(b) {
      b.onResolve({ filter: /harness-workspace|(?:^|\/)WorkspaceProvider$/ }, () => ({ path: 'workspace', namespace: 'harness' }));
      b.onResolve({ filter: /(?:^|\/)runtime-state$/ }, () => ({ path: 'runtime', namespace: 'harness' }));
      b.onLoad({ filter: /.*/, namespace: 'harness' }, a => ({ resolveDir: process.cwd(), loader: 'js', contents:
        a.path === 'workspace' ? `import{createContext,useContext}from'react';export const Context=createContext(null);export const useWorkspace=()=>useContext(Context);export const requestIntelligence=()=>{throw Error('Unexpected generation')};` :
        `export const useRuntimeRegistry=()=>({registry:{connections:[],tools:[],grants:[],agents:[],tasks:[],missions:[],invocations:[]},readiness:{canConfigure:false},loading:false,error:'',refresh:async()=>{}});export const RuntimeDependencyNotice=()=>null;export const runtimeCommand=()=>{throw Error('Unexpected runtime mutation')};`
      }));
    } }],
  });
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const failures = [];
  try {
    for (const width of (process.env.WIDTHS??'1440,390').split(',').map(Number)) for (const scenario of (process.env.SCENARIOS??'source-review-finishes-during-prompt,source-reviewed-before-prompt').split(',')) {
      const env = planEnvironment(), errors = [], operations = [], rejected = [], prompted = [];
      const analysis = gate(), generation = gate();
      let analysisStarted = false, promptStarted = false;
      const service = createIntakeService(env.store, {
        review: async mission => {
          const cue = value => ({ value, quote:value, origin:'request' });
          return groundQualification({ objective:'Assess ferry maintenance', objectiveQuote:'Assess ferry maintenance', answer,
            descriptors:{ who:cue('Seattle Transit'), what:cue('ferry maintenance'), where:cue('Seattle'), when:null, why:null },
            chatUpdates:{ suggestions:{ name:{ value:chatName, quote:'ferry maintenance for Seattle Transit' } } } }, mission);
        },
        prompt: async mission => {
          promptStarted = true;
          prompted.push({ reviewed:Boolean(mission.intake?.sourceReview), focus:mission.focus ?? [] });
          await generation.wait;
          return generated;
        },
        sourceReview: async mission => {
          analysisStarted = true;
          if (scenario === 'source-review-finishes-during-prompt') await analysis.wait;
          return { sourceKey:sourceKey(mission), summary:'Source retained for review.', count:0, reviewedAt:new Date().toISOString(),
            descriptors:{ who:null, what:null, when:null, where:null, why:null },
            suggestions:{ name:{ value:'Source title', quote:'Seattle Transit reports' }, description:null, startDate:null, endDate:null, focus:{ value:['News'], quote:'Seattle Transit reports' }, keywords:{ value:['ferry maintenance'], quote:'ferry maintenance' }, sourceScope:null, timeZone:null } };
        },
      });
      const handler = createIntakeHandler({ authenticate:async()=>owner, store:env.store, service });
      const context = await browser.newContext({ viewport:{ width, height:1000 } });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      page.on('pageerror', error => errors.push(error.message));
      await context.route('https://prompt-source-review.test/**', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.pathname === '/mission') return route.fulfill({ contentType:'text/html', body:'<html><body><div id="root"></div></body></html>' });
        assert.equal(url.pathname, '/api/intake');
        const body = req.method() === 'POST' ? req.postDataJSON() : undefined;
        operations.push(body?.operation ?? 'read');
        const response = await handler(new Request(req.url(), { method:req.method(), headers:{ 'content-type':'application/json', 'sec-fetch-site':'same-origin' }, ...(body?{ body:JSON.stringify(body) }:{}) }));
        const text = await response.text();
        if (response.status >= 400) rejected.push({ operation:body?.operation, status:response.status, text:text.slice(0, 300) });
        return route.fulfill({ status:response.status, contentType:'application/json', body:text }).catch(()=>{});
      });
      const draft = () => page.evaluate(() => window.currentWorkspace.draft);
      const until = async (check, label) => { for (let n = 0; n < 160; n++) { if (await check()) return; await page.waitForTimeout(50); } throw Error(`Timed out waiting for ${label}`); };
      try {
        await page.goto('https://prompt-source-review.test/mission');
        await page.addScriptTag({ content:build.outputFiles[0].text });
        const chat = page.getByLabel('Your mission request', { exact:true });
        await chat.waitFor();
        await page.getByRole('button', { name:/Direct Entry/ }).click();
        await page.getByLabel('Direct entry content').fill(sourceText);
        await until(() => analysisStarted, 'source review start');
        if (scenario === 'source-reviewed-before-prompt') await until(async () => Boolean((await draft()).intake?.sourceReview), 'source review');
        await chat.fill(message);
        await page.getByRole('button', { name:'Send request', exact:true }).click();
        await page.getByRole('log', { name:'Request conversation' }).getByText(answer).waitFor();
        await until(async () => Boolean((await draft()).intake?.qualificationId), 'confirmed request');
        const improve = page.getByRole('button', { name:'Prompt Improvement', exact:true });
        assert(await improve.isEnabled(), 'A confirmed request can ask for a prompt');
        await improve.click();
        if (scenario === 'source-review-finishes-during-prompt') {
          // The source review finishes after Prompt Improvement was pressed. Its fields must not count as an input change.
          analysis.open();
          await until(async () => Boolean((await draft()).intake?.sourceReview), 'source review during the prompt request');
        }
        await until(() => promptStarted, 'prompt generation');
        generation.open();
        await page.getByRole('article', { name:'Revised prompt', exact:true }).waitFor();
        const final = await draft();
        assert.equal(await page.getByText(/inputs changed/i).count(), 0, 'No input change is reported when the person changed nothing');
        assert.equal(prompted.length, 1, 'One prompt generation');
        assert.equal(prompted[0].reviewed, true, 'The prompt reads the reviewed source');
        assert.deepEqual(prompted[0].focus, ['News'], 'The prompt reads the field the source review filled');
        assert(final.intake?.sourceReview, 'The source review stays in the intake');
        assert.equal(final.name, chatName, 'The stated intent outranks a source suggestion');
        assert.deepEqual(final.focus, ['News'], 'Source review still fills the open fields');
        assert.deepEqual(errors, []);
        assert.deepEqual(rejected, []);
        assert.equal(env.calls, 0);
        assert(!operations.includes('start'));
        console.log('PASS', scenario, width);
      } catch (error) {
        failures.push({ scenario, width, error:error.message, operations, prompted, alerts:await page.getByRole('alert').allInnerTexts().catch(()=>[]), status:await page.getByRole('status').allInnerTexts().catch(()=>[]), saved:env.state.intakeOperations?.map(({ operation, status, error }) => ({ operation, status, error })), rejected });
        console.error('FAIL', JSON.stringify(failures.at(-1)));
      } finally { analysis.open(); generation.open(); await context.close(); }
    }
  } finally { await browser.close(); }
  assert.equal(failures.length, 0, `${failures.length} prompt and source review checks failed`);
})().catch(error => { console.error(error); process.exitCode = 1; });
