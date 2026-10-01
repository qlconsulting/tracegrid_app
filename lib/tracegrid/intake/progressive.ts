import type { Mission } from '../intelligence-types';
import { intakeContext } from '../governance/intake-context';
import { applyChatPrefill, requestSuggestionText } from './chat-prefill';
import { groundQualification, missionRequestText } from './qualification';
import { applySourcePrefill, currentSourceReview, groundSourceReview, sourceKey, sourceMaterial } from './prefill';
import { prefillFields, type SourceReview } from './prefill-contracts';
import { quoteStaysInScope } from './mission-anchor';
import { completeSupportedIntake } from './suggestion-completion';
import { SOURCE_TEXT_LIMIT } from './source-content';
const emptyCues=()=>({who:null,what:null,when:null,where:null,why:null});
export function currentSourcePreview(mission:Mission):SourceReview|undefined {const preview=mission.intake?.sourcePreview;return preview?.sourceKey===sourceKey(mission)?preview:undefined;}
export function progressiveInputKey(mission:Mission){return JSON.stringify([sourceKey(mission),missionRequestText(mission),requestSuggestionText(mission),mission.intake?.humanFields,mission.intake?.humanCues]);}
/** Quotation-checked local suggestions carry no completed review or readiness receipt. */
export function progressiveIntake(mission:Mission):Mission {
 let next=mission;const text=sourceMaterial(mission);
 if(!currentSourceReview(mission)&&text.trim().length>=20&&text.length<=SOURCE_TEXT_LIMIT){
  const context=intakeContext(mission,missionRequestText(mission)),eligible=context.references.some(reference=>reference.text===text&&reference.application==='eligible-context');
  const blank={summary:'Preliminary suggestions from readable text. Full source review is still required.',descriptors:emptyCues(),suggestions:Object.fromEntries(prefillFields.map(field=>[field,null]))};
  let preview=groundSourceReview(blank,mission);
  if(eligible){const suggestions={...preview.suggestions};for(const passage of text.split(/\n+|(?<=[.!?])\s+/)){if(passage.length>=3&&passage.length<=1200&&quoteStaysInScope(passage,text,context.anchor))completeSupportedIntake(passage,suggestions,preview.descriptors,'source');}preview=groundSourceReview({...blank,descriptors:preview.descriptors,suggestions},mission);}
  else preview={...preview,descriptors:emptyCues(),count:0,suggestions:Object.fromEntries(prefillFields.map(field=>[field,null])) as SourceReview['suggestions']};
  const filled=applySourcePrefill(mission,preview,'');const {sourceReview:_review,sourceReviewId:_id,...intake}=filled.intake!;next={...filled,intake:{...intake,sourcePreview:preview}};
 }
 // Once the Conductor has answered the latest message, its reply owns those fields; literal previews resume when the person types again.
 const answered=!mission.intake?.draft?.trim()&&mission.intake?.messages?.at(-1)?.role==='assistant';
 if(!mission.intake?.qualification&&!answered&&requestSuggestionText(next).trim().length>=10){const reviewed=groundQualification({descriptors:emptyCues(),objective:null,objectiveQuote:null,answer:'',chatUpdates:{suggestions:{}}},next);next=applyChatPrefill(next,reviewed.chatUpdates);}
 return next;
}
