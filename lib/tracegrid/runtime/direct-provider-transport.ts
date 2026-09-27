import { providerDefinition, directProviderAuth } from '../provider-catalog';
import { RuntimeFailure, type Connection } from './contracts';
import { createSafeTransport, type SafeTransport } from './network';
import { reviewedMcpMessage, rtrvrAgentBody, SITEBEACON_AUDIT_PATH, validCustomJsRequest, validPaperguideRequest, validRivalAdsRequest, validSiteBeaconRequest } from './provider-request-contracts';

/** Select the explicitly mapped app grant without changing the saved connection or its revision. */
export function directProviderConnection(connection: Connection): Connection {
 const credential=connection.credential;
 if(credential.kind!=='oauth'||!directProviderAuth(connection.providerId??''))return connection;
 const provider=providerDefinition(connection.providerId??'');
 if(!provider||provider.kind!=='mcp'||connection.kind!=='mcp'||provider.endpoint!==connection.endpoint||credential.alias!==connection.id||credential.audience!==connection.endpoint)throw new RuntimeFailure('destination_blocked','The direct provider must match its registered endpoint and credential.',400);
 return {...connection,credential:{kind:'worker',provider:provider.id,alias:connection.id,audience:connection.endpoint}};
}

/** Every keyed provider dispatches from TraceGrid with its granted secret and only its reviewed operations. */
export function createDirectProviderTransport(connection:Connection,headers:Record<string,string>,allowedOrigins:readonly string[],networkFactory= createSafeTransport):SafeTransport {
 const credential=connection.credential;
 if(credential.kind!=='worker')throw new RuntimeFailure('authentication_required','A registered provider credential is required.',401);
 const provider=providerDefinition(credential.provider),auth=directProviderAuth(credential.provider);
 if(!provider||!auth||provider.endpoint!==connection.endpoint||provider.kind!==connection.kind||credential.audience!==connection.endpoint||credential.alias!==connection.id||connection.providerId!==provider.id)throw new RuntimeFailure('destination_blocked','The direct provider must match its registered endpoint and credential.',400);
 const headerValue=new Headers(headers).get(auth.header);
 if(!headerValue||/[\r\n]/.test(headerValue))throw new RuntimeFailure('authentication_required','The app-granted provider credential is unavailable.',401);
 const key=auth.header==='Authorization'?headerValue.replace(/^Bearer /,''):headerValue;
 const network=networkFactory(provider.endpoint,allowedOrigins,{[auth.header]:headerValue},30000);
 return {close:network.close,fetch:async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:String(input));
  if(url.origin!==new URL(provider.endpoint).origin||url.username||url.password||url.hash||url.href.includes(key))throw new RuntimeFailure('destination_blocked','The provider destination cannot change or contain credentials.',400);
  const method=(init?.method??(input instanceof Request?input.method:'GET')).toUpperCase();
  if(init?.body!==undefined&&init.body!==null&&typeof init.body!=='string')throw new RuntimeFailure('invalid_arguments','Provider requests require JSON text.',400);
  if(input instanceof Request&&input.body&&init?.body===undefined)throw new RuntimeFailure('invalid_arguments','Supply reviewed JSON text explicitly.',400);
  let body=typeof init?.body==='string'?init.body:undefined;
  if(body?.includes(key)||decodeURIComponent(url.href).includes(key))throw new RuntimeFailure('invalid_arguments','Provider credentials cannot appear in request arguments.',400);
  if(body&&Buffer.byteLength(body)>40000)throw new RuntimeFailure('invalid_arguments','The provider request exceeds its size limit.',413);
  if(provider.kind==='mcp'){
   if(url.pathname!==new URL(provider.endpoint).pathname||url.search||!['GET','POST','DELETE'].includes(method))throw new RuntimeFailure('destination_blocked','Use the registered MCP endpoint and protocol methods.',400);
   if(!reviewedMcpMessage(method,body))throw new RuntimeFailure('invalid_arguments','Send one reviewed MCP protocol message.',400);
  }else if(provider.id.startsWith('customjs-')){
   if(url.pathname==='/scraper'||!validCustomJsRequest(provider.id,url,method,body,key))throw new RuntimeFailure('invalid_arguments','The CustomJS request does not match its reviewed operation contract.',400);
  }else if(provider.id==='paperguide-api'){
   if(!validPaperguideRequest(url,method,body))throw new RuntimeFailure('destination_blocked','Use a reviewed Paperguide API operation.',400);
  }else if(provider.id==='rival-ads-api'){
   if(!validRivalAdsRequest(url,method,body))throw new RuntimeFailure('invalid_arguments','The Rival Ads request does not match its reviewed operation contract.',400);
  }else if(provider.id==='sitebeacon-api'){
   if(url.pathname===SITEBEACON_AUDIT_PATH)throw new RuntimeFailure('tool_unavailable','SiteBeacon website audits run for about three minutes, longer than a TraceGrid request allows, and are not enabled.',409);
   if(!validSiteBeaconRequest(url,method,body))throw new RuntimeFailure('invalid_arguments','The SiteBeacon request does not match its reviewed operation contract.',400);
  }else if(provider.id==='rtrvr-api'){
   const shaped=rtrvrAgentBody(url,method,body);
   if(!shaped)throw new RuntimeFailure('invalid_arguments','The rtrvr agent request does not match its reviewed operation contract.',400);
   body=shaped;
  }
  const forwarded=new Headers();const incoming=new Headers(init?.headers??(input instanceof Request?input.headers:undefined));
  for(const name of ['accept','content-type','mcp-session-id','mcp-protocol-version','last-event-id']){const value=incoming.get(name);if(value)forwarded.set(name,value);}
  try{return await network.fetch(url,{...init,method,headers:forwarded,body,redirect:'manual'});}catch(error){if(error instanceof RuntimeFailure)throw error;throw new RuntimeFailure('provider_error','The direct provider request could not be confirmed. No retry was made.',502);}
 }};
}
