import type { Qualification } from './contracts';
import { coherentCue, coherentSpan } from './coherence';

// Region names provide a bounded vocabulary. No network, geocoding or inferred identity.
const regions=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
const countryNames=[...new Set(Array.from({length:676},(_,index)=>String.fromCharCode(65+Math.floor(index/26),65+index%26))
  .filter(code=>!['ZZ','XA','XB'].includes(code)).map(code=>regions.of(code)).filter((name):name is string=>Boolean(name)&&name!.length>=3))];
const escape=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const location=new RegExp(`\\b(?:in|across|within|throughout|near)\\s+(?:the\\s+)?(${countryNames.sort((a,b)=>b.length-a.length).map(escape).join('|')})(?=$|[\\s,;:.!?])`,'iu');
const question=/^(?:what|which)\s+(?:is|are|was|were)\s+(?:the\s+)?(?:(?:latest|recent|current)\s+)?(?:updates?|news|developments?|status|situation|progress|impact|effects?)\s+(?:on|about|regarding|concerning|surrounding|of)\s+(.+?)[?.!]*$/iu;
const request=/^(?:(?:i|we)\s+(?:want|need|would like)\s+|(?:(?:please\s+)?(?:give|show|send|get)\s+(?:me|us)\s+)|(?:(?:please\s+)?(?:summari[sz]e|review|find|monitor|track)\s+))(?:(?:an?|the|some|latest|recent|current)\s+)*(?:updates?|news|information|details|overview|briefing|summary|reports?)\b[^.!?]*?\s+(?:on|about|regarding|concerning|surrounding|of)\s+(.+?)[?.!]*$/iu;
const relative='(?:today|yesterday|tomorrow|(?:this|next|last)\\s+(?:week|month|year))';
const timing=new RegExp(`\\b${relative}\\b`,'i');
const trailingTiming=new RegExp(`\\s+(?:(?:as of|during|for|over)\\s+)?${relative}[?.!]*$`,'i');

/** Extract literal topic/location/time cues from research questions and explicit information requests. */
export function quotedQuestionCues(corpus:string):Qualification['descriptors']{
 const found:Qualification['descriptors']={who:null,what:null,when:null,where:null,why:null};
 for(const raw of corpus.split(/\n+|(?<=[?!])\s+/)){
  const text=raw.trim();if(text.length>1200||!coherentSpan(text))continue;
  const match=text.match(question)??text.match(request);if(!match)continue;
  const topic=match[1].replace(trailingTiming,'').replace(/[?.!]+$/,'').replace(/^(?:the|an?)\s+/i,'').trim();
  const place=topic.match(location)?.[1],canonical=place?countryNames.find(name=>name.toLowerCase()===place.toLowerCase()):undefined;
  const topicValue=!coherentCue(topic)&&place&&canonical?topic.replace(place,canonical):topic;
  if(topicValue.length>=3&&topicValue.length<=600&&coherentCue(topicValue))found.what={value:topicValue,quote:topic,origin:'request'};
  if(place){const value=coherentCue(place)?place:canonical;if(value&&coherentCue(value))found.where={value,quote:place,origin:'request'};}
  const time=text.match(timing)?.[0]??text.match(/\b(?:latest|recent|current)\b/i)?.[0];
  if(time)found.when={value:time,quote:time,origin:'request'};
  return found;
 }
 return found;
}
