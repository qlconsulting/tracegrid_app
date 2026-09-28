import 'server-only';
import type { Connection, JsonObject, ToolDefinition } from '../runtime/contracts';
import { digest, validateArguments } from '../runtime/validation';
import { publicSourceUrl } from './url';
import type { SourceProvider } from './contracts';
export const publicReaderEndpoints: Record<SourceProvider, string> = {rtrvr:'https://mcp.rtrvr.ai/',notte:'https://api.notte.cc/mcp/',search1api:'https://mcp.search1api.com/mcp',customjs:'https://mcp.customjs.space/customjs/mcp'};
// Reviewed contracts only. Discovery never grants a global read classification.
// The proxy-capable schema requires mode:none; no saved account proxy inheritance.
const contracts = {
 rtrvr:{tool:'cloud_scrape',schemas:['dee064858718c371c68b3c7a65667f41e8e4d07050ab0f4d5742900634226132','9503eabf1e915b9665bfeac5ff3d28549b53aa70cd7fe30118e66803cfde6eb6','5a3ea5587aeda0cffa3f781df7dae84eafb0b441c2122cf125e2f76c231c148e']},
 search1api:{tool:'crawl',schemas:['90bd2790d9f544309652f6650dffefa4e7f5620ce9b9bd853e10f53471cce270']},
 customjs:{tool:'customjs_scrape_html',schemas:['2dde1ce86d85b9e13d39fbfb1e49cea09756fe15625ce53b599e4e923067bc55']},
} as const;
export function singlePageArguments(url:string):JsonObject{return {urls:[publicSourceUrl(url).href],timeoutMs:20000,settings:{proxyConfig:{mode:'none'},extractionConfig:{onlyTextContent:true}},response:{inlineOutputMaxBytes:300000}};}
export function reviewedReaderArguments(provider:SourceProvider,tool:ToolDefinition,url:string):JsonObject|null{
 if(!(provider in contracts)||tool.remoteName!==contracts[provider as keyof typeof contracts].tool)return null;
 try{const address=publicSourceUrl(url).href;const args=provider==='rtrvr'?singlePageArguments(address):provider==='customjs'?{url:address,commands:[]}:{url:address};validateArguments(tool.inputSchema,args);return args;}catch{return null;}
}
/** This exception is restricted to source-intake tasks and exact public reads. */
export function reviewedPublicPageRead(connection:Connection,tool:ToolDefinition,args:JsonObject):boolean{
 const provider=Object.keys(contracts).find(id=>connection.providerId===`${id}-mcp`) as keyof typeof contracts|undefined;
 if(!provider||tool.effect!=='unknown'||tool.source!=='mcp-discovery'||connection.kind!=='mcp'||connection.transport!=='streamable-http'||connection.endpoint!==publicReaderEndpoints[provider]||tool.connectionId!==connection.id||tool.connectionRevision!==connection.revision||!(contracts[provider].schemas as readonly string[]).includes(tool.schemaDigest)||digest(tool.inputSchema)!==tool.schemaDigest)return false;
 try{const url=provider==='rtrvr'&&Array.isArray(args.urls)&&args.urls.length===1?args.urls[0]:args.url;if(typeof url!=='string')return false;const expected=reviewedReaderArguments(provider,tool,url);return expected!==null&&digest(args)===digest(expected);}catch{return false;}
}
