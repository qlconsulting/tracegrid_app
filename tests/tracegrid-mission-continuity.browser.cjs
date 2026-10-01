/* Real components, handlers and durable steps; all model/provider outputs are controlled and local. */
require('tsx/cjs');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const esbuild=require(require.resolve('esbuild',{paths:[require.resolve('tsx')]}));
const {chromium}=require('/usr/local/lib/node_modules/playwright');
const {planEnvironment,beginReview,toReview,ownerCaller,owner}=require('./plan-review-fixtures.ts');
const {createMissionRunner}=require('../lib/tracegrid/conductor/background-runner.ts');
const {createMissionHandlers}=require('../lib/tracegrid/conductor/local-handler.ts');
const {EXTERNAL_SEARCH_DIRECTIVE}=require('../lib/tracegrid/conductor/source-handoff.ts');
(async()=>{
 const html=await(await fetch('http://127.0.0.1:3000/login')).text();
 const styles=await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^"]*)?)"/g)].map(async match=>(await fetch(new URL(match[1].replaceAll('&amp;','&'),'http://127.0.0.1:3000'))).text()));assert(styles.length);
 const document=`<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles.join('\n')}</style></head><body class="bg-slate-950 text-white"><div id="root"></div></body></html>`;
 const build=await esbuild.build({stdin:{contents:`import React,{useState}from'react';import{createRoot}from'react-dom/client';import{CollectionPlanReview}from'./components/tracegrid/CollectionPlanReview';import{MissionConsole}from'./components/tracegrid/MissionConsole';function Screen(){const[page,setPage]=useState('plan');const id=new URLSearchParams(location.search).get('run');return <main className="mx-auto max-w-6xl space-y-5 p-5"><nav className="flex gap-5"><button onClick={()=>setPage('dashboard')}>Open dashboard</button><button onClick={()=>setPage('mission')}>Open mission</button></nav>{page==='plan'?<CollectionPlanReview runId={id} updatedAt="fixture"/>:page==='mission'?<MissionConsole runId={id} onClose={()=>setPage('dashboard')} closeLabel="Dashboard"/>:<h1>Dashboard</h1>}</main>};createRoot(document.getElementById('root')).render(<Screen/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"','process.env':'{}'},plugins:[{name:'isolated-registry',setup(b){b.onResolve({filter:/(?:^|\/)runtime-state$/},()=>({path:'runtime',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({resolveDir:process.cwd(),loader:'js',contents:`const registry={agents:[{id:'agent-1',name:'Public Research Collector'}],connections:[],tools:[],grants:[],tasks:[],missions:[],invocations:[],conductorRuns:[]};export const useRuntimeRegistry=()=>({registry,readiness:{canConfigure:false},loading:false,error:'',refresh:async()=>{}});export const RuntimeDependencyNotice=()=>null;export const runtimeCommand=()=>{throw Error('No runtime mutation expected');};`}));}}]});
 const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium'});
 try{for(const width of [1440,390]){
  const commands=[],errors=[],env=planEnvironment();env.proposal.tasks[0].task=`Use Lookup on Controlled server to assess the public research program. ${EXTERNAL_SEARCH_DIRECTIVE}`;
  const id=await beginReview(env);await toReview(env,id);
  let release,entered;const started=new Promise(resolve=>{entered=resolve;}),gate=new Promise(resolve=>{release=resolve;});const original=env.clients.artifacts;let held=false;
  env.clients.artifacts=async context=>{if(context.agent.id==='agent-1'&&!held){held=true;entered();await gate;}return original(context);};
  const worker=createMissionRunner({store:env.store,service:env.service,lookupOwner:async email=>({id:owner.subject,email,role:'Administrator'})});
  let background;
  const handlers=createMissionHandlers({authenticate:async()=>owner,store:env.store,service:env.service,answerQuestion:async()=> 'The collection agent is preparing to collect the approved public reports. No source has completed validation yet.',wake:()=>{if(!background)background=(async()=>{let more=true;for(let i=0;i<50&&more;i++)more=await worker.step(id,randomUUID());})();}});
  const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));let gets=0;
  await context.route('https://mission-continuity.test/**',async route=>{
   const req=route.request(),url=new URL(req.url());if(url.pathname==='/planner')return route.fulfill({contentType:'text/html',body:document});assert.equal(url.pathname,'/api/missions');
   if(req.method()==='GET'){gets++;const response=await handlers.GET(new Request(req.url()));return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});}
   const body=req.postDataJSON();commands.push(body.action);assert.notEqual(body.action,'advance','the browser must never drive an accepted mission');
   const response=await handlers.POST(new Request(req.url(),{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'same-origin'},body:JSON.stringify(body)}));return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
  });
  try{
   await page.goto(`https://mission-continuity.test/planner?run=${id}`);await page.addScriptTag({content:build.outputFiles[0].text});const accept=page.getByRole('button',{name:'Accept plan and begin execution'});await accept.waitFor();
   const visible=await page.getByLabel('Human collection plan review').innerText();assert(!/Lookup|Controlled server|GRIDLOCK|one source per replica/i.test(visible));assert.match(visible,/public research program/);assert.equal(await page.locator('article').count(),1);assert(visible.length<2500);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:`/home/agent/workspace/outputs/mission-brief-${width}.png`,fullPage:true});console.log('PASS',width,'concise conceptual plan without tool names');
   await accept.click();await started;await page.getByLabel('Question for the Mission Conductor').waitFor();assert.equal(await page.getByRole('button',{name:/^Continue mission$/i}).count(),0);
   await page.getByLabel('Question for the Mission Conductor').fill('What are the agents collecting?');await page.getByRole('button',{name:'Ask Conductor',exact:true}).click();await page.getByRole('log',{name:'Mission conversation',exact:true}).getByText(/No source has completed validation yet/).waitFor();
   const before=gets;await page.getByRole('button',{name:'Refresh status',exact:true}).click();await page.waitForFunction(()=>document.body.textContent.includes('No source has completed validation yet'));assert(gets>before);assert.deepEqual(commands,['accept-plan','ask-mission']);
   await page.getByRole('button',{name:'Open dashboard',exact:true}).click();await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();const detachedGets=gets;release();await background;
   assert.equal(env.state.conductorRuns[0].run.status,'completed');assert.equal(env.calls,1);assert.equal(gets,detachedGets,'the detached browser did not keep the runner alive');
   await page.getByRole('button',{name:'Open mission',exact:true}).click();await page.getByText('Completed · reviewed intelligence available',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:/^Continue mission$/i}).count(),0);assert.deepEqual(commands,['accept-plan','ask-mission']);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await page.screenshot({path:`/home/agent/workspace/outputs/mission-detached-complete-${width}.png`,fullPage:true});console.log('PASS',width,'read-only refresh, Commander question, navigation departure and completed return without Continue');
  }finally{release();await background?.catch(()=>{});await context.close();}
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
