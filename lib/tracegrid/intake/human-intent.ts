import type { Mission } from '../intelligence-types';
import { authoredDescription } from './description';
import { coherentSpan } from './coherence';
import { isAutoField } from './prefill';
import { isChatField } from './chat-prefill';
import { REQUEST_LEADING, REQUESTED_INFORMATION } from './question-cues';
const verb='(?:assess|analy[sz]e|compare|determine|identify|find|review|summari[sz]e|investigate|examine|produce|provide|compile|prepare|write|draft|search|monitor|track|evaluate|explain|research|understand|learn|know)';
const objectiveRequest=new RegExp(`^(?:(?:please|help(?: me| us)?(?: to)?)\\s+|(?:can|could|would|will) you\\s+|(?:i|we) (?:want|need|would like|aim|intend|plan)(?: you)? to\\s+|(?:(?:my|our|the) )?(?:goal|objective|mission) is (?:to )?|for [^.!?]{1,200},\\s*)?${verb}\\b.+`,'i');
// The words before what is requested are the shared request vocabulary, so "I want all recent updates …" and "Give me every
// update …" read as requests here and in question-cues.ts alike.
const requestedDeliverable=new RegExp(`^(?:(?:please\\s+)?(?:give|show|send|get|tell)\\s+(?:me|us)|(?:i|we)\\s+(?:want|need|would like)(?:\\s+to\\s+(?:know|get|see|find|hear|receive|have|read))?)\\s+${REQUEST_LEADING}(?:assessment|analysis|comparison|${REQUESTED_INFORMATION})\\b.+`,'i');
const requestedQuestion=/^(?:(?:what|which|who|where|when|why)\s+(?:is|are|was|were|has|have|can|could|should|will|do|does|did)|how\s+(?:is|are|was|were|has|have|can|could|should|will))\b.+/i;
const intakeQuestion=/\b(?:required inputs?|intake form|mission settings|how (?:does|do) (?:tracegrid|this app)|how (?:tracegrid|this app|the app) works?|what can (?:tracegrid|this app))\b/i;
const negative=/\b(?:not|don't|never|stop|cancel)\b[^.!?]{0,60}\b(?:assess|analy[sz]e|compare|determine|identify|find|review|summari[sz]e|investigate|examine|produce|provide|compile|prepare|write|draft|search|monitor|track|evaluate|explain|research|updates?|news|information|reports?|briefing|developments?|coverage|reporting|headlines)\b/i;
/** Human words only. Source/generated descriptions and assistant answers cannot establish intent. */
export function humanIntent(mission:Mission){
 const direct=mission.intake?.sourceDrafts;
 const authored=[mission.intake?.draft,...(mission.intake?.messages??[]).filter(message=>message.role==='user').map(message=>message.content).reverse(),direct?.tab==='text'&&direct.purpose==='mission-request'?direct.request:'',!isAutoField(mission,'description')&&!isChatField(mission,'description')?authoredDescription(mission):''];
 const latest=authored.find(text=>text?.trim())??'';
 const withdrawn=negative.test(latest)||/\b(?:stop|cancel|withdraw)\s+(?:(?:this|the|my|our)\s+)?(?:mission|request|investigation)\b/i.test(latest);
 const quote=withdrawn?null:authored.flatMap(text=>(text??'').split(/\n+|(?<=[.!?])\s+/)).map(text=>text.trim().slice(0,1200)).find(text=>text.length>=10&&(objectiveRequest.test(text)||requestedDeliverable.test(text)||requestedQuestion.test(text))&&!intakeQuestion.test(text)&&!negative.test(text)&&coherentSpan(text))??null;
 return {quote,withdrawn};
}
