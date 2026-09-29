import type {ApiTool} from './provider-catalog';
import type {JsonObject} from './runtime/contracts';
const query={type:'string',minLength:1,maxLength:2000};
const object=(properties:JsonObject,required:string[]=[])=>({type:'object',properties,required,additionalProperties:false});
const get=(remoteName:string,title:string,path:string,inputSchema:JsonObject):ApiTool=>({remoteName,title,inputSchema,effect:'read',approvedForHarmlessTest:false,api:{method:'GET',path,queryKeys:Object.keys(inputSchema.properties as object),sendJsonBody:false}});
/** These are explicit public research operations, never automatic intake readers. */
export function researchApiTools(id:string):ApiTool[]{
 if(id==='keenable-api')return[
  {remoteName:'search',title:'Search indexed web pages (uses provider credits)',inputSchema:object({query,site:{type:'string',maxLength:253},max_results:{type:'integer',minimum:1,maximum:50},snippet_max_length:{type:'integer',minimum:180,maximum:10000},acquired_after:query,acquired_before:query,published_after:query,published_before:query,query_time:query},['query']),effect:'read',approvedForHarmlessTest:false,api:{method:'POST',path:'/v1/search',queryKeys:[],sendJsonBody:true}},
  get('fetch','Read one indexed or live public page (uses provider credits)','/v1/fetch',object({url:{type:'string',format:'uri',pattern:'^https://',maxLength:2048},live:{type:'boolean'},max_chars:{type:'integer',minimum:100,maximum:100000}},['url'])),
 ];
 if(id==='arxiv-api')return[get('query','Search arXiv preprint metadata and abstracts','/api/query',{...object({search_query:query,id_list:{type:'string',minLength:1,maxLength:1000,pattern:'^[A-Za-z0-9.,/\\-]+$'},start:{type:'integer',minimum:0,maximum:29950},max_results:{type:'integer',minimum:1,maximum:50},sortBy:{type:'string',enum:['relevance','lastUpdatedDate','submittedDate']},sortOrder:{type:'string',enum:['ascending','descending']}}),anyOf:[{required:['search_query']},{required:['id_list']}]})];
 if(id==='springer-meta-api'||id==='springer-openaccess-api'){
  const properties={q:query,s:{type:'integer',minimum:1,maximum:100000},p:{type:'integer',minimum:1,maximum:20}};
  if(id==='springer-meta-api')return[get('search','Search scholarly publication metadata','/meta/v2/json',object(properties,['q']))];
  return[get('search','Search open-access publication metadata','/openaccess/json',object(properties,['q'])),get('full-text','Read available open-access JATS full text','/openaccess/jats',object({...properties,p:{type:'integer',minimum:1,maximum:1}},['q','p']))];
 }
 return [];
}
/** Small, documented public reads for explicit administrator checks; never called by catalog listing. */
export function researchApiProbe(id:string):{name:string;arguments:JsonObject}|undefined{
 if(id==='arxiv-api')return{name:'query',arguments:{id_list:'0704.0001',max_results:1}};
 if(id==='springer-meta-api'||id==='springer-openaccess-api')return{name:'search',arguments:{q:'doi:10.1038/s41598-020-79929-0',p:1}};
}
