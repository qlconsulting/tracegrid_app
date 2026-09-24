import assert from 'node:assert/strict';
import { test, mock } from 'node:test';
import https from 'node:https';
import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { EventEmitter } from 'node:events';
import { gzipSync } from 'node:zlib';
import { retrievePublicSource, requestPublicPage, RecoverableSourceError } from '../lib/tracegrid/source-retrieval/direct';
import { FILE_LIMIT } from '../lib/tracegrid/intake/source-extraction';
const url='https://news.example.org/story';
const body='<html><head><title>Transit report</title><meta property="og:type" content="article"/></head><body><main><p>'+ 'The transit agency reported alternate routes during maintenance in Seattle. '.repeat(4) + '</p></main></body></html>';
const resolve=async()=>({address:'93.184.216.34',family:4});
test('direct GET returns actual readable body, original/final URL and no HEAD prerequisite',async()=>{
 const methods:string[]=[];const replacement=mock.method(https,'get',(_url:any,options:any,callback:any)=>{methods.push('GET');assert.deepEqual(options.ALPNProtocols,['http/1.1']);assert.equal(options.agent,false);options.lookup('ignored',{},(error:any,address:any)=>{assert.equal(error,null);assert.equal(address,'93.184.216.34');});const stream=new IncomingMessage(new Socket());stream.statusCode=200;stream.headers={'content-type':'text/html'};const request=new EventEmitter();Object.assign(request,{destroy(){}});queueMicrotask(()=>{callback(stream);stream.push(body);stream.push(null);});return request as any;});
 try{const source=await retrievePublicSource(url,{resolve});assert.equal(source.url,url);assert.equal(source.resolvedUrl,url);assert(source.text.includes('alternate routes'));assert.deepEqual(methods,['GET']);}finally{replacement.mock.restore();}
});
test('actual IncomingMessage wire/decompressed limits remain 413 despite synchronous aborted on destroy',async()=>{
 for(const compressed of [false,true]){
 const replacement=mock.method(https,'get',(_url:any,_options:any,callback:any)=>{const stream=new IncomingMessage(new Socket());stream.statusCode=200;stream.headers={'content-type':'text/plain',...(compressed?{'content-encoding':'gzip'}:{})};const request=new EventEmitter();Object.assign(request,{destroy(){}});queueMicrotask(()=>{callback(stream);stream.push(compressed?gzipSync(Buffer.alloc(FILE_LIMIT+1,65)):Buffer.alloc(FILE_LIMIT+1,65));stream.complete=true;stream.push(null);});return request as any;});
 try{await assert.rejects(()=>requestPublicPage(new URL(url),{address:'93.184.216.34',family:4},AbortSignal.timeout(5000)),(e:any)=>e.status===413&&!(e instanceof RecoverableSourceError));}finally{replacement.mock.restore();}
 }
});
test('unsafe redirects, unsupported types, oversized text and bytes are terminal; restrictions and shells are recoverable',async()=>{
 for(const value of ['https://127.0.0.1/','https://user:pass@example.org/','https://example.org/?access_token=secret'])await assert.rejects(()=>retrievePublicSource(value,{resolve,request:async()=>{throw Error('must not dispatch');}}));
 await assert.rejects(()=>retrievePublicSource(url,{resolve,request:async()=>({status:302,headers:{location:'https://127.0.0.1/'},body:Buffer.alloc(0)})}),{code:'destination_blocked'});
 for(const response of [{status:200,headers:{'content-type':'image/png'},body:Buffer.from('image')},{status:200,headers:{'content-type':'text/plain'},body:Buffer.alloc(FILE_LIMIT+1)},{status:200,headers:{'content-type':'text/html'},body:Buffer.from(body.replace('</main>','x'.repeat(60001)+'</main>'))}])await assert.rejects(()=>retrievePublicSource(url,{resolve,request:async()=>response}),(e:any)=>!(e instanceof RecoverableSourceError));
 for(const response of [{status:403,headers:{},body:Buffer.alloc(0)},{status:200,headers:{'content-type':'text/html'},body:Buffer.from('<html><head><title>Article</title></head><body></body></html>')}])await assert.rejects(()=>retrievePublicSource(url,{resolve,request:async()=>response}),RecoverableSourceError);
});
