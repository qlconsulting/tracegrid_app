import type { Mission } from '../intelligence-types';
import { intakeContext } from '../governance/intake-context';
import { authoredDescription } from './description';
import { coherentSpan } from './coherence';
import { groundQualification, missionRequestText } from './qualification';
import { groundSourceReview, isAutoField, sourceMaterial, sourceKey } from './prefill';
import { isChatField } from './chat-prefill';
import { prefillFields,type SourceReview } from './prefill-contracts';
export const READINESS_METHOD='grounded-intake/2';
const verb='(?:assess|analy[sz]e|compare|determine|identify|find|review|summari[sz]e|investigate|examine|produce|prepare|write|draft|search|monitor|track|evaluate|explain|research|understand|learn|know)';
const objectiveRequest=new RegExp(`^(?:(?:please|help(?: me| us)?(?: to)?)\\s+|(?:can|could|would|will) you\\s+|(?:i|we) (?:want|need|would like|aim|intend|plan)(?: you)? to\\s+|(?:(?:my|our|the) )?(?:goal|objective|mission) is (?:to )?|for [^.!?]{1,200},\\s*)?${verb}\\b.+`,'i');
const requestedDeliverable=/^(?:i|we) (?:want|need|would like) (?:an?|the) (?:assessment|analysis|report|briefing|comparison|summary)\b.+/i;
const requestedQuestion=/^(?:(?:what|which|who|where|when|why)\s+(?:is|are|was|were|has|have|can|could|should|will|do|does|did)|how\s+(?:is|are|was|were|has|have|can|could|should|will))\b.+/i;
const intakeQuestion=/\b(?:required inputs?|intake form|mission settings|how (?:does|do) (?:tracegrid|this app)|what can (?:tracegrid|this app))\b/i;
const negative=/\b(?:not|don't|never|stop|cancel)\b[^.!?]{0,60}\b(?:assess|analy[sz]e|compare|determine|identify|find|review|summari[sz]e|investigate|examine|produce|prepare|write|draft|search|monitor|track|evaluate|explain|research)\b/i;
/** Recompute readiness from actual human inputs and eligible quoted text, never client receipts. */
export function deterministicReadiness(input:Mission,trustedSourceReview?:SourceReview){
 const mission:Mission={...input,intake:{...input.intake,axiomEnabled:input.intake?.axiomEnabled??false,qualification:undefined,qualificationId:undefined,sourceReview:undefined,sourceReviewId:undefined,sourcePreview:undefined}};
 const direct=mission.intake?.sourceDrafts;
 const authored=[mission.intake?.draft,...(mission.intake?.messages??[]).filter(message=>message.role==='user').map(message=>message.content).reverse(),direct?.tab==='text'&&direct.purpose==='mission-request'?direct.request:'',!isAutoField(mission,'description')&&!isChatField(mission,'description')?authoredDescription(mission):''];
 const latestHuman=authored.find(text=>text?.trim())??'';
 const withdrawn=negative.test(latestHuman)||/\b(?:stop|cancel|withdraw)\s+(?:(?:this|the|my|our)\s+)?(?:mission|request|investigation)\b/i.test(latestHuman);
 const quote=withdrawn?null:authored.flatMap(text=>(text??'').split(/\n+|(?<=[.!?])\s+/)).map(text=>text.trim().slice(0,1200)).find(text=>text.length>=10&&(objectiveRequest.test(text)||requestedDeliverable.test(text)||requestedQuestion.test(text)&&!intakeQuestion.test(text))&&!negative.test(text)&&coherentSpan(text))??null;
 let descriptors={who:null,what:null,when:null,where:null,why:null} as import('./contracts').Qualification['descriptors'];
 const text=sourceMaterial(mission),context=intakeContext(mission,missionRequestText(mission));
 if(text.trim().length>=20&&context.references.some(reference=>reference.text===text&&reference.application==='eligible-context')){const review=groundSourceReview({summary:'Quoted context for deterministic preparation; not source validation.',descriptors:trustedSourceReview?.sourceKey===sourceKey(mission)?trustedSourceReview.descriptors:descriptors,suggestions:Object.fromEntries(prefillFields.map(field=>[field,null]))},mission);descriptors=review.descriptors;mission.intake!.sourceReview=review;}
 const grounded=groundQualification({descriptors,objective:quote,objectiveQuote:quote,answer:'',chatUpdates:{suggestions:{}}},mission),ready=Boolean(quote)&&grounded.ready;
 return {...grounded,objective:quote?grounded.objective:null,objectiveQuote:quote?grounded.objectiveQuote:null,ready,chatUpdates:undefined,clarifications:quote?grounded.clarifications:['State or explicitly adopt what you want TraceGrid to investigate or produce.'],answer:ready?`Your objective and ${grounded.count} of 5 context cues are grounded. Ready for planning; this check did not call an AI model or collect evidence.`:'Add a clear human objective and at least three grounded Who, What, When, Where and Why cues.'};
}
