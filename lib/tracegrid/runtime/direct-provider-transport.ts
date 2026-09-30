import { WORLD_MONITOR_ACCOUNT_RESOURCE } from '../worldmonitor-provider';
import { publicSourceUrl, resolvePublicSource } from '../source-retrieval/url';
import { pacedArxivRead } from './arxiv-pacing';
import { providerDefinition, directProviderAuth, directProvider } from '../provider-catalog';
import { RuntimeFailure, type Connection } from './contracts';
import { createSafeTransport, type SafeTransport } from './network';
import { boundedBrowserTask, validDirectApiRequest } from './direct-provider-policy';
import { SITEBEACON_AUDIT_PATH } from '../sitebeacon-contracts';

/** Select the explicitly mapped app grant without changing the saved connection or its revision. */
export function directProviderConnection(connection: Connection): Connection {
 const credential=connection.credential;
 if(credential.kind!=='oauth'||credential.encryptedToken||!directProvider(connection.providerId??''))return connection;
 const provider=providerDefinition(connection.providerId??'');
 if(!provider||provider.kind!=='mcp'||connection.kind!=='mcp'||provider.endpoint!==connection.endpoint||credential.alias!==connection.id||credential.audience!==connection.endpoint)throw new RuntimeFailure('destination_blocked','The direct provider must match its registered endpoint and credential.',400);
 return {...connection,credential:{kind:'worker',provider:provider.id,alias:connection.id,audience:connection.endpoint}};
}

/** Every keyed provider dispatches from TraceGrid with its granted secret and only its reviewed operations. */
export function createDirectProviderTransport(connection:Connection,headers:Record<string,string>,allowedOrigins:readonly string[],networkFactory= createSafeTransport):SafeTransport {
 const credential=connection.credential;
 if(credential.kind!=='worker')throw new RuntimeFailure('authentication_required','A registered provider credential is required.',401);
 const provider=providerDefinition(credential.provider),auth=directProviderAuth(credential.provider);
 if(!provider||!directProvider(credential.provider)||provider.endpoint!==connection.endpoint||provider.kind!==connection.kind||credential.audience!==connection.endpoint||credential.alias!==connection.id||connection.providerId!==provider.id)throw new RuntimeFailure('destination_blocked','The direct provider must match its registered endpoint and credential.',400);
 // Keyless servers and optional keys that are not granted send no credential header.
 const headerValue=auth?new Headers(headers).get(auth.header):null;
 if((auth&&!auth.optional&&!headerValue)||(headerValue&&/[\r\n]/.test(headerValue)))throw new RuntimeFailure('authentication_required','The app-granted provider credential is unavailable.',401);
 const key=auth&&headerValue?auth.header==='Authorization'?provider.id==='fuse-api'?Buffer.from(headerValue.replace(/^Basic /,''),'base64').toString('utf8').replace(/:$/,''):headerValue.replace(/^Bearer /,''):headerValue:'';
 const springer=provider.id==='springer-meta-api'||provider.id==='springer-openaccess-api';
 const mcpQueryAuth=provider.id==='brightdata-mcp'||provider.id==='connectsafely-mcp'?{provider:provider.id,key}:undefined;
 const network=networkFactory(provider.endpoint,allowedOrigins,!springer&&!mcpQueryAuth&&auth&&headerValue?{[auth.header]:headerValue}:{},30000,springer?{springerApiKey:key}:mcpQueryAuth?{mcpQueryAuth}:{});
 return {close:network.close,fetch:async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:String(input));
  if(url.origin!==new URL(provider.endpoint).origin||url.username||url.password||url.hash||(key&&url.href.includes(key)))throw new RuntimeFailure('destination_blocked','The provider destination cannot change or contain credentials.',400);
  const method=(init?.method??(input instanceof Request?input.method:'GET')).toUpperCase();
  if(init?.body!==undefined&&init.body!==null&&typeof init.body!=='string')throw new RuntimeFailure('invalid_arguments','Provider requests require JSON text.',400);
  if(input instanceof Request&&input.body&&init?.body===undefined)throw new RuntimeFailure('invalid_arguments','Supply reviewed JSON text explicitly.',400);
  let body=typeof init?.body==='string'?init.body:undefined;
  if(key&&(body?.includes(key)||decodeURIComponent(url.href).includes(key)))throw new RuntimeFailure('invalid_arguments','Provider credentials cannot appear in request arguments.',400);
  if(body&&Buffer.byteLength(body)>40000)throw new RuntimeFailure('invalid_arguments','The provider request exceeds its size limit.',413);
  if(provider.kind==='mcp'){
   if(url.pathname!==new URL(provider.endpoint).pathname||url.search||!['GET','POST','DELETE'].includes(method))throw new RuntimeFailure('destination_blocked','Use the registered MCP endpoint and protocol methods.',400);
   if(method==='POST'){
    let rpc;try{rpc=JSON.parse(body??'');}catch{throw new RuntimeFailure('invalid_arguments','Send a valid MCP protocol request.',400);}
    // A reply to a server-initiated request, such as a ping, carries an id and a result or error and no method.
    const reply=rpc&&typeof rpc==='object'&&!Array.isArray(rpc)&&rpc.jsonrpc==='2.0'&&rpc.method===undefined&&'id' in rpc&&('result' in rpc||'error' in rpc);
    // The administrator check may read this one quota-free account resource; no arbitrary resource passthrough.
    const accountProbe=provider.id==='worldmonitor'&&rpc?.method==='resources/read'&&rpc.params?.uri===WORLD_MONITOR_ACCOUNT_RESOURCE&&Object.keys(rpc.params).length===1;
    if(!reply&&(rpc?.jsonrpc!=='2.0'||(!accountProbe&&!['initialize','notifications/initialized','tools/list','tools/call','ping','notifications/cancelled'].includes(rpc.method))))throw new RuntimeFailure('invalid_arguments','Use a reviewed MCP protocol operation.',400);
    const args=rpc?.method==='tools/call'?rpc.params?.arguments:undefined;
    if(provider.id==='keenable-mcp'&&rpc?.method==='tools/call'&&rpc.params?.name==='fetch_page_content')await resolvePublicSource(publicSourceUrl(String(args?.url)));
    if(args&&typeof args==='object'&&provider.blockedArguments?.some(name=>Object.hasOwn(args,name)))throw new RuntimeFailure('invalid_arguments','This provider argument could redirect the request or its credential and is refused.',400);
   }else if(body)throw new RuntimeFailure('invalid_arguments','This protocol method does not accept a body.',400);
  }else {
   if(provider.id==='sitebeacon-api'&&url.pathname===SITEBEACON_AUDIT_PATH)throw new RuntimeFailure('tool_unavailable','SiteBeacon website audits run for about three minutes, longer than a TraceGrid request allows, and are not enabled.',409);
   if(!validDirectApiRequest(provider.id,url,method,body))throw new RuntimeFailure('invalid_arguments','The request does not match its reviewed provider operation contract.',400);
   if(provider.id==='keenable-api'&&url.pathname==='/v1/fetch')await resolvePublicSource(publicSourceUrl(url.searchParams.get('url')??''));
   if(provider.id==='rtrvr-api'&&body)body=boundedBrowserTask(body);
  }
  const forwarded=new Headers();const incoming=new Headers(init?.headers??(input instanceof Request?input.headers:undefined));
  for(const name of ['accept','content-type','mcp-session-id','mcp-protocol-version','last-event-id']){const value=incoming.get(name);if(value)forwarded.set(name,value);}
  try{const request=()=>network.fetch(url,{...init,method,headers:forwarded,body,redirect:'manual'});return await (provider.id==='arxiv-api'?pacedArxivRead(request,init?.signal??undefined):request());}catch(error){if(error instanceof RuntimeFailure)throw error;throw new RuntimeFailure('timeout','The direct provider request could not be confirmed. Its outcome may be unknown; no retry was made.',504);}
 }};
}
