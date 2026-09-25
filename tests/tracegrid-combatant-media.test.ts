import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMBATANT_COMMANDS, COMBATANT_MEDIA, MONITOR_LIMIT, checkOutletPage, monitorName, prepareMediaMonitors, mediaMonitorPlan, relevantMedia, type RivalAdsClient, type RivalMonitor } from '../lib/tracegrid/combatant-media';
import { rivalAdsClient } from '../lib/tracegrid/combatant-media-rival';
import type { createSafeTransport } from '../lib/tracegrid/runtime/network';

const monitor=(index:number):RivalMonitor=>({id:`monitor-${index}`,name:monitorName(COMBATANT_MEDIA[index]),domain:COMBATANT_MEDIA[index].domain,channel:'GOOGLE',regions:[COMBATANT_MEDIA[index].region],active:true});
test('approved priority list retains 77 unique outlets after provider-driven country substitutions',async()=>{
 assert.equal(COMBATANT_MEDIA.length,MONITOR_LIMIT);assert.equal(new Set(COMBATANT_MEDIA.map(item=>item.key)).size,77);
 for(const command of COMBATANT_COMMANDS){const count=new Set(COMBATANT_MEDIA.filter(item=>item.command===command).map(item=>item.country)).size;assert(count>=1&&count<=5);}
 assert(!COMBATANT_MEDIA.some(item=>['CU','RU','IR','KP'].includes(item.region)));
 assert.equal(relevantMedia('Assess coverage from Ukraine.').length,5);assert(!relevantMedia('Review Indian Ocean weather.').some(item=>item.country==='India'));
 assert.equal((await checkOutletPage(COMBATANT_MEDIA[0],async()=>new Response(null,{headers:{'content-type':'text/html'}}))).ok,true);
 assert.throws(()=>mediaMonitorPlan(COMBATANT_MEDIA.slice(0,2),[]));assert.throws(()=>mediaMonitorPlan(COMBATANT_MEDIA.map((item,index)=>index?item:{...item,domain:'unapproved.example'}),[]));
});
test('activation preserves exact Google/domain/region identities, retires duplicates and saves retained IDs',async()=>{
 const monitors=COMBATANT_MEDIA.map((_,i)=>monitor(i));const duplicate={...monitors[0],id:'duplicate'};monitors.push(duplicate);
 const saved:{key:string;monitorId:string}[]=[];const deletes:string[]=[];
 const client:RivalAdsClient={listMonitors:async()=>monitors,createMonitor:async()=>{throw Error('must not create');},deleteMonitor:async id=>{deletes.push(id);},monitorAds:async()=>({})};
 const result=await prepareMediaMonitors(COMBATANT_MEDIA,client,new Map(),async rows=>{saved.push(...rows);});
 assert.equal(saved.length,77);assert.equal(result.complete,true);assert.deepEqual(deletes,['duplicate']);
 const wrong={...monitor(0),channel:'META'};assert.equal(mediaMonitorPlan(COMBATANT_MEDIA,[wrong]).kept.size,0);
});
test('activation checkpoints each confirmed create, stays bounded, and stops on unknown outcomes',async()=>{
 const calls:string[]=[],saved:string[]=[];const existing=[{id:'unrelated',name:'Old',channel:'GOOGLE',domain:'old.example',regions:['US'],active:true}];
 const client:RivalAdsClient={listMonitors:async()=>existing,createMonitor:async input=>{calls.push(input.googleDomain);return {id:`new-${calls.length}`};},deleteMonitor:async()=>{throw Error('do not retire before replacements while capacity exists');},monitorAds:async()=>({})};
 const result=await prepareMediaMonitors(COMBATANT_MEDIA,client,new Map(),async rows=>{saved.push(...rows.map(row=>row.monitorId));});assert.equal(calls.length,8);assert.equal(saved.length,8);assert.equal(result.complete,false);assert.equal(result.remainingChanges,70);
 let attempts=0;client.createMonitor=async()=>{attempts++;throw Error('uncertain response');};await assert.rejects(()=>prepareMediaMonitors(COMBATANT_MEDIA,client,new Map(),async()=>{}),/uncertain/);assert.equal(attempts,1);
});
test('client uses existing grant alias, exact envelopes, source.domain, pagination and bounded daily notes',async()=>{
 const urls:string[]=[];const factory=((_endpoint,_origins,headers)=>({close:async()=>{},fetch:async(input:any)=>{assert.equal(headers.Authorization,'Bearer test-secret');const url=String(input);urls.push(url);if(url.includes('/ads?'))return Response.json({data:{period:'day',periodStart:'2026-09-24',periodEnd:'2026-09-25',sourcePartial:true,started:[],stopped:[],continued:[{body:'not retained'}],totals:{active:1,allTime:2,allLocations:2}}});const second=url.includes('cursor=next');return Response.json({data:[{...monitor(second?1:0),source:{domain:COMBATANT_MEDIA[second?1:0].domain}}],pagination:{nextCursor:second?null:'next'}});}})) as typeof createSafeTransport;
 assert.equal(rivalAdsClient({RIVAL_ADS_API_KEY:'wrong-alias'}),null);const client=rivalAdsClient({RIVAL_ADDS_API_KEY:'test-secret'},factory)!;assert.equal((await client.listMonitors()).length,2);assert.equal(urls.length,2);const note=await client.monitorAds('monitor-0') as any;assert.equal(note.continued,1);assert.equal(note.sourcePartial,true);assert(!JSON.stringify(note).includes('not retained'));
});
