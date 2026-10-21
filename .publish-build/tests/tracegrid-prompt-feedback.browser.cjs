/* node --conditions=react-server tests/tracegrid-prompt-feedback.browser.cjs
 * Actual intake/settings components with an isolated service/journal and controlled responses.
 * No production writes, paid model calls, external sources or mission execution. */
require('tsx/cjs');
const assert=require('node:assert/strict');
const esbuild=require(require.resolve('esbuild',{paths:[require.resolve('tsx')]}));
const {chromium}=require('/usr/local/lib/node_modules/playwright');
const {nativeIntakeFixture}=require('./native-intake-fixtures.ts');
const {createIntakeService}=require('../lib/tracegrid/intake/service.ts');
const {createIntakeHandler}=require('../lib/tracegrid/intake/handler.ts');
const {administrator}=require('./runtime-fixtures.ts');
const {emptyMission}=require('../lib/tracegrid/intelligence-types.ts');
const {groundSourceReview,applySourcePrefill}=require('../lib/tracegrid/intake/prefill.ts');
const {groundQualification,missionRequestText}=require('../lib/tracegrid/intake/qualification.ts');
const {INTAKE_RECOVERY_NOTICE}=require('../lib/tracegrid/intake/generation-lifecycle.ts');
const source='Harbor Transit announced ferry maintenance in Vancouver on 2026-09-28 to improve passenger safety. Harbor Transit advised commuters to use alternative routes while the terminal is closed.';
const question='What are the latest updates surrounding the war in ukraine as of today?';
const objective='Assess Harbor Transit ferry maintenance in Vancouver to improve passenger safety.';
const cue=(value,origin='source')=>({value,quote:value,origin});
const descriptors={who:cue('Harbor Transit'),what:cue('ferry maintenance'),where:cue('Vancouver'),when:cue('2026-09-28'),why:cue('improve passenger safety')};
const prompt={master:'Assess the Harbor Transit ferry maintenance in Vancouver and report its implications for passenger safety, preserving the source and distinguishing reported claims from verified findings.',task:'Assess ferry maintenance and passenger safety.',rubric:'Ground every finding and retain the human objective.',model:'controlled',generatedAt:new Date().toISOString()};
const questionPrompt={master:'Report the latest updates surrounding the war in Ukraine as of today. Preserve uncertainty and distinguish reported claims from verified findings.',task:'Review current developments within the requested scope.',rubric:'Retain the human objective and source attribution.',model:'controlled',generatedAt:new Date().toISOString()};
const sourced={...structuredClone(emptyMission),supportingMaterial:source};
const reviewed=groundSourceReview({summary:'Harbor Transit ferry maintenance in Vancouver.',descriptors,suggestions:{name:null,focus:null,keywords:null,sourceScope:null,description:{value:objective,quote:source}}},sourced);
const sourceDraft=applySourcePrefill(sourced,reviewed,'11111111-1111-4111-8111-111111111111');
// Human search hints supply context but do not state an investigation objective.
sourceDraft.keywords=['ferry maintenance'];sourceDraft.intake.humanFields=['keywords'];
function qualification(mission,low=false){const authored=missionRequestText(mission).includes(objective);return groundQualification({objective:authored?'Assess Harbor Transit ferry maintenance':null,objectiveQuote:authored?'Assess Harbor Transit ferry maintenance':null,answer:authored?'The requested ferry assessment is grounded.':'What should TraceGrid investigate or produce for you?',descriptors:low?{...descriptors,when:null,where:null,why:null}:descriptors,chatUpdates:{suggestions:{}}},mission);}
(async()=>{
 const html=await(await fetch('http://127.0.0.1:3000/login')).text();
 const styles=await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^\"]*)?)"/g)].map(async m=>(await fetch(new URL(m[1].replaceAll('&amp;','&'),'http://127.0.0.1:3000'))).text()));assert(styles.length);
 const document=`<html><head><style>${styles.join('\n')}</style></head><body class="bg-slate-950 text-white"><main class="mx-auto max-w-5xl p-4" id="root"></main></body></html>`;
 const build=await esbuild.build({stdin:{contents:`import React,{useState,useCallback}from'react';import{createRoot}from'react-dom/client';import{GroundedRequest}from'./components/tracegrid/GroundedRequest';import{MissionSettings}from'./components/tracegrid/intake/MissionSettings';import{Context}from'harness-workspace';import{humanDraftEdit}from'./lib/tracegrid/intake/prefill';
 function App(){const[workspace,set]=useState({revision:0,draft:window.initialDraft,activeMissionId:null});const updateDraft=useCallback((input,origin)=>set(w=>{const next=typeof input==='function'?input(w.draft):input;return {...w,draft:origin==='system'?next:humanDraftEdit(w.draft,next)}}),[]);window.currentDraft=workspace.draft;return <Context.Provider value={{workspace,updateDraft,ready:true}}><GroundedRequest pauseAutomatic onBusyChange={useCallback(()=>{},[])}>{cards=><MissionSettings mission={workspace.draft} updateDraft={updateDraft} updateField={(key,value)=>updateDraft(current=>({...current,[key]:value}))} afterDescription={cards}/>}</GroundedRequest></Context.Provider>;}createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"','process.env':'{}'},plugins:[{name:'isolated-workspace',setup(b){
  b.onResolve({filter:/harness-workspace|(?:^|\/)WorkspaceProvider$/},()=>({path:'workspace',namespace:'harness'}));
  b.onResolve({filter:/(?:^|\/)runtime-state$/},()=>({path:'runtime',namespace:'harness'}));
  b.onLoad({filter:/.*/,namespace:'harness'},args=>({resolveDir:process.cwd(),loader:'js',contents:args.path==='runtime'?`export const useRuntimeRegistry=()=>({readiness:{canConfigure:window.recoveryAdministrator===true},registry:{agents:[],connections:[],tools:[],grants:[],missions:[],tasks:[],invocations:[],evidence:[],handoffs:[]},loading:false,error:''});`:`import{createContext,useContext}from'react';export const Context=createContext(null);export const useWorkspace=()=>useContext(Context);`}));
 }}]});
 const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium'});
 try{for(const width of [1440,390]){for(const mode of ['blank','adopt','low','pending','failure','late','recovery-admin','recovery-user','question']){
  const env=nativeIntakeFixture(),requests=[],errors=[];let reviews=0,prompts=0,release;const hold=new Promise(resolve=>{release=resolve;});
  const service=createIntakeService(env.store,{review:async mission=>{reviews++;if(mode==='late')await hold;return qualification(mission,mode==='low');},prompt:async()=>{prompts++;if(mode==='adopt')await hold;return mode==='question'?questionPrompt:prompt;}});
  const handler=createIntakeHandler({authenticate:async()=>administrator,store:env.store,service});
  const context=await browser.newContext({viewport:{width,height:1100}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const initial=mode==='question'?{...structuredClone(emptyMission),description:question,intake:{axiomEnabled:false,humanFields:['description']}}:mode==='blank'?structuredClone(emptyMission):structuredClone(sourceDraft);if(!['blank','adopt'].includes(mode))initial.intake.humanFields=['description'];if(mode==='low')initial.intake.humanCues=['when','where','why'];
  await context.addInitScript(({draft,administrator})=>{window.initialDraft=draft;window.recoveryAdministrator=administrator;},{draft:initial,administrator:mode==='recovery-admin'});
  await context.route('https://prompt-feedback.test/**',async route=>{
   const req=route.request(),url=new URL(req.url());if(url.pathname==='/mission')return route.fulfill({contentType:'text/html',body:document});
   assert.equal(url.pathname,'/api/intake','No source, tool or mission request is permitted');assert.equal(req.method(),'POST');const body=req.postDataJSON();requests.push(body);assert.equal(body.operation,'prompt');
   if(mode.startsWith('recovery-'))return route.fulfill({contentType:'application/json',body:JSON.stringify({id:body.requestId,status:'blocked',operation:'prompt',error:INTAKE_RECOVERY_NOTICE})});
   if(mode==='pending')return route.fulfill({contentType:'application/json',body:JSON.stringify({id:body.requestId,status:'indeterminate',operation:'prompt'})});
   if(mode==='failure')return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'debug-provider-marker: request failed'})});
   const response=await handler(new Request(req.url(),{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'same-origin'},body:JSON.stringify(body)}));return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
  });
  try{
   await page.goto('https://prompt-feedback.test/mission');await page.addScriptTag({content:build.outputFiles[0].text});
   const card=page.getByRole('region',{name:'Ground the request',exact:true}),button=card.getByRole('button',{name:'Prompt Improvement',exact:true});await button.click();
   if(mode==='blank'){
    await card.getByRole('alert').filter({hasText:'Add what you want TraceGrid to investigate'}).waitFor();assert.equal(requests.length,0);
    await card.getByRole('button',{name:'Edit mission objective'}).click();assert.equal(await page.evaluate(()=>document.activeElement.id),'mission-description');
   }else if(mode==='adopt'){
    await card.getByRole('alert').filter({hasText:'5 of 5 context cues are grounded'}).waitFor();assert.equal(prompts,0);assert.equal(requests.length,1);assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),objective);
    assert.match(await card.innerText(),/explicit|Use this as my objective/);
    await page.screenshot({path:`/tmp/tracegrid-prompt-needs-objective-${width}.png`,fullPage:true});
    await page.getByRole('button',{name:'Use this as my objective',exact:true}).click();await button.click();
    await card.getByRole('status').filter({hasText:'Reviewing your objective and context'}).waitFor();assert.equal(await card.getByRole('button',{name:'Preparing prompt…'}).isDisabled(),true);release();
    const revised=card.getByRole('article',{name:'Revised prompt',exact:true});await revised.waitFor();assert.equal(prompts,1);assert.equal(requests.length,2);assert.notEqual(requests[0].requestId,requests[1].requestId);
    assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),objective);assert.match(await revised.innerText(),/Ground every finding/);
    await card.getByRole('button',{name:'Accept revised prompt',exact:true}).click();
    await card.getByRole('status').filter({hasText:'Prompt ready. Mission Description now contains'}).waitFor();assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),prompt.master);
    await page.getByLabel('Mission Description',{exact:true}).fill('Keep my edited mission objective for the current review.');await card.getByRole('status').filter({hasText:'Your inputs changed after generation'}).waitFor();assert.equal(await page.evaluate(()=>window.currentDraft.intake.prompt),undefined);
   }else if(mode==='question'){
    await card.getByRole('article',{name:'Revised prompt',exact:true}).waitFor();
    assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),question);
    await card.getByRole('button',{name:'Accept revised prompt',exact:true}).click();
    await card.getByRole('status').filter({hasText:'Prompt ready. Mission Description now contains'}).waitFor();
    assert.equal(prompts,1);assert.equal(reviews,0);assert.equal(requests.length,1);
    assert.equal(env.state.intakeOperations[0].qualification.count,3);
    assert.equal(env.state.intakeOperations[0].qualification.objective,question);
    assert.deepEqual(env.state.cognitiveRuns.map(run=>run.method.family),['intake:prompt']);
    assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),questionPrompt.master);
   }else if(mode.startsWith('recovery-')){
    await card.getByRole('alert').filter({hasText:INTAKE_RECOVERY_NOTICE}).waitFor();
    assert.match(await card.innerText(),/Your objective has not been rejected/);
    assert.equal(await card.getByRole('button',{name:'Edit mission objective'}).count(),0);
    const link=card.getByRole('link',{name:'Open intake recovery'});
    if(mode==='recovery-admin')assert.equal(await link.getAttribute('href'),'/admin#intake-recovery');
    else {assert.equal(await link.count(),0);assert.match(await card.innerText(),/Ask your TraceGrid administrator/);}
    assert.equal(requests.length,1);assert.equal(prompts,0);
    assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),objective);
   }else if(mode==='low'){
    await card.getByRole('alert').filter({hasText:'Prompt not generated.'}).waitFor();assert.equal(prompts,0);assert.match(await card.innerText(),/grounded|missing/i);
   }else if(mode==='pending'){
    await card.getByRole('alert').filter({hasText:'Prompt preparation ended without a confirmed result'}).waitFor();await button.click();for(let i=0;i<200&&requests.length<2;i++)await page.waitForTimeout(25);await card.getByRole('alert').filter({hasText:'Prompt preparation ended without a confirmed result'}).waitFor();assert.equal(requests.length,2);assert.notEqual(requests[1].requestId,requests[0].requestId);assert.deepEqual({...requests[1],requestId:undefined},{...requests[0],requestId:undefined});assert.equal(prompts,0);
   }else if(mode==='failure'){
    await card.getByRole('alert').filter({hasText:'Prompt preparation could not be confirmed'}).waitFor();assert(!await page.getByText(/debug-provider-marker/).count());assert.equal(requests.length,1);
   }else{
    await card.getByRole('status').filter({hasText:'Reviewing your objective and context'}).waitFor();await page.getByLabel('Mission Name',{exact:true}).fill('Keep my late human title');release();
    await card.getByRole('alert').filter({hasText:'Your inputs changed during review'}).waitFor();assert.equal(await page.getByLabel('Mission Name',{exact:true}).inputValue(),'Keep my late human title');assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),objective);assert.equal(await page.evaluate(()=>window.currentDraft.intake.prompt),undefined);
   }
   assert.deepEqual(errors,[]);assert.equal(env.state.invocations.length,0);assert.equal(env.state.conductorRuns?.length??0,0);assert.equal(env.state.connections.length,0);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));console.log(`PASS ${mode} at ${width}px: local feedback, preserved intake and no execution`);
  }catch(error){console.error({mode,width,errors,prompts,requests:requests.map(r=>({operation:r.operation,autoFields:r.mission.intake?.autoFields,humanFields:r.mission.intake?.humanFields,request:missionRequestText(r.mission)})),card:await page.getByRole('region',{name:'Ground the request',exact:true}).allTextContents(),alerts:await page.getByRole('alert').allTextContents()});throw error;}finally{release();await context.close();}
 }}}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
