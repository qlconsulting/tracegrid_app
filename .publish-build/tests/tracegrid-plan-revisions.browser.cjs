/* Actual plan UI and handlers with an isolated journal; no live mission execution. */
require('tsx/cjs');
const assert=require('node:assert/strict');
const esbuild=require(require.resolve('esbuild',{paths:[require.resolve('tsx')]}));
const {chromium}=require('/usr/local/lib/node_modules/playwright');
const {planEnvironment,beginReview,toReview,ownerCaller}=require('./plan-review-fixtures.ts');
const {RuntimeFailure}=require('../lib/tracegrid/runtime/contracts.ts');
(async()=>{
 const html=await(await fetch('http://127.0.0.1:3000/login')).text();
 const styles=await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^"]*)?)"/g)].map(async match=>(await fetch(new URL(match[1].replaceAll('&amp;','&'),'http://127.0.0.1:3000'))).text()));
 assert(styles.length,'Use the managed Preview stylesheet');
 const document=`<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles.join('\n')}</style></head><body class="bg-slate-950 text-white"><div id="root"></div></body></html>`;
 const build=await esbuild.build({stdin:{contents:`import React from'react';import{createRoot}from'react-dom/client';import{CollectionPlanReview}from'./components/tracegrid/CollectionPlanReview';createRoot(document.getElementById('root')).render(<CollectionPlanReview runId={new URLSearchParams(location.search).get('run')} updatedAt="fixture"/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"','process.env':'{}'},plugins:[{name:'isolated-registry',setup(b){b.onResolve({filter:/(?:^|\/)runtime-state$/},()=>({path:'runtime',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({resolveDir:process.cwd(),loader:'js',contents:`const registry={agents:[{id:'agent-1',name:'Public Research Collector'}],connections:[],tools:[],grants:[],tasks:[],missions:[],invocations:[],conductorRuns:[]};export const useRuntimeRegistry=()=>({registry,readiness:{canConfigure:false},loading:false,error:'',refresh:async()=>{}});export const RuntimeDependencyNotice=()=>null;export const runtimeCommand=()=>{throw Error('No runtime mutation expected');};`}));}}]});
 const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium'});
 try{for(const width of [1440,390]){
  const commands=[],errors=[];let failures=0,release,entered;
  const waiting=new Promise(resolve=>{entered=resolve;});
  const env=planEnvironment(async(phase,payload)=>{
   if(phase!=='plan-review')return;
   if(payload.message==='Include twitter in all social media searches.'){entered();await new Promise(resolve=>{release=resolve;});return {action:'revise',scope:'outside',message:'Added X/Twitter to the plan.',requirements:{quote:payload.message,searchScope:{...payload.currentRequirements.searchScope,sources:['web','x']}},plan:{...payload.currentPlan,tasks:payload.currentPlan.tasks.map(task=>({...task,sources:['web','x'],task:'Search the public web and X/Twitter for the mission subject.'}))}};}
   if(payload.message==='Include private posts.')return {action:'clarify',scope:'outside',message:'Private posts are unavailable to this mission. Should I restrict the revised plan to public X/Twitter posts?',plan:null};
   if(payload.message==='Explain the plan.')return {action:'answer',scope:'within',message:'This proposal gathers public research material.',plan:null};
   if(payload.message==='Prioritize original reports.'&&failures++===0)throw new RuntimeFailure('provider_error','A controlled temporary model failure.',502);
   return {action:'revise',scope:'within',message:payload.message==='Use public posts.'?'Updated the plan to public posts only.':'Prioritized original reports.',plan:{...payload.currentPlan,tasks:payload.currentPlan.tasks.map(task=>({...task,task:payload.message==='Use public posts.'?'Collect public web reports and public X/Twitter posts for this mission.':'Prioritize original reports and public X/Twitter posts for this mission.'}))}};
  });
  const id=await beginReview(env);await toReview(env,id);
  const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await context.route('https://plan-revision.test/**',async route=>{
   const req=route.request(),url=new URL(req.url());if(url.pathname==='/planner')return route.fulfill({contentType:'text/html',body:document});assert.equal(url.pathname,'/api/missions');
   if(req.method()==='GET')return route.fulfill({contentType:'application/json',body:JSON.stringify(await env.service.view(ownerCaller,id))});
   const body=req.postDataJSON();commands.push(body);assert.equal(body.action,'discuss-plan');const response=await env.handlers.POST(new Request(req.url(),{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'same-origin'},body:JSON.stringify(body)}));return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
  });
  try{
   const open=async()=>{await page.goto(`https://plan-revision.test/planner?run=${id}`);await page.addScriptTag({content:build.outputFiles[0].text});await page.getByRole('button',{name:'Accept plan and begin execution'}).waitFor();};
   const input=page.getByLabel('Your collection plan request'),accept=page.getByRole('button',{name:'Accept plan and begin execution'}),log=page.getByRole('log',{name:'Collection plan conversation',exact:true});
   const say=async message=>{await input.fill(message);await input.press('Control+Enter');};await open();assert.equal(await accept.isEnabled(),true);
   await say('Include twitter in all social media searches.');await waiting;assert.equal(await accept.isDisabled(),true);release();await page.getByText('Mission Conductor · plan version 2',{exact:true}).waitFor();assert.match(await page.locator('article').first().innerText(),/X\/Twitter/);assert.match(await page.locator('dl').innerText(),/X/);assert.equal(await accept.isEnabled(),true);
   await say('Include private posts.');await log.getByText(/Private posts are unavailable/).waitFor();assert.equal(await accept.isDisabled(),true);
   await open();assert.equal(await accept.isDisabled(),true);await say('Explain the plan.');await log.getByText(/This proposal gathers public research material\./).waitFor();assert.equal(await accept.isDisabled(),true);
   await say('Use public posts.');await page.getByText('Mission Conductor · plan version 3',{exact:true}).waitFor();assert.equal(await accept.isEnabled(),true);
   await say('Prioritize original reports.');await page.getByRole('button',{name:'Retry requested change'}).waitFor();assert.equal(await accept.isDisabled(),true);await open();await page.getByRole('button',{name:'Retry requested change'}).click();await page.getByText('Mission Conductor · plan version 4',{exact:true}).waitFor();assert.equal(await accept.isEnabled(),true);assert.match(await page.locator('article').first().innerText(),/Prioritize original/);
   const final=await env.service.view(ownerCaller,id);assert.equal(final.planReview.accepted,undefined);assert.equal(final.planReview.pending,undefined);assert.equal(env.calls,0);assert.equal(final.assignments.length,0);assert.equal(commands.length,6);assert.deepEqual(errors,[]);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:`/tmp/tracegrid-plan-revision-${width}.png`,fullPage:true});console.log('PASS',width,'source revision, persistent clarification, explicit retry and no automatic acceptance or collection');
  }catch(error){await page.screenshot({path:`/tmp/tracegrid-plan-revision-failure-${width}.png`,fullPage:true});console.error({errors,conversation:await page.getByRole('log').allTextContents()});throw error;}finally{await context.close();}
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
