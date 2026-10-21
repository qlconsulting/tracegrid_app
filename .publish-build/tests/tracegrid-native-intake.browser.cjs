/* Controlled responses exercise actual Preview components; no paid calls or mission execution. */
require('tsx/cjs');
const assert=require('node:assert/strict');const fs=require('node:fs');
const {chromium}=require('/usr/local/lib/node_modules/playwright');
const {prefillFields}=require('../lib/tracegrid/intake/prefill-contracts.ts');
const {groundSourceReview}=require('../lib/tracegrid/intake/prefill.ts');
const fixture=JSON.parse(fs.readFileSync('/tmp/tracegrid-mission-submission.json','utf8'));
const text='Harbor Transit announced ferry maintenance in Vancouver on 2026-09-28 to improve passenger safety. Harbor Transit advised commuters to use alternative routes while the terminal is closed.';
(async()=>{const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium'});try{
 for(const late of [false,true]){
  const context=await browser.newContext({viewport:{width:late?390:1440,height:1000}}),page=await context.newPage(),requests=[],errors=[];let execution=0,reviewStarted=false;
  page.on('pageerror',e=>errors.push(e.message));let workspace=structuredClone(fixture.initialWorkspace);
  await context.route('**/api/**',async route=>{const req=route.request(),path=new URL(req.url()).pathname;const reply=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
   if(path==='/api/beacon')return route.fulfill({status:204});
   if(req.method()==='GET'){
    if(path==='/api/workspace')return reply(workspace);
    if(path==='/api/runtime')return reply({readiness:{ready:false,canConfigure:true,canExecute:false,dependencies:[]},registry:{...fixture.registry,connections:[],tools:[],grants:[],activeMissionId:null,missions:[],tasks:[],conductorRuns:[]}});
    if(path==='/api/missions')return reply({missions:[],capabilities:{ready:false,blockers:['Execution tools are unavailable']}});return reply({});
   }
   if(path==='/api/intake'){
    const body=req.postDataJSON();
    if(body.operation==='source-url'){
     requests.push(body);if(requests.length===1)return reply({error:'Source processing pending',recovery:{requestId:body.requestId,status:'indeterminate',native:{status:'pending'},attempts:[],blockers:['Pending']}},422);
     const source={kind:'url',name:'Transit source',text,url:body.url,resolvedUrl:body.url,retrievedAt:new Date().toISOString(),extractionMethod:'native-scraper',inputPurpose:'source-material'};
     return reply({source,recovery:{requestId:body.requestId,status:'retrieved',native:{status:'ready'},direct:{status:'retrieved'},attempts:[],blockers:[],source}});
    }
    if(body.operation==='source-review'){
     reviewStarted=true;if(late)await new Promise(resolve=>setTimeout(resolve,1400));
     const q=value=>({value,quote:text});const sourceReview=groundSourceReview({summary:'Harbor Transit announced ferry maintenance in Vancouver.',descriptors:{who:{value:'Harbor Transit',quote:'Harbor Transit',origin:'source'},what:{value:'ferry maintenance',quote:'ferry maintenance',origin:'source'},where:{value:'Vancouver',quote:'Vancouver',origin:'source'},when:null,why:null},suggestions:{...Object.fromEntries(prefillFields.map(field=>[field,null])),name:q('Vancouver ferry maintenance'),description:q('Assess Harbor Transit ferry maintenance in Vancouver.'),keywords:q(['Harbor Transit']),features:q({evidence:true,temporal:true})}},body.mission);
     return reply({id:body.requestId,operation:body.operation,status:'completed',sourceReview});
    }
    return reply({...fixture.review,id:body.requestId,operation:'cues',qualification:{...fixture.review.qualification,ready:false,chatUpdates:undefined}});
   }
   if(path==='/api/workspace'&&req.method()==='PATCH'){workspace={...workspace,...req.postDataJSON().patch,revision:workspace.revision+1};return reply(workspace);}
   if(path==='/api/grid/news/preview')return reply({images:{}});
   if(path==='/api/grid/summary')return reply({summaries:{}});
   execution++;return reply({error:'Execution forbidden in intake verification'},503);
  });
  try{
   await page.goto('http://127.0.0.1:3000/login');await page.getByRole('button',{name:'Developer bypass',exact:true}).click();await page.waitForURL(u=>u.pathname==='/',{timeout:60000});await page.goto('http://127.0.0.1:3000/mission');
   await page.getByRole('button',{name:/External Signals/}).click();await page.getByLabel('External signal URL').fill('https://www.reuters.com/world/transit-2026-09-28/');
   await page.getByText('Source processing in progress',{exact:true}).waitFor({timeout:20000});
   if(late){await expectEventually(()=>reviewStarted,page);await page.getByLabel('Mission Name',{exact:true}).fill('Keep my human title');}
   await page.getByText(/Source reviewed ·/).waitFor({timeout:25000});
   assert.equal(await page.getByLabel('Mission Name',{exact:true}).inputValue(),late?'Keep my human title':'Vancouver ferry maintenance');
   assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);assert.equal(execution,0);assert.deepEqual(errors,[]);assert(!await page.getByText('Execution tools are unavailable',{exact:true}).count());
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));console.log('PASS native polling, zero MCPs, dynamic fill and '+(late?'late human edit at 390px':'1440px layout'));
  }finally{await context.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
async function expectEventually(check,page){for(let i=0;i<100&&!check();i++)await page.waitForTimeout(100);assert(check());}
