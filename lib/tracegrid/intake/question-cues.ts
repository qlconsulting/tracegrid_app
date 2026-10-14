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
const topicWords='on|about|regarding|concerning|surrounding|related\\s+to|relating\\s+to|pertaining\\s+to';
const topicPreposition=`${topicWords}|(?<!\\bas\\s+)of`;
/** Words between a request and what it asks for: articles, quantifiers and recency, as in "all recent updates", "every update",
 * "the most recent news" and "all of the latest reports". Shared with human-intent.ts so both read the same request shapes. */
export const REQUEST_LEADING=`(?:(?:an?|the|some|any|all|every|each|more|most|other|additional|further|new|newest|latest|recent|current|ongoing|breaking|daily|key|major|relevant|important|available|${relative})\\s+|(?:all|any|some|each|most|more)\\s+of\\s+)*`;
/** What an information request asks for. */
export const REQUESTED_INFORMATION='(?:updates?|news|information|details|overview|briefing|summary|reports?|developments?|coverage|reporting|headlines)';
const question=new RegExp(`^(?:what|which)\\s+(?:is|are|was|were)\\s+${REQUEST_LEADING}(?:updates?|news|developments?|status|situation|progress|impact|effects?|coverage|reporting|headlines)\\b[^.!?]*?\\s+(?:${topicPreposition})\\s+(.+?)[?.!]*$`,'iu');
const request=new RegExp(`^(?:(?:i|we)\\s+(?:want|need|would like)(?:\\s+to\\s+(?:know|get|see|find|hear|receive|have|read))?\\s+|(?:(?:please\\s+)?(?:provide|prepare|produce|compile|give|show|send|get|tell)\\s+(?:(?:me|us)\\s+)?)|(?:(?:please\\s+)?(?:summari[sz]e|review|find|monitor|track)\\s+))${REQUEST_LEADING}${REQUESTED_INFORMATION}\\b[^.!?]*?\\s+(?:${topicPreposition})\\s+(.+?)[?.!]*$`,'iu');
const topicRequest=/^(?:please\s+)?(?:summari[sz]e|review|research|investigate|assess|analy[sz]e|examine|monitor|track)\s+(.+?)[?.!]*$/iu;
const timing=new RegExp(`\\b${relative}\\b`,'i');
export function quotedTiming(text:string){return text.match(timing)?.[0]??text.match(/\b(?:latest|recent|current)\b/i)?.[0];}
const countrySubject=/\b(?:war|conflict|diplomacy|diplomatic|sanctions|government|elections?|foreign policy)\b/i;
const trailingTiming=new RegExp(`\\s+(?:(?:as of|during|for|over)\\s+)?${relative}[?.!]*$`,'i');
const leadingTiming=new RegExp(`^(?:(?:as\\s+of|during|for|over)\\s+)?${relative}\\s+(?:${topicWords}|of)\\s+`,'i');
const sourceTail=/\s+(?:from|using|drawing on|across|via)\s+(?:[\p{L}\p{N}'’-]+(?:[ -/]+[\p{L}\p{N}'’-]+){0,14}\s+)?(?:media|sources?|reporting|reports?|posts?|coverage|material)\b.*$/iu;
const spillsBeyondBorders=/\b(?:war|conflict)\b/i;

const withheldCue=/^(?:unknown|unsure|not sure|not provided|not specified|not supplied|none|n\/?a|tbd|unspecified)\b/i;
/** Read a labeled `Mission cues:` line. A value that says it was not supplied stays empty. */
function labeledMissionCues(corpus:string):Qualification['descriptors']{
 const found:Qualification['descriptors']={who:null,what:null,when:null,where:null,why:null};
 const line=corpus.split(/\n+/).map(row=>row.trim()).find(row=>/^Mission cues:/i.test(row));
 if(!line)return found;
 for(const part of line.replace(/^Mission cues:\s*/i,'').split(';')){
  const match=part.trim().match(/^(who|what|when|where|why)\s*[‐-―—]\s*(.+)$/i);
  if(!match)continue;
  const key=match[1].toLowerCase() as 'who'|'what'|'when'|'where'|'why';
  const value=match[2].replace(/\s*Do not infer\b.*$/i,'').replace(/[.]+$/,'').trim();
  if(value.length<3||value.length>600||withheldCue.test(value))continue;
  if(coherentCue(value)){found[key]={value,quote:value,origin:'request'};continue;}
  const time=key==='when'?quotedTiming(value):undefined;
  if(time&&coherentCue(time))found.when={value:time,quote:time,origin:'request'};
 }
 return found;
}
/** Extract literal topic/location/time cues from research questions and explicit information requests. */
export function quotedQuestionCues(corpus:string):Qualification['descriptors']{
 const found=labeledMissionCues(corpus);
 for(const raw of corpus.split(/\n+|(?<=[?!])\s+/)){
  const text=raw.trim();if(text.length>1200||!coherentSpan(text))continue;
  const match=text.match(question)??text.match(request)??text.match(topicRequest);if(!match)continue;
  const topic=match[1].replace(sourceTail,'').replace(trailingTiming,'').replace(leadingTiming,'').replace(/[?.!]+$/,'').replace(/^(?:the|an?)\s+/i,'').trim();
  const place=topic.match(location)?.[1],canonical=place?countryNames.find(name=>name.toLowerCase()===place.toLowerCase()):undefined;
  const topicValue=!coherentCue(topic)&&place&&canonical?topic.replace(place,canonical):topic;
  if(!found.what&&topicValue.length>=3&&topicValue.length<=600&&coherentCue(topicValue))found.what={value:topicValue,quote:topic,origin:'request'};
  if(!found.where&&place){const value=coherentCue(place)?place:canonical;if(value&&coherentCue(value))found.where={value,quote:place,origin:'request'};}
  // A named country can be both the requested political subject and geography.
  // This identifies the search subject, never a verified combatant or government action.
  if(!found.who&&place&&countrySubject.test(topic)&&found.where)found.who={...found.where};
  // A war or conflict is not confined to the named border. The quote stays the country words in the request. A country typed
  // in lower case widens under its recognized name, as it already does in What.
  if(found.where&&!found.where.value.endsWith(' / Global')&&spillsBeyondBorders.test(topic)){const wider=[`${found.where.value} / Global`,canonical?`${canonical} / Global`:''].find(value=>value&&coherentCue(value));if(wider)found.where={value:wider,quote:found.where.quote,origin:'request'};}
  const time=quotedTiming(text);
  if(!found.when&&time)found.when={value:time,quote:time,origin:'request'};
  return found;
 }
 return found;
}
