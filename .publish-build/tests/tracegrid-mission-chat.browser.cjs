/* node --conditions=react-server tests/tracegrid-mission-chat.browser.cjs
 * Actual components, intake/plan services and an isolated journal. Controlled model replies;
 * no production identity, storage, model request or provider execution. */
require('tsx/cjs');
const assert=require('node:assert/strict');
const esbuild=require(require.resolve('esbuild',{paths:[require.resolve('tsx')]}));
const {chromium}=require('/usr/local/lib/node_modules/playwright');
const {planEnvironment,beginReview,toReview,owner,ownerCaller}=require('./plan-review-fixtures.ts');
const {createIntakeService}=require('../lib/tracegrid/intake/service.ts');
const {createIntakeHandler}=require('../lib/tracegrid/intake/handler.ts');
const {groundQualification,missionRequestText}=require('../lib/tracegrid/intake/qualification.ts');
const {requestSuggestionText}=require('../lib/tracegrid/intake/chat-prefill.ts');
const request='For the city transit team, assess ferry disruptions in Seattle so we can plan alternate routes.';
const clarification='Assess ferry disruptions in Portland for the city transit team to plan alternate routes.';
const prompt={master:'Refine the current transit mission using its chosen scope.',task:'Assess ferry disruptions and document the impact on alternate routes.',rubric:'Keep the current human requirements and ground every finding.',model:'controlled',generatedAt:new Date().toISOString()};
function qualification(mission){
 const text=missionRequestText(mission),quote=requestSuggestionText(mission),city=quote.includes('Portland')?'Portland':'Seattle';
 const cue=value=>text.includes(value)?{value,quote:value,origin:'request'}:null;
 return groundQualification({objective:'Assess ferry disruptions',objectiveQuote:text.includes('Assess ferry disruptions')?'Assess ferry disruptions':'assess ferry disruptions',answer:'Review the current transit request.',descriptors:{who:cue('city transit team'),what:cue('ferry disruptions'),where:cue(city),when:null,why:cue('plan alternate routes')},chatUpdates:{suggestions:{name:{value:`${city} ferry assessment`,quote},description:{value:`Assess ferry disruptions in ${city} for the city transit team to plan alternate routes.`,quote},keywords:{value:['ferry disruptions'],quote}}}},mission);
}
(async()=>{
 const html=await(await fetch('http://127.0.0.1:3000/login')).text();
 const styles=await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^"]*)?)"/g)].map(async match=>(await fetch(new URL(match[1].replaceAll('&amp;','&'),'http://127.0.0.1:3000'))).text()));
 assert(styles.length,'Use the managed Preview stylesheet for layout checks');
 const document=`<html><head><style>${styles.join('\n')}</style></head><body class="bg-slate-950 text-white"><div id="root"></div></body></html>`;
 const build=await esbuild.build({stdin:{contents:`import React,{useState,useCallback}from'react';import{createRoot}from'react-dom/client';import MissionIntake from'./components/tracegrid/pages/MissionIntake';import{CollectionPlanReview}from'./components/tracegrid/CollectionPlanReview';import{Context}from'harness-workspace';import{emptyMission}from'./lib/tracegrid/intelligence-types';import{humanDraftEdit}from'./lib/tracegrid/intake/prefill';
 const blank=()=>structuredClone(emptyMission);function App(){const[workspace,set]=useState({revision:0,draft:blank(),activeMissionId:null});const updateDraft=useCallback((input,origin)=>set(w=>{const next=typeof input==='function'?input(w.draft):input;return {...w,draft:origin==='system'?next:humanDraftEdit(w.draft,next)}}),[]);window.currentWorkspace=workspace;return <Context.Provider value={{workspace,updateDraft,ready:true,saving:false,saveDraft:async()=>{set(w=>({...w,revision:w.revision+1}))},resetWorkspace:async()=>{set(w=>({...w,revision:w.revision+1,draft:blank()}))}}}>{location.pathname==='/planner'?<CollectionPlanReview runId={new URLSearchParams(location.search).get('run')} updatedAt="fixture"/>:<MissionIntake/>}</Context.Provider>;}createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"','process.env':'{}'},plugins:[{name:'controlled-workspace',setup(b){
  b.onResolve({filter:/harness-workspace|(?:^|\/)WorkspaceProvider$/},()=>({path:'workspace',namespace:'harness'}));
  b.onResolve({filter:/(?:^|\/)runtime-state$/},()=>({path:'runtime',namespace:'harness'}));
  b.onResolve({filter:/(?:^|\/)WorkspaceHistory$/},()=>({path:'history',namespace:'harness'}));
  b.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'harness'}));
  b.onLoad({filter:/.*/,namespace:'harness'},a=>({resolveDir:process.cwd(),loader:'js',contents:a.path==='workspace'?`import{createContext,useContext}from'react';export const Context=createContext(null);export const useWorkspace=()=>useContext(Context);export const requestIntelligence=()=>{throw Error('No standalone generation expected')};`:a.path==='runtime'?`const registry={connections:[],tools:[],grants:[],agents:[{id:'a1',name:'Mission Conductor'}],tasks:[],missions:[],invocations:[],conductorRuns:[]};export const useRuntimeRegistry=()=>({registry,readiness:{canConfigure:false},loading:false,error:'',refresh:async()=>{}});export const RuntimeDependencyNotice=()=>null;export const runtimeCommand=()=>{throw Error('No runtime mutations expected')};`:a.path==='history'?`export const WorkspaceHistory=()=>null;`:`export const useRouter=()=>({push:()=>{throw Error('No automatic navigation expected')}});export const usePathname=()=>location.pathname;`}));
 }}]});
 const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium'});
 try{for(const width of [1440,390]){
  const env=planEnvironment(),operations=[],errors=[];let pause=false,release,entered;
  const service=createIntakeService(env.store,{review:async mission=>{if(pause){entered?.();await new Promise(resolve=>{release=resolve;});}return qualification(mission);},prompt:async()=>prompt});
  const handler=createIntakeHandler({authenticate:async()=>owner,store:env.store,service});
  const context=await browser.newContext({viewport:{width,height:1100}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await context.route('https://mission-chat.test/**',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.pathname==='/mission')return route.fulfill({contentType:'text/html',body:document});
   if(url.pathname==='/api/missions'){assert.equal(req.method(),'GET','Intake chat must not start missions');return route.fulfill({contentType:'application/json',body:JSON.stringify({capabilities:{ready:true,blockers:[]}})});}
   assert.equal(url.pathname,'/api/intake');const body=req.postDataJSON();operations.push(body);
   const response=await handler(new Request(req.url(),{method:req.method(),headers:{'content-type':'application/json','sec-fetch-site':'same-origin'},body:JSON.stringify(body)}));
   return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
  });
  try{
   await page.goto('https://mission-chat.test/mission');await page.addScriptTag({content:build.outputFiles[0].text});
   const chat=page.getByRole('region',{name:'Ground the request',exact:true}),settings=page.getByRole('region',{name:'Mission settings',exact:true});
   await page.getByLabel('Mission Description',{exact:true}).waitFor();
   assert.equal(await page.getByRole('region',{name:'Requested intelligence outputs',exact:true}).locator('[aria-pressed="true"]').count(),0);assert.equal(await page.getByRole('region',{name:'Collection source preferences',exact:true}).locator('[aria-pressed="true"]').count(),0);assert.equal(await page.getByLabel('Priority Level',{exact:true}).inputValue(),'');assert.equal(await page.getByLabel('Expected deliverable format',{exact:true}).inputValue(),'');assert.equal(await page.getByLabel('Mission time zone',{exact:true}).inputValue(),'');assert.equal(await page.locator('input[name="output-language-mode"]:checked').count(),0);assert.equal(await page.evaluate(()=>window.currentWorkspace.draft.confidence),null);await page.screenshot({path:`/tmp/tracegrid-blank-intake-${width}.png`,fullPage:true});
   console.log('PASS blank intake',width,'no selected scope, outputs, report, priority, confidence, language or timezone');
   assert.equal(await chat.getByText('AxiomForge prompt generator',{exact:true}).count(),0);assert.equal(await chat.getByText('Request completeness',{exact:true}).count(),0);
   const order=await page.evaluate(()=>{const description=document.getElementById('mission-description'),completeness=document.querySelector('[data-completeness-status]'),priority=document.querySelector('[aria-label="Priority Level"]'),chat=document.querySelector('[aria-label="Ground the request"]');return [chat.compareDocumentPosition(description),description.compareDocumentPosition(completeness),completeness.compareDocumentPosition(priority)].every(n=>Boolean(n&Node.DOCUMENT_POSITION_FOLLOWING));});assert(order);
   assert.equal(await settings.locator('[data-cue][data-detected="true"]').count(),0);
   await page.getByRole('button',{name:'Clear sources',exact:true}).click();await page.getByRole('button',{name:'Facebook',exact:true}).click();await page.getByRole('button',{name:'X',exact:true}).click();
   await page.getByLabel('Search target type',{exact:true}).selectOption('person');await page.getByLabel('Search target',{exact:true}).fill('Volodymyr Zelenskyy');await page.getByRole('button',{name:'Add target',exact:true}).click();
   await page.getByLabel('Search target type',{exact:true}).selectOption('place');await page.getByLabel('Search target',{exact:true}).fill('Ukraine');await page.getByRole('button',{name:'Add target',exact:true}).click();
   await page.getByLabel('Mission Description',{exact:true}).fill('Search social media for the latest updates on the war in Ukraine.');assert.equal(await settings.locator('[data-cue][data-detected="true"]').count(),4);assert.match(await settings.locator('[data-cue="who"]').innerText(),/Volodymyr/);assert.match(await settings.locator('[data-cue="where"]').innerText(),/Ukraine/);
   await page.getByRole('button',{name:'New mission',exact:true}).click();await page.waitForFunction(()=>document.getElementById('mission-description')?.value==='');
   const input=page.getByLabel('Your mission request',{exact:true});await input.fill(request);
   await page.waitForFunction(()=>document.getElementById('mission-name')?.value==='Seattle ferry assessment',{},{timeout:15000});
   assert.equal(operations.filter(item=>item.operation==='review'||item.operation==='prompt').length,0,'Supported fields fill without requiring Send or a prompt');
   await page.getByRole('button',{name:'Send request',exact:true}).click();await page.getByRole('log',{name:'Request conversation'}).getByText(/Review the current transit request\./).waitFor();
   assert((await settings.locator('[data-cue][data-detected="true"]').count())>=3);
   await page.getByLabel('Mission Name',{exact:true}).fill('My transit mission');await input.fill(clarification);await input.press('Control+Enter');
   await page.waitForFunction(()=>document.getElementById('mission-description')?.value.includes('Portland')&&document.querySelector('[aria-label="Your mission request"]')?.value==='');
   assert.equal(await page.getByLabel('Mission Name',{exact:true}).inputValue(),'My transit mission');
   await page.getByLabel('Mission Name',{exact:true}).fill('');await page.getByRole('button',{name:'Remove keyword ferry disruptions'}).click();
   await input.fill(`${clarification} Keep the brief concise.`);await page.getByRole('button',{name:'Send request',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[aria-label="Your mission request"]')?.value==='');
   assert.equal(await page.getByLabel('Mission Name',{exact:true}).inputValue(),'');assert.equal(await page.getByRole('list',{name:'Mission keywords'}).locator('li').count(),0);
   const manual='Assess Portland ferry disruptions for the city transit team to plan alternate routes.';
   await page.getByLabel('Mission Name',{exact:true}).fill('My approved transit brief');await page.getByLabel('Mission Description',{exact:true}).fill(manual);
   await page.getByRole('button',{name:'Prompt Improvement',exact:true}).click();
   await chat.getByRole('article',{name:'Revised prompt',exact:true}).waitFor();
   assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),manual);
   assert.equal(await chat.getByText('AxiomForge prompt ready · View artifacts',{exact:true}).count(),0);
   await chat.getByRole('button',{name:'Accept revised prompt',exact:true}).click();
   assert.equal(operations.filter(item=>item.operation==='prompt').length,1);assert.equal(operations.find(item=>item.operation==='prompt').mission.description,manual);
   await settings.getByRole('button',{name:/^who:/}).click();await page.getByLabel('who detail',{exact:true}).waitFor();
   const revisionBeforeSave=await page.evaluate(()=>window.currentWorkspace.revision);await page.getByRole('button',{name:'Save Draft',exact:true}).click();await page.waitForFunction(revision=>window.currentWorkspace.revision===revision+1,revisionBeforeSave);
   assert.equal(await page.getByLabel('who detail',{exact:true}).count(),1);assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),prompt.master);
   assert.equal(await chat.getByRole('article',{name:'Revised prompt',exact:true}).count(),0);
   await settings.screenshot({path:`/tmp/tracegrid-mission-settings-${width}.png`});
   await page.getByLabel('Mission Description',{exact:true}).fill(manual);
   await page.getByRole('button',{name:'Axiom Forge optimize',exact:true}).click();const review=page.getByRole('region',{name:'Review optimization changes',exact:true});await review.waitFor();
   assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),manual);assert.equal(await page.getByRole('button',{name:'Run mission',exact:true}).isDisabled(),true);assert.equal(await page.evaluate(()=>window.currentWorkspace.draft.intake?.optimization),undefined);
   await review.getByRole('button',{name:'Discard proposal'}).click();assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),manual);
   await page.getByRole('button',{name:'Axiom Forge optimize',exact:true}).click();await review.waitFor();await page.getByLabel('Mission Name',{exact:true}).fill('Keep this newer mission title');assert.equal(await review.getByRole('button',{name:'Accept changes',exact:true}).isDisabled(),true);await review.getByRole('button',{name:'Discard proposal'}).click();
   await page.getByRole('button',{name:'Axiom Forge optimize',exact:true}).click();await review.waitFor();await review.screenshot({path:`/tmp/tracegrid-refinement-review-${width}.png`});await review.getByRole('button',{name:'Accept changes',exact:true}).click();await page.getByText('Accepted optimization',{exact:true}).waitFor();
   assert.equal(await page.getByLabel('Mission Description',{exact:true}).inputValue(),prompt.master);assert.equal(await page.getByLabel('Mission Name',{exact:true}).inputValue(),'Keep this newer mission title');const accepted=await page.evaluate(()=>window.currentWorkspace.draft);await env.store.intakeRefinementReady(owner,accepted);assert.equal(operations.filter(item=>item.operation==='accept-refinement').length,1);
   await page.getByLabel('Mission Description',{exact:true}).fill(manual);assert.equal(await page.evaluate(()=>window.currentWorkspace.draft.intake?.optimization),undefined);assert.equal(await page.evaluate(()=>window.currentWorkspace.draft.intake?.refinementAcceptance),undefined);
   console.log('PASS refinement',width,'generated description, unchanged pending draft, discard, stale refusal, server acceptance and edit invalidation');
   await page.getByRole('button',{name:'New mission',exact:true}).click();await page.waitForFunction(()=>document.getElementById('mission-name')?.value==='');assert.equal(await page.getByLabel('who detail',{exact:true}).count(),0);
   pause=true;const waiting=new Promise(resolve=>{entered=resolve;});await input.fill(`${request} Focus on passenger travel.`);await page.getByRole('button',{name:'Send request',exact:true}).click();await waiting;
   await page.getByLabel('Mission Name',{exact:true}).fill('My edit while the Conductor replies');pause=false;release();await page.getByRole('alert').filter({hasText:'Your inputs changed during review'}).waitFor();
   assert.equal(await page.getByLabel('Mission Name',{exact:true}).inputValue(),'My edit while the Conductor replies');assert.equal(env.calls,0);assert.equal(env.state.conductorRuns?.length??0,0);assert.deepEqual(errors,[]);
   console.log('PASS intake',width,'card order, automatic chat fill, editable refinements, deliberate clears, current prompt, saved card state and late human edits');
  }catch(error){await page.screenshot({path:`/tmp/intake-context-failure-${width}.png`,fullPage:true});console.error(JSON.stringify({errors,alerts:await page.getByRole('alert').allTextContents(),chat:await page.getByRole('log',{name:'Request conversation'}).allTextContents(),operations:operations.map(item=>item.operation)}));throw error;}finally{await context.close();}

  const planEnv=planEnvironment((phase,payload)=>phase!=='plan-review'?undefined:/approve/i.test(payload.message)?{action:'answer',scope:'within',message:'Use the separate acceptance button to approve the current plan.',plan:null}:{action:'revise',scope:'within',message:'Prioritized the original public research report.',plan:{...payload.currentPlan,tasks:payload.currentPlan.tasks.map(task=>({...task,task:'Prioritize the original public research report before supplementary reports.'}))}});
  const id=await beginReview(planEnv);const first=await toReview(planEnv,id);const commands=[],planErrors=[];
  const planContext=await browser.newContext({viewport:{width,height:1100}}),planPage=await planContext.newPage();planPage.on('pageerror',e=>planErrors.push(e.message));
  await planContext.route('https://mission-chat.test/**',async route=>{const req=route.request(),url=new URL(req.url());if(url.pathname==='/planner')return route.fulfill({contentType:'text/html',body:document});assert.equal(url.pathname,'/api/missions');
   if(req.method()==='GET')return route.fulfill({contentType:'application/json',body:JSON.stringify(await planEnv.service.view(ownerCaller,id))});
   const body=req.postDataJSON();commands.push(body);assert.equal(body.action,'discuss-plan','Chat must not accept, advance or start collection');const response=await planEnv.handlers.POST(new Request(req.url(),{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'same-origin'},body:JSON.stringify(body)}));return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
  });
  try{
   const open=async()=>{await planPage.goto(`https://mission-chat.test/planner?run=${id}`);await planPage.addScriptTag({content:build.outputFiles[0].text});await planPage.getByRole('button',{name:'Accept plan and begin execution'}).waitFor();};await open();
   const input=planPage.getByLabel('Your collection plan request');await input.fill('Prioritize the original report.');await input.press('Control+Enter');await planPage.getByText('Mission Conductor · plan version 2',{exact:true}).waitFor();
   assert.equal(commands[0].digest,first.planReview.digest);assert.equal(commands[0].revision,first.planReview.revision);assert.match(await planPage.locator('article').first().innerText(),/Prioritize the original/);
   await input.fill('Approve the plan and start now.');await planPage.getByRole('button',{name:'Send to Conductor'}).click();await planPage.getByRole('log',{name:'Collection plan conversation',exact:true}).getByText('Use the separate acceptance button to approve the current plan.').waitFor();
   const view=await planEnv.service.view(ownerCaller,id);assert.equal(view.planReview.accepted,undefined);assert.equal(view.planReview.revision,2);assert.equal(planEnv.calls,0);assert.equal(view.assignments.length,0);
   await open();await planPage.getByRole('log',{name:'Collection plan conversation',exact:true}).getByText('Prioritize the original report.').waitFor();assert.equal(commands.length,2);assert.equal(planEnv.calls,0);
   await planPage.getByRole('region',{name:'Collection plan conversation',exact:true}).screenshot({path:`/tmp/tracegrid-plan-chat-${width}.png`});assert.deepEqual(planErrors,[]);
   console.log('PASS collection',width,'same chat, actual saved plan revision, durable conversation and separate acceptance without tasking');
  }catch(error){console.error(JSON.stringify({commands,alerts:await planPage.getByRole('alert').allTextContents(),conversation:await planPage.getByRole('log',{name:'Collection plan conversation',exact:true}).allTextContents(),messages:(await planEnv.service.view(ownerCaller,id)).planReview.messages}));throw error;}finally{await planContext.close();}
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
