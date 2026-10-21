/* Run actual intake components without changing authentication or starting a server. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const esbuild=require(require.resolve('esbuild',{paths:[require.resolve('tsx')]}));
const{chromium}=require('/usr/local/lib/node_modules/playwright');
const content=JSON.parse(fs.readFileSync('/tmp/tracegrid-long-source-browser.json','utf8'));
const key=s=>createHash('sha256').update(JSON.stringify({text:s.text,name:s.name,kind:s.kind,url:s.url??null,resolvedUrl:s.resolvedUrl??null,retrievalId:null})).digest('hex');
(async()=>{
 const build=await esbuild.build({stdin:{contents:`import React,{useState,useCallback} from 'react';import{createRoot}from'react-dom/client';import{GroundedRequest}from'./components/tracegrid/GroundedRequest';import{Context}from'harness-workspace';import{emptyMission}from'./lib/tracegrid/intelligence-types';import{humanDraftEdit}from'./lib/tracegrid/intake/prefill';const noop=()=>{};function App(){const[workspace,set]=useState({revision:0,draft:{...emptyMission,intake:{axiomEnabled:false}}});const updateDraft=useCallback((update,origin)=>set(w=>{const next=typeof update==='function'?update(w.draft):update;return {...w,draft:origin==='system'?next:humanDraftEdit(w.draft,next)}}),[]);return <Context.Provider value={{workspace,updateDraft,ready:true}}><GroundedRequest onBusyChange={noop}/><label>Mission Name<input aria-label="Mission Name" id="mission-name" value={workspace.draft.name} onChange={e=>updateDraft(m=>({...m,name:e.target.value}))}/></label><label>Mission Description<textarea aria-label="Mission Description" value={workspace.draft.description} onChange={e=>updateDraft(m=>({...m,description:e.target.value}))}/></label><button onClick={()=>{window.saved=structuredClone(workspace.draft)}}>Save Draft</button></Context.Provider>}createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"'},plugins:[{name:'controlled-workspace',setup(b){b.onResolve({filter:/harness-workspace|(?:^|\/)WorkspaceProvider$/},()=>({path:'workspace',namespace:'harness'}));b.onResolve({filter:/(?:^|\/)runtime-state$/},()=>({path:'runtime',namespace:'harness'}));b.onLoad({filter:/.*/,namespace:'harness'},a=>({resolveDir:process.cwd(),contents:a.path==='workspace'?`import{createContext,useContext}from'react';export const Context=createContext(null);export const useWorkspace=()=>useContext(Context);`:`export const useRuntimeRegistry=()=>({registry:{agents:[{id:'a1',name:'Mission Conductor'}]}});`,loader:'js'}));}}]});
 const browser=await chromium.launch({executablePath:'/usr/local/bin/chromium'});try{for(const mode of ['url','file','text']){
  const context=await browser.newContext({viewport:{width:mode==='text'?390:1440,height:1000}}),page=await context.newPage(),errors=[],reviews=[];page.on('pageerror',e=>errors.push(e.message));
  await context.route('https://intake.test/**',async route=>{const req=route.request(),url=new URL(req.url()),reply=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<html><body><div id="root"></div></body></html>'});
   if(url.pathname==='/tracegrid-logo.png')return route.fulfill({status:204,body:''});
   if(url.pathname==='/api/grid/news/preview')return reply({images:{}});
   if(url.pathname==='/api/grid/summary')return reply({summaries:{}});
   assert.equal(url.pathname,'/api/intake');
   if(req.headers()['content-type']?.startsWith('multipart/form-data'))return reply({source:{...content.source,kind:'file',name:'long.txt',extractionMethod:'document-text'}});
   const body=req.postDataJSON();if(body.operation==='source-url'){const source={...content.source,kind:'url',name:'Long public report',url:body.url,resolvedUrl:body.url,extractionMethod:'public-page'};return reply({source,recovery:{status:'retrieved',direct:{status:'retrieved'},attempts:[],blockers:[],source}});}
   if(body.operation==='source-review'){reviews.push(body);assert(body.mission.supportingMaterial.length>60000);return reply({id:body.requestId,operation:body.operation,status:'completed',sourceReview:{...content.review,sourceKey:key(body.mission.contentSource)}});}
   assert.equal(body.operation,'cues');return reply({id:body.requestId,operation:'cues',status:'completed',qualification:{objective:null,objectiveQuote:null,answer:'',count:0,ready:false,descriptors:{who:null,what:null,when:null,where:null,why:null},missing:[],clarifications:[]}});
  });
  try{await page.goto('https://intake.test/');await page.addScriptTag({content:build.outputFiles[0].text});
   if(mode==='url'){await page.getByRole('button',{name:/External Signals/}).click();await page.getByLabel('External signal URL').fill('https://news.example.org/live/');}
   if(mode==='file')await page.getByLabel('Upload source document').setInputFiles({name:'long.txt',mimeType:'text/plain',buffer:Buffer.from(content.source.text)});
   if(mode==='text'){await page.getByRole('button',{name:/Direct Entry/}).click();await page.getByLabel('Direct entry content').fill(content.source.text.repeat(4));await page.getByText(/Partial source coverage:/).waitFor();}
   await page.waitForFunction(()=>document.querySelector('#mission-name')?.value.length>0,{},{timeout:15000});assert.match(await page.getByLabel('Mission Description',{exact:true}).inputValue(),/ferry maintenance/);
   await page.getByLabel('Mission Name',{exact:true}).fill('Keep my title');await page.getByRole('button',{name:'Save Draft',exact:true}).click();const saved=await page.evaluate(()=>window.saved);assert.equal(saved.name,'Keep my title');assert(saved.supportingMaterial.length>60000);assert.equal(reviews.length,1);assert.deepEqual(errors,[]);
   if(mode==='text')assert.equal(saved.contentSource.coverage.mode,'selected-passages');else assert.equal(saved.contentSource.coverage,undefined);
   console.log('PASS',mode,'long-source automatic review, field filling, draft snapshot and human ownership');
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
