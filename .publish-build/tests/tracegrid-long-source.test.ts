import assert from 'node:assert/strict';
import {test} from 'node:test';
import {writeFileSync} from 'node:fs';
import JSZip from 'jszip';
import {prepareSourceContent,SOURCE_TEXT_LIMIT,INTAKE_BODY_LIMIT,sourceCoverageSchema} from '../lib/tracegrid/intake/source-content';
import {extractDirectText,extractReferenceFile} from '../lib/tracegrid/intake/source-extraction';
import {extractPublicHtml} from '../lib/tracegrid/source-retrieval/direct';
import {parseBrowserPage} from '../lib/tracegrid/source-retrieval/readers';
import {emptyMission,missionDraftSchema} from '../lib/tracegrid/intelligence-types';
import {readConductorBody} from '../lib/tracegrid/conductor/auth';
import {groundSourceReview,applySourcePrefill} from '../lib/tracegrid/intake/prefill';
import {groundQualification} from '../lib/tracegrid/intake/qualification';
import {normalizeIntakeReviewResponse} from '../lib/tracegrid/intake/generation-response';
import {qualificationModelSchema} from '../lib/tracegrid/intake/contracts';
import {generationSchemaDiagnostic} from '../lib/tracegrid/intake/generation-diagnostics';
const sentence='Seattle Transit describes ferry maintenance in Seattle during September 2026 to plan alternate routes. ';
const long=sentence.repeat(1000),url='https://news.example.org/live-updates/';
const file=(name:string,buffer:Buffer)=>({name,size:buffer.length,arrayBuffer:async()=>Uint8Array.from(buffer).buffer});

test('long readable articles are kept in full without site navigation',async()=>{
 const html=`<html><head><title>Seattle Transit</title><meta property="og:type" content="article"/></head><body><nav>${'Menu navigation '.repeat(5000)}</nav><article>${('<p>'+sentence+'</p>').repeat(1000)}</article></body></html>`;
 const source=extractPublicHtml(html,new URL(url));assert(source.text.length>60000);assert.equal(source.coverage,undefined);assert.equal(source.text.split('alternate routes').length-1,1000);assert(!source.text.includes('Menu navigation'));
 const browser=await parseBrowserPage({url,finalUrl:url,title:'Transit report',text:long},url,url,async()=>({address:'93.184.216.34',family:4}));assert.equal(browser.text,long.trim());assert.equal(browser.coverage,undefined);
});
test('very long and multilingual sources retain bounded exact passages and report omissions',()=>{
 for(const original of [long.repeat(5),'🚢'.repeat(110000),('航行 route '+sentence).repeat(5000)]){
  const source=prepareSourceContent(original);assert(source.text.length<=SOURCE_TEXT_LIMIT);assert(new TextEncoder().encode(source.text).length<=240000);assert(sourceCoverageSchema.safeParse(source.coverage).success);
  assert.equal(Buffer.from(source.text).toString(),source.text);
  for(const r of source.coverage!.ranges)assert(source.text.includes(original.trim().slice(r.start,r.end)));
  assert(source.text.endsWith(original.trim().slice(-100)));assert.match(source.text,/source passage omitted/);
 }
});
function pdf(){
 const objects=['','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'],pages=[];
 for(let p=0;p<30;p++){const id=objects.length+1;pages.push(id);const stream=`BT /F1 10 Tf 20 780 Td 14 TL ${Array.from({length:40},()=>`(${sentence}) Tj T*`).join('\n')} ET`;objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1000 850] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id+1} 0 R >>`,`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);}
 objects[0]='<< /Type /Catalog /Pages 2 0 R >>';objects[1]=`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map(id=>`${id} 0 R`).join(' ')}] >>`;
 let output='%PDF-1.4\n';const offsets=[];for(const [i,object] of objects.entries()){offsets.push(Buffer.byteLength(output));output+=`${i+1} 0 obj\n${object}\nendobj\n`;}
 const start=Buffer.byteLength(output);return Buffer.from(output+`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`);
}
test('all six supported document formats accept readable content over the old cap',async()=>{
 const docx=new JSZip();docx.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');docx.file('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');docx.file('word/document.xml',`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${long}</w:t></w:r></w:p></w:body></w:document>`);
 const pptx=new JSZip();pptx.file('ppt/slides/slide1.xml',`<p:sld xmlns:p="p" xmlns:a="a"><a:p><a:r><a:t>${long}</a:t></a:r></a:p></p:sld>`);
 for(const input of [file('source.pdf',pdf()),file('source.docx',await docx.generateAsync({type:'nodebuffer'})),file('source.pptx',await pptx.generateAsync({type:'nodebuffer'})),...['txt','md','csv'].map(ext=>file(`source.${ext}`,Buffer.from(long)))]){const result=await extractReferenceFile(input);assert(result.text.length>60000,input.name);assert.equal(result.coverage,undefined,input.name);assert(result.text.includes('Seattle Transit'));}
});
test('full supported drafts pass byte limits while machine requests keep their original bound',async()=>{
 const source=extractDirectText(long.repeat(2));const mission=missionDraftSchema.parse({...emptyMission,contentSource:source,supportingMaterial:source.text,intake:{axiomEnabled:false,sourceDrafts:{tab:'text',purpose:'source-material',url:'',text:source.text,request:''}}});
 const body=JSON.stringify({mission,operation:'source-review'});assert(body.length>512000);assert(body.length<INTAKE_BODY_LIMIT);
 const request=()=>new Request(url,{method:'POST',body});assert.equal((await readConductorBody(request(),INTAKE_BODY_LIMIT)).toString(),body);await assert.rejects(()=>readConductorBody(request()),/too large/);
});
test('long sources dynamically fill supported fields and preserve deliberately cleared names',()=>{
 const source=extractDirectText(long),mission={...emptyMission,contentSource:source,supportingMaterial:source.text,intake:{axiomEnabled:false,humanFields:['name' as const]}};
 const cue=(value:string)=>({value,quote:value,origin:'source'});
 const review=groundSourceReview({summary:'Seattle Transit describes ferry maintenance.',descriptors:{who:cue('Seattle Transit'),what:cue('ferry maintenance'),when:cue('September 2026'),where:cue('Seattle'),why:cue('plan alternate routes')},suggestions:{focus:null,keywords:null,sourceScope:null,name:{value:'Suggested title',quote:sentence.trim()},description:{value:'Assess ferry maintenance in Seattle to plan alternate routes.',quote:sentence.trim()}}},mission);
 const filled=applySourcePrefill(mission,review,crypto.randomUUID());assert.equal(filled.name,'');assert.match(filled.description,/ferry maintenance/);assert(review.count>=3);assert.equal(filled.confidence,null);
 writeFileSync('/tmp/tracegrid-long-source-browser.json',JSON.stringify({source,review}),{mode:0o600});
});
test('model-generated readiness is discarded and diagnostics do not expose arbitrary keys or values',()=>{
 const raw={descriptors:{who:null,what:null,when:null,where:null,why:null},objective:null,objectiveQuote:null,answer:'',chatUpdates:{suggestions:{}},ready:true,count:5,missing:[],clarifications:[]};
 const normalized=normalizeIntakeReviewResponse(raw);const result=groundQualification(normalized,emptyMission);assert.equal(result.ready,false);assert.equal(result.count,0);
 const bad=qualificationModelSchema.safeParse({...normalized as object,'secret-key':'private-text'});assert(!bad.success);if(!bad.success){const diagnostic=generationSchemaDiagnostic(bad.error);assert.match(diagnostic,/root:unrecognized_keys:other/);assert.doesNotMatch(diagnostic,/secret-key|private-text/);}
});
