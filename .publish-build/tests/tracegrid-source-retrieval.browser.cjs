/* Native Preview login, controlled intake endpoints, no external collection. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('/usr/local/lib/node_modules/playwright');
const fixture=JSON.parse(fs.readFileSync('/tmp/tracegrid-mission-submission.json','utf8'));
const origin='http://127.0.0.1:3000';
const sourceText='The city transit agency published a public report about ferry service in Seattle. The report describes planned maintenance and alternate routes for residents during September 2026.';
(async()=>{const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium'});try{
 for(const mode of ['blocked','learning-blocked','uncertain','retrieved','file','text']){
  const context=await browser.newContext({viewport:{width:mode==='text'?390:1440,height:1000}});const page=await context.newPage();const requests=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
  const workspace={...structuredClone(fixture.initialWorkspace),draft:{...structuredClone(fixture.initialWorkspace.draft),contentSource:undefined,supportingMaterial:'',intake:{axiomEnabled:false}}};
  await context.route('**/api/**',async route=>{const req=route.request(),path=new URL(req.url()).pathname;const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(path==='/api/beacon')return route.fulfill({status:204});
   if(req.method()==='GET'){
    if(path==='/api/workspace')return reply(workspace);
    if(path==='/api/runtime')return reply({readiness:{ready:true,canConfigure:true,canExecute:true,dependencies:[]},registry:{...fixture.registry,agents:[{id:'a1',name:'Mission Conductor',role:'Orchestration'},{id:'a3',name:'Browser Collector',role:'Collection'},{id:'a7',name:'Entity Research Agent',role:'Research'}],activeMissionId:null,missions:[],tasks:[],conductorRuns:[]}});
    if(path==='/api/missions')return reply({missions:[],capabilities:{ready:true,blockers:[]}});return reply({});
   }
   if(path==='/api/intake'){
    if(req.headers()['content-type']?.startsWith('multipart/form-data'))return reply({source:{kind:'file',name:'report.txt',text:sourceText,extractionMethod:'document-text',inputPurpose:'source-material'}});
    const body=req.postDataJSON();
    if(body.operation==='source-url'){
     requests.push(body);const attempt={provider:'rtrvr',status:mode==='uncertain'?'indeterminate':'succeeded',agentId:'a3',connectionId:'private-provider',toolId:'private-tool',taskId:'task',invocationId:'invocation',startedAt:new Date().toISOString(),...(mode==='uncertain'?{}:{finishedAt:new Date().toISOString()})};
     const recovery={protocol:'tracegrid-conductor-v1',requestId:body.requestId,status:mode==='retrieved'?'retrieved':mode==='uncertain'?'indeterminate':'blocked',direct:{status:'unreadable',detail:'Direct GET returned HTTP 403. Teable rtrvr Notte <script>raw()</script>'},attempts:mode==='learning-blocked'?[{provider:'rtrvr',status:'unavailable',detail:'Review related failures and save a substantive revision addressing every failure key before running.'}]:mode==='blocked'?[{provider:'rtrvr',status:'unavailable',detail:'Notte Teable rtrvr {"raw":"code"}'}]:[attempt],blockers:['Teable rtrvr Notte <html>private error</html>']};
     if(mode!=='retrieved')return reply({error:'Notte Teable rtrvr {"stack":"raw"}',recovery},422);
     const source={kind:'url',name:'Transit report',text:sourceText,url:body.url,resolvedUrl:body.url,retrievedAt:new Date().toISOString(),extractionMethod:'tracegrid-browser',inputPurpose:'source-material',browserRetrieval:{requestId:body.requestId,attempts:[attempt]}};return reply({source,recovery:{...recovery,source,blockers:[]}});
    }
    if(body.operation==='source-review')return reply({id:body.requestId,operation:body.operation,status:'blocked',error:'Teable provider schema: {"raw":"code"}'});
    return reply({...fixture.review,operation:'cues',qualification:{...fixture.review.qualification,ready:false,chatUpdates:undefined}});
   }
   return reply({error:'Unexpected mutation prevented.'},503);
  });
  try{
   await page.goto(origin+'/login');await page.getByRole('button',{name:'Developer bypass',exact:true}).click();await page.waitForURL(u=>u.pathname==='/',{timeout:60000,waitUntil:'domcontentloaded'});await page.goto(origin+'/mission');
   if(mode==='file')await page.getByLabel('Upload source document').setInputFiles({name:'report.txt',mimeType:'text/plain',buffer:Buffer.from(sourceText)});
   else if(mode==='text'){await page.getByRole('button',{name:/Direct Entry/}).click();await page.getByLabel('Direct entry content').fill(sourceText);}
   else {await page.getByRole('button',{name:/External Signals/}).click();await page.getByLabel('External signal URL').fill('https://news.example.org/article');}
   const panel=page.getByRole('region',{name:'Source retrieval status'});await panel.waitFor();
   if(mode==='blocked'||mode==='learning-blocked'){await panel.getByText('No retrieval agent was invoked.').waitFor();assert.equal(await panel.getByText('Browser Collector',{exact:true}).count(),0);assert.equal(await panel.getByText('Mission Conductor',{exact:true}).count(),0);if(mode==='learning-blocked'){await panel.getByText(/Automated recovery also stopped for review/).waitFor();await page.getByRole('button',{name:'Paste source text instead',exact:true}).click();await page.getByLabel('Direct entry content').fill(sourceText);await page.getByRole('button',{name:/External Signals/}).click();assert.equal(await page.getByLabel('External signal URL').inputValue(),'https://news.example.org/article');await panel.waitFor();}}
   else if(mode==='uncertain'){await panel.getByText('Browser Collector',{exact:true}).waitFor();await page.getByRole('button',{name:'Check saved retrieval',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-recovery-status="indeterminate"]'));await page.waitForTimeout(1400);assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);}
   else {await panel.getByText('Mission Conductor',{exact:true}).waitFor();if(mode==='retrieved')await panel.getByText('Browser Collector',{exact:true}).waitFor();}
   assert.doesNotMatch(await panel.innerText(),/Teable|Notte|rtrvr|schema|private-tool|<script>|\{"raw"/i);
   assert.doesNotMatch(await page.getByRole('region',{name:'Mission material'}).innerText(),/Teable|Notte|rtrvr|<script>|\{"stack"/i);
   assert.deepEqual(errors,[]);await page.screenshot({path:`/tmp/tracegrid-source-${mode}.png`,fullPage:true});console.log('PASS',mode,'agent status, safe notices and preserved inputs');
  }finally{await context.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
