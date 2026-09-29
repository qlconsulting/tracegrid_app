import type { Mission } from '../intelligence-types';
import { intakeContext } from '../governance/intake-context';
import { humanIntent } from './human-intent';
import { groundQualification, missionRequestText } from './qualification';
import { groundSourceReview, sourceMaterial, sourceKey } from './prefill';
import { prefillFields,type SourceReview } from './prefill-contracts';
export const READINESS_METHOD='grounded-intake/5';
/** Recompute readiness from actual human inputs and eligible quoted text, never client receipts. */
export function deterministicReadiness(input:Mission,trustedSourceReview?:SourceReview){
 const mission:Mission={...input,intake:{...input.intake,axiomEnabled:input.intake?.axiomEnabled??false,qualification:undefined,qualificationId:undefined,sourceReview:undefined,sourceReviewId:undefined,sourcePreview:undefined}};
 const {quote}=humanIntent(mission);
 let descriptors={who:null,what:null,when:null,where:null,why:null} as import('./contracts').Qualification['descriptors'];
 const text=sourceMaterial(mission),context=intakeContext(mission,missionRequestText(mission));
 if(text.trim().length>=20&&context.references.some(reference=>reference.text===text&&reference.application==='eligible-context')){const review=groundSourceReview({summary:'Quoted context for deterministic preparation; not source validation.',descriptors:trustedSourceReview?.sourceKey===sourceKey(mission)?trustedSourceReview.descriptors:descriptors,suggestions:Object.fromEntries(prefillFields.map(field=>[field,null]))},mission);descriptors=review.descriptors;mission.intake!.sourceReview=review;}
 const grounded=groundQualification({descriptors,objective:quote,objectiveQuote:quote,answer:'',chatUpdates:{suggestions:{}}},mission),ready=Boolean(quote)&&grounded.ready;
 return {...grounded,objective:quote?grounded.objective:null,objectiveQuote:quote?grounded.objectiveQuote:null,ready,chatUpdates:undefined,clarifications:quote?grounded.clarifications:['State or explicitly adopt what you want TraceGrid to investigate or produce.'],answer:ready?`Your objective and ${grounded.count} of 5 context cues are grounded. Ready for planning; this check did not call an AI model or collect evidence.`:'Add a clear human objective and at least three grounded Who, What, When, Where and Why cues.'};
}
