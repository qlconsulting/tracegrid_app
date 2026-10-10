/* Exercise real intake controls in Chromium; all service calls use an isolated journal. */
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

(async () => {
  const build = await esbuild.build({
    stdin: { contents: `
      import React, {useState, useCallback} from 'react';
      import {createRoot} from 'react-dom/client';
      import {flushSync} from 'react-dom';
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
        window.setMissionDescription = description => flushSync(()=>set(w=>({...w,draft:humanDraftEdit(w.draft,{...w.draft,description})})));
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
    for (const width of [1440, 390]) for (const scenario of ['typed-source', 'url-tab', 'file-tab', 'replace-url', 'remove-file', 'prompt-needs-input', 'prompt-during-prefill']) {
      const env = planEnvironment(), errors = [], operations = [];
      let sourceCalls = 0, reviewCalls = 0, promptCalls = 0, extractionStarted = false, release;
      const hold = new Promise(resolve => { release = resolve; });
      const service = createIntakeService(env.store, {
        review: async mission => { reviewCalls++; if(scenario==='prompt-during-prefill')await new Promise(resolve=>setTimeout(resolve,350)); return groundQualification({ descriptors: { who:null, what:null, when:null, where:null, why:null }, objective:null, objectiveQuote:null, answer:'Please add the intended audience, location or timeframe.', chatUpdates:{suggestions:{}} }, mission); },
        prompt: async () => { promptCalls++; throw Error('Insufficient context must not generate a prompt'); },
        sourceReview: async mission => ({ sourceKey:sourceKey(mission), summary:'Source retained for review.', count:0, reviewedAt:new Date().toISOString(), descriptors:{who:null,what:null,when:null,where:null,why:null}, suggestions:{name:null,description:null,startDate:null,endDate:null,focus:null,keywords:null,sourceScope:null,timeZone:null} }),
      });
      const handler = createIntakeHandler({ authenticate:async()=>owner, store:env.store, service });
      const context = await browser.newContext({ viewport:{width,height:1000} });
      const page = await context.newPage();
      page.setDefaultTimeout(6000);
      page.on('pageerror', error => errors.push(error.message));
      await context.route('https://intake-editing.test/**', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.pathname === '/mission') return route.fulfill({contentType:'text/html',body:'<html><body><div id="root"></div></body></html>'});
        if (url.pathname === '/api/missions') { assert.equal(req.method(),'GET'); return route.fulfill({json:{capabilities:{ready:true,blockers:[]}}}); }
        if (url.pathname === '/tracegrid-logo.png') return route.fulfill({ status: 204, body: '' });
        if (url.pathname === '/api/grid/news/preview') return route.fulfill({ json: { images: {} } });
        if (url.pathname === '/api/grid/summary') return route.fulfill({ json: { summaries: {} } });
        assert.equal(url.pathname, '/api/intake');
        const file = req.headers()['content-type']?.startsWith('multipart/form-data');
        const body = !file && req.method() === 'POST' ? req.postDataJSON() : undefined;
        operations.push(body?.operation ?? (file ? 'file' : 'read'));
        if (file || body?.operation === 'source-url') {
          sourceCalls++; extractionStarted = true; await hold;
          return route.fulfill({json:{source:{name:file?'notes.txt':'Public source',kind:file?'file':'url',text:sourceText,extractionMethod:file?'text':'direct-http',inputPurpose:'source-material',...(!file?{url:body.url,resolvedUrl:body.url}:{})}}}).catch(()=>{});
        }
        const response = await handler(new Request(req.url(), {method:req.method(),headers:{'content-type':'application/json','sec-fetch-site':'same-origin'},...(body?{body:JSON.stringify(body)}:{})}));
        return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()}).catch(()=>{});
      });
      try {
        await page.goto('https://intake-editing.test/mission');
        await page.addScriptTag({content:build.outputFiles[0].text});
        await page.getByLabel('Your mission request',{exact:true}).waitFor();
        if (scenario === 'typed-source') {
          await page.getByRole('button',{name:/Direct Entry/}).click();
          const input = page.getByLabel('Direct entry content');
          await input.pressSequentially('Seattle Transit ');
          assert.equal(await input.inputValue(),'Seattle Transit ');
          await input.press('Enter');
          await input.pressSequentially('Ferry maintenance ');
          assert.equal(await input.inputValue(),'Seattle Transit \nFerry maintenance ');
          assert.equal(await page.evaluate(()=>window.currentWorkspace.draft.supportingMaterial),'Seattle Transit \nFerry maintenance');
        } else if (scenario.startsWith('prompt-')) {
          const generate = page.getByRole('button',{name:'Prompt Improvement',exact:true});
          if (scenario === 'prompt-during-prefill') await page.evaluate(()=>{
            window.setMissionDescription('Assess ferry maintenance.');
            [...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Prompt Improvement').click();
          });
          else {
            await page.getByLabel('Mission Description',{exact:true}).fill('Assess ferry maintenance.');
            await generate.click();
          }
          const panel = page.getByRole('region',{name:'Ground the request',exact:true});
          await panel.getByText(/Prompt not generated/).waitFor();
          assert.match(await panel.innerText(),/context cues are grounded/);
          assert.doesNotMatch(await panel.innerText(),/could not be confirmed|saved preparation/);
          const reviews = reviewCalls;
          const receipt = await page.evaluate(()=>window.currentWorkspace.draft.intake.qualificationId);
          await generate.click();
          await panel.getByText(/Prompt not generated/).waitFor();
          assert.equal(reviewCalls,reviews,'The server reuses the completed review after applying its suggestions');
          assert.equal(await page.evaluate(()=>window.currentWorkspace.draft.intake.qualificationId),receipt);
          assert.equal(promptCalls,0);
          assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),'Assess ferry maintenance.');
        } else {
          const isUrl = scenario === 'url-tab' || scenario === 'replace-url';
          const tab = page.getByRole('button',{name:isUrl?/External Signals/:/Intelligence Products/});
          if (isUrl) {
            await tab.click();
            await page.getByLabel('External signal URL').fill('https://example.org/notes');
          } else await page.getByLabel('Upload source document').setInputFiles({name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from(sourceText)});
          for (let n=0; n<60 && !extractionStarted; n++) await page.waitForTimeout(50);
          assert(extractionStarted,'Extraction should begin');
          if (scenario === 'remove-file') await page.getByRole('button',{name:'Remove selected file',exact:true}).click();
          else if (scenario === 'replace-url') {
            await page.getByRole('button',{name:/Direct Entry/}).click();
            await page.getByLabel('Direct entry content').fill('Keep these newly entered analyst notes.');
          } else await tab.click();
          release();
          if (scenario === 'remove-file' || scenario === 'replace-url') {
            await page.waitForResponse(response=>new URL(response.url()).pathname==='/api/intake');
            await page.waitForTimeout(100);
            assert.equal(await page.evaluate(()=>window.currentWorkspace.draft.supportingMaterial),scenario==='remove-file'?'':'Keep these newly entered analyst notes.');
            if (scenario === 'remove-file') assert.equal(await page.evaluate(()=>window.currentWorkspace.draft.contentSource),undefined);
          } else await page.waitForFunction(text=>window.currentWorkspace.draft.supportingMaterial===text,sourceText);
          assert.equal(sourceCalls,1,'Source edits must not replay the original extraction');
        }
        assert.deepEqual(errors,[]);
        assert.equal(env.calls,0);
        assert(!operations.some(operation=>operation==='start'));
        console.log('PASS',scenario,width);
      } catch (error) {
        failures.push({scenario,width,error:error.message,operations,notices:await page.getByRole('region',{name:'Ground the request',exact:true}).innerText().catch(()=>''),saved:env.state.intakeOperations?.map(({status,error,qualification})=>({status,error,ready:qualification?.ready}))});
        console.error('FAIL',JSON.stringify(failures.at(-1)));
      } finally { release(); await context.close(); }
    }
  } finally { await browser.close(); }
  assert.equal(failures.length,0,`${failures.length} intake editing regressions failed`);
})().catch(error=>{console.error(error);process.exitCode=1;});
