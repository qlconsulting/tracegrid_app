import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COMBATANT_MEDIA } from '../lib/tracegrid/combatant-media';
const code=readFileSync(new URL('../automation/combatant-media-daily.mjs',import.meta.url),'utf8');
const execute=new Function('process','output','fetch',`return (async()=>{${code}})();`) as (process:unknown,output:unknown,fetch:typeof globalThis.fetch)=>Promise<void>;
const f={key:'fldjBVBWrBafhd2J8VN',domain:'fld3EtcY40oPS0TSIgc',homepage:'fldZBLfFestNw3lnRxb',monitor:'fldFgBn8UjkYEwfs2VM',checked:'fldBaCBg67O3yrrNXmJ',ads:'fldida98DyHfXkc8uBf'};
const rows=()=>COMBATANT_MEDIA.map((item,index)=>({id:`row-${index}`,fields:{[f.key]:item.key,[f.domain]:item.domain,[f.homepage]:item.homepage,[f.monitor]:`monitor-${index}`,[f.checked]:''}}));
const env={RIVAL_ADDS_API_KEY:'controlled-rival-key',AUTOMATION_TOKEN:'controlled-platform-token',PUBLIC_ORIGIN:'https://teable.test'};
test('scheduled review fails before network access when its own grant is absent',async()=>{
 let calls=0;await assert.rejects(()=>execute({env:{}},{set(){}},async()=>{calls++;throw Error('not reached');}),/Grant the existing/);assert.equal(calls,0);
});
test('scheduled review rejects a credential for a different workspace before reading table rows',async()=>{
 let calls=0;await assert.rejects(()=>execute({env},{set(){}},async(input)=>{calls++;assert.equal(String(input),'https://www.rivalads.io/api/v1/workspace');return Response.json({data:{id:'different-account'}});}),/approved Rival Ads workspace/);assert.equal(calls,1);
});
test('scheduled review reads eight approved outlets and writes only homepage/ad notes',async()=>{
 let providerReads=0,homepageReads=0;const writes:any[]=[];let outcome:any;
 await execute({env},{set(_key:string,value:unknown){outcome=value;}},async(input,init)=>{const url=String(input);assert(!url.includes('controlled-'));
  if(url==='https://www.rivalads.io/api/v1/workspace'){assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer controlled-rival-key');return Response.json({data:{id:'3921e7b8-dd56-4886-a01e-79ab7ffc770f'}});}
  if(url.startsWith('https://teable.test/')){if(init?.method==='PATCH'){writes.push(JSON.parse(String(init.body)));return Response.json({records:[]});}return Response.json({records:rows()});}
  if(url.startsWith('https://www.rivalads.io/')){providerReads++;assert(url.endsWith('/ads?period=day'));assert(!init?.method||init.method==='GET');assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer controlled-rival-key');return Response.json({data:{period:'day',periodStart:'2026-09-24',periodEnd:'2026-09-25',sourcePartial:true,started:[],stopped:[],continued:[],totals:{active:0,allTime:0,allLocations:0}}});}
  homepageReads++;assert(COMBATANT_MEDIA.some(item=>item.homepage===url));assert.equal(init?.redirect,'manual');assert.equal(new Headers(init?.headers).get('Authorization'),null);return new Response(null,{headers:{'content-type':'text/html'}});
 });
 assert.equal(providerReads,8);assert.equal(homepageReads,8);assert.equal(writes.length,1);assert.equal(writes[0].records.length,8);for(const row of writes[0].records)assert.deepEqual(Object.keys(row.fields).sort(),[f.checked,f.ads].sort());assert.equal(outcome.monitorChanges,0);assert.equal(outcome.checked,8);assert(!JSON.stringify(writes).includes(env.RIVAL_ADDS_API_KEY));
});
test('scheduled duplicate within the same local day verifies access without repeating outlet checks',async()=>{
 const records=rows();for(const row of records.slice(0,8))row.fields[f.checked]=`${new Date().toISOString()} reachable 200`;let calls=0;let status='';await execute({env},{set(_key:string,value:any){status=value.status;}},async(input)=>{calls++;if(String(input)==='https://www.rivalads.io/api/v1/workspace')return Response.json({data:{id:'3921e7b8-dd56-4886-a01e-79ab7ffc770f'}});assert(String(input).startsWith('https://teable.test/'));return Response.json({records});});assert.equal(calls,2);assert.equal(status,'already-reviewed');
});
