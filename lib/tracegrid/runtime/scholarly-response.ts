import 'server-only';
import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {RuntimeFailure} from './contracts';
const list=(value:unknown):any[]=>value===undefined?[]:Array.isArray(value)?value:[value];
function arxivUrl(value:string){try{const url=new URL(value);if(url.protocol==='http:'&&['arxiv.org','export.arxiv.org'].includes(url.hostname))url.protocol='https:';return url.href;}catch{return value;}}
function text(value:unknown):string{
 if(typeof value==='string')return value.trim();
 if(Array.isArray(value))return value.map(text).filter(Boolean).join('\n');
 if(value&&typeof value==='object')return Object.entries(value).filter(([key])=>!key.startsWith('@_')).map(([,child])=>text(child)).filter(Boolean).join(' ');
 return '';
}
/** Preserve mixed-content order: inline tags must not move words or group later paragraphs. */
function orderedText(nodes:unknown):string{
 if(!Array.isArray(nodes))return typeof nodes==='string'?nodes:'';
 return nodes.map(node=>Object.entries(node as Record<string,unknown>).map(([tag,value])=>{
  if(tag===':@'||tag.startsWith('?'))return '';
  if(tag==='#text')return String(value);
  const content=orderedText(value);
  return /^(?:italic|bold|sup|sub|xref|ext-link|named-content|underline|monospace)$/.test(tag)?content:`\n${content}\n`;
 }).join('')).join('');
}
/** Keep the original XML and expose a readable projection; entities never execute or resolve. */
export function scholarlyXml(providerId:string,rawXml:string){
 if(Buffer.byteLength(rawXml)>2*1024*1024||/<!ENTITY\b/i.test(rawXml)||XMLValidator.validate(rawXml)!==true)throw new RuntimeFailure('provider_error','The scholarly response was not valid bounded XML.',502);
 const parsed=new XMLParser({ignoreAttributes:false,processEntities:false,parseTagValue:false,trimValues:false}).parse(rawXml);
 if(providerId==='arxiv-api'){
  const feed=parsed.feed;if(!feed)throw new RuntimeFailure('provider_error','The arXiv response did not contain an Atom feed.',502);
  const results=list(feed.entry).map(entry=>{
   if(text(entry.id).includes('/api/errors'))throw new RuntimeFailure('provider_error','arXiv rejected the query. Review its syntax and bounds before retrying.',502);
   return{title:text(entry.title),summary:text(entry.summary),sourceUrl:arxivUrl(text(entry.id)),publishedAt:text(entry.published),updatedAt:text(entry.updated),authors:list(entry.author).map(author=>text(author.name)),doi:text(entry['arxiv:doi']),links:list(entry.link).map(link=>({url:arxivUrl(link['@_href']??''),relation:link['@_rel'],type:link['@_type']})),categories:list(entry.category).map(category=>category['@_term'])};
  });
  return{format:'arxiv-atom',totalResults:text(feed['opensearch:totalResults']),startIndex:text(feed['opensearch:startIndex']),itemsPerPage:text(feed['opensearch:itemsPerPage']),results,rawXml};
 }
 if(providerId==='springer-openaccess-api'){
  const response=parsed.response;
  if(!response||!Object.hasOwn(response,'records')||response.error||response.fault)throw new RuntimeFailure('provider_error','The open-access response did not contain a supported publication response.',502);
  const ordered=new XMLParser({preserveOrder:true,ignoreAttributes:false,processEntities:false,parseTagValue:false,trimValues:false}).parse(rawXml);
  const records=ordered.find((node:Record<string,unknown>)=>node.response)?.response?.find((node:Record<string,unknown>)=>node.records)?.records;
  return{format:'jats',query:text(response.query),text:orderedText(records).replace(/\n{3,}/g,'\n\n').trim(),rawXml};
 }
 throw new RuntimeFailure('provider_error','This provider has no reviewed XML response format.',502);
}
