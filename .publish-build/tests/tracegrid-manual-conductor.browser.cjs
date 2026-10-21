require('tsx/cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
const esbuild=require(require.resolve('esbuild',{paths:[require.resolve('tsx')]}));
const {chromium}=require('/usr/local/lib/node_modules/playwright');
const {createAgentMissionDetailsHandler}=require('../lib/tracegrid/agent-mission-details.ts');
const {planEnvironment,owner,ownerCaller,reviewMission}=require('./plan-review-fixtures.ts');
const {localMissionInput}=require('../lib/tracegrid/conductor/local-input.ts');
const {randomUUID}=require('node:crypto');
(async()=>{
 const html=await(await fetch('http://127.0.0.1:3000/login')).text(),styles=await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^"]*)?)"/g)].map(async match=>(await fetch(new URL(match[1].replaceAll('&amp;','&'),'http://127.0.0.1:3000'))).text()));assert(styles.length);
 const document=`<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles.join('\n')}</style></head><body class="bg-slate-950 text-white"><div id="root"></div></body></html>`;
 const build=await esbuild.build({stdin:{contents:`import React,{useState}from'react';import{createRoot}from'react-dom/client';import{MissionConsole}from'./components/tracegrid/MissionConsole';import{AgentSpecificationPanel}from'./components/tracegrid/AgentSpecificationPanel';function App(){const[agents,setAgents]=useState(false),[open,setOpen]=useState(false);const runId=new URLSearchParams(location.search).get('run');return <main className="mx-auto max-w-6xl p-4"><button onClick={()=>setAgents(!agents)}>Agents</button>{agents?<button onClick={()=>setOpen(true)}>Planning Agent</button>:<MissionConsole runId={runId} autoStart onClose={()=>{}}/>}<AgentSpecificationPanel missionId={runId} agent={open?{id:'a2',name:'Planning Agent'}:null} onClose={()=>setOpen(false)}/></main>}createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"','process.env':'{}'}});
 const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium'}),results=[];
 try{for(const width of [1440,390])for(const mode of ['standard','manual']){
  let generated=0;const env=planEnvironment((phase,payload)=>phase==='tailor-specification'?{primaryObjective:`Prepare ${payload.assignedAgent.id} for the accepted public research mission.`,deliverableSpecifics:'Return original sources and distinguish uncertainty.',capabilities:{core:['Research within assigned sources'],secondary:[],exclusions:'No private posts',strengthAreas:'Assigned specialist responsibility',additionalContext:''}}:undefined);
  env.clients.manualArtifacts=async()=>{generated++;const now=new Date().toISOString();return {system:'Controlled owner-selected system prompt.',doctrine:'Controlled owner-selected doctrine.',spec:'Controlled immutable Mission Conductor specification.',model:'controlled',generatedAt:now,appliedAt:now};};
  const id=(await env.store.conductorBegin(ownerCaller,randomUUID(),randomUUID(),localMissionInput(reviewMission),reviewMission)).record.run.id;
  const context=await browser.newContext({viewport:{width,height:950}}),page=await context.newPage(),errors=[],commands=[];page.on('pageerror',error=>errors.push(error.message));
  await context.route('https://manual-conductor.test/**',async route=>{const req=route.request(),url=new URL(req.url());if(url.pathname==='/mission')return route.fulfill({contentType:'text/html',body:document});if(url.pathname==='/axiom-forge')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><body>Axiom Forge</body></html>'});if(url.pathname==='/api/agent-mission-details'){const response=await createAgentMissionDetailsHandler({authenticate:async()=>owner,store:env.store})(new Request(req.url()));return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});}assert.equal(url.pathname,'/api/missions');if(req.method()==='GET')return route.fulfill({contentType:'application/json',body:JSON.stringify(await env.service.view(ownerCaller,id))});const body=req.postDataJSON();commands.push(body);const response=await env.handlers.POST(new Request(req.url(),{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'same-origin'},body:JSON.stringify(body)}));return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});});
  const open=async()=>{await page.goto(`https://manual-conductor.test/mission?run=${id}`);await page.addScriptTag({content:build.outputFiles[0].text});};
  try{
   await open();await page.getByRole('heading',{name:'How would you like to configure this mission?'}).waitFor();assert.equal(await page.getByRole('radio').first().isChecked(),true);assert.equal(env.generations.length,0);assert.equal(commands.length,0);
   if(mode==='standard'){await page.getByRole('button',{name:'Use standard configuration',exact:true}).click();await page.getByRole('link',{name:'Review plan on Collection'}).waitFor();assert.equal(generated,0);assert.equal(env.calls,0);assert.match(env.state.conductorRuns[0].run.agents[0].artifacts.model,/locked foundation/);}
   else{
    await page.getByRole('radio').last().check();
    const navigated=page.waitForURL(/\/axiom-forge\?run=/);
    await page.getByRole('button',{name:'Start Axiom Forge',exact:true}).click();
    await navigated;
    const destination=new URL(page.url());
    assert.equal(destination.pathname,'/axiom-forge');
    assert.equal(destination.searchParams.get('run'),id);
    const saved=env.state.conductorRuns[0];
    assert.equal(env.state.conductorRuns.length,1);
    assert.equal(saved.run.id,id);
    assert.equal(saved.conductorSpecification.mode,'manual');
    assert.equal(saved.conductorSpecification.state.mission.purpose,saved.input.missionRequest.text);
    assert.equal(generated,0);
    assert.equal(commands.filter(command=>command.action==='configure-conductor'&&command.command?.mode==='manual').length,1);
   }
   assert.equal(env.calls,0);assert.deepEqual(errors,[]);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`/home/agent/workspace/outputs/manual-conductor-${mode}-${width}.png`,fullPage:true});results.push({width,mode,passed:true,providerCalls:env.calls,errors});console.log('PASS',width,mode,'configuration gate, original mission, immutable outputs, inherited inputs and no collection');
  }catch(error){await page.screenshot({path:`/home/agent/workspace/outputs/manual-conductor-failure-${mode}-${width}.png`,fullPage:true});console.error({errors,alerts:await page.getByRole('alert').allTextContents()});throw error;}finally{await context.close();}
 }}finally{await browser.close();fs.writeFileSync('/home/agent/workspace/outputs/manual-conductor-browser-results.json',JSON.stringify(results,null,2));}
})().catch(error=>{console.error(error);process.exitCode=1;});
