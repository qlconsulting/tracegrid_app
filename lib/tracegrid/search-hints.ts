import { z } from 'zod';
export const KEYWORD_LIMIT=5;
export const SEARCH_TARGET_LIMIT=20;
export const keywordLimitMessage='Add up to five keywords. Remove extra keywords before saving or continuing.';
export const keywordSchema=z.string().trim().min(1).max(120);
export function proposedKeywords(values:string[]){const seen=new Set<string>();return values.filter(value=>{const key=value.toLowerCase();if(seen.has(key))return false;seen.add(key);return true;}).slice(0,KEYWORD_LIMIT);}
export const keywordInputSchema=z.array(keywordSchema).max(KEYWORD_LIMIT,keywordLimitMessage).refine(values=>new Set(values.map(value=>value.toLowerCase())).size===values.length,'Remove duplicate keywords.');
export const searchTargetKinds=['person','place','organization','thing','social-url','url','other'] as const;
export const searchTargetLabels:Record<typeof searchTargetKinds[number],string>={person:'Person',place:'Place',organization:'Organization',thing:'Thing or topic','social-url':'Social profile URL',url:'Website URL',other:'Other identifier'};
function safeHintUrl(value:string){try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password&&!url.hash&&!url.port&&![...url.searchParams.keys()].some(key=>/token|secret|password|api[_-]?key|authorization|session|signature/i.test(key));}catch{return false;}}
export const searchTargetSchema=z.object({kind:z.enum(searchTargetKinds),value:z.string().trim().min(1,'Enter a search target.').max(500,'Keep each search target under 500 characters.')}).strict().superRefine((target,ctx)=>{if(['social-url','url'].includes(target.kind)&&!safeHintUrl(target.value))ctx.addIssue({code:'custom',path:['value'],message:'Use an HTTP or HTTPS URL without passwords, access tokens, fragments or custom ports.'});});
export type SearchTarget=z.infer<typeof searchTargetSchema>;
export const searchTargetsSchema=z.array(searchTargetSchema).max(SEARCH_TARGET_LIMIT).refine(targets=>new Set(targets.map(target=>`${target.kind}:${target.value.toLowerCase()}`)).size===targets.length,'Remove duplicate search targets.');
// Apply to new writes/preparation, not historic mission schemas: old keyword lists remain readable.
export const currentSearchHintsSchema=z.object({keywords:keywordInputSchema.optional(),searchTargets:searchTargetsSchema.optional()});
export function enteredSearchTarget(kind:SearchTarget['kind'],value:string):SearchTarget {
 let trimmed=value.trim();if(['social-url','url'].includes(kind)&&!/^https?:\/\//i.test(trimmed)&&/^[\w.-]+\.[a-z]{2,}(?:\/|$)/i.test(trimmed))trimmed=`https://${trimmed}`;
 return searchTargetSchema.parse({kind,value:trimmed});
}
export const searchHintInstructions='Keywords and search targets are user-supplied query hints within the selected mission scope. People, places, organizations, things and social/website URLs may help disambiguate searches, but do not establish identity, facts, source reliability, evidence, or permission to access private content. A supplied URL is not retrieved material. Do not start tracking, follow accounts, contact people, or expand source categories or time bounds because a target was supplied. Use only eligible tools and exact task permissions; report inaccessible targets or unsupported coverage honestly.';
export function searchTargetsText(targets?:SearchTarget[]){return targets?.length?`Search targets (query hints):\n${targets.map(target=>`${searchTargetLabels[target.kind]}: ${target.value}`).join('\n')}`:'';}
