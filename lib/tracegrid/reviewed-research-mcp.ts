import { EQUIBLES_SCHEMAS, EQUIBLES_ACCOUNT_TOOLS, EQUIBLES_ENDPOINT, assertEquiblesArguments } from './equibles-provider';
import { WORLD_MONITOR_SCHEMAS, WORLD_MONITOR_ON_DEMAND, WORLD_MONITOR_ENDPOINT, assertWorldMonitorArguments } from './worldmonitor-provider';
import legis from './provider-contracts/legis-mcp.json';
import { RuntimeFailure, type Connection, type JsonObject, type ToolDefinition } from './runtime/contracts';
import { compileInputContract, digest } from './runtime/validation';
import { publicSourceUrl, resolvePublicSource } from './source-retrieval/url';
const object=(properties:JsonObject,required:string[]=[]):JsonObject=>({type:'object',properties,required,additionalProperties:false});
const text=(maxLength=1000):JsonObject=>({type:'string',minLength:1,maxLength});
const integer=(minimum:number,maximum:number):JsonObject=>({type:'integer',minimum,maximum});
const flag:JsonObject={type:'boolean'},url:JsonObject={...text(2000),format:'uri'};
const enumeration=(values:readonly string[]):JsonObject=>({type:'string',enum:values});
const strings:JsonObject={type:'array',items:text(150),minItems:1,maxItems:25},ids:JsonObject={type:'array',items:text(200),minItems:1,maxItems:25};
const crawlSchemas:Record<string,JsonObject>={
 crawl:object({url,user_agent:text(200),device:enumeration(['desktop','mobile','tablet']),country:text(2),ajax_wait:integer(0,10000),page_wait:integer(0,10000),screenshot:flag,store:{const:false}},['url']),
 crawl_markdown:object({url,user_agent:text(200),device:enumeration(['desktop','mobile','tablet']),store:{const:false}},['url']),
 crawl_screenshot:object({url,device:enumeration(['desktop','mobile','tablet']),page_wait:integer(0,10000),mode:enumeration(['fullpage','viewport']),width:integer(1,3840),height:integer(1,2160),store:{const:false}},['url']),
 storage_get:{...object({rid:text(200),url,as:enumeration(['json','html','markdown']),use_js_token:flag}),oneOf:[{required:['rid'],not:{required:['url']}},{required:['url'],not:{required:['rid']}}]},
 storage_bulk_get:object({rids:ids,auto_delete:{const:false},as:enumeration(['metadata_only','json','html','markdown']),use_js_token:flag},['rids']),
 storage_list:object({limit:integer(1,50),scroll:flag,scroll_id:text(1000),scroll_order:enumeration(['asc','desc']),use_js_token:flag},['limit']),storage_count:object({use_js_token:flag}),
};
const peopFlags:JsonObject={reveal_emails:flag,reveal_phones:flag,filter_out_no_emails:flag,filter_out_no_phones:flag,filter_out_no_phones_or_emails:flag,high_freshness:{const:false},short_response:{const:true},free:{const:false}};
const pearchSchemas:Record<string,JsonObject>={
 search_people:{...object({query:text(2000),search_type:enumeration(['superfast','fast']),limit:integer(1,25),offset:integer(0,975),thread_id:text(200),insights:flag,insights_items:{type:'array',items:enumeration(['overall_summary','short_quotes','rationale','short_rationale']),minItems:1,maxItems:4},profile_scoring:flag,strict_filters:flag,fill_with_low_confidence_results:{const:false},time_budget:integer(1,10),omit_fields:strings,docid_blacklist:ids,docid_whitelist:ids,...peopFlags},['limit','search_type','time_budget','high_freshness','fill_with_low_confidence_results']),anyOf:[{required:['query']},{required:['thread_id']}]},
 search_company_leads:{...object({company_query:text(2000),lead_query:text(2000),limit:integer(1,10),leads_limit:integer(1,5),company_high_freshness:{const:false},omit_fields:strings,thread_id:text(200),...peopFlags},['limit','leads_limit','high_freshness','company_high_freshness']),anyOf:[{required:['company_query']},{required:['thread_id']}]},
 get_profile:{...object({docid:text(200),uuid:text(200),email:{...text(320),format:'email'},reveal_emails:flag,reveal_phones:flag,high_freshness:{const:false},with_profile:flag,github_enrich:{const:false},short_response:{const:true}},['high_freshness']),anyOf:[{required:['docid']},{required:['uuid']},{required:['email']}]},get_user_info:object({}),
};
const govinfoSchemas:Record<string,JsonObject>={describePackageOrGranule:object({accessId:text(200)},['accessId']),searchGovInfo:object({userQuery:text(4000),pageSize:enumeration(Array.from({length:50},(_,i)=>String(i+1))),offsetMark:text(4000),sortField:enumeration(['relevancy','dateIssued','dateIngested','lastModified']),sortOrder:enumeration(['asc','desc']),startDate:{type:'string',format:'date'},endDate:{type:'string',format:'date'},timePhrase:enumeration(['today','yesterday','this week','last week','this month','last month'])},['userQuery'])};
const newsRegion=enumeration(['india','united-states','united-kingdom','japan','international']);
const newsLanguage:JsonObject={...text(35),pattern:'^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,3}$'};
const newsSchemas:Record<string,JsonObject>={
 get_news_headlines:object({region:enumeration(['india','united-states','united-kingdom','japan','australia','canada','germany','international']),language:newsLanguage},['region']),
 search_news:object({search_string:text(2000),search_type:enumeration(['hybrid','sparse','vector','exact','auto']),region:newsRegion,language:newsLanguage,last_n_hours:{anyOf:[integer(1,720),{type:'null'}]},enable_decay:flag,top_k:integer(1,25)},['search_string','region','top_k']),
 get_related_news:{...object({by_id:{anyOf:[text(200),{type:'null'}]},by_category:{anyOf:[text(100),{type:'null'}]},region:newsRegion,language:newsLanguage,top_k:integer(1,25)},['region','top_k']),anyOf:[{required:['by_id'],properties:{by_id:text(200)}},{required:['by_category'],properties:{by_category:text(100)}}]},
 get_news_by_category:object({predefined_category:enumeration(['Technology','Business','Entertainment','Sports','World']),region:newsRegion,language:newsLanguage,top_k:integer(1,25)},['predefined_category','region','top_k']),
};
export const RESEARCH_MCP_SCHEMAS:Record<string,Record<string,JsonObject>>={'equibles-mcp':EQUIBLES_SCHEMAS,worldmonitor:WORLD_MONITOR_SCHEMAS,'crawlbase-mcp':crawlSchemas,'pearch-mcp':pearchSchemas,'govinfo-mcp':govinfoSchemas,legismcp:legis as Record<string,JsonObject>,newzai:newsSchemas};
const endpoints:Record<string,string>={'equibles-mcp':EQUIBLES_ENDPOINT,worldmonitor:WORLD_MONITOR_ENDPOINT,'crawlbase-mcp':'https://mcp.crawlbase.com/mcp','pearch-mcp':'https://mcp.pearch.ai/mcp','govinfo-mcp':'https://api.govinfo.gov/mcp',legismcp:'https://mcp.legismcp.com/mcp',newzai:'https://api.newzai.ai/mcp/','reap-mcp':'https://mcp.reap.video/mcp'};
export function reviewedResearchProvider(connection:Pick<Connection,'providerId'|'endpoint'>):string|undefined{return Object.keys(endpoints).find(id=>connection.providerId===id||connection.endpoint===endpoints[id]);}
export function fixedResearchEffect(connection:Connection,tool:ToolDefinition):ToolDefinition['effect']|undefined{const provider=reviewedResearchProvider(connection);if(!provider||!RESEARCH_MCP_SCHEMAS[provider]?.[tool.remoteName])return undefined;return provider==='worldmonitor'&&WORLD_MONITOR_ON_DEMAND.includes(tool.remoteName)||provider==='pearch-mcp'&&tool.remoteName!=='get_user_info'?'unknown':'read';}
export function constrainResearchTool(connection:Connection,tool:ToolDefinition):ToolDefinition{
 const provider=reviewedResearchProvider(connection),schemas=provider?RESEARCH_MCP_SCHEMAS[provider]:undefined;if(!schemas)return tool;const boundary=schemas[tool.remoteName];if(!boundary)return {...tool,available:false};
 const upstream=tool.inputSchema,inputSchema:JsonObject={...(upstream.$schema?{$schema:upstream.$schema}:{}),type:'object',properties:boundary.properties,required:boundary.required??[],allOf:[upstream,boundary]};
 let available=tool.available;try{compileInputContract(inputSchema);}catch{available=false;}
 const diagnostic=provider==='pearch-mcp'&&tool.remoteName==='get_user_info'||provider==='crawlbase-mcp'&&tool.remoteName==='storage_count';
 const accountOnly=provider==='equibles-mcp'&&EQUIBLES_ACCOUNT_TOOLS.has(tool.remoteName);
 return {...tool,inputSchema,schemaDigest:digest(inputSchema),effect:fixedResearchEffect(connection,tool)!,available,approvedForHarmlessTest:diagnostic,...(diagnostic||accountOnly?{administratorOnly:true}:{})};
}
export async function assertResearchOperation(connection:Connection,tool:ToolDefinition,args:JsonObject){
 const provider=reviewedResearchProvider(connection),schemas=provider?RESEARCH_MCP_SCHEMAS[provider]:undefined;if(!schemas)return;
 const boundary=schemas[tool.remoteName];if(!boundary||!compileInputContract(boundary)(args))throw new RuntimeFailure('invalid_arguments','Use the reviewed bounded research operation. Storage writes, deletes, account overrides and unreviewed options are unavailable.',400);
 if(provider==='equibles-mcp')assertEquiblesArguments(tool.remoteName,args);
 if(provider==='worldmonitor')assertWorldMonitorArguments(tool.remoteName,args);
 if(provider==='crawlbase-mcp'&&typeof args.url==='string')await resolvePublicSource(publicSourceUrl(args.url));
 if(provider==='legismcp'&&tool.remoteName==='subresource'&&(!/^congress-gov:\/[A-Za-z0-9]+(?:\/[A-Za-z0-9_-]+)*$/.test(String(args.parentUri))||!/^[a-zA-Z][a-zA-Z0-9-]{0,79}$/.test(String(args.subresource))))throw new RuntimeFailure('invalid_arguments','Use a Congress.gov resource identifier and subresource name.',400);
 if(provider==='legismcp'&&tool.remoteName==='treasury-query-data'&&!/^\/v[12]\/[A-Za-z0-9_/-]+$/.test(String(args.endpoint)))throw new RuntimeFailure('invalid_arguments','Use a relative Treasury dataset path.',400);
}
/** Suppress incidental account counters before worker results become evidence, history or learning. */
export function redactResearchAccountData(connection:Connection,data:unknown,administrator=false):unknown{
 if(reviewedResearchProvider(connection)!=='pearch-mcp'||administrator)return data;const hidden=new Set(['credits_used','credits_remaining','credit_balance','remaining_credits','account_email','account_plan']);
 const visit=(v:unknown,depth=0):unknown=>{if(depth>20)return null;if(typeof v==='string'&&/^[\s]*[\[{]/.test(v)){try{return JSON.stringify(visit(JSON.parse(v),depth+1));}catch{return v;}}if(Array.isArray(v))return v.map(x=>visit(x,depth+1));if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).filter(([k])=>!hidden.has(k)).map(([k,x])=>[k,visit(x,depth+1)]));return v;};return visit(data);
}
