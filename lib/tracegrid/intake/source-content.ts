import { z } from 'zod';
export const SOURCE_TEXT_LIMIT = 200000;
export const INTAKE_BODY_LIMIT = 4 * 1024 * 1024;
export const sourceCoverageSchema = z.object({
  mode: z.literal('selected-passages'), originalCharacters: z.number().int().positive(),
  retainedCharacters: z.number().int().positive().max(SOURCE_TEXT_LIMIT),
  ranges: z.array(z.object({start:z.number().int().nonnegative(),end:z.number().int().positive()}).strict()).min(1).max(4),
}).strict().superRefine((c,ctx)=>{
  if(c.originalCharacters<=c.retainedCharacters||c.ranges.some((r,i)=>r.end<=r.start||r.end>c.originalCharacters||i>0&&r.start<c.ranges[i-1].end)||c.ranges.reduce((n,r)=>n+r.end-r.start,0)!==c.retainedCharacters)ctx.addIssue({code:'custom',message:'Invalid source passage coverage.'});
});
export type SourceCoverage=z.infer<typeof sourceCoverageSchema>;
const separator='\n\n[... source passage omitted ...]\n\n';
/** Preserve complete text when it fits; otherwise identify exact passages, never a generated summary. */
export function prepareSourceContent(value:string):{text:string;coverage?:SourceCoverage}{
 const source=value.replace(/\u0000/g,'').trim();const bytes=new TextEncoder().encode(source).length;
 if(source.length<=SOURCE_TEXT_LIMIT&&bytes<=240000)return {text:source};
 let budget=Math.min(SOURCE_TEXT_LIMIT,Math.floor(source.length*230000/bytes));
 for(;;){
  const width=Math.floor((budget-separator.length*3)/4);
  const ranges=Array.from({length:4},(_,i)=>{
   let start=Math.floor(i*(source.length-width)/3),end=start+width;
   if(i>0){const offset=source.slice(start,start+300).search(/\s/);if(offset>=0)start+=offset+1;else if(/[\uDC00-\uDFFF]/.test(source[start]))start++;}
   if(i<3){const offset=source.slice(end-300,end).search(/\s\S*$/);if(offset>=0)end=end-300+offset;else if(/[\uD800-\uDBFF]/.test(source[end-1]))end--;}else end=source.length;
   return {start,end};
  });
  const text=ranges.map(r=>source.slice(r.start,r.end)).join(separator);
  if(new TextEncoder().encode(text).length<=240000)return {text,coverage:{mode:'selected-passages',originalCharacters:source.length,retainedCharacters:ranges.reduce((n,r)=>n+r.end-r.start,0),ranges}};
  budget=Math.floor(budget*0.8);
 }
}
export function sourceCoverageNotice(c?:SourceCoverage){return c?`Partial source coverage: ${c.retainedCharacters.toLocaleString()} of ${c.originalCharacters.toLocaleString()} characters retained from the beginning, middle and end. Suggestions cover these passages only. Upload or paste a focused section to examine omitted material.`:'';}
