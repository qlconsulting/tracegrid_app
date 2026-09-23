import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groundQualification, intakeSnapshot } from '../lib/tracegrid/intake/qualification';
import { extractDirectText, extractReferenceFile } from '../lib/tracegrid/intake/source-extraction';
import { missionSchema, type Mission } from '../lib/tracegrid/intelligence-types';
const base:Mission={name:'Assess ferry maintenance',description:'Determine whether planned ferry maintenance will affect commuter service and what decision makers should do.',priority:'High',startDate:'2026-09-01',endDate:'2026-09-30',timeZone:'America/Los_Angeles',focus:['News'],confidence:80,features:{evidence:true,validation:true}};
test('intake qualification requires an explicit objective and three grounded Who/What/When/Where/Why details',()=>{
 const mission=missionSchema.parse({...base,intake:{details:{who:'Seattle ferry commuters',what:'planned maintenance impacts',when:'during September 2026',where:'Seattle region',why:'support a service continuity decision'},axiomEnabled:false}});
 const result=groundQualification({descriptors:{who:{value:'Seattle ferry commuters',quote:'Seattle ferry commuters',origin:'request'},what:{value:'planned maintenance impacts',quote:'planned maintenance impacts',origin:'request'},when:null,where:{value:'Seattle region',quote:'Seattle region',origin:'request'},why:{value:'support a service continuity decision',quote:'support a service continuity decision',origin:'request'}},objective:'Determine whether planned ferry maintenance will affect commuter service and what decision makers should do.',objectiveQuote:'Determine whether planned ferry maintenance will affect commuter service and what decision makers should do.',answer:'candidate'},mission);
 assert.equal(result.ready,true);assert.equal(result.count,5);assert.deepEqual(result.missing,[]);assert.equal(result.descriptors.when?.origin,'request');
});
test('model supplied descriptors are grounded against their declared corpus and unknown values do not qualify',()=>{
 const mission=missionSchema.parse({...base,supportingMaterial:'A public report says the terminal will close for two weeks.',intake:{axiomEnabled:false}});
 const result=groundQualification({descriptors:{who:{value:'a private executive',quote:'a private executive',origin:'source'},what:{value:'terminal closure',quote:'terminal will close',origin:'source'},when:{value:'retrieval date',quote:'retrieval date',origin:'scope'},where:{value:'unknown',quote:'unknown',origin:'source'},why:{value:'improve safety',quote:'improve safety',origin:'source'}},objective:'Determine terminal closure impact',objectiveQuote:'Determine terminal closure impact',answer:'candidate'},mission);
 assert.equal(result.ready,false);assert.equal(result.descriptors.who,null);assert.equal(result.descriptors.what?.value,'terminal closure');assert.equal(result.descriptors.when?.origin,'scope');assert.equal(result.descriptors.where,null);assert.equal(result.descriptors.why,null);assert(result.clarifications.length>0);
});
test('reference extraction preserves bounded text and rejects unsupported or oversized inputs',async()=>{
 const text='The public agency published a report describing maintenance schedules and alternate routes for ferry passengers in September 2026.';
 assert.equal(extractDirectText(text).text,text);assert.throws(()=>extractDirectText('too short'),/too little readable text/);assert.throws(()=>extractDirectText('x'.repeat(60001)),/exceeds 60,000/);
 const file={name:'reference.txt',size:Buffer.byteLength(text),arrayBuffer:async()=>new TextEncoder().encode(text).buffer};const source=await extractReferenceFile(file);assert.equal(source.kind,'file');assert.equal(source.extractionMethod,'document-text');assert.equal(source.text,text);await assert.rejects(()=>extractReferenceFile({name:'reference.exe',size:4,arrayBuffer:async()=>new ArrayBuffer(4)}),/PDF, DOCX, PPTX, TXT, MD or CSV/);
});
test('changing grounded intake or source inputs changes the preparation receipt digest',()=>{
 const first=missionSchema.parse({...base,intake:{details:{who:'commuters',what:'',when:'',where:'',why:''},axiomEnabled:false}});const second=missionSchema.parse({...first,description:'A different decision request with changed scope.'});assert.notEqual(JSON.stringify(intakeSnapshot(first)),JSON.stringify(intakeSnapshot(second)));
});
