/* Actual intake components and services with an isolated journal; no live model/provider calls. */
require('tsx/cjs');
const assert=require('node:assert/strict');
const esbuild=require(require.resolve('esbuild',{paths:[require.resolve('tsx')]}));
const {chromium}=require('/usr/local/lib/node_modules/playwright');
const {planEnvironment,owner}=require('./plan-review-fixtures.ts');
const {createIntakeService}=require('../lib/tracegrid/intake/service.ts');
const {createIntakeHandler}=require('../lib/tracegrid/intake/handler.ts');
const {createNativeSourceRetrievalService}=require('../lib/tracegrid/source-retrieval/native-service.ts');
const {RecoverableSourceError}=require('../lib/tracegrid/source-retrieval/direct.ts');
const {RuntimeFailure}=require('../lib/tracegrid/runtime/contracts.ts');
const {normalizeIntakeReviewResponse}=require('../lib/tracegrid/intake/generation-response.ts');
const {groundQualification}=require('../lib/tracegrid/intake/qualification.ts');
const {sourceKey}=require('../lib/tracegrid/intake/prefill.ts');
const request='I want the latest updates as of today surrounding the war in Iran';
const sourceText='The supplied analyst note describes reported developments concerning Iran. These statements are unverified context for a future briefing and require comparison with dated original sources.';
(async()=>{
 const html=await(await fetch('http://127.0.0.1:3000/login')).text();
 const styles=await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^"]*)?)"/g)].map(async m=>(await fetch(new URL(m[1].replaceAll('&amp;','&'),'http://127.0.0.1:3000'))).text()));
 const document=`<html><head><style>${styles.join('\n')}</style></head><body class="bg-slate-950 text-white"><div id="root"></div></body></html>`;
 const build=await esbuild.build({stdin:{contents:`import React,{useState,useCallback}from'react';import{createRoot}from'react-dom/client';import MissionIntake from'./components/tracegrid/pages/MissionIntake';import{Context}from'harness-workspace';import{emptyMission}from'./lib/tracegrid/intelligence-types';import{humanDraftEdit}from'./lib/tracegrid/intake/prefill';function App(){const[workspace,set]=useState({revision:0,draft:structuredClone(emptyMission),activeMissionId:null});const updateDraft=useCallback((input,origin)=>set(w=>{const next=typeof input==='function'?input(w.draft):input;return {...w,draft:origin==='system'?next:humanDraftEdit(w.draft,next)}}),[]);window.currentWorkspace=workspace;return <Context.Provider value={{workspace,updateDraft,ready:true,saving:false,saveDraft:async()=>{set(w=>({...w,revision:w.revision+1}))},resetWorkspace:async()=>{set(w=>({...w,revision:w.revision+1,draft:structuredClone(emptyMission)}))}}}><MissionIntake/></Context.Provider>;}createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"','process.env':'{}'},plugins:[{name:'isolated-intake',setup(b){
 b.onResolve({filter:/harness-workspace|(?:^|\/)WorkspaceProvider$/},()=>({path:'workspace',namespace:'harness'}));
 b.onResolve({filter:/(?:^|\/)runtime-state$/},()=>({path:'runtime',namespace:'harness'}));
 b.onResolve({filter:/(?:^|\/)WorkspaceHistory$/},()=>({path:'history',namespace:'harness'}));
 b.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'harness'}));
 b.onLoad({filter:/.*/,namespace:'harness'},a=>({resolveDir:process.cwd(),loader:'js',contents:a.path==='workspace'?`import{createContext,useContext}from'react';export const Context=createContext(null);export const useWorkspace=()=>useContext(Context);export const requestIntelligence=()=>{throw Error('No standalone generation')};`:a.path==='runtime'?`export const useRuntimeRegistry=()=>({registry:{connections:[],tools:[],grants:[],agents:[],tasks:[],missions:[],invocations:[]},readiness:{canConfigure:false},loading:false,error:'',refresh:async()=>{}});export const RuntimeDependencyNotice=()=>null;export const runtimeCommand=()=>{throw Error('No runtime mutation')};`:a.path==='history'?`export const WorkspaceHistory=()=>null;`:`export const useRouter=()=>({push:()=>{throw Error('No navigation') }});export const usePathname=()=>location.pathname;`}));
 }}]});
 const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium',args:['--no-sandbox']});
 try{for(const width of [1440,390])for(const mode of ['blocked','uncertain','source-denied']){
  const env=planEnvironment(),operations=[],errors=[];let chatCalls=0,sourceCalls=0,drop=mode==='uncertain',fail=mode==='blocked';
  const initialAuthority={tasks:env.state.tasks.length,grants:env.state.grants.length};
  const service=createIntakeService(env.store,{review:async(m,ctx)=>{if(ctx.chat){chatCalls++;if(fail){fail=false;throw new RuntimeFailure('provider_error','Intake review returned an invalid response schema (answer). No retry was made.',502);}}return groundQualification(normalizeIntakeReviewResponse({answer:'I can prepare the requested briefing. The source remains unverified and collection has not started.',chatUpdates:{suggestions:{}}},true),m);},prompt:async()=>{throw Error('No prompt request in this scenario');},sourceReview:async m=>{sourceCalls++;return {summary:'Source notes retained for validation; they are not established facts.',sourceKey:sourceKey(m),count:0,reviewedAt:new Date().toISOString(),descriptors:{who:null,what:null,when:null,where:null,why:null},suggestions:{name:null,description:null,startDate:null,endDate:null,focus:null,keywords:null,sourceScope:null,timeZone:null}};}});
  const retrieval=createNativeSourceRetrievalService({store:env.store,resolve:async()=>({address:'93.184.216.34',family:4}),native:{dataset:async()=>null,start:async()=>{throw Error('No native scrape');},poll:async()=>{throw Error('No snapshot');}},direct:async()=>{throw new RecoverableSourceError('Direct GET returned HTTP 403.');}});
  const handler=createIntakeHandler({authenticate:async()=>owner,store:env.store,service,retrieval});
  const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await context.route('https://intake-repair.test/**',async route=>{
   const req=route.request(),url=new URL(req.url());if(url.pathname==='/mission')return route.fulfill({contentType:'text/html',body:document});
   if(url.pathname==='/api/missions'){assert.equal(req.method(),'GET');return route.fulfill({contentType:'application/json',body:JSON.stringify({capabilities:{ready:true,blockers:[]}})});}
   if(url.pathname==='/tracegrid-logo.png')return route.fulfill({status:204,body:''});
   if(url.pathname==='/api/grid/news/preview')return route.fulfill({contentType:'application/json',body:JSON.stringify({images:{}})});
   if(url.pathname==='/api/grid/summary')return route.fulfill({contentType:'application/json',body:JSON.stringify({summaries:{}})});
   assert.equal(url.pathname,'/api/intake');const body=req.method()==='POST'?req.postDataJSON():undefined;operations.push({method:req.method(),operation:body?.operation,id:body?.requestId??url.searchParams.get('requestId')});
   const response=await handler(new Request(req.url(),{method:req.method(),headers:{'content-type':'application/json','sec-fetch-site':'same-origin'},...(body?{body:JSON.stringify(body)}:{})}));
   if(body?.operation==='review'&&drop){drop=false;return route.abort('failed');}
   return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
  });
  try{
   await page.goto('https://intake-repair.test/mission');await page.addScriptTag({content:build.outputFiles[0].text});const input=page.getByLabel('Your mission request',{exact:true});await input.waitFor();
   if(mode==='source-denied'){
    await page.getByRole('button',{name:/External Signals/}).click();await page.getByLabel('External signal URL').fill('https://www.timesofisrael.com/example-article/');
    await page.getByText(/website restricted automated access/).first().waitFor();assert.equal(sourceCalls,0);
    await page.screenshot({path:`/home/agent/workspace/outputs/intake-source-denied-${width}.png`,fullPage:true});
   }
   await input.fill(request);await page.getByRole('button',{name:'Send request',exact:true}).click();
   if(mode==='blocked'){
    await page.getByRole('button',{name:'Retry request review',exact:true}).waitFor();assert.equal(await input.inputValue(),'');
    await page.getByLabel('Mission Name',{exact:true}).fill('Preserve this human title');await page.getByRole('button',{name:'Retry request review',exact:true}).click();
   }else if(mode==='uncertain'){
    await page.getByRole('button',{name:'Check saved request review',exact:true}).waitFor();await page.getByRole('button',{name:'Check saved request review',exact:true}).click();
   }
   const conversation=page.getByRole('log',{name:'Request conversation',exact:true});await conversation.getByText(/I can prepare the requested briefing/).waitFor();
   assert.equal(await page.evaluate(text=>window.currentWorkspace.draft.intake.messages.filter(m=>m.role==='user'&&m.content===text).length,request),1);assert.equal(chatCalls,mode==='blocked'?2:1);
   if(mode==='blocked')assert.equal(await page.getByLabel('Mission Name',{exact:true}).inputValue(),'Preserve this human title');
   if(mode==='uncertain'){assert.equal(operations.filter(x=>x.operation==='review').length,1);assert(operations.some(x=>x.method==='GET'&&x.id===operations.find(x=>x.operation==='review').id));}
   if(mode==='source-denied'){
    await page.getByRole('button',{name:'Paste source text instead',exact:true}).click();await page.getByLabel('Direct entry content').fill(sourceText);
    await page.getByText(/Source reviewed · 0 \/ 5 descriptors with source excerpts/).first().waitFor();assert.equal(sourceCalls,1);
    assert.equal(await page.evaluate(()=>window.currentWorkspace.draft.intake.sourceDrafts.url),'https://www.timesofisrael.com/example-article/');
    assert.equal(await page.evaluate(()=>window.currentWorkspace.draft.supportingMaterial),sourceText);
   }
   assert.equal(env.state.tasks.length,initialAuthority.tasks);assert.equal(env.state.grants.length,initialAuthority.grants);assert.equal(env.calls,0);assert.deepEqual(errors,[]);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.screenshot({path:`/home/agent/workspace/outputs/intake-repair-${mode}-${width}.png`,fullPage:true});console.log('PASS',mode,width,'retained input, valid response, no collection');
  }catch(e){console.error(JSON.stringify({mode,width,errors,operations,alerts:await page.getByRole('alert').allTextContents(),conversation:await page.getByRole('log',{name:'Request conversation'}).allTextContents()}));throw e;}finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
