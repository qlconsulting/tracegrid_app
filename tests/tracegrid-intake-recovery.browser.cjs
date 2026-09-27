/* Controlled responses exercise retries and late edits; no production writes. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('/usr/local/lib/node_modules/playwright');
const fixture=JSON.parse(fs.readFileSync('/tmp/tracegrid-mission-submission.json','utf8'));
const origin='http://127.0.0.1:3000';
const requestText='Assess ferry maintenance for Seattle Transit in Seattle to plan alternate routes.';
(async()=>{const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium'});try{
 for(const mode of ['blocked','indeterminate']){
  const context=await browser.newContext({viewport:{width:mode==='blocked'?1440:390,height:1000}});const page=await context.newPage();const errors=[],requests=[],saved=[];let starts=0,first=true;
  page.on('pageerror',error=>errors.push(error.message));let workspace=structuredClone(fixture.initialWorkspace);
  await context.route('**/api/**',async route=>{const req=route.request(),url=new URL(req.url());const reply=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
   if(url.pathname==='/api/beacon')return route.fulfill({status:204});
   if(req.method()==='GET'){
    if(url.pathname==='/api/workspace')return reply(url.searchParams.has('view')?{archives:[],audits:[]}:workspace);
    if(url.pathname==='/api/runtime')return reply({readiness:{ready:true,canConfigure:true,canExecute:true,dependencies:[]},registry:{...fixture.registry,activeMissionId:null,missions:[],tasks:[],conductorRuns:[]}});
    if(url.pathname==='/api/missions')return reply({missions:[],capabilities:{ready:true,blockers:[]}});return reply({});
   }
   if(url.pathname==='/api/intake'){
    const body=req.postDataJSON();requests.push(body);assert.equal(body.operation,'cues');
    if(first){first=false;return reply({id:body.requestId,operation:'cues',status:mode,error:'Internal Teable schema diagnostic should not appear'});}
    const descriptor=value=>({value,quote:value,origin:'request'});
    return reply({id:body.requestId,operation:'cues',status:'completed',qualification:{...fixture.review.qualification,ready:false,count:3,objective:'Assess ferry maintenance',objectiveQuote:'Assess ferry maintenance',descriptors:{who:descriptor('Seattle Transit'),what:descriptor('ferry maintenance'),where:descriptor('Seattle'),when:null,why:null},missing:['when','why'],chatUpdates:{suggestions:{name:{value:'Seattle ferry assessment',quote:requestText},description:{value:'Assess ferry maintenance in Seattle to plan alternate routes.',quote:requestText},keywords:{value:['ferry maintenance'],quote:requestText}}}}});
   }
   if(url.pathname==='/api/workspace'&&req.method()==='PATCH'){const body=req.postDataJSON();saved.push(body.patch.draft);workspace={...workspace,...body.patch,revision:workspace.revision+1};return reply(workspace);}
   if(url.pathname==='/api/missions')starts++;
   return reply({error:'Unexpected mutation prevented'},503);
  });
  try{
   await page.goto(origin+'/login');await page.getByRole('button',{name:'Developer bypass',exact:true}).click();await page.waitForURL(url=>url.pathname==='/',{timeout:60000});await page.goto(origin+'/mission');
   await page.getByLabel('Your mission request').fill(requestText);
   const retry=page.getByRole('button',{name:mode==='blocked'?'Retry intake preparation':'Check saved intake preparation',exact:true});await retry.waitFor({timeout:15000});
   assert.doesNotMatch(await page.getByRole('region',{name:'Ground the request'}).innerText(),/Internal Teable schema diagnostic/);
   await retry.click();await page.waitForFunction(()=>document.querySelector('#mission-name')?.value==='Seattle ferry assessment');
   assert.equal(requests.length,2);if(mode==='blocked')assert.notEqual(requests[0].requestId,requests[1].requestId);else assert.equal(requests[0].requestId,requests[1].requestId);
   await page.getByLabel('Mission Name',{exact:true}).fill('Keep my title');
   await page.getByLabel('Your mission request').fill(requestText+' Include alternate service recommendations.');
   await page.waitForFunction(()=>!document.body.innerText.includes('Updating mission intake from your current inputs…'));await page.waitForTimeout(2200);
   assert.equal(await page.getByLabel('Mission Name',{exact:true}).inputValue(),'Keep my title');
   await page.getByLabel('Mission Name',{exact:true}).fill('');
   await page.getByLabel('Your mission request').fill(requestText+' Include alternate service recommendations and operating limits.');
   await page.waitForTimeout(2200);assert.equal(await page.getByLabel('Mission Name',{exact:true}).inputValue(),'');
   await page.getByRole('button',{name:'Save Draft',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('fieldset')?.disabled);
   assert.equal(saved.at(-1).name,'');assert(saved.at(-1).intake.humanFields.includes('name'));assert.equal(starts,0);assert.deepEqual(errors,[]);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   console.log('PASS',mode,'recovery IDs, automatic fill, human edits and deliberate clears');
  }finally{await context.close();}
 }
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
