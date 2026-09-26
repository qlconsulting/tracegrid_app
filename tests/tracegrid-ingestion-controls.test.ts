import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { emptyMission,missionDraftSchema,type Mission } from '../lib/tracegrid/intelligence-types';
import { applySourcePrefill,groundSourceReview,humanDraftEdit } from '../lib/tracegrid/intake/prefill';
import { applyChatPrefill,requestSuggestionText } from '../lib/tracegrid/intake/chat-prefill';
import { missionRequestText } from '../lib/tracegrid/intake/qualification';
import { prefillFields } from '../lib/tracegrid/intake/prefill-contracts';

const source='Harbor Transit reports ferry maintenance in Vancouver on 2026-09-25 to improve passenger safety.';
const quote=<T>(value:T,text=source)=>({value,quote:text});
const raw=()=>({summary:'Harbor Transit reports maintenance.',descriptors:{who:{value:'Harbor Transit',quote:'Harbor Transit',origin:'source'},what:{value:'ferry maintenance',quote:'ferry maintenance',origin:'source'},where:{value:'Vancouver',quote:'Vancouver',origin:'source'},when:null,why:null},suggestions:{...Object.fromEntries(prefillFields.map(field=>[field,null])),focus:quote(['News']),sourceScope:quote({mode:'selected',sources:['foreign-local'],explicit:false}),features:quote({evidence:true,temporal:true,map:true,export:true,risk:false}),expectedDeliverable:quote({format:'Situation Report',specifics:'Ferry maintenance in Vancouver'}),searchTargets:quote([{kind:'organization',value:'Harbor Transit'},{kind:'place',value:'Vancouver'}]),priority:quote('Critical'),confidence:quote(99),outputLanguage:quote({mode:'translated',language:'fr'})}});
const blank=(kind:'url'|'file'|'text'='text'):Mission=>({...structuredClone(emptyMission),supportingMaterial:source,contentSource:{kind,name:'Transit source',text:source,...(kind==='url'?{url:'https://example.org/report'}:{})}});

test('URL, file and direct source reviews populate supported controls without treating assertions as human settings',()=>{
 for(const kind of ['url','file','text'] as const){const mission=blank(kind),review=groundSourceReview(raw(),mission),next=applySourcePrefill(mission,review,randomUUID());
  assert.deepEqual(next.focus,['News']);assert.deepEqual(next.sourceScope?.sources,['foreign-local']);assert.equal(next.features?.temporal,true);assert.equal(next.features?.risk,false);assert.equal(next.expectedDeliverable?.format,'Situation Report');assert.equal(next.searchTargets?.length,2);
  assert.equal(next.priority,'Low');assert.equal(next.confidence,80);assert.equal(next.outputLanguage,undefined);assert.equal(next.startDate,'');
  assert.equal(missionRequestText(next),'');assert.equal(requestSuggestionText(next),'');assert(missionDraftSchema.safeParse(next).success);
 }
});

test('replacement sources clear contextual controls and late responses cannot overwrite manual choices or deselection',()=>{
 const initial=blank(),review=groundSourceReview(raw(),initial),filled=applySourcePrefill(initial,review,randomUUID());
 const human=humanDraftEdit(filled,{...filled,features:{},expectedDeliverable:{format:'Executive Brief',specifics:''},searchTargets:[]});
 const late=applySourcePrefill(human,review,randomUUID());assert.deepEqual(late.features,{});assert.equal(late.expectedDeliverable?.format,'Executive Brief');assert.deepEqual(late.searchTargets,[]);
 const replacement=humanDraftEdit(filled,{...filled,contentSource:undefined,supportingMaterial:'Different source about an unrelated event in a different city.'});
 assert.equal(replacement.features,undefined);assert.equal(replacement.expectedDeliverable?.format,'Executive Brief');assert.deepEqual(replacement.searchTargets,[]);assert.strictEqual(applySourcePrefill(replacement,review,randomUUID()),replacement);
});

test('human requests can refine defaults, target confidence, priority and language; recommendations cannot become request text',()=>{
 const request='Assess Harbor Transit in Vancouver. Prepare a Risk Assessment with risk and evidence outputs. Set High priority, confidence threshold 90%, and translate the report to French.';
 const mission:Mission={...structuredClone(emptyMission),intake:{axiomEnabled:false,sourceDrafts:{tab:'text',purpose:'mission-request',url:'',text:'',request}}};
 const updates={suggestions:{features:quote({evidence:true,risk:true,export:true},request),expectedDeliverable:quote({format:'Risk Assessment',specifics:''},request),priority:quote('High',request),confidence:quote(90,request),outputLanguage:quote({mode:'translated',language:'fr'},request),searchTargets:quote([{kind:'organization',value:'Harbor Transit'},{kind:'place',value:'Vancouver'}],request)}};
 const filled=applyChatPrefill(mission,updates);assert.equal(filled.priority,'High');assert.equal(filled.confidence,90);assert.equal(filled.outputLanguage?.language,'fr');assert.equal(filled.features?.risk,true);assert.equal(filled.expectedDeliverable?.format,'Risk Assessment');assert.equal(requestSuggestionText(filled),requestSuggestionText(mission));assert.equal(missionRequestText(filled),request);
 const manual=humanDraftEdit(filled,{...filled,features:{evidence:true},confidence:80,priority:'Low',outputLanguage:{mode:'original',language:'en'}});
 const late=applyChatPrefill(manual,updates);assert.deepEqual(late.features,{evidence:true});assert.equal(late.confidence,80);assert.equal(late.priority,'Low');assert.equal(late.outputLanguage?.mode,'original');
});

test('unsupported targets, quoted source instructions and missing request authority do not populate sensitive controls',()=>{
 const mission=blank(),review=groundSourceReview({...raw(),suggestions:{...raw().suggestions,searchTargets:quote([{kind:'organization',value:'Invented Company'}])}},mission);
 assert.deepEqual(review.suggestions.searchTargets?.value.map(target=>target.value),['Harbor Transit','ferry maintenance','Vancouver']);assert.equal(review.suggestions.searchTargets?.value.some(target=>target.value==='Invented Company'),false);assert.equal(review.suggestions.confidence,null);assert.equal(review.suggestions.priority,null);assert.equal(review.suggestions.outputLanguage,null);
 const requestOnly:Mission={...structuredClone(emptyMission),intake:{axiomEnabled:false,draft:'Assess maintenance in Vancouver.'}};
 const next=applyChatPrefill(requestOnly,{suggestions:{confidence:quote(99,'Assess maintenance in Vancouver.'),priority:quote('Critical','Assess maintenance in Vancouver.')}});assert.equal(next.confidence,80);assert.equal(next.priority,'Low');
});

test('all supported fields can retain explicit human ownership through persisted schemas',()=>{
 const mission={...blank(),intake:{axiomEnabled:false,humanFields:[...prefillFields]}};
 assert(missionDraftSchema.safeParse(mission).success);
 const next=applySourcePrefill(mission,groundSourceReview(raw(),mission),randomUUID());assert.equal(next.features,undefined);assert.equal(next.expectedDeliverable?.format,'Executive Brief');
});
