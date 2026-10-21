/* Actual MissionConsole, controlled HTTP responses, no production actions or auth changes. */
const assert=require('node:assert/strict'),fs=require('node:fs');
const esbuild=require(require.resolve('esbuild',{paths:[require.resolve('tsx')]}));
const {chromium}=require('/usr/local/lib/node_modules/playwright');
(async()=>{
 const fixture=JSON.parse(fs.readFileSync('/tmp/tracegrid-definition-browser.json','utf8'));
 const build=await esbuild.build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{MissionConsole}from'./components/tracegrid/MissionConsole';createRoot(document.getElementById('root')).render(<MissionConsole runId="${fixture.run.id}" onClose={()=>{}}/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"','process.env':'{}'}});
 const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium'});
 try{for(const uncertain of [false,true]){
  const context=await browser.newContext({viewport:{width:uncertain?390:1440,height:1000}}),page=await context.newPage(),errors=[],actions=[];let current=structuredClone(fixture);
  if(uncertain){current.canResumePreparation=false;current.canReplan=false;current.canConclude=false;current.run.status='indeterminate';current.run.blockers=['The previous generation outcome is uncertain. Reconcile its saved outcome before retrying.'];}
  page.on('pageerror',e=>errors.push(e.message));
  await context.route('https://preparation.test/**',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<html><body><div id="root"></div></body></html>'});
   assert.equal(url.pathname,'/api/missions');
   if(req.method()==='POST'){
    assert(!uncertain);const body=req.postDataJSON();actions.push(body.action);assert.equal(body.runId,fixture.run.id);
    if(body.action==='replan'){assert.equal(actions.length,1);current={...current,canResumePreparation:false,canReplan:false,execution:'ready',run:{...current.run,status:'planning',updatedAt:'2099-01-01T00:00:01.000Z',blockers:[]}};}
    else{assert.equal(body.action,'advance');current={...current,execution:'plan-review',step:'plan-review',run:{...current.run,updatedAt:'2099-01-01T00:00:02.000Z'}};}
   }
   return route.fulfill({contentType:'application/json',body:JSON.stringify(current)});
  });
  try{
   await page.goto('https://preparation.test/');await page.addScriptTag({content:build.outputFiles[0].text});await page.getByRole('heading',{name:fixture.name,exact:true}).waitFor({timeout:10000}).catch(async error=>{console.error({errors,body:(await page.locator('body').innerText()).slice(0,1800)});throw error;});assert.equal(actions.length,0);
   if(uncertain){assert.equal(await page.getByRole('button',{name:/Resume mission preparation|Revise collection plan/}).count(),0);await page.getByRole('button',{name:'Refresh status'}).click();assert.equal(actions.length,0);}
   else{await page.getByRole('button',{name:'Resume mission preparation',exact:true}).waitFor();assert.doesNotMatch(await page.locator('body').innerText(),/addressing every failure key|substantive revision/);await page.getByRole('button',{name:'Resume mission preparation',exact:true}).click();await page.getByRole('heading',{name:'Your collection plan is ready for review'}).waitFor();assert.deepEqual(actions,['replan','advance']);assert.equal(await page.getByRole('link',{name:'Review plan on Collection'}).getAttribute('href'),'/planner');}
   assert.deepEqual(errors,[]);console.log('PASS',uncertain?'mobile uncertain generation has no retry and status reads do no work':'desktop preparation resume stops at human plan review');
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
