import { equiblesEvidenceReady } from './equibles-provider';
import { worldMonitorConnection, WORLD_MONITOR_ON_DEMAND, worldMonitorEvidenceReady } from './worldmonitor-provider';
import { reapEvidenceReady } from './reap-provider';
import { assertResearchOperation, constrainResearchTool, fixedResearchEffect, reviewedResearchProvider } from './reviewed-research-mcp';
import { RuntimeFailure, type Connection, type JsonObject, type ToolDefinition } from './runtime/contracts';
import { compileInputContract, digest } from './runtime/validation';
import { publicSourceUrl, resolvePublicSource } from './source-retrieval/url';

const object=(properties:JsonObject,required:string[]=[]):JsonObject=>({type:'object',properties,required,additionalProperties:false});
const text=(maxLength=2000):JsonObject=>({type:'string',minLength:1,maxLength});
const enumeration=(values:string[]):JsonObject=>({type:'string',enum:values});
const list=(values:string[]):JsonObject=>({type:'array',items:enumeration(values),minItems:1,maxItems:10});
const pagination=object({limit:{type:'integer',minimum:1,maximum:50},offset:{type:'integer',minimum:0,maximum:10000}});
const summaryOptions=object({type:enumeration(['youtube','article','podcast','document','audio','video','powerpoint','rumble']),detail_level:enumeration(['simple','concise','takeaways','detailed','comprehensive']),custom_prompt:text(1000),language:text(30)});
const summarySchema:JsonObject={...object({action:enumeration(['create','status']),url:{...text(),format:'uri'},id:{type:'string',format:'uuid'},options:summaryOptions},['action']),oneOf:[{properties:{action:{const:'create'}},required:['url'],not:{required:['id']}},{properties:{action:{const:'status'}},required:['id'],not:{anyOf:[{required:['url']},{required:['options']}]}}]};
const contentSchema:JsonObject={...object({resource:enumeration(['summaries','transcripts','repurposes']),id:text(200),filters:object({status:list(['pending','processing','completed','failed']),source:list(['youtube','podcast','article','pdf','document','audio','video','powerpoint','rumble']),search:text(500)}),pagination,format:enumeration(['json','text','markdown','vtt','srt'])},['resource']),allOf:[{if:{properties:{resource:{const:'transcripts'}}},then:{required:['id']}}]};
const searchSchema:JsonObject={...object({query:{...text(500),minLength:2},mode:enumeration(['semantic','keyword']),scope:enumeration(['library','video','channel','collection']),scope_id:text(200),limit:{type:'integer',minimum:1,maximum:50},filters:object({source:list(['youtube','podcast','article','document','audio','video','powerpoint','rumble']),date_from:{type:'string',format:'date'},date_to:{type:'string',format:'date'}})},['query']),allOf:[{if:{required:['scope'],properties:{scope:{enum:['video','channel','collection']}}},then:{required:['scope_id']}}]};
const creditsSchema=object({action:enumeration(['balance','usage','history']),period:enumeration(['today','week','month','all']),group_by:enumeration(['day','week','month']),type:enumeration(['usage','credit','debit','refund','all']),limit:{type:'integer',minimum:1,maximum:100},offset:{type:'integer',minimum:0,maximum:10000}},['action']);
const schemas:Record<string,JsonObject>={summarize:summarySchema,query_content:contentSchema,search:searchSchema,manage_credits:creditsSchema};
const strings:JsonObject={type:'array',items:text(150),minItems:1,maxItems:10};
const pressSchemas:Record<string,JsonObject>={
 'search-journalists':{...object({query:text(500),article_query:text(500),published_within_months:{type:'integer',minimum:0,maximum:60},first_name:text(100),last_name:text(100),location:text(150),title:text(150),categories:strings,countries:strings,languages:strings,publishers:strings,has_valid_email:{type:'boolean'},limit:{type:'integer',minimum:1,maximum:25}}),anyOf:['query','article_query','first_name','last_name','location','categories','countries','publishers'].map(name=>({required:[name]}))},
 'search-podcasts':{...object({query:text(500),categories:strings,countries:strings,has_guests:{type:'boolean'},has_valid_email:{type:'boolean'},min_rating:{type:'number',minimum:1,maximum:5},established_only:{type:'boolean'},audience:enumeration(['under-500','500-5k','5k-50k','50k+']),easy_to_book:{type:'boolean'},limit:{type:'integer',minimum:1,maximum:25}}),anyOf:['query','categories','countries'].map(name=>({required:[name]}))},
};
export const TUBEONAI_TOOLS=Object.keys(schemas);
export function tubeOnConnection(connection:Pick<Connection,'providerId'|'endpoint'>){return connection.providerId==='tubeonai-mcp'||connection.endpoint==='https://app.tubeonai.com/mcp';}
function pressConnection(connection:Connection){return connection.providerId==='pressranger-mcp'||connection.endpoint==='https://pressranger.com/mcp';}
function mediaSchema(connection:Connection,name:string){return tubeOnConnection(connection)?schemas[name]:pressConnection(connection)?pressSchemas[name.replaceAll('_','-')]:undefined;}
export function fixedMediaEffect(connection:Connection,tool:ToolDefinition):ToolDefinition['effect']|undefined {
  if(!mediaSchema(connection,tool.remoteName))return fixedResearchEffect(connection,tool);
  return tubeOnConnection(connection)?tool.remoteName==='summarize'?'write':'read':'unknown';
}

/** Intersect live discovery with reviewed actions. Changes to either contract invalidate old grants. */
export function constrainMediaTool(connection:Connection,tool:ToolDefinition):ToolDefinition {
  if(!tubeOnConnection(connection)&&!pressConnection(connection))return constrainResearchTool(connection,tool);
  const boundary=mediaSchema(connection,tool.remoteName);if(!boundary)return {...tool,available:false};
  const upstream=tool.inputSchema;
  const properties=boundary.properties as Record<string,JsonObject>;
  const inputSchema:JsonObject={type:'object',properties,...(boundary.required?{required:boundary.required}:{}),allOf:[upstream,boundary]};
  const effect=fixedMediaEffect(connection,tool)!;
  const title=pressConnection(connection)?tool.title:tool.remoteName==='summarize'?'Summarize mission media':tool.remoteName==='query_content'?'Read media summaries and transcripts':tool.remoteName==='search'?'Search the media library':'Provider credits and usage · administrators only';
  return {...tool,title,inputSchema,schemaDigest:digest(inputSchema),effect,approvedForHarmlessTest:tool.remoteName==='manage_credits',...(tool.remoteName==='manage_credits'?{administratorOnly:true}:{})};
}

/** Status is a bounded read even though the provider combines it with creation in one tool. */
export function reviewedTubeOnStatus(connection:Connection,tool:ToolDefinition,args:JsonObject):boolean {
  return tubeOnConnection(connection)&&tool.remoteName==='summarize'&&args.action==='status'&&compileInputContract(summarySchema)(args);
}
export function mediaCreation(connection:Connection,tool:ToolDefinition,args:JsonObject):boolean {
  return tubeOnConnection(connection)&&tool.remoteName==='summarize'&&args.action==='create';
}
export function mediaApprovalRequired(connection:Connection,tool:ToolDefinition,args:JsonObject):boolean {
  return worldMonitorConnection(connection)&&WORLD_MONITOR_ON_DEMAND.includes(tool.remoteName)||reviewedResearchProvider(connection)==='pearch-mcp'&&['search_people','search_company_leads','get_profile'].includes(tool.remoteName)||mediaCreation(connection,tool,args)||pressConnection(connection)&&Boolean(mediaSchema(connection,tool.remoteName));
}
/** Job acknowledgements and pending/failed jobs are operational results, never collected media. */
export function mediaEvidenceReady(connection:Connection,tool:ToolDefinition,args:JsonObject,data:unknown):boolean {
  // Reviewed NewzAI operations return headlines/derived summaries, not original article bodies.
  if(reviewedResearchProvider(connection)==='newzai')return false;
  const equiblesReady=equiblesEvidenceReady(connection,tool,data);if(equiblesReady!==undefined)return equiblesReady;
  const worldMonitorReady=worldMonitorEvidenceReady(connection,tool,args,data);if(worldMonitorReady!==undefined)return worldMonitorReady;
  const reapReady=reapEvidenceReady(connection,tool.remoteName,data);if(reapReady!==undefined)return reapReady;
  if(!tubeOnConnection(connection))return true;
  if(tool.remoteName==='manage_credits'||mediaCreation(connection,tool,args))return false;
  let completed=false,content=false,unready=false;
  const inspect=(value:unknown,key='',depth=0):void=>{
    if(depth>16||value===null)return;
    if(typeof value==='string'){
      if(key==='status'){if(value==='completed')completed=true;if(['pending','processing','queued','running','failed','error','cancelled'].includes(value))unready=true;return;}
      if(value.trim().startsWith('{')||value.trim().startsWith('[')){try{inspect(JSON.parse(value),'',depth+1);return;}catch{/* Plain media text continues below. */}}
      if(['summary','transcript','content','text','markdown','body','snippet'].includes(key)&&value.trim())content=true;
    }else if(Array.isArray(value))value.forEach(item=>inspect(item,key,depth+1));
    else if(typeof value==='object')Object.entries(value).forEach(([name,item])=>inspect(item,name,depth+1));
  };
  inspect(data);
  return !unready&&content&&(tool.remoteName!=='summarize'||completed);
}
export async function assertMediaOperation(connection:Connection,tool:ToolDefinition,args:JsonObject) {
  if(!tubeOnConnection(connection)&&!pressConnection(connection))return assertResearchOperation(connection,tool,args);
  const schema=mediaSchema(connection,tool.remoteName);
  if(!schema||!compileInputContract(schema)(args))throw new RuntimeFailure('permission_denied','Media providers are limited to reviewed summary, content and source-search operations; account diagnostics require an administrator.',403);
  if(tool.remoteName==='summarize'&&args.action==='create')await resolvePublicSource(publicSourceUrl(String(args.url)));
}
