import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchPublicPage, retrievePublicSource, RecoverableSourceError } from '../lib/tracegrid/source-retrieval/direct';
import { readablePageText, UnreadablePage } from '../lib/tracegrid/source-retrieval/readers';
import { publicIntakeError, publicRetrievalNotice } from '../lib/tracegrid/intake/public-status';

const url='https://news.example.org/live/story';
const resolve=async()=>({address:'93.184.216.34',family:4});
const page=(html:string,headers:Record<string,string>={'content-type':'text/html; charset=utf-8'})=>async()=>({status:200,headers,body:Buffer.from(html)});
const update='Officials confirmed that additional transit crews were deployed to the northern corridor after the overnight storm closed two bridges. ';
const ld=(value:unknown)=>`<script type="application/ld+json">${JSON.stringify(value)}</script>`;

test('a script-shell live blog is read from its JSON-LD updates',async()=>{
 const html=`<html><head><title>Live updates</title>${ld({'@context':'https://schema.org','@type':'LiveBlogPosting',headline:'Storm response live updates',liveBlogUpdate:[{'@type':'BlogPosting',headline:'Bridges closed',articleBody:update.repeat(4)},{'@type':'BlogPosting',articleBody:'<p>Crews reopened one bridge by noon after inspections were completed by state engineers.</p>'}]})}</head><body><div id="app">Loading</div></body></html>`;
 const source=await retrievePublicSource(url,{resolve,request:page(html)});
 assert.match(source.text,/Bridges closed/);assert.match(source.text,/northern corridor/);assert.match(source.text,/reopened one bridge/);assert.doesNotMatch(source.text,/<p>/);
});

test('subscriber-only structured text is never read around the paywall',async()=>{
 const html=`<html><head><title>Premium</title>${ld({'@type':'NewsArticle',isAccessibleForFree:false,headline:'Premium analysis',articleBody:update.repeat(6)})}</head><body><div id="app"></div></body></html>`;
 await assert.rejects(()=>retrievePublicSource(url,{resolve,request:page(html)}),RecoverableSourceError);
});

test('malformed or oversized JSON-LD is ignored without failing a readable page',async()=>{
 const html=`<html><head><title>Report</title><script type="application/ld+json">{not json</script></head><body><main><p>${update.repeat(4)}</p></main></body></html>`;
 const source=await retrievePublicSource(url,{resolve,request:page(html)});assert.match(source.text,/northern corridor/);
});

test('redirects to consent, sign-in or subscription pages are recoverable, and every hop is still checked',async()=>{
 for(const location of ['https://consent.example.org/?continue=1','https://news.example.org/subscribe','https://accounts.example.org/signin']){
  let calls=0;
  const request=async()=>calls++===0?{status:302,headers:{location},body:Buffer.alloc(0)}:{status:200,headers:{'content-type':'text/html'},body:Buffer.from(`<html><body><main><p>${update.repeat(4)}</p></main></body></html>`)};
  await assert.rejects(()=>retrievePublicSource(url,{resolve,request}),(e:any)=>e instanceof RecoverableSourceError&&/consent, sign-in or subscription/.test(e.message));
 }
 await assert.rejects(()=>retrievePublicSource(url,{resolve,request:async()=>({status:302,headers:{location:'https://127.0.0.1/consent'},body:Buffer.alloc(0)})}),{code:'destination_blocked'});
 await assert.rejects(()=>retrievePublicSource(url,{resolve,request:async()=>({status:302,headers:{},body:Buffer.alloc(0)})}),/redirect without a destination/);
});

test('short consent and subscription interstitials are unreadable, while long articles mentioning them are not',()=>{
 for(const text of ['Before you continue to our site, we use cookies.','Subscribe to continue reading this story.','You’ve reached your free article limit.'])assert.throws(()=>readablePageText(text,'News'),UnreadablePage);
 assert.doesNotThrow(()=>readablePageText(`${update.repeat(20)} Readers asked whether they must accept all cookies to view the transit map.`,'News'));
});

test('generic binary types are only accepted when the bytes are a PDF',async()=>{
 await assert.rejects(()=>retrievePublicSource(url,{resolve,request:page('MZ binary payload',{'content-type':'application/octet-stream'})}),(e:any)=>e.status===415&&!(e instanceof RecoverableSourceError));
});

test('the page charset is honoured when the header omits it, and a bad header charset is terminal',async()=>{
 const latin=Buffer.concat([Buffer.from('<html><head><meta charset="iso-8859-1"><title>Caf'),Buffer.from([0xe9]),Buffer.from(`</title></head><body><main><p>${update.repeat(4)}</p></main></body></html>`)]);
 const source=await retrievePublicSource(url,{resolve,request:async()=>({status:200,headers:{'content-type':'text/html'},body:latin})});assert.match(source.name,/Café/);
 await assert.rejects(()=>retrievePublicSource(url,{resolve,request:async()=>({status:200,headers:{'content-type':'text/html; charset=nonsense-9'},body:latin})}),(e:any)=>e.status===415);
});

test('oversized sources get an actionable message',()=>{
 assert.match(publicIntakeError('The source exceeds 10 MB.'),/10 MB reading limit/);
 assert.match(publicIntakeError('This file exceeds 10 MB.'),/10 MB upload limit/);
 assert.match(publicRetrievalNotice({status:'failed',direct:{status:'restricted',detail:'The website redirected to a consent, sign-in or subscription interstitial instead of the requested page.'}}),/restricted automated access/);
});

async function withFetch<T>(fake:typeof fetch,run:()=>Promise<T>){const original=globalThis.fetch;globalThis.fetch=fake;try{return await run();}finally{globalThis.fetch=original;}}

test('the Workers reader leaves redirects unfollowed and every hop is resolved and checked again',async()=>{
 const calls:{url:string;init?:RequestInit}[]=[],resolved:string[]=[];
 const fake=(async(input:RequestInfo|URL,init?:RequestInit)=>{calls.push({url:String(input),init});return new Response(null,{status:302,headers:{location:'https://internal.example.org/admin'}});}) as typeof fetch;
 const resolveHop=async(hop:URL)=>{resolved.push(hop.hostname);if(hop.hostname==='internal.example.org')throw Object.assign(new Error('The source must resolve exclusively to public network addresses.'),{status:400});return {address:'93.184.216.34',family:4};};
 await withFetch(fake,()=>assert.rejects(()=>retrievePublicSource(url,{resolve:resolveHop as never,request:fetchPublicPage}),/public network addresses/));
 assert.deepEqual(resolved,['news.example.org','internal.example.org']);
 assert.equal(calls.length,1);assert.equal(calls[0].init?.redirect,'manual');
});

test('the Workers reader keeps the 10 MB limit and drops the decoded content encoding',async()=>{
 const signal=new AbortController().signal,target=new URL(url);
 const chunk=new Uint8Array(1024*1024);
 const endless=()=>new ReadableStream<Uint8Array>({pull(controller){controller.enqueue(chunk);}});
 await withFetch((async()=>new Response(endless(),{headers:{'content-type':'text/html'}})) as typeof fetch,()=>assert.rejects(()=>fetchPublicPage(target,{address:'93.184.216.34',family:4},signal),(e:any)=>e.status===413));
 await withFetch((async()=>new Response('x',{headers:{'content-length':String(11*1024*1024)}})) as typeof fetch,()=>assert.rejects(()=>fetchPublicPage(target,{address:'93.184.216.34',family:4},signal),(e:any)=>e.status===413));
 const page=await withFetch((async()=>new Response('<p>ok</p>',{headers:{'content-type':'text/html','content-encoding':'gzip'}})) as typeof fetch,()=>fetchPublicPage(target,{address:'93.184.216.34',family:4},signal));
 assert.equal(page.headers['content-encoding'],undefined);assert.equal(page.headers['content-type'],'text/html');assert.equal(page.body.toString(),'<p>ok</p>');
});
