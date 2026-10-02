import type { Qualification } from './contracts';
import { coherentCue, coherentSpan } from './coherence';

// Region names provide a bounded vocabulary. No network, geocoding or inferred identity.
const regions=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
const countryNames=[...new Set(Array.from({length:676},(_,index)=>String.fromCharCode(65+Math.floor(index/26),65+index%26))
  .filter(code=>!['ZZ','XA','XB'].includes(code)).map(code=>regions.of(code)).filter((name):name is string=>Boolean(name)&&name!.length>=3))];
export function isCountryName(value:string){return countryNames.some(name=>name.toLowerCase()===value.toLowerCase());}
const escape=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const location=new RegExp(`\\b(?:in|across|within|throughout|near|involving)\\s+(?:the\\s+)?(${countryNames.sort((a,b)=>b.length-a.length).map(escape).join('|')})(?=$|[\\s,;:.!?])`,'iu');
const relative='(?:same[\\s\\u2010-\\u2014-]+day|today|yesterday|tomorrow|(?:this|next|last)\\s+(?:week|month|year))';
// "as of today" is timing. Its "of" must not become the topic boundary when the real topic follows.
const topicPreposition='on|about|regarding|concerning|surrounding|(?<!\\bas\\s+)of';
const question=new RegExp(`^(?:what|which)\\s+(?:is|are|was|were)\\s+(?:the\\s+)?(?:(?:latest|recent|current)\\s+)?(?:updates?|news|developments?|status|situation|progress|impact|effects?)\\b[^.!?]*?\\s+(?:${topicPreposition})\\s+(.+?)[?.!]*$`,'iu');
const request=new RegExp(`^(?:(?:i|we)\\s+(?:want|need|would like)(?:\\s+to\\s+(?:know|get|see|find|hear|receive|have))?\\s+|(?:(?:please\\s+)?(?:provide|prepare|produce|compile|give|show|send|get)\\s+(?:(?:me|us)\\s+)?)|(?:(?:please\\s+)?(?:summari[sz]e|review|find|monitor|track)\\s+))(?:(?:an?|the|some|any|new|latest|recent|current|${relative})\\s+)*(?:updates?|news|information|details|overview|briefing|summary|reports?)\\b[^.!?]*?\\s+(?:${topicPreposition})\\s+(.+?)[?.!]*$`,'iu');
const topicRequest=/^(?:please\s+)?(?:summari[sz]e|review|research|investigate|assess|analy[sz]e|examine|monitor|track)\s+(.+?)[?.!]*$/iu;
const timing=new RegExp(`\\b${relative}\\b`,'i');
export function quotedTiming(text:string){return text.match(timing)?.[0]??text.match(/\b(?:latest|recent|current)\b/i)?.[0];}
const countrySubject=/\b(?:war|conflict|diplomacy|diplomatic|sanctions|government|elections?|foreign policy)\b/i;
const trailingTiming=new RegExp(`\\s+(?:(?:as of|during|for|over)\\s+)?${relative}[?.!]*$`,'i');
const leadingTiming=new RegExp(`^(?:(?:as\\s+of|during|for|over)\\s+)?${relative}\\s+(?:on|about|regarding|concerning|surrounding|of)\\s+`,'i');
const sourceTail=/\s+(?:from|using|drawing on|across|via)\s+(?:[\p{L}\p{N}'’-]+(?:[ -/]+[\p{L}\p{N}'’-]+){0,14}\s+)?(?:media|sources?|reporting|reports?|posts?|coverage|material)\b.*$/iu;
const spillsBeyondBorders=/\b(?:war|conflict)\b/i;

/** Extract literal topic/location/time cues from research questions and explicit information requests. */
export function quotedQuestionCues(corpus:string):Qualification['descriptors']{
 const found:Qualification['descriptors']={who:null,what:null,when:null,where:null,why:null};
 for(const raw of corpus.split(/\n+|(?<=[?!])\s+/)){
  const text=raw.trim();if(text.length>1200||!coherentSpan(text))continue;
  const match=text.match(question)??text.match(request)??text.match(topicRequest);if(!match)continue;
  const topic=match[1].replace(sourceTail,'').replace(trailingTiming,'').replace(leadingTiming,'').replace(/[?.!]+$/,'').replace(/^(?:the|an?)\s+/i,'').trim();
  const place=topic.match(location)?.[1],canonical=place?countryNames.find(name=>name.toLowerCase()===place.toLowerCase()):undefined;
  const topicValue=!coherentCue(topic)&&place&&canonical?topic.replace(place,canonical):topic;
  if(topicValue.length>=3&&topicValue.length<=600&&coherentCue(topicValue))found.what={value:topicValue,quote:topic,origin:'request'};
  if(place){const value=coherentCue(place)?place:canonical;if(value&&coherentCue(value))found.where={value,quote:place,origin:'request'};}
  // A named country can be both the requested political subject and geography.
  // This identifies the search subject, never a verified combatant or government action.
  if(place&&countrySubject.test(topic)&&found.where)found.who={...found.where};
  // A war or conflict is not confined to the named border. The quote stays the country words in the request.
  if(found.where&&spillsBeyondBorders.test(topic)){const wider=`${found.where.value} / Global`;if(coherentCue(wider))found.where={value:wider,quote:found.where.quote,origin:'request'};}
  const time=quotedTiming(text);
  if(time)found.when={value:time,quote:time,origin:'request'};
  return found;
 }
 return found;
}
