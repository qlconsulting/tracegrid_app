import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mcpBrowserOAuth, type BrowserOAuthProviderId } from '../mcp-oauth-providers';
import { RuntimeFailure, type Connection, type Identity } from './contracts';
import { requireAdministrator } from './engine';
import { createMcpTokenCipher, normalizeAccessToken } from './mcp-token';
import { assertSameOriginBrowserRequest } from './request-policy';
import { createSafeTransport } from './network';
import { safeFailure } from './sanitize';
const COOKIE='tracegrid_mcp_oauth',CALLBACK='/api/mcp-oauth/callback',MAX_AGE=900;
type Flow={state:string;verifier:string;providerId:BrowserOAuthProviderId;connectionId:string;revision:number;subject:string;session:string|null;clientId:string;redirectUri:string;createdAt:number};
type Json=Record<string,unknown>;
export type OAuthDependencies={identity(request:Request):Promise<Identity>;install(id:BrowserOAuthProviderId,actor:Identity):Promise<Connection>;connection(id:string):Promise<Connection|null>;saveToken(connection:Connection,token:string,request:Request):Promise<void>;check(id:string,request:Request):Promise<unknown>;readKey():string|undefined;fetch?:typeof fetch;now?:()=>number};
const bad=(message:string,status=400)=>new RuntimeFailure(status===403?'permission_denied':'authentication_required',message,status);
function browserOrigin(request:Request){
 const header=request.headers.get('origin'),host=request.headers.get('x-forwarded-host')??request.headers.get('host'),protocol=request.headers.get('x-forwarded-proto')??new URL(request.url).protocol.replace(':','');
 const url=new URL(header??(host?`${protocol}://${host}`:new URL(request.url).origin));
 if(url.username||url.password||url.search||url.hash||(header&&url.pathname!=='/')||(url.protocol!=='https:'&&!(process.env.NODE_ENV!=='production'&&['localhost','127.0.0.1'].includes(url.hostname))))throw bad('Use the TraceGrid app origin for authorization.');
 if(header&&host&&url.host!==new URL(`${protocol}://${host}`).host)throw bad('Authorization must start on this app origin.',403);
 return url.origin;
}
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
const cookie=(value:string,clear=false)=>`${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${clear?0:MAX_AGE}`;
const equal=(a:string,b:string)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
/** Authorization codes and PKCE secrets only go to reviewed, pinned provider endpoints. */
export function createMcpBrowserOAuth(deps:OAuthDependencies){
 const cipher=createMcpTokenCipher(deps.readKey),now=deps.now??Date.now;
 const envelope={kind:'oauth' as const,alias:'tracegrid-browser-oauth-v1',audience:'https://tracegrid.invalid/mcp-oauth'};
 async function jsonRequest(url:string,init:RequestInit={}):Promise<Json>{
  const network=deps.fetch?null:createSafeTransport(url,[new URL(url).origin],{},15000);
  try{const response=await(deps.fetch??network!.fetch)(url,{...init,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000)});
   if(!response.ok){const registration=url.endsWith('/register'),stage=registration?'client registration':url.endsWith('/token')?'token exchange':'metadata discovery';const problem=registration?await response.text().then(text=>{try{return JSON.parse(text);}catch{return {error_description:text.match(/<title>([^<]+)<\/title>/i)?.[1]??'Registration response was not JSON.'};}}).catch(()=>null):null;const detail=typeof problem?.error_description==='string'?` ${problem.error_description.slice(0,300).replace(/[\r\n]/g,' ')}`:'';throw bad(`The provider rejected OAuth ${stage} (HTTP ${response.status}).${detail} Return to Admin and reconnect.`,502);}
   const text=await response.text();if(text.length>64000)throw bad('The provider OAuth response exceeded its size limit.',502);
   let data:unknown;try{data=JSON.parse(text);}catch{throw bad('The provider did not return an OAuth response.',502);}
   if(!data||typeof data!=='object'||Array.isArray(data))throw bad('The provider returned an invalid OAuth response.',502);return data as Json;
  }finally{await network?.close();}
 }
 const failure=(error:unknown)=>Response.json({error:safeFailure(error instanceof RuntimeFailure?error:bad('OAuth authorization could not be completed. Return to Admin and reconnect.',502))},{status:error instanceof RuntimeFailure?error.status:502,headers});
 return {
  async start(request:Request){try{
   assertSameOriginBrowserRequest(request);const actor=await deps.identity(request);requireAdministrator(actor);
   const raw=await request.text();if(raw.length>300)throw bad('Choose one supported OAuth provider.');
   let input:Json;try{input=JSON.parse(raw);}catch{throw bad('Choose one supported OAuth provider.');}
   if(!input||typeof input!=='object'||Object.keys(input).length!==1||typeof input.providerId!=='string')throw bad('Choose one supported OAuth provider.');
   const config=mcpBrowserOAuth(input.providerId);if(!config)throw bad('This provider does not have a reviewed browser OAuth flow.');
   const providerId=input.providerId as BrowserOAuthProviderId,redirectUri=browserOrigin(request)+CALLBACK;
   cipher.seal('storage-check',envelope.alias,envelope.audience);
   const metadata=await jsonRequest(config.metadata);
   if(metadata.issuer!==config.issuer||metadata.authorization_endpoint!==config.authorization||metadata.token_endpoint!==config.token||metadata.registration_endpoint!==config.registration||!Array.isArray(metadata.code_challenge_methods_supported)||!metadata.code_challenge_methods_supported.includes('S256')||!Array.isArray(metadata.token_endpoint_auth_methods_supported)||!metadata.token_endpoint_auth_methods_supported.includes('none'))throw bad('The provider OAuth contract changed. Its endpoints and PKCE support need review.',409);
   const client=await jsonRequest(config.registration,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client_name:'TraceGrid',redirect_uris:[redirectUri],grant_types:config.registrationGrants,response_types:['code'],token_endpoint_auth_method:'none'})});
   if(typeof client.client_id!=='string'||!client.client_id||client.client_id.length>500||(client.token_endpoint_auth_method&&client.token_endpoint_auth_method!=='none')||!Array.isArray(client.redirect_uris)||client.redirect_uris.length!==1||client.redirect_uris[0]!==redirectUri)throw bad('The provider did not register the requested public OAuth client.',502);
   const connection=await deps.install(providerId,actor);
   if(connection.endpoint!==config.endpoint||connection.providerId!==providerId||connection.kind!=='mcp')throw bad('The saved connection no longer matches this OAuth provider.',409);
   const flow:Flow={state:randomBytes(32).toString('base64url'),verifier:randomBytes(48).toString('base64url'),providerId,connectionId:connection.id,revision:connection.revision,subject:actor.subject,session:actor.workspaceSessionId??null,clientId:client.client_id,redirectUri,createdAt:now()};
   const sealed=cipher.seal(Buffer.from(JSON.stringify(flow)).toString('base64url'),envelope.alias,envelope.audience).encryptedToken!;
   if(sealed.length>3700)throw bad('The provider OAuth client cannot fit the secure browser session.',502);
   const url=new URL(config.authorization);for(const[k,v]of Object.entries({response_type:'code',client_id:flow.clientId,redirect_uri:redirectUri,state:flow.state,code_challenge:createHash('sha256').update(flow.verifier).digest('base64url'),code_challenge_method:'S256',resource:config.resource,...(config.scopes.length?{scope:config.scopes.join(' ')}:{})}))url.searchParams.set(k,v);
   return Response.json({authorizationUrl:url.href},{headers:{...headers,'Set-Cookie':cookie(sealed)}});
  }catch(error){return failure(error);}},
  async callback(request:Request){let matched=false;try{
   const actor=await deps.identity(request);requireAdministrator(actor);
   const saved=(request.headers.get('cookie')??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(`${COOKIE}=`));
   if(saved.length!==1||saved[0].length>3800)throw bad('The OAuth browser session is missing. Start authorization again.');
   let flow:Flow;try{flow=JSON.parse(Buffer.from(cipher.open({...envelope,encryptedToken:saved[0].slice(COOKIE.length+1)}),'base64url').toString('utf8'));}catch{throw bad('The OAuth browser session is invalid. Start authorization again.');}
   const url=new URL(request.url),state=url.searchParams.get('state');
   if(!state||url.searchParams.getAll('state').length!==1||typeof flow.state!=='string'||!equal(state,flow.state)||flow.subject!==actor.subject||flow.session!==(actor.workspaceSessionId??null)||flow.redirectUri!==browserOrigin(request)+CALLBACK||!Number.isFinite(flow.createdAt)||now()<flow.createdAt||now()-flow.createdAt>MAX_AGE*1000)throw bad('Authorization does not match this administrator session or has expired.',403);
   matched=true;const config=mcpBrowserOAuth(flow.providerId);if(!config)throw bad('The OAuth provider is no longer supported.',409);
   if(url.searchParams.has('error'))return new Response(null,{status:303,headers:{...headers,'Set-Cookie':cookie('',true),Location:`/mcp/authorize?providerId=${flow.providerId}&result=cancelled`}});
   const code=url.searchParams.get('code');if(!code||code.length>4096||url.searchParams.getAll('code').length!==1)throw bad('The provider did not supply one authorization code.');
   const connection=await deps.connection(flow.connectionId);
   if(!connection||connection.revision!==flow.revision||connection.endpoint!==config.endpoint||connection.providerId!==flow.providerId)throw bad('The connection changed during sign-in. Start authorization again.',409);
   const tokens=await jsonRequest(config.token,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,client_id:flow.clientId,redirect_uri:flow.redirectUri,code_verifier:flow.verifier,resource:config.resource}).toString()});
   if(typeof tokens.access_token!=='string'||typeof tokens.token_type!=='string'||tokens.token_type.toLowerCase()!=='bearer')throw bad('The provider did not issue a usable OAuth bearer token.',502);
   const token=normalizeAccessToken(tokens.access_token),currentActor=await deps.identity(request);requireAdministrator(currentActor);
   const current=await deps.connection(flow.connectionId);
   if(currentActor.subject!==flow.subject||(currentActor.workspaceSessionId??null)!==flow.session||!current||current.revision!==flow.revision||current.endpoint!==config.endpoint||current.providerId!==flow.providerId)throw bad('The administrator session or connection changed during authorization.',409);
   await deps.saveToken(current,token,request);
   let result='authorized';try{await deps.check(current.id,request);result='connected';}catch{/* Save survives a failed discovery check; Admin can test explicitly. */}
   return new Response(null,{status:303,headers:{...headers,'Set-Cookie':cookie('',true),Location:`/mcp/authorize?providerId=${flow.providerId}&result=${result}`}});
  }catch(error){const response=failure(error);if(matched)response.headers.set('Set-Cookie',cookie('',true));return response;}},
 };
}
