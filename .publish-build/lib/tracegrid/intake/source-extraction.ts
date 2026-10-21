import { prepareSourceContent } from './source-content';
import 'server-only';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { parseHTML } from 'linkedom';
import { RuntimeFailure } from '../runtime/contracts';
import { sourceSchema } from '../conductor/contracts';
import { imageMimeType } from '../source-retrieval/media-kind';
import { extractImageFile } from './image-ingestion';
export const FILE_LIMIT=10*1024*1024;
function referenceText(value:string){const source=prepareSourceContent(value);if(source.text.length<20)throw new RuntimeFailure('invalid_arguments','This reference has too little readable text. Image-only documents need OCR before they can be ingested.',422);return source;}
async function officeArchive(bytes:Uint8Array){const zip=await JSZip.loadAsync(bytes);const files=Object.values(zip.files);if(files.length>3000||files.reduce((sum,file)=>sum+((file as unknown as {_data?:{uncompressedSize?:number}})._data?.uncompressedSize??0),0)>30*1024*1024)throw new RuntimeFailure('invalid_arguments','The document expands beyond the extraction limit.',413);return zip;}
export function extractDirectText(text:string){return sourceSchema.parse({name:'Direct reference',...referenceText(text),kind:'text',extractionMethod:'direct-entry',inputPurpose:'source-material'});}
export async function extractReferenceFile(file:{name:string;size:number;arrayBuffer:()=>Promise<ArrayBuffer>}){
 if(file.size<=0||file.size>FILE_LIMIT)throw new RuntimeFailure('invalid_arguments','Upload a nonempty file no larger than 10 MB.',413);
 const name=file.name.replace(/^.*[\\/]/,'').slice(0,300);const extension=name.split('.').at(-1)?.toLowerCase();
 // An image has no readable text: the system describes it through AltGen (owner direction, 2026-10-16), labelled as an AI reading.
 if(imageMimeType(name))return extractImageFile(file);const bytes=new Uint8Array(await file.arrayBuffer());let text='';let mimeType='text/plain';
 try{
  if(extension==='pdf'){mimeType='application/pdf';const pdf=await getDocumentProxy(bytes);try{if(pdf.numPages>500)throw new RuntimeFailure('invalid_arguments','Choose a PDF with no more than 500 pages.',413);const result=await extractText(pdf,{mergePages:true});text=result.text;}finally{ /* unpdf releases the proxy when the extraction promise settles */ }}
  else if(extension==='docx'){mimeType='application/vnd.openxmlformats-officedocument.wordprocessingml.document';await officeArchive(bytes);text=(await mammoth.extractRawText({buffer:Buffer.from(bytes)})).value;}
  else if(extension==='pptx'){mimeType='application/vnd.openxmlformats-officedocument.presentationml.presentation';const zip=await officeArchive(bytes);const slides=Object.keys(zip.files).filter(path=>/^ppt\/slides\/slide\d+\.xml$/.test(path)).sort((a,b)=>Number(a.match(/slide(\d+)/)?.[1])-Number(b.match(/slide(\d+)/)?.[1]));const pages=[];for(const path of slides){const xml=await zip.file(path)!.async('string');const {document}=parseHTML(xml);pages.push(Array.from(document.getElementsByTagName('a:p')).map(node=>Array.from(node.getElementsByTagName('a:t')).map(item=>item.textContent).join('')).join('\n'));}text=pages.join('\n\n');}
  else if(['txt','md','csv'].includes(extension??'')){text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);mimeType=extension==='md'?'text/markdown':extension==='csv'?'text/csv':'text/plain';}
  else throw new RuntimeFailure('invalid_arguments','Choose a PDF, DOCX, PPTX, TXT, MD, CSV, JPG, PNG, WEBP or GIF reference.',400);
 }catch(error){if(error instanceof RuntimeFailure)throw error;throw new RuntimeFailure('invalid_arguments','This document could not be read. Check its format, encryption and selectable text.',422);}
 return sourceSchema.parse({name,...referenceText(text),kind:'file',mimeType,retrievedAt:new Date().toISOString(),extractionMethod:'document-text',inputPurpose:'source-material'});
}
