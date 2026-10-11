/* Chat with the Mission Conductor while source material is extracted and analyzed; all service calls use an isolated journal. */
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
const gate = () => { let open; const wait = new Promise(resolve => { open = resolve; }); return { wait, open }; };

(async () => {
  const build = await esbuild.build({
    stdin: { contents: `
      import React, {useState, useCallback} from 'react';
      import {createRoot} from 'react-dom/client';
      import MissionIntake from './components/tracegrid/pages/MissionIntake';
      import {Context} from 'harness-workspace';
      import {emptyMission} from './lib/tracegrid/intelligence-types';
      import {humanDraftEdit} from './lib/tracegrid/intake/prefill';
      function App() {
        const [workspace, set] = useState({revision:0, draft:structuredClone(emptyMission), activeMissionId:null});
        const updateDraft = useCallback((input, origin) => set(w => {
          const next = typeof input === 'function' ? input(w.draft) : input;
          return {...w, draft:origin === 'system' ? next : humanDraftEdit(w.draft, next)};
        }), []);
        window.currentWorkspace = workspace;
        return <Context.Provider value={{workspace, sessionId:'controlled-intake', updateDraft, ready:true, saving:false,
          saveDraft:async()=>{throw Error('Unexpected save')}, resetWorkspace:async()=>{throw Error('Unexpected reset')}
        }}><MissionIntake/></Context.Provider>;
      }
      createRoot(document.getElementById('root')).render(<App/>);
    `, resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"test"', 'process.env': '{}' },
    plugins: [{ name: 'isolated-intake', setup(b) {
      b.onResolve({ filter: /harness-workspace|(?:^|\/)WorkspaceProvider$/ }, () => ({ path: 'workspace', namespace: 'harness' }));
      b.onResolve({ filter: /(?:^|\/)runtime-state$/ }, () => ({ path: 'runtime', namespace: 'harness' }));
      b.onResolve({ filter: /(?:^|\/)WorkspaceHistory$/ }, () => ({ path: 'history', namespace: 'harness' }));
      b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: 'navigation', namespace: 'harness' }));
      b.onLoad({ filter: /.*/, namespace: 'harness' }, a => ({ resolveDir: process.cwd(), loader: 'js', contents:
        a.path === 'workspace' ? `import{createContext,useContext}from'react';export const Context=createContext(null);export const useWorkspace=()=>useContext(Context);export const requestIntelligence=()=>{throw Error('Unexpected generation')};` :
        a.path === 'runtime' ? `export const useRuntimeRegistry=()=>({registry:{connections:[],tools:[],grants:[],agents:[],tasks:[],missions:[],invocations:[]},readiness:{canConfigure:false},loading:false,error:'',refresh:async()=>{}});export const RuntimeDependencyNotice=()=>null;export const runtimeCommand=()=>{throw Error('Unexpected runtime mutation')};` :
        a.path === 'history' ? `export const WorkspaceHistory=()=>null;` :
        `export const useRouter=()=>({push:()=>{throw Error('Unexpected navigation')}});export const usePathname=()=>location.pathname;`
      }));
    } }],
  });
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const failures = [];
  try {
    for (const width of (process.env.WIDTHS??'1440,390').split(',').map(Number)) for (const scenario of (process.env.SCENARIOS??'chat-during-extraction,source-fill-during-reply,confirm-during-source-review,url-kept-during-chat').split(',')) {
      const env = planEnvironment(), errors = [], operations = [], rejected = [];
      const extraction = gate(), reply = gate(), analysis = gate();
      let sourceCalls = 0, extractionStarted = false, analysisStarted = false;
      const service = createIntakeService(env.store, {
        review: async mission => {
          if (scenario === 'source-fill-during-reply') await reply.wait;
          const cue = value => ({ value, quote:value, origin:'request' });
          return groundQualification({ objective:'Assess ferry maintenance', objectiveQuote:'Assess ferry maintenance', answer,
            descriptors:{ who:cue('Seattle Transit'), what:cue('ferry maintenance'), where:cue('Seattle'), when:null, why:null },
            chatUpdates:{ suggestions:{ name:{ value:chatName, quote:'ferry maintenance for Seattle Transit' } } } }, mission);
        },
        prompt: async () => { throw Error('No prompt is requested in these scenarios'); },
        sourceReview: async mission => {
          analysisStarted = true;
          if (scenario === 'confirm-during-source-review') await analysis.wait;
          return { sourceKey:sourceKey(mission), summary:'Source retained for review.', count:0, reviewedAt:new Date().toISOString(),
            descriptors:{ who:null, what:null, when:null, where:null, why:null },
            suggestions:{ name:{ value:'Source title', quote:'Seattle Transit reports' }, description:null, startDate:null, endDate:null, focus:null, keywords:{ value:['ferry maintenance'], quote:'ferry maintenance' }, sourceScope:null, timeZone:null } };
        },
      });
      const handler = createIntakeHandler({ authenticate:async()=>owner, store:env.store, service });
      const context = await browser.newContext({ viewport:{ width, height:1000 } });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      page.on('pageerror', error => errors.push(error.message));
      await context.route('https://intake-concurrency.test/**', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.pathname === '/mission') return route.fulfill({ contentType:'text/html', body:'<html><body><div id="root"></div></body></html>' });
        if (url.pathname === '/api/missions') return route.fulfill({ json:{ capabilities:{ ready:true, blockers:[] } } });
        if (url.pathname === '/tracegrid-logo.png') return route.fulfill({ status: 204, body: '' });
        if (url.pathname === '/api/grid/news/preview') return route.fulfill({ json: { images: {} } });
        if (url.pathname === '/api/grid/summary') return route.fulfill({ json: { summaries: {} } });
        assert.equal(url.pathname, '/api/intake');
        const file = req.headers()['content-type']?.startsWith('multipart/form-data');
        const body = !file && req.method() === 'POST' ? req.postDataJSON() : undefined;
        operations.push(body?.operation ?? (file ? 'file' : 'read'));
        if (file || body?.operation === 'source-url') {
          sourceCalls++; extractionStarted = true; await extraction.wait;
          return route.fulfill({ json:{ source:{ name:file?'notes.txt':'Public source', kind:file?'file':'url', text:sourceText, extractionMethod:file?'document-text':'public-page', inputPurpose:'source-material', ...(!file?{ url:body.url, resolvedUrl:body.url }:{}) } } }).catch(()=>{});
        }
        const response = await handler(new Request(req.url(), { method:req.method(), headers:{ 'content-type':'application/json', 'sec-fetch-site':'same-origin' }, ...(body?{ body:JSON.stringify(body) }:{}) }));
        const text = await response.text();
        if (response.status >= 400) rejected.push({ operation:body?.operation, status:response.status, text:text.slice(0, 300) });
        return route.fulfill({ status:response.status, contentType:'application/json', body:text }).catch(()=>{});
      });
      const draft = () => page.evaluate(() => window.currentWorkspace.draft);
      const until = async (check, label) => { for (let n = 0; n < 160; n++) { if (await check()) return; await page.waitForTimeout(50); } throw Error(`Timed out waiting for ${label}`); };
      const chat = page.getByLabel('Your mission request', { exact:true });
      const send = page.getByRole('button', { name:'Send request', exact:true });
      const sendMessage = async () => { await chat.fill(message); assert(await send.isEnabled(), 'Send stays available while material is processed'); await send.click(); };
      const replied = () => page.getByRole('log', { name:'Request conversation' }).getByText(answer).waitFor();
      const directSource = async () => { await page.getByRole('button', { name:/Direct Entry/ }).click(); await page.getByLabel('Direct entry content').fill(sourceText); };
      try {
        await page.goto('https://intake-concurrency.test/mission');
        await page.addScriptTag({ content:build.outputFiles[0].text });
        await chat.waitFor();
        if (scenario === 'chat-during-extraction' || scenario === 'url-kept-during-chat') {
          if (scenario === 'url-kept-during-chat') {
            await page.getByRole('button', { name:/External Signals/ }).click();
            await page.getByLabel('External signal URL').fill('https://example.org/notes');
          } else await page.getByLabel('Upload source document').setInputFiles({ name:'notes.txt', mimeType:'text/plain', buffer:Buffer.from(sourceText) });
          await until(() => extractionStarted, 'extraction');
          await sendMessage();
          await replied();
          assert.equal(await page.evaluate(() => window.currentWorkspace.draft.supportingMaterial ?? ''), '', 'The reply arrived before extraction finished');
          extraction.open();
          await page.waitForFunction(text => window.currentWorkspace.draft.supportingMaterial === text, sourceText);
          await until(async () => Boolean((await draft()).intake?.sourceReview), 'source analysis');
          assert.equal(sourceCalls, 1, 'Chat did not restart the extraction');
        } else if (scenario === 'source-fill-during-reply') {
          await sendMessage();
          await directSource();
          await until(async () => Boolean((await draft()).intake?.sourceReview), 'source analysis during the reply');
          await chat.fill('Also check Tacoma.');
          reply.open();
          await replied();
          assert.equal((await draft()).intake?.draft, 'Also check Tacoma.', 'Typing during the reply is kept');
        } else {
          await directSource();
          await until(() => analysisStarted, 'source analysis start');
          await sendMessage();
          await replied();
          await until(async () => Boolean((await draft()).intake?.qualificationId), 'confirmed request');
          analysis.open();
          await until(async () => Boolean((await draft()).intake?.sourceReview), 'source analysis after confirmation');
        }
        const final = await draft();
        assert.equal(final.name, chatName, 'Your stated intent outranks a source suggestion');
        assert(final.keywords.includes('ferry maintenance'), 'Source analysis still fills the open fields');
        assert.equal(await page.getByText(/inputs changed during review/i).count(), 0);
        assert.deepEqual(errors, []);
        assert.equal(env.calls, 0);
        assert(!operations.includes('start'));
        console.log('PASS', scenario, width);
      } catch (error) {
        failures.push({ scenario, width, error:error.message, operations, alerts:await page.getByRole('alert').allInnerTexts().catch(()=>[]), saved:env.state.intakeOperations?.map(({ operation, status, error }) => ({ operation, status, error })), rejected });
        console.error('FAIL', JSON.stringify(failures.at(-1)));
      } finally { extraction.open(); reply.open(); analysis.open(); await context.close(); }
    }
  } finally { await browser.close(); }
  assert.equal(failures.length, 0, `${failures.length} intake concurrency checks failed`);
})().catch(error => { console.error(error); process.exitCode = 1; });
