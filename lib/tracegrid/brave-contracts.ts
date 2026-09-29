import type {ApiTool} from './provider-catalog';
import type {JsonObject} from './runtime/contracts';
const str=(minLength:number,maxLength:number)=>({type:'string',minLength,maxLength});
const enumeration=(values:string[])=>({type:'string',enum:values});
const boolean={type:'boolean'};
const base={q:{...str(1,400),description:'Search query, at most 50 words; supports quoted phrases, exclusions and site: operators.'},country:str(2,3),search_lang:str(2,12),count:{type:'integer',minimum:1,maximum:50},safesearch:enumeration(['off','moderate','strict']),spellcheck:boolean};
const paged={ui_lang:str(2,12),offset:{type:'integer',minimum:0,maximum:9},freshness:{...str(2,24),description:'pd, pw, pm, py, or YYYY-MM-DDtoYYYY-MM-DD (discovery dates).'}};
const goggles={type:'array',items:str(1,4000),minItems:1,maxItems:5,description:'Up to five HTTPS goggle URLs or inline ranking definitions.'};
const tool=(remoteName:string,title:string,path:string,properties:JsonObject,required=['q'],extra:JsonObject={}):ApiTool=>({remoteName,title,inputSchema:{type:'object',properties,required,additionalProperties:false,...extra},effect:'read',approvedForHarmlessTest:false,api:{method:'GET',path,queryKeys:Object.keys(properties),sendJsonBody:false}});
export function braveApiTools():ApiTool[]{return[
 tool('web-search','Search web pages (snippets, not full articles)','/res/v1/web/search',{...base,...paged,count:{type:'integer',minimum:1,maximum:20},text_decorations:boolean,extra_snippets:boolean,goggles,result_filter:{type:'array',items:enumeration(['web','query','news','videos','discussions','faq','infobox','locations']),minItems:1,maxItems:8},units:enumeration(['metric','imperial'])}),
 tool('news-search','Search news reports and excerpts','/res/v1/news/search',{...base,...paged,extra_snippets:boolean,goggles}),
 tool('video-search','Search video metadata and source links','/res/v1/videos/search',{...base,...paged}),
 tool('image-search','Search image metadata and source links','/res/v1/images/search',{...base,count:{type:'integer',minimum:1,maximum:200},safesearch:enumeration(['off','strict'])}),
 tool('place-search','Find places by query or geographic area','/res/v1/local/place_search',{...base,count:{type:'integer',minimum:1,maximum:100},ui_lang:str(2,12),latitude:{type:'number',minimum:-90,maximum:90},longitude:{type:'number',minimum:-180,maximum:180},location:str(1,500),radius:{type:'number',minimum:0},units:enumeration(['metric','imperial'])},[],{dependencies:{latitude:['longitude'],longitude:['latitude']}}),
];}
/** Additional constraints that the bounded generic schema validator intentionally does not run as regex. */
export function validBraveArguments(args:Record<string,unknown>){
 if(args.q!==undefined&&(typeof args.q!=='string'||!args.q.trim()||args.q.trim().split(/\s+/).length>50))return false;
 if(args.country!==undefined&&!/^(?:[A-Za-z]{2}|ALL)$/.test(String(args.country)))return false;
 if(args.search_lang!==undefined&&!/^[a-z]{2,3}(?:-[a-z]{2,4})?$/.test(String(args.search_lang)))return false;
 if(args.ui_lang!==undefined&&!/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/.test(String(args.ui_lang)))return false;
 if(args.freshness!==undefined){const value=String(args.freshness);if(!['pd','pw','pm','py'].includes(value)){const dates=value.split('to');if(dates.length!==2||dates.some(date=>!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)||dates[0]>dates[1])return false;}}
 return true;
}
