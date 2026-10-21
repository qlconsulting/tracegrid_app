require('tsx/cjs');
const assert=require('node:assert/strict');
const esbuild=require(require.resolve('esbuild',{paths:[require.resolve('tsx')]}));
const {chromium}=require('/usr/local/lib/node_modules/playwright');
const {planEnvironment,beginReview,toReview,owner,ownerCaller,reviewMission}=require('./plan-review-fixtures.ts');
const {createAgentMissionDetailsHandler}=require('../lib/tracegrid/agent-mission-details.ts');
(async()=>{
 const html=await(await fetch('http://127.0.0.1:3000/login')).text();
 const styles=await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^"]*)?)"/g)].map(async m=>(await fetch(new URL(m[1].replaceAll('&amp;','&'),'http://127.0.0.1:3000'))).text()));
 const build=await esbuild.build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{RuntimeRegistryProvider}from'./components/tracegrid/runtime-state';import AgentOpsCenter from'./components/tracegrid/pages/AgentOpsCenter';createRoot(document.getElementById('root')).render(<main className="p-4"><RuntimeRegistryProvider><AgentOpsCenter/></RuntimeRegistryProvider></main>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"','process.env':'{}'}});
 const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium'});
 try{for(const width of [1440,390]){
  const env=planEnvironment();
  env.state.agents.find(a=>a.id==='a2').configuration.rag={document:'Historical planning RAG.',attachments:[{name:'Saved reference',content:'Saved mission reference content.'}]};
  const old=await beginReview(env,{...reviewMission,name:'Historical mission'});await toReview(env,old);await env.store.conductorCancel(ownerCaller,old,owner);
  env.state.agents.find(a=>a.id==='a2').configuration.rag={document:'Current planning RAG.',attachments:[]};
  const now=await beginReview(env,{...reviewMission,name:'Current mission'});await toReview(env,now);
  let active=null,fail=false,detailReads=0,slowMission=null,releaseSlow,deliveredSlow;const writes=[],errors=[];
  const details=createAgentMissionDetailsHandler({authenticate:async()=>owner,store:env.store});
  const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await context.route('https://agent-details.test/**',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:`<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles.join('\n')}</style></head><body class="bg-slate-950 text-white"><div id="root"></div></body></html>`});
   if(request.method()!=='GET'){writes.push(url.pathname);return route.fulfill({status:405,body:'No writes allowed'});}
   if(url.pathname==='/api/runtime'){const registry=await env.store.registry(owner);registry.activeMissionId=active;return route.fulfill({contentType:'application/json',body:JSON.stringify({registry,readiness:{ready:true,dependencies:[]}})});}
   if(url.pathname==='/api/agent-mission-details'){detailReads++;if(fail)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Controlled unavailable mission details'}})});const response=await details(new Request(url));const body=await response.text();if(url.searchParams.get('missionId')===slowMission){slowMission=null;await new Promise(resolve=>{releaseSlow=resolve;});try{return await route.fulfill({status:response.status,contentType:'application/json',body});}finally{deliveredSlow();}}return route.fulfill({status:response.status,contentType:'application/json',body});}
   return route.fulfill({status:404,body:'Unknown route'});
  });
  try{
   await page.goto('https://agent-details.test/');await page.addScriptTag({content:build.outputFiles[0].text});
   const open=()=>page.getByRole('button',{name:'View Agent a2 details',exact:true}).click();
   const headings=['Agent specification','Behavioral doctrine','System prompt','RAG','Current mission tasks'];
   const verifyHeadings=async()=>{for(const name of headings)assert.equal(await page.getByRole('dialog').getByRole('heading',{name,exact:true}).count(),1);};
   const empty=async()=>{await verifyHeadings();for(const name of headings)assert.equal((await page.getByRole('region',{name,exact:true}).innerText()).trim(),name+'\n\n—');};
   const close=()=>page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
   await open();await empty();assert.equal(detailReads,0);await close();
   active=now;await page.getByRole('button',{name:'Sync Status'}).click();await open();await page.getByRole('region',{name:'RAG',exact:true}).getByText('Current planning RAG.',{exact:true}).waitFor();await verifyHeadings();
   assert.match(await page.getByRole('region',{name:'Agent specification',exact:true}).innerText(),/Use reviewed tools/);
   env.state.conductorRuns.find(r=>r.run.id===now).run.agents.find(a=>a.id==='a2').task='Updated current mission assignment.';
   await page.getByRole('region',{name:'Current mission tasks'}).getByText('Updated current mission assignment.',{exact:true}).waitFor({timeout:12000});
   fail=true;await page.evaluate(()=>window.dispatchEvent(new Event('tracegrid-runtime-updated')));await page.getByRole('alert').filter({hasText:'Controlled unavailable'}).waitFor();await empty();
   fail=false;await page.evaluate(()=>window.dispatchEvent(new Event('tracegrid-runtime-updated')));await page.getByText('Current planning RAG.',{exact:true}).waitFor();
   await env.store.conductorCancel(ownerCaller,now,owner);active=null;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.getByText('No mission is active in this view.',{exact:false}).waitFor();await empty();await close();
   await page.getByRole('combobox',{name:'Mission data view'}).selectOption(old);await open();await page.getByText('Historical planning RAG.',{exact:true}).waitFor();assert.equal(await page.getByText('Current planning RAG.',{exact:true}).count(),0);await page.getByText('Saved reference',{exact:true}).click();await page.getByText('Saved mission reference content.',{exact:true}).waitFor();await verifyHeadings();
   assert.equal(await page.getByRole('dialog').getByRole('textbox').count(),0);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:`/tmp/tracegrid-agent-details-${width}.png`,fullPage:true,animations:'disabled'});const panelBounds=await page.getByRole('dialog').boundingBox();assert(panelBounds.x>=0&&panelBounds.x+panelBounds.width<=width);await close();
   slowMission=old;const oldDelivered=new Promise(resolve=>{deliveredSlow=resolve;});await open();await page.getByRole('status').filter({hasText:'Loading saved mission details'}).waitFor();await close();await page.getByRole('combobox',{name:'Mission data view'}).selectOption(now);await open();await page.getByText('Current planning RAG.',{exact:true}).waitFor();releaseSlow();await oldDelivered;assert.equal(await page.getByText('Historical planning RAG.',{exact:true}).count(),0);await close();
   await page.getByRole('combobox',{name:'Mission data view'}).selectOption('history');await open();await empty();await close();await page.getByRole('combobox',{name:'Agent mission history'}).selectOption(now);await open();await page.getByText('Current planning RAG.',{exact:true}).waitFor();await close();
   await page.getByRole('button',{name:'View Agent a12 details',exact:true}).click();await page.getByText('This agent is not assigned to the selected mission.',{exact:true}).waitFor();await empty();
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);assert.equal(env.calls,0);console.log('PASS',width,'empty headings, live polling, errors clear stale content, reset, historical selection, unassigned agents, no writes');
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
