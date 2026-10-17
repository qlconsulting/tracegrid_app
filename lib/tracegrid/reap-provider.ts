import type { ApiTool } from './provider-catalog';
import type { JsonObject } from './runtime/contracts';
const id:JsonObject={type:'string',minLength:1,maxLength:200};
const paging:JsonObject={page:{type:'integer',minimum:1,maximum:10000},pageSize:{type:'integer',minimum:1,maximum:50}};
export const REAP_MCP_READS=['list_videos','get_video','get_status','get_results','get_clip','list_uploads','get_caption_styles','list_templates','get_languages','get_translation_languages','get_dubbing_languages','get_plan_usage'] as const;
const reads:[string,string,JsonObject,string[],boolean?][]=[
 ['get-all-presets','List existing caption presets',paging,[],true],['get-translation-languages','List translation languages',{},[]],['get-dubbing-languages','List dubbing languages',{},[]],['get-all-uploads','List existing media uploads',paging,[]],
 ['get-all-projects','List existing media projects',{...paging,search:{type:'string',minLength:1,maxLength:500},createdAfter:{type:'integer',minimum:0},createdBefore:{type:'integer',minimum:0},sortBy:{type:'string',enum:['createdAt','updatedAt','duration']},sortOrder:{type:'string',enum:['asc','desc']}},[]],
 ['get-project-status','Read existing project status',{projectId:id},['projectId']],['get-project-details','Read existing project details',{projectId:id},['projectId']],['get-project-clips','Read existing project clips',{projectId:id,...paging},['projectId']],['get-clip-details','Read an existing clip',{projectId:id,clipId:id},['projectId','clipId']],['get-plan-usage','Reap account plan and credit usage',{},[],true],
];
export function reapEvidenceReady(connection:{providerId?:string;endpoint:string},name:string,data:unknown):boolean|undefined{
 if(!['reap-api','reap-mcp'].includes(connection.providerId??'')&&!['https://public.reap.video','https://mcp.reap.video/mcp'].includes(connection.endpoint))return undefined;
 if(['get_status','get-project-status','get-plan-usage','get_plan_usage','get_caption_styles','list_templates','get_languages','get_translation_languages','get_dubbing_languages','get-all-presets','get-translation-languages','get-dubbing-languages'].includes(name))return false;
 let completed=false,content=false,unready=false;
 function inspect(value:unknown,key='',depth=0){if(depth>16)return;if(typeof value==='string'){if(key==='status'){completed||=value==='completed';unready||=['queued','prepped','draft','processing','finalizing','invalid','expired','failed','error','cancelled'].includes(value);return;}if(/^\s*[\[{]/.test(value)){try{inspect(JSON.parse(value),'',depth+1);return;}catch{/* Inspect plain text below. */}}if(/url$/i.test(key)&&/^https:\/\//.test(value)||['transcript','text','content'].includes(key)&&value.trim())content=true;}else if(Array.isArray(value))value.forEach(x=>inspect(x,key,depth+1));else if(value&&typeof value==='object')Object.entries(value).forEach(([k,v])=>inspect(v,k,depth+1));}
 inspect(data);return completed&&content&&!unready;
}
/** Reap serves its public REST reads under its own automation route; these are Reap GETs, never Teable automations. */
const REAP_API_VERSION='/api/v1';
export function reapApiTools():ApiTool[]{return reads.map(([remoteName,title,properties,required,probe])=>({remoteName,title,inputSchema:{type:'object',properties,required,additionalProperties:false},effect:'read',approvedForHarmlessTest:probe===true,api:{method:'GET',path:`${REAP_API_VERSION}/automation/${remoteName}`,queryKeys:Object.keys(properties),sendJsonBody:false}}));}
