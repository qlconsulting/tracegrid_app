import { equiblesEvidenceReady } from './equibles-provider';
import { worldMonitorConnection, WORLD_MONITOR_ON_DEMAND, worldMonitorEvidenceReady } from './worldmonitor-provider';
import { reapEvidenceReady } from './reap-provider';
import { assertResearchOperation, constrainResearchTool, fixedResearchEffect, reviewedResearchProvider } from './reviewed-research-mcp';
import { RuntimeFailure, type Connection, type JsonObject, type ToolDefinition } from './runtime/contracts';
import { compileInputContract, digest } from './runtime/validation';

const object=(properties:JsonObject,required:string[]=[]):JsonObject=>({type:'object',properties,required,additionalProperties:false});
const text=(maxLength=2000):JsonObject=>({type:'string',minLength:1,maxLength});
const enumeration=(values:string[]):JsonObject=>({type:'string',enum:values});
const strings:JsonObject={type:'array',items:text(150),minItems:1,maxItems:10};
const pressSchemas:Record<string,JsonObject>={
 'search-journalists':{...object({query:text(500),article_query:text(500),published_within_months:{type:'integer',minimum:0,maximum:60},first_name:text(100),last_name:text(100),location:text(150),title:text(150),categories:strings,countries:strings,languages:strings,publishers:strings,has_valid_email:{type:'boolean'},limit:{type:'integer',minimum:1,maximum:25}}),anyOf:['query','article_query','first_name','last_name','location','categories','countries','publishers'].map(name=>({required:[name]}))},
 'search-podcasts':{...object({query:text(500),categories:strings,countries:strings,has_guests:{type:'boolean'},has_valid_email:{type:'boolean'},min_rating:{type:'number',minimum:1,maximum:5},established_only:{type:'boolean'},audience:enumeration(['under-500','500-5k','5k-50k','50k+']),easy_to_book:{type:'boolean'},limit:{type:'integer',minimum:1,maximum:25}}),anyOf:['query','categories','countries'].map(name=>({required:[name]}))},
};
/** Press Ranger is the one remaining reviewed media provider; Reap and the research providers go through their own paths. */
function pressConnection(connection:Connection){return connection.providerId==='pressranger-mcp'||connection.endpoint==='https://pressranger.com/mcp';}
function mediaSchema(connection:Connection,name:string){return pressConnection(connection)?pressSchemas[name.replaceAll('_','-')]:undefined;}
export function fixedMediaEffect(connection:Connection,tool:ToolDefinition):ToolDefinition['effect']|undefined {
  if(!mediaSchema(connection,tool.remoteName))return fixedResearchEffect(connection,tool);
  return 'unknown';
}

/** Intersect live discovery with reviewed actions. Changes to either contract invalidate old grants. */
export function constrainMediaTool(connection:Connection,tool:ToolDefinition):ToolDefinition {
  if(!pressConnection(connection))return constrainResearchTool(connection,tool);
  const boundary=mediaSchema(connection,tool.remoteName);if(!boundary)return {...tool,available:false};
  const upstream=tool.inputSchema;
  const properties=boundary.properties as Record<string,JsonObject>;
  const inputSchema:JsonObject={type:'object',properties,...(boundary.required?{required:boundary.required}:{}),allOf:[upstream,boundary]};
  const effect=fixedMediaEffect(connection,tool)!;
  return {...tool,inputSchema,schemaDigest:digest(inputSchema),effect,approvedForHarmlessTest:false};
}

export function mediaApprovalRequired(connection:Connection,tool:ToolDefinition,_args:JsonObject):boolean {
  return worldMonitorConnection(connection)&&WORLD_MONITOR_ON_DEMAND.includes(tool.remoteName)||reviewedResearchProvider(connection)==='pearch-mcp'&&['search_people','search_company_leads','get_profile'].includes(tool.remoteName)||pressConnection(connection)&&Boolean(mediaSchema(connection,tool.remoteName));
}
/** Job acknowledgements and pending/failed jobs are operational results, never collected media. */
export function mediaEvidenceReady(connection:Connection,tool:ToolDefinition,args:JsonObject,data:unknown):boolean {
  // Reviewed NewzAI operations return headlines/derived summaries, not original article bodies.
  if(reviewedResearchProvider(connection)==='newzai')return false;
  const equiblesReady=equiblesEvidenceReady(connection,tool,data);if(equiblesReady!==undefined)return equiblesReady;
  const worldMonitorReady=worldMonitorEvidenceReady(connection,tool,args,data);if(worldMonitorReady!==undefined)return worldMonitorReady;
  const reapReady=reapEvidenceReady(connection,tool.remoteName,data);if(reapReady!==undefined)return reapReady;
  return true;
}
export async function assertMediaOperation(connection:Connection,tool:ToolDefinition,args:JsonObject) {
  if(!pressConnection(connection))return assertResearchOperation(connection,tool,args);
  const schema=mediaSchema(connection,tool.remoteName);
  if(!schema||!compileInputContract(schema)(args))throw new RuntimeFailure('permission_denied','Press Ranger is limited to reviewed journalist-database and podcast source searches.',403);
}
